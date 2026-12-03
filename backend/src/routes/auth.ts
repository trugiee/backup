import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { sign, verify, decode, JwtPayload, SignOptions } from 'jsonwebtoken';
import prisma from '../lib/prisma';
import { authMiddleware, getUser, Role } from '../middleware/auth';
import { sendEmail, buildNotificationEmail } from '../lib/mail';
import { JWT_SECRET, GOOGLE_CLIENT_ID, primaryFrontendUrl } from '../lib/config';
import {
  FoundAccount,
  MIN_PASSWORD_LENGTH,
  findAccountByEmail,
  findAccountById,
  isEmailTaken,
  setPasswordHash,
  toSessionUser,
} from '../lib/accounts';

const router = Router();

const SESSION_LIFETIME = '24h';
const RESET_LINK_LIFETIME = '1h';
const PASSWORD_RULE = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
const ROLES: Role[] = ['admin', 'exhibitor', 'collector'];

function isValidPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= MIN_PASSWORD_LENGTH;
}

function isEmail(value: unknown): value is string {
  return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function signSession(found: FoundAccount, expiresIn: string | number = SESSION_LIFETIME): string {
  const { user, role, collectorId } = found;
  return sign({ id: user.id, email: user.email, role, collectorId }, JWT_SECRET, { expiresIn } as SignOptions);
}

/**
 * Reset links are signed with the account's current password hash as part of the
 * key, so a link stops working as soon as the password changes: each link works
 * once, and an old link is useless after any password change.
 */
function resetLinkSecret(passwordHash: string): string {
  return `${JWT_SECRET}:${passwordHash}`;
}

interface GoogleTokenInfo {
  aud?: string;
  azp?: string;
  email?: string;
  email_verified?: string | boolean;
}

/**
 * Checks a Google access token with Google and returns its verified email, or null.
 * The token must have been issued to this app's client id: a token a user gave to
 * some other app must not sign them in here.
 */
export async function verifyGoogleAccessToken(accessToken: string): Promise<string | null> {
  const infoRes = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
  );
  if (!infoRes.ok) return null;
  const info = (await infoRes.json()) as GoogleTokenInfo;
  const issuedToThisApp = info.aud === GOOGLE_CLIENT_ID || info.azp === GOOGLE_CLIENT_ID;
  const emailVerified = info.email_verified === true || info.email_verified === 'true';
  if (!issuedToThisApp || !emailVerified || !info.email) return null;
  return info.email;
}

router.post('/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body ?? {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    const found = await findAccountByEmail(email);
    if (!found || !found.user.password || !(await bcrypt.compare(password, found.user.password))) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    res.json({ token: signSession(found), user: toSessionUser(found) });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/auth/google', async (req: Request, res: Response) => {
  try {
    const { accessToken } = req.body ?? {};
    if (typeof accessToken !== 'string' || !accessToken) {
      res.status(400).json({ error: 'Google access token is required' });
      return;
    }

    const googleEmail = await verifyGoogleAccessToken(accessToken);
    if (!googleEmail) {
      res.status(401).json({ error: 'Invalid Google token' });
      return;
    }

    // Name and picture for new accounts. The email always comes from the verified token above.
    let googleName = googleEmail.split('@')[0];
    let googlePicture: string | null = null;
    const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (userInfoRes.ok) {
      const userInfo = (await userInfoRes.json()) as { name?: string; picture?: string };
      if (userInfo.name) googleName = userInfo.name;
      if (userInfo.picture) googlePicture = userInfo.picture;
    }

    let found = await findAccountByEmail(googleEmail);
    if (!found) {
      const admin = await prisma.admin.findFirst({ select: { collectorRegistrationEnabled: true } });
      if (admin?.collectorRegistrationEnabled === false) {
        res.status(403).json({ error: 'Collector registration is currently disabled by the admin.' });
        return;
      }
      const created = await prisma.collector.create({
        data: { name: googleName, email: googleEmail, profilePicture: googlePicture },
      });
      found = { user: created, role: 'collector', collectorId: null, isDualRole: false };
    }

    res.json({ token: signSession(found), user: toSessionUser(found, googlePicture) });
  } catch (error) {
    console.error('Google auth error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Looks the signed-in account up again and returns a fresh session, so a collector
// whose exhibitor request was just approved gets the exhibitor session without
// signing out. The new session ends when the old one would have, so this can't be
// used to stay signed in forever.
router.post('/auth/session', authMiddleware, async (req: Request, res: Response) => {
  try {
    const authUser = getUser(req);
    const account = await findAccountById(authUser.role, authUser.id);
    if (!account) {
      res.status(401).json({ error: 'Account not found' });
      return;
    }

    const found: FoundAccount | null = account.email
      ? await findAccountByEmail(account.email)
      : { user: account, role: authUser.role, collectorId: authUser.collectorId ?? null, isDualRole: false };
    if (!found) {
      res.status(401).json({ error: 'Account not found' });
      return;
    }

    const secondsLeft = authUser.exp ? authUser.exp - Math.floor(Date.now() / 1000) : 0;
    if (secondsLeft <= 0) {
      res.status(401).json({ error: 'Invalid or expired token' });
      return;
    }

    res.json({ token: signSession(found, secondsLeft), user: toSessionUser(found) });
  } catch (error) {
    console.error('Session refresh error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/auth/theme', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { theme } = req.body ?? {};
    if (!theme || !['light', 'dark'].includes(theme)) {
      res.status(400).json({ error: 'Theme must be "light" or "dark"' });
      return;
    }
    const authUser = getUser(req);

    if (authUser.role === 'admin') {
      await prisma.admin.update({ where: { id: authUser.id }, data: { theme } });
    } else if (authUser.role === 'exhibitor') {
      await prisma.exhibitor.update({ where: { id: authUser.id }, data: { theme } });
    } else if (authUser.role === 'collector') {
      await prisma.collector.update({ where: { id: authUser.id }, data: { theme } });
    }

    res.json({ message: 'Theme updated successfully' });
  } catch (error) {
    console.error('Update theme error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/register/collector', async (req: Request, res: Response) => {
  try {
    const admin = await prisma.admin.findFirst({ select: { collectorRegistrationEnabled: true } });
    if (admin?.collectorRegistrationEnabled === false) {
      res.status(403).json({ error: 'Collector registration is currently disabled by the admin.' });
      return;
    }

    const { name, email, password, phone, address } = req.body ?? {};

    if (typeof name !== 'string' || !name.trim() || !email || !password) {
      res.status(400).json({ error: 'Name, email, and password are required' });
      return;
    }
    if (!isEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address' });
      return;
    }
    if (!isValidPassword(password)) {
      res.status(400).json({ error: PASSWORD_RULE });
      return;
    }

    if (await isEmailTaken(email)) {
      res.status(409).json({ error: 'Email already in use' });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newCollector = await prisma.collector.create({
      data: {
        name: name.trim(),
        email,
        password: hashedPassword,
        phone: typeof phone === 'string' ? phone : undefined,
        address: typeof address === 'string' ? address : undefined,
      },
    });

    const found: FoundAccount = { user: newCollector, role: 'collector', collectorId: null, isDualRole: false };
    res.status(201).json({ token: signSession(found), user: toSessionUser(found) });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/auth/change-password', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { oldPassword, newPassword } = req.body ?? {};
    if (typeof oldPassword !== 'string' || !oldPassword || !newPassword) {
      res.status(400).json({ error: 'Old password and new password are required' });
      return;
    }
    if (!isValidPassword(newPassword)) {
      res.status(400).json({ error: PASSWORD_RULE });
      return;
    }

    const authUser = getUser(req);
    const user = await findAccountById(authUser.role, authUser.id);

    if (!user || !user.password) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const valid = await bcrypt.compare(oldPassword, user.password);
    if (!valid) {
      res.status(401).json({ error: 'Current password is incorrect' });
      return;
    }

    await setPasswordHash(authUser.role, authUser.id, await bcrypt.hash(newPassword, 10));

    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/auth/change-email', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { newEmail } = req.body ?? {};
    if (!newEmail) {
      res.status(400).json({ error: 'New email is required' });
      return;
    }
    if (!isEmail(newEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address' });
      return;
    }

    const authUser = getUser(req);

    if (await isEmailTaken(newEmail)) {
      res.status(409).json({ error: 'Email already in use' });
      return;
    }

    if (authUser.role === 'admin') {
      await prisma.admin.update({ where: { id: authUser.id }, data: { email: newEmail } });
    } else if (authUser.role === 'exhibitor') {
      await prisma.exhibitor.update({ where: { id: authUser.id }, data: { email: newEmail } });
      const collector = await prisma.collector.findUnique({ where: { email: authUser.email } });
      if (collector) {
        await prisma.collector.update({ where: { id: collector.id }, data: { email: newEmail } });
      }
    } else if (authUser.role === 'collector') {
      await prisma.collector.update({ where: { id: authUser.id }, data: { email: newEmail } });
      const exhibitor = await prisma.exhibitor.findUnique({ where: { email: authUser.email } });
      if (exhibitor) {
        await prisma.exhibitor.update({ where: { id: exhibitor.id }, data: { email: newEmail } });
      }
    }

    res.json({ message: 'Email changed successfully' });
  } catch (error) {
    console.error('Change email error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Emails a link to set a new password. The current password keeps working until
// the link is used, so nobody can lock another person out by entering their email.
router.post('/forgot-password', async (req: Request, res: Response) => {
  const genericReply = { message: 'If that email exists, a password reset link has been sent.' };
  try {
    const { email } = req.body ?? {};
    if (typeof email !== 'string' || !email) {
      res.status(400).json({ error: 'Email is required' });
      return;
    }

    const found = await findAccountByEmail(email);
    // Accounts made with Google have no password to reset.
    if (!found || !found.user.password) {
      res.json(genericReply);
      return;
    }

    const token = sign(
      { id: found.user.id, role: found.role, purpose: 'reset' },
      resetLinkSecret(found.user.password),
      { expiresIn: RESET_LINK_LIFETIME }
    );
    const link = `${primaryFrontendUrl()}/?reset=${encodeURIComponent(token)}`;

    const { subject, html } = buildNotificationEmail(
      'Reset your password',
      `Someone asked to reset the password for your Ggallery account. If it was you, use the button below within 1 hour:<br/><br/>
       <a href="${link}" style="display:inline-block;background:#18181b;color:white;padding:12px 20px;border-radius:8px;font-weight:700;text-decoration:none;">Set a new password</a><br/><br/>
       If you didn't ask for this, ignore this email. Your password stays the same.`,
      found.user.name
    );

    sendEmail([email], subject, html).catch(err => console.error('Forgot password async email error:', err));

    res.json(genericReply);
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/reset-password', async (req: Request, res: Response) => {
  const invalidLink = 'This reset link is invalid or has expired. Please request a new one.';
  try {
    const { token, newPassword } = req.body ?? {};
    if (typeof token !== 'string' || !token) {
      res.status(400).json({ error: invalidLink });
      return;
    }
    if (!isValidPassword(newPassword)) {
      res.status(400).json({ error: PASSWORD_RULE });
      return;
    }

    // Read who the link is for, then check its signature against that account's current password.
    const claims = decode(token) as JwtPayload | null;
    const role = claims?.role as Role | undefined;
    if (!claims || claims.purpose !== 'reset' || typeof claims.id !== 'string' || !role || !ROLES.includes(role)) {
      res.status(400).json({ error: invalidLink });
      return;
    }

    const account = await findAccountById(role, claims.id);
    if (!account?.password) {
      res.status(400).json({ error: invalidLink });
      return;
    }
    try {
      verify(token, resetLinkSecret(account.password));
    } catch {
      res.status(400).json({ error: invalidLink });
      return;
    }

    await setPasswordHash(role, account.id, await bcrypt.hash(newPassword, 10));
    res.json({ message: 'Your password has been changed. You can sign in now.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

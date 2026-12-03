import prisma from './prisma';
import type { Role } from '../middleware/auth';

/** Shortest password accepted when a password is set or changed. */
export const MIN_PASSWORD_LENGTH = 8;

/** The fields of an account every route below needs. Admins have no profile picture or bio. */
export interface Account {
  id: string;
  name: string;
  email: string | null;
  password: string | null;
  profilePicture?: string | null;
  bio?: string | null;
  theme?: string;
  isPendingExhibitor?: boolean;
}

export interface FoundAccount {
  user: Account;
  role: Role;
  /** For an exhibitor who also has a collector account with the same email. */
  collectorId: string | null;
  isDualRole: boolean;
}

/**
 * Finds the account that signs in with this email. Admin wins over exhibitor,
 * exhibitor over collector, the same order the login has always used.
 */
export async function findAccountByEmail(email: string): Promise<FoundAccount | null> {
  const admin = await prisma.admin.findUnique({ where: { email } });
  if (admin) return { user: admin, role: 'admin', collectorId: null, isDualRole: false };

  const exhibitor = await prisma.exhibitor.findUnique({ where: { email } });
  if (exhibitor) {
    const collector = await prisma.collector.findUnique({ where: { email }, select: { id: true } });
    return { user: exhibitor, role: 'exhibitor', collectorId: collector?.id ?? null, isDualRole: !!collector };
  }

  const collector = await prisma.collector.findUnique({ where: { email } });
  if (collector) return { user: collector, role: 'collector', collectorId: null, isDualRole: false };

  return null;
}

export async function findAccountById(role: Role, id: string): Promise<Account | null> {
  if (role === 'admin') return prisma.admin.findUnique({ where: { id } });
  if (role === 'exhibitor') return prisma.exhibitor.findUnique({ where: { id } });
  if (role === 'collector') return prisma.collector.findUnique({ where: { id } });
  return null;
}

/** Saves a new password hash on the account. */
export async function setPasswordHash(role: Role, id: string, password: string): Promise<void> {
  if (role === 'admin') await prisma.admin.update({ where: { id }, data: { password } });
  else if (role === 'exhibitor') await prisma.exhibitor.update({ where: { id }, data: { password } });
  else if (role === 'collector') await prisma.collector.update({ where: { id }, data: { password } });
}

/** True if the email is used by any account. */
export async function isEmailTaken(email: string): Promise<boolean> {
  return (await findAccountByEmail(email)) !== null;
}

/** The user object the frontend stores after sign-in. Never includes the password. */
export function toSessionUser(found: FoundAccount, fallbackPicture: string | null = null) {
  const { user, role, isDualRole } = found;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role,
    profilePicture: user.profilePicture || fallbackPicture,
    bio: user.bio || null,
    theme: user.theme || 'light',
    isPendingExhibitor: user.isPendingExhibitor || false,
    isDualRole,
  };
}

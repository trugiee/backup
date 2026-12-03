import { Request, Response, NextFunction } from 'express';
import { verify, JwtPayload } from 'jsonwebtoken';

import { JWT_SECRET } from '../lib/config';

export type Role = 'admin' | 'exhibitor' | 'collector';

export interface AuthUser extends JwtPayload {
  id: string;
  email: string;
  role: Role;
  /** Set for exhibitors who also have a collector account (same email). */
  collectorId?: string | null;
}

/** Verifies a session token. Throws if it is invalid, expired or not a session token. */
export function verifySessionToken(token: string): AuthUser {
  const decoded = verify(token, JWT_SECRET) as AuthUser;
  // `purpose` marks single-use tokens such as password reset links; they never open a session.
  if (!decoded || typeof decoded.id !== 'string' || typeof decoded.role !== 'string' || decoded.purpose) {
    throw new Error('Malformed token');
  }
  return decoded;
}

export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const token = authHeader.split(' ')[1];
  try {
    (req as any).user = verifySessionToken(token);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/** The signed-in user. Only call after authMiddleware. */
export function getUser(req: Request): AuthUser {
  return (req as any).user as AuthUser;
}

/** Allows the request only if the signed-in user has one of the given roles. Use after authMiddleware. */
export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = getUser(req);
    if (!user || !roles.includes(user.role)) {
      res.status(403).json({ error: 'You do not have permission to do this' });
      return;
    }
    next();
  };
}

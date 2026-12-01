import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { db } from './db.js';

export type Role = 'customer' | 'technician' | 'admin';
export type AuthUser = { id: string; pi_uid: string; pi_username: string; role: Role };

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const signSession = (userId: string) =>
  jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: '7d' });

/** Lit le jeton, puis relit l'utilisateur et son rôle en base à chaque appel. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) return res.status(401).json({ error: 'non_authentifie' });
    const payload = jwt.verify(token, config.jwtSecret) as { sub: string };
    const { data, error } = await db
      .from('users')
      .select('id, pi_uid, pi_username, role, is_active')
      .eq('id', payload.sub)
      .maybeSingle();
    if (error || !data || !data.is_active) return res.status(401).json({ error: 'session_invalide' });
    req.user = data as AuthUser;
    next();
  } catch {
    res.status(401).json({ error: 'session_invalide' });
  }
}

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ error: 'acces_refuse' });
    next();
  };

/** Retourne l'identifiant client de l'utilisateur, en le créant si besoin. */
export async function getOrCreateCustomerId(userId: string): Promise<string> {
  const { data: found } = await db.from('customers').select('id').eq('user_id', userId).maybeSingle();
  if (found) return found.id;
  const { data, error } = await db.from('customers').insert({ user_id: userId }).select('id').single();
  if (error || !data) throw new Error('création du profil client impossible');
  return data.id;
}

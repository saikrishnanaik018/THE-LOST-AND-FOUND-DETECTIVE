import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { verifySessionToken, type SessionTokenPayload } from '../lib/passwordAuth.ts';

// Process-level fallback signing key when SESSION_SECRET env var is unset
const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export function getSessionSecret(): string {
  return process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : RUNTIME_FALLBACK_SECRET;
}

export interface AuthRequest extends Request {
  user?: SessionTokenPayload;
}

export const requireAuth = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res
      .status(401)
      .json({ error: 'Unauthorized: Log in with your username and password to continue.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const decoded = verifySessionToken(token, getSessionSecret());
  if (!decoded) {
    return res.status(401).json({ error: 'Unauthorized: Session expired or invalid.' });
  }

  req.user = decoded;
  next();
};

export const optionalAuth = (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    const decoded = verifySessionToken(token, getSessionSecret());
    if (decoded) {
      req.user = decoded;
    }
  }
  next();
};

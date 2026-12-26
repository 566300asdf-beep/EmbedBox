import { Router, Response } from 'express';
import { config } from '../config';
import { db, hashPassword, verifyPassword } from '../db';
import {
  AuthenticatedRequest,
  clearFailedLogins,
  isRateLimited,
  optionalAuth,
  recordFailedLogin,
  requireAuth,
  signJwt,
} from '../auth';

export const authRouter = Router();

function setSessionCookie(req: AuthenticatedRequest, res: Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure && isHttps,
    maxAge: config.tokenTtlSeconds * 1000,
    path: '/',
  });
}

authRouter.get('/me', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user || req.user.role !== 'admin') {
    res.json({
      siteUnlocked: true,
      authenticated: false,
      role: 'guest',
      user: null,
      domain: config.appDomain,
    });
    return;
  }

  const userRow = db.getUserById(req.user.sub);
  if (!userRow) {
    res.json({
      siteUnlocked: true,
      authenticated: false,
      role: 'guest',
      user: null,
      domain: config.appDomain,
    });
    return;
  }

  const stillDefaultPwd = verifyPassword('embedbox2026', userRow.password_hash);
  res.json({
    siteUnlocked: true,
    authenticated: true,
    role: 'admin',
    user: {
      id: userRow.id,
      username: userRow.username,
      role: userRow.role,
    },
    domain: config.appDomain,
    usingDefaultPassword: stillDefaultPwd,
  });
});

authRouter.post('/login', (req: AuthenticatedRequest, res: Response) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (isRateLimited(ip)) {
    res.status(429).json({
      error: 'RATE_LIMITED',
      message: 'Too many failed login attempts. Please try again in 15 minutes.',
    });
    return;
  }

  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');

  if (!username || !password) {
    res.status(400).json({
      error: 'BAD_REQUEST',
      message: 'Please enter both username and password.',
    });
    return;
  }

  const user = db.getUserByUsername(username);
  if (!user || !verifyPassword(password, user.password_hash)) {
    recordFailedLogin(ip);
    res.status(401).json({
      error: 'INVALID_CREDENTIALS',
      message: 'Invalid username or password.',
    });
    return;
  }

  clearFailedLogins(ip);

  const token = signJwt({
    sub: user.id,
    username: user.username,
    role: user.role,
  });
  setSessionCookie(req, res, token);

  res.json({
    siteUnlocked: true,
    authenticated: true,
    role: 'admin',
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
    },
    usingDefaultPassword: verifyPassword('embedbox2026', user.password_hash),
  });
});

authRouter.post('/logout', (_req: AuthenticatedRequest, res: Response) => {
  res.clearCookie(config.cookieName, { path: '/' });
  res.json({ ok: true });
});

authRouter.post('/change-password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');

  if (newPassword.length < 8) {
    res.status(400).json({
      error: 'WEAK_PASSWORD',
      message: 'New password must be at least 8 characters long.',
    });
    return;
  }

  const user = db.getUserById(req.user!.sub);
  if (!user || !verifyPassword(currentPassword, user.password_hash)) {
    res.status(400).json({
      error: 'INVALID_CURRENT_PASSWORD',
      message: 'Current password verification failed.',
    });
    return;
  }

  db.updateUserPassword(user.id, hashPassword(newPassword));
  res.json({ ok: true, message: 'Administrator password updated.' });
});

import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { config } from './config';

export interface AuthPayload {
  sub: number;
  username: string;
  role: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthPayload;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf-8') : input;
  return buf
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

export function signJwt(payload: Omit<AuthPayload, 'iat' | 'exp'>): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: AuthPayload = {
    ...payload,
    iat: now,
    exp: now + config.tokenTtlSeconds,
  };
  const headerPart = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadPart = base64UrlEncode(JSON.stringify(fullPayload));
  const data = `${headerPart}.${payloadPart}`;
  const signature = crypto
    .createHmac('sha256', config.jwtSecret)
    .update(data)
    .digest();
  return `${data}.${base64UrlEncode(signature)}`;
}

export function verifyJwt(token: string): AuthPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerPart, payloadPart, sigPart] = parts;
    const data = `${headerPart}.${payloadPart}`;
    const expectedSig = crypto
      .createHmac('sha256', config.jwtSecret)
      .update(data)
      .digest();
    const providedSig = base64UrlDecode(sigPart);
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const payload = JSON.parse(base64UrlDecode(payloadPart).toString('utf-8')) as AuthPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp < now) return null;
    if (typeof payload.sub !== 'number' || !payload.username || !payload.role) return null;
    return payload;
  } catch {
    return null;
  }
}

// Simple sliding-window login brute-force protection
const loginAttempts = new Map<string, number[]>();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 12;

export function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const list = (loginAttempts.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  loginAttempts.set(ip, list);
  return list.length >= MAX_FAILED_ATTEMPTS;
}

export function recordFailedLogin(ip: string): void {
  const now = Date.now();
  const list = (loginAttempts.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  list.push(now);
  loginAttempts.set(ip, list);
}

export function clearFailedLogins(ip: string): void {
  loginAttempts.delete(ip);
}

export function extractToken(req: Request): string | null {
  const cookieToken = req.cookies?.[config.cookieName];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): void {
  const token = extractToken(req);
  if (token) {
    const payload = verifyJwt(token);
    if (payload) {
      req.user = payload;
    }
  }
  next();
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Administrator authentication is required for this private endpoint.',
    });
    return;
  }
  const payload = verifyJwt(token);
  if (!payload) {
    res.status(401).json({
      error: 'INVALID_SESSION',
      message: 'Your session has expired. Please sign in again.',
    });
    return;
  }
  if (payload.role !== 'admin') {
    res.status(403).json({
      error: 'FORBIDDEN',
      message: 'Administrator privileges are required to access this private area.',
    });
    return;
  }
  req.user = payload;
  next();
}

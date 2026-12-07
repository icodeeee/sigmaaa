import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';

export const SESSION_COOKIE_NAME = 'sigma_session';
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

export interface SessionPayload {
  userId: string;
  organizationId: string;
  email: string;
  exp: number;
  supabaseAccessToken?: string;
}

function getSecret(): string {
  const configured = process.env.SIGMA_AUTH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (configured && configured.length >= 16) return configured;
  if (process.env.NODE_ENV === 'production') throw new Error('Set SIGMA_AUTH_SECRET to a random secret before deploying.');
  // Deterministic dev/demo fallback scoped to local instance when env secret is unset
  return 'sigma-local-dev-secret-change-in-production-v2';
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function signSessionToken(
  payload: Omit<SessionPayload, 'exp'>,
): string {
  const full: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC,
  };
  const encoded = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  try {
    const expected = crypto
      .createHmac('sha256', getSecret())
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const decoded = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as SessionPayload;
    if (!decoded.userId || !decoded.organizationId || !decoded.exp) return null;
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

/**
 * Extracts and verifies the authenticated caller from either:
 * 1. `Authorization: Bearer <token>` (for Native iOS / Android / CLI clients)
 * 2. `sigma_session` HTTP-only cookie (for Web / PWA clients)
 *
 * Never reads or trusts user IDs from query params or request bodies.
 */
export async function getAuthenticatedSession(
  req?: NextRequest,
): Promise<SessionPayload | null> {
  if (req) {
    const authHeader = req.headers.get('authorization');
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      const bearer = authHeader.slice(7).trim();
      const verified = verifySessionToken(bearer);
      if (verified) return verified;
    }
    const cookieVal = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    const verifiedCookie = verifySessionToken(cookieVal);
    if (verifiedCookie) return verifiedCookie;
    return null;
  }

  try {
    const cookieStore = await cookies();
    const cookieVal = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    return verifySessionToken(cookieVal);
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SEC,
  };
}

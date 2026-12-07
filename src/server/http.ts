import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  getAuthenticatedSession,
  sessionCookieOptions,
  type SessionPayload,
} from './auth';
import { DomainError } from './domain';
import type { AuthResult } from './service';

export async function requireSession(req: NextRequest): Promise<SessionPayload> {
  const session = await getAuthenticatedSession(req);
  if (!session) {
    throw new DomainError('Authentication required.', 401, 'UNAUTHORIZED');
  }
  return session;
}

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof DomainError) {
    return NextResponse.json(
      {
        error: error.message,
        code: error.code,
        ...(error.details ? { details: error.details } : {}),
      },
      { status: error.status },
    );
  }
  console.error('[SIGMA API]', error);
  return NextResponse.json(
    {
      error: 'Something went wrong. Please try again.',
      code: 'INTERNAL_ERROR',
    },
    { status: 500 },
  );
}

export function authResponse(result: AuthResult): NextResponse {
  const res = NextResponse.json({
    token: result.token,
    user: result.user,
    organization: result.organization,
  });
  res.cookies.set(sessionCookieOptions().name, result.token, sessionCookieOptions());
  return res;
}

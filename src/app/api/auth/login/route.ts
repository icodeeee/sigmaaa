import type { NextRequest } from 'next/server';
import { authResponse, handleApiError } from '@/server/http';
import { loginWithEmail } from '@/server/service';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { email?: string; password?: string };
    const result = await loginWithEmail(body.email || '', body.password || '');
    return authResponse(result);
  } catch (error) {
    return handleApiError(error);
  }
}

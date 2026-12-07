import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import type { Settings } from '@/lib/types';
import { handleApiError, requireSession } from '@/server/http';
import { updatePreferencesForSession } from '@/server/service';

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const patch = (await req.json()) as Partial<Settings>;
    const settings = await updatePreferencesForSession(session, patch);
    return NextResponse.json({ settings });
  } catch (error) {
    return handleApiError(error);
  }
}

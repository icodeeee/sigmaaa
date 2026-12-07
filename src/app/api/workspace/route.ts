import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { handleApiError, requireSession } from '@/server/http';
import { getWorkspaceSnapshot } from '@/server/service';

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const snapshot = await getWorkspaceSnapshot(session);
    return NextResponse.json(snapshot);
  } catch (error) {
    return handleApiError(error);
  }
}

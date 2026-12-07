import { dispatchPush } from '@/server/push';
import { NextResponse, after } from 'next/server';
import type { NextRequest } from 'next/server';
import { handleApiError, requireSession } from '@/server/http';
import { addTaskCommentForSession } from '@/server/service';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireSession(req);
    const { id } = await context.params;
    const body = (await req.json()) as { body?: string };
    const result = await addTaskCommentForSession(session, id, body.body || '');
    after(async () => {
      try { await dispatchPush(session.organizationId); }
      catch { console.error('[SIGMA push] Immediate delivery deferred; the scheduler will retry.'); }
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

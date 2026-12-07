import { dispatchPush } from '@/server/push';
import { NextResponse, after } from 'next/server';
import type { NextRequest } from 'next/server';
import type { TaskActionInput } from '@/server/domain';
import { handleApiError, requireSession } from '@/server/http';
import { performTaskActionForSession } from '@/server/service';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireSession(req);
    const { id } = await context.params;
    const body = (await req.json()) as TaskActionInput;
    const result = await performTaskActionForSession(session, id, body);
    after(async () => {
      try { await dispatchPush(session.organizationId); }
      catch { console.error('[SIGMA push] Immediate delivery deferred; the scheduler will retry.'); }
    });
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

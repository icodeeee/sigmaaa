import { dispatchPush } from '@/server/push';
import { NextResponse, after } from 'next/server';
import type { NextRequest } from 'next/server';
import type { CreateTaskInput } from '@/server/domain';
import { handleApiError, requireSession } from '@/server/http';
import { createTaskForSession } from '@/server/service';

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const body = (await req.json()) as CreateTaskInput;
    const result = await createTaskForSession(session, body);
    after(async () => {
      try { await dispatchPush(session.organizationId); }
      catch { console.error('[SIGMA push] Immediate delivery deferred; the scheduler will retry.'); }
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

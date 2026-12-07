import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { todayKey } from '@/lib/date';
import { handleApiError, requireSession } from '@/server/http';
import {
  moveSpecificUnfinishedToTomorrow,
  runRolloverForOrganization,
} from '@/server/service';

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const body = (await req.json().catch(() => ({}))) as {
      mode?: 'auto' | 'tomorrow';
      fromDate?: string;
    };
    if (body.mode === 'tomorrow') {
      const result = await moveSpecificUnfinishedToTomorrow(
        session,
        body.fromDate || todayKey(),
      );
      return NextResponse.json(result);
    }
    const result = await runRolloverForOrganization(session.organizationId);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

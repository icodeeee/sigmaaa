import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { handleApiError, requireSession } from '@/server/http';
import {
  markNotificationsReadForSession,
  savePushSubscription,
} from '@/server/service';

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const body = (await req.json()) as {
      type?: 'read' | 'push-subscribe';
      notificationIds?: string[];
      platform?: 'web' | 'ios' | 'android';
      endpoint?: string;
      keys?: Record<string, string>;
    };

    if (body.type === 'push-subscribe') {
      await savePushSubscription(session, {
        platform: body.platform,
        endpoint: body.endpoint || '',
        keys: body.keys,
      });
      return NextResponse.json({ ok: true });
    }

    await markNotificationsReadForSession(session, body.notificationIds);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

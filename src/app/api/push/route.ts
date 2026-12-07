import { NextResponse, type NextRequest } from 'next/server';
import { handleApiError, requireSession } from '@/server/http';
import { pushConfiguration, sendPushTest } from '@/server/push';
import { removePushDevice } from '@/server/pushStore';
import { savePushSubscription } from '@/server/service';

export const runtime = 'nodejs';

export async function GET() {
  const config = pushConfiguration();
  return NextResponse.json({ enabled: Boolean(config), publicKey: config?.publicKey || null }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const body = await req.json();
    if (body.action === 'subscribe') {
      if (!pushConfiguration()) return NextResponse.json({ error: 'Background notifications are not configured on this server.' }, { status: 503 });
      await savePushSubscription(session, { endpoint: body.endpoint, keys: body.keys, platform: body.platform });
      return NextResponse.json({ ok: true, userId: session.userId });
    }
    if (body.action === 'unsubscribe') {
      if (typeof body.endpoint !== 'string') return NextResponse.json({ error: 'Endpoint required.' }, { status: 400 });
      await removePushDevice(body.endpoint, session.userId);
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'test') {
      const result = await sendPushTest(session.organizationId, session.userId);
      return NextResponse.json(result, { status: result.enabled ? 200 : 503 });
    }
    return NextResponse.json({ error: 'Unknown push action.' }, { status: 400 });
  } catch (error) { return handleApiError(error); }
}

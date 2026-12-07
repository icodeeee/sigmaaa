import { NextResponse, type NextRequest } from 'next/server';
import { handleApiError, requireSession } from '@/server/http';
import { anyPushConfigured, fcmConfiguration, pushConfiguration, sendPushTest } from '@/server/push';
import { removePushDevice } from '@/server/pushStore';
import { savePushSubscription } from '@/server/service';

export const runtime = 'nodejs';

export async function GET() {
  const config = pushConfiguration();
  const fcmEnabled = Boolean(fcmConfiguration());
  return NextResponse.json(
    { enabled: Boolean(config), publicKey: config?.publicKey || null, fcmEnabled },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const body = await req.json();
    if (body.action === 'subscribe') {
      if (typeof body.deviceToken === 'string') {
        if (!fcmConfiguration()) {
          return NextResponse.json({ error: 'Native Android notifications are not configured on this server.' }, { status: 503 });
        }
        await savePushSubscription(session, { platform: 'android', deviceToken: body.deviceToken });
        return NextResponse.json({ ok: true, userId: session.userId, transport: 'fcm' });
      }
      if (!pushConfiguration()) return NextResponse.json({ error: 'Background notifications are not configured on this server.' }, { status: 503 });
      await savePushSubscription(session, { endpoint: body.endpoint, keys: body.keys, platform: body.platform });
      return NextResponse.json({ ok: true, userId: session.userId, transport: 'webpush' });
    }
    if (body.action === 'unsubscribe') {
      const target = typeof body.endpoint === 'string'
        ? body.endpoint
        : typeof body.deviceToken === 'string'
          ? `fcm:${body.deviceToken.trim()}`
          : '';
      if (!target) return NextResponse.json({ error: 'Endpoint or device token required.' }, { status: 400 });
      await removePushDevice(target, session.userId);
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'test') {
      if (!anyPushConfigured()) return NextResponse.json({ enabled: false, sent: 0 }, { status: 503 });
      const result = await sendPushTest(session.organizationId, session.userId);
      return NextResponse.json(result, { status: result.enabled ? 200 : 503 });
    }
    return NextResponse.json({ error: 'Unknown push action.' }, { status: 400 });
  } catch (error) { return handleApiError(error); }
}

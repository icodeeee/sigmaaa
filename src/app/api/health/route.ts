import { anyPushConfigured, fcmConfiguration } from '@/server/push';
import { NextResponse } from 'next/server';
import { isSupabaseConfigured, supabaseRest } from '@/server/supabaseStore';

export async function GET() {
  const hostedProduction = Boolean(process.env.VERCEL) && process.env.NODE_ENV === 'production';
  const supabaseConfigured = isSupabaseConfigured();
  let databaseConnected = false;
  if (supabaseConfigured) {
    try {
      await supabaseRest('users?select=id&limit=0');
      databaseConnected = true;
    } catch { /* Health reports readiness without leaking upstream errors. */ }
  }
  const ready = (!hostedProduction || (process.env.SIGMA_AUTH_SECRET || '').length >= 16)
    && (supabaseConfigured ? databaseConnected : !hostedProduction);
  return NextResponse.json({
    ok: ready,
    supabaseConfigured,
    databaseConnected,
    backgroundPush: databaseConnected && anyPushConfigured(),
    nativePush: databaseConnected && Boolean(fcmConfiguration()),
    app: 'SIGMA',
    version: '2.1.0',
    mode: supabaseConfigured ? 'supabase' : (hostedProduction ? 'local-ephemeral' : 'local'),
    timestamp: new Date().toISOString(),
  }, { status: ready ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}

import { pushConfiguration } from '@/server/push';
import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/server/supabaseStore';

export async function GET() {
  const hostedProduction = Boolean(process.env.VERCEL) && process.env.NODE_ENV === 'production';
  const ready = !hostedProduction || Boolean(process.env.SIGMA_AUTH_SECRET);
  const supabaseConfigured = isSupabaseConfigured();
  return NextResponse.json({
    ok: ready,
    supabaseConfigured,
    backgroundPush: Boolean(pushConfiguration()),
    app: 'SIGMA',
    version: '2.1.0',
    mode: supabaseConfigured ? 'supabase' : (hostedProduction ? 'local-ephemeral' : 'local'),
    timestamp: new Date().toISOString(),
  }, { status: ready ? 200 : 503 });
}

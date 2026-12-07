import { NextResponse, type NextRequest } from 'next/server';
import { requireCron } from '@/server/cronAuth';
import { handleApiError } from '@/server/http';
import { dispatchPush, anyPushConfigured } from '@/server/push';
import { pushOrganizations } from '@/server/pushStore';
import { runRolloverForOrganization } from '@/server/service';
import { isSupabaseConfigured, supabaseRest } from '@/server/supabaseStore';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    requireCron(req);
    if (!anyPushConfigured()) return NextResponse.json({ error: 'Push keys are not configured.' }, { status: 503 });
    for (const orgId of await pushOrganizations()) await runRolloverForOrganization(orgId);
    const result = await dispatchPush();
    if (isSupabaseConfigured()) await supabaseRest('push_deliveries?updated_at=lt.' + encodeURIComponent(new Date(Date.now() - 7 * 86400000).toISOString()), { method: 'DELETE' });
    return NextResponse.json(result);
  } catch (error) { return handleApiError(error); }
}

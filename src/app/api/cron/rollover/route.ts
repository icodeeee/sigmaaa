import { requireCron } from '@/server/cronAuth';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { handleApiError } from '@/server/http';
import { readLocalDb } from '@/server/localStore';
import { runRolloverForOrganization } from '@/server/service';
import { isSupabaseConfigured, supabaseRest } from '@/server/supabaseStore';

async function executeCron(req: NextRequest) {
  requireCron(req);

  let totalMoved = 0;
  if (isSupabaseConfigured()) {
    const orgs = await supabaseRest<{ id: string }[]>('organizations?select=id');
    for (const org of orgs) {
      const res = await runRolloverForOrganization(org.id);
      totalMoved += res.movedCount;
    }
  } else {
    const db = await readLocalDb();
    for (const org of db.organizations) {
      const res = await runRolloverForOrganization(org.id);
      totalMoved += res.movedCount;
    }
  }

  return NextResponse.json({ ok: true, movedCount: totalMoved });
}

export async function GET(req: NextRequest) {
  try {
    return await executeCron(req);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    return await executeCron(req);
  } catch (error) {
    return handleApiError(error);
  }
}

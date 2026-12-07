import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import type { UserPermissions, UserRole } from '@/lib/types';
import { handleApiError, requireSession } from '@/server/http';
import { adminCreateTeam, adminUpsertOrgMember } from '@/server/service';

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const body = (await req.json()) as
      | {
          kind: 'team';
          teamId?: string;
          name: string;
          department?: string;
          managerId?: string | null;
        }
      | {
          kind: 'member';
          userId?: string;
          name: string;
          email: string;
          password?: string;
          role: UserRole;
          jobTitle: string;
          department: string;
          teamId: string | null;
          managerId: string | null;
          permissions?: Partial<UserPermissions>;
        };

    if (body.kind === 'team') {
      const team = await adminCreateTeam(session, {
        teamId: body.teamId,
        name: body.name,
        department: body.department || 'General',
        managerId: body.managerId ?? null,
      });
      return NextResponse.json({ team }, { status: 201 });
    }

    if (body.kind !== 'member') return NextResponse.json({ error: 'Unknown organization action.' }, { status: 400 });
    const user = await adminUpsertOrgMember(session, { ...body, teamId: body.teamId ?? null, managerId: body.managerId ?? null });
    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

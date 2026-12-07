import type { NextRequest } from 'next/server';
import { authResponse, handleApiError } from '@/server/http';
import { registerAccount } from '@/server/service';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      name?: string;
      email?: string;
      password?: string;
      organizationName?: string;
      inviteCode?: string;
      jobTitle?: string;
      department?: string;
    };
    const result = await registerAccount({
      name: body.name || '',
      email: body.email || '',
      password: body.password || '',
      organizationName: body.organizationName,
      inviteCode: body.inviteCode,
      jobTitle: body.jobTitle,
      department: body.department,
    });
    return authResponse(result);
  } catch (error) {
    return handleApiError(error);
  }
}

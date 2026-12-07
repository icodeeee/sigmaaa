import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { authResponse, handleApiError } from '@/server/http';
import { listDemoDirectory, switchDemoPersona } from '@/server/service';

export async function GET() {
  try {
    const directory = await listDemoDirectory();
    return NextResponse.json(directory);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { userId?: string };
    const result = await switchDemoPersona(body.userId || '');
    return authResponse(result);
  } catch (error) {
    return handleApiError(error);
  }
}

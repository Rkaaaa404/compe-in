import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/auth';
import { listMyWorkspaces, createTeamWorkspace } from '@/lib/services/workspaces';
import { createTeamWorkspaceSchema } from '@/lib/validators/workspaces';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

export async function GET() {
  try {
    await requireUser();
    const { workspaces } = await listMyWorkspaces();

    return NextResponse.json(
      { success: true, workspaces },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status });
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireUser();

    const body = await request.json();
    const parsed = createTeamWorkspaceSchema.safeParse(body);
    if (!parsed.success) {
      throw new ServiceError(400, 'Nama workspace tidak valid', parsed.error.format());
    }

    const workspace = await createTeamWorkspace(parsed.data.name);

    return NextResponse.json(
      { success: true, workspace },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status });
  }
}

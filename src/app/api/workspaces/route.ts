import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/auth';
import { getProjectOverview, createTeamWorkspace } from '@/lib/services/project-management';
import { createTeamWorkspaceSchema } from '@/lib/validators/project-management';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

export async function GET() {
  try {
    await requireUser();
    const overview = await getProjectOverview();

    return NextResponse.json(
      { success: true, workspaces: overview.workspaces },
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

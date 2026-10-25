import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/auth';
import { getProjectOverview } from '@/lib/services/project-management';
import { projectFiltersSchema } from '@/lib/validators/project-management';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

export async function GET(request: NextRequest) {
  try {
    await requireUser();

    const searchParams = request.nextUrl.searchParams;
    const rawParams: Record<string, string> = {};
    if (searchParams.has('workspace_id')) rawParams.workspace_id = searchParams.get('workspace_id')!;
    if (searchParams.has('project_id')) rawParams.project_id = searchParams.get('project_id')!;
    if (searchParams.has('assignee')) rawParams.assignee = searchParams.get('assignee')!;
    if (searchParams.has('status')) rawParams.status = searchParams.get('status')!;

    const parsed = projectFiltersSchema.safeParse(rawParams);
    if (!parsed.success) {
      throw new ServiceError(400, 'Parameter filter tidak valid', parsed.error.format());
    }

    const overview = await getProjectOverview(parsed.data);

    return NextResponse.json(
      { success: true, overview },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status });
  }
}

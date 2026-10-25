import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/auth';
import { movePersonalProject } from '@/lib/services/project-management';
import { moveProjectRequestSchema } from '@/lib/validators/project-management';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    await requireUser();
    const { id } = await context.params;

    const body = await request.json();
    const parsed = moveProjectRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new ServiceError(400, 'Data pemindahan proyek tidak valid', parsed.error.format());
    }

    const { target_workspace_id, source_revision, target_revision, preview } = parsed.data;

    const result = await movePersonalProject(
      id,
      target_workspace_id,
      source_revision,
      target_revision,
      preview
    );

    return NextResponse.json(
      { success: true, result },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status });
  }
}

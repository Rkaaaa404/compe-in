import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/auth';
import {
  previewWorkspaceChange,
  applyWorkspaceChange,
} from '@/lib/services/project-management';
import { workspaceChangeRequestSchema } from '@/lib/validators/project-management';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    await requireUser();
    const { id } = await context.params;

    const body = await request.json();
    const parsed = workspaceChangeRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new ServiceError(400, 'Data perubahan workspace tidak valid', parsed.error.format());
    }

    const { expected_revision, command, preview } = parsed.data;

    const result = preview
      ? await previewWorkspaceChange(id, expected_revision, command)
      : await applyWorkspaceChange(id, expected_revision, command);

    return NextResponse.json(
      { success: true, result },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status });
  }
}

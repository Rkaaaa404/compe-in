import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/auth';
import { revokeWorkspaceInvitation } from '@/lib/services/project-management';
import { handleRouteError } from '@/lib/services/errors';

interface RouteContext {
  params: Promise<{ id: string; invitationId: string }>;
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    await requireUser();
    const { id, invitationId } = await context.params;

    await revokeWorkspaceInvitation(id, invitationId);

    return NextResponse.json(
      { success: true },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status });
  }
}

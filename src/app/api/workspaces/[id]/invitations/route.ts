import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/auth';
import {
  listWorkspaceInvitations,
  createWorkspaceInvitation,
} from '@/lib/services/project-management';
import { createInvitationSchema } from '@/lib/validators/project-management';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    await requireUser();
    const { id } = await context.params;

    const invitations = await listWorkspaceInvitations(id);

    return NextResponse.json(
      { success: true, invitations },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    await requireUser();
    const { id } = await context.params;

    const body = await request.json();
    const parsed = createInvitationSchema.safeParse(body);
    if (!parsed.success) {
      throw new ServiceError(400, 'Peran undangan tidak valid', parsed.error.format());
    }

    const invitation = await createWorkspaceInvitation(id, parsed.data.role);

    return NextResponse.json(
      { success: true, invitation },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status });
  }
}

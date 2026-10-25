import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/supabase/auth';
import { acceptWorkspaceInvitation } from '@/lib/services/project-management';
import { inspectOrAcceptInvitationSchema } from '@/lib/validators/project-management';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

export async function POST(request: NextRequest) {
  try {
    await requireUser();

    const body = await request.json();
    const parsed = inspectOrAcceptInvitationSchema.safeParse(body);
    if (!parsed.success) {
      throw new ServiceError(400, 'Token undangan tidak valid', parsed.error.format());
    }

    const result = await acceptWorkspaceInvitation(parsed.data.token);

    return NextResponse.json(
      { success: true, result },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status });
  }
}

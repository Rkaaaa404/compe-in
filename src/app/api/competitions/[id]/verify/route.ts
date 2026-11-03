import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyCompetition } from '@/lib/services/competitions';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      throw new ServiceError(401, 'Unauthorized');
    }

    const verifiedAt = await verifyCompetition(id, user.id);
    return NextResponse.json({ success: true, verifiedAt }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status, headers: { 'Cache-Control': 'private, no-store' } });
  }
}

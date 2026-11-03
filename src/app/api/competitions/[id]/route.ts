import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { requireUser } from '@/lib/supabase/auth';
import {
  getCompetitionById,
  getCompetitionBySlug,
  updateCompetition,
  deleteCompetition,
} from '@/lib/services/competitions';
import { competitionWithStagesSchema } from '@/lib/validators/competition';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    await requireUser();
    const { id } = await context.params;

    // Check if UUID or slug
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
    const competition = isUuid
      ? await getCompetitionById(id)
      : await getCompetitionBySlug(id);

    if (!competition) {
      throw new ServiceError(404, 'Kompetisi tidak ditemukan');
    }

    return NextResponse.json(
      { success: true, data: competition },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status, headers: { 'Cache-Control': 'private, no-store' } });
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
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

    const body = await request.json();
    const parseResult = competitionWithStagesSchema.safeParse(body);

    if (!parseResult.success) {
      throw new ServiceError(400, parseResult.error.issues[0]?.message || 'Data formulir tidak valid', parseResult.error.format());
    }

    const updated = await updateCompetition(id, parseResult.data, user.id);

    return NextResponse.json(
      { success: true, data: updated },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status, headers: { 'Cache-Control': 'private, no-store' } });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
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

    await deleteCompetition(id, user.id);

    return NextResponse.json({
      success: true,
      message: 'Kompetisi berhasil dihapus',
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status, headers: { 'Cache-Control': 'private, no-store' } });
  }
}

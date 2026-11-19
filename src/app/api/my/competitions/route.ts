import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  getUserCompetitions,
  joinCompetition,
  unjoinCompetition,
} from '@/lib/services/user-competitions';
import {
  joinCompetitionSchema,
  unjoinCompetitionSchema,
} from '@/lib/validators/competition';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      throw new ServiceError(401, 'Unauthorized');
    }

    const competitions = await getUserCompetitions(user.id);
    return NextResponse.json({ success: true, competitions }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status, headers: { 'Cache-Control': 'private, no-store' } });
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      throw new ServiceError(401, 'Unauthorized. Silakan masuk untuk mengikuti kompetisi.');
    }

    const body = await request.json();
    const parseResult = joinCompetitionSchema.safeParse(body);

    if (!parseResult.success) {
      throw new ServiceError(400, 'Data keikutsertaan tidak valid', parseResult.error.format());
    }

    const { competitionId, registeredStageId, currentStageId, feePaidIdr, notes, progressStatus } = parseResult.data;

    const joined = await joinCompetition({
      userId: user.id,
      competitionId,
      registeredStageId,
      ...('currentStageId' in parseResult.data ? { currentStageId } : {}),
      feePaidIdr,
      notes,
      ...(progressStatus ? { progressStatus } : {}),
    });

    return NextResponse.json({ success: true, joined }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status, headers: { 'Cache-Control': 'private, no-store' } });
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      throw new ServiceError(401, 'Unauthorized');
    }

    const body = await request.json();
    const parseResult = unjoinCompetitionSchema.safeParse(body);

    if (!parseResult.success) {
      throw new ServiceError(400, 'ID Kompetisi tidak valid');
    }

    await unjoinCompetition(user.id, parseResult.data.competitionId);
    return NextResponse.json({
      success: true,
      message: 'Berhasil berhenti mengikuti kompetisi',
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status, headers: { 'Cache-Control': 'private, no-store' } });
  }
}

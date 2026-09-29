import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { searchCompetitions, createCompetition } from '@/lib/services/competitions';
import { competitionWithStagesSchema } from '@/lib/validators/competition';
import type { CompetitionCategory, CompetitionLevel, CompetitionStatus } from '@/types';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const query = searchParams.get('q') || undefined;
    const category = (searchParams.get('category') as CompetitionCategory) || undefined;
    const level = (searchParams.get('level') as CompetitionLevel) || undefined;
    const status = (searchParams.get('status') as CompetitionStatus) || undefined;
    const isFreeParam = searchParams.get('is_free');
    const isFree = isFreeParam !== null ? isFreeParam === 'true' : undefined;
    const limit = searchParams.get('limit') ? parseInt(searchParams.get('limit')!, 10) : 50;
    const offset = searchParams.get('offset') ? parseInt(searchParams.get('offset')!, 10) : 0;

    const competitions = await searchCompetitions({
      query,
      category,
      level,
      status,
      isFree,
      limit,
      offset,
    });

    return NextResponse.json({ success: true, data: competitions });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Gagal memuat kompetisi' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'Anda harus masuk untuk menambahkan kompetisi' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const parseResult = competitionWithStagesSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Data formulir tidak valid',
          details: parseResult.error.format(),
        },
        { status: 400 }
      );
    }

    const created = await createCompetition(parseResult.data, user.id);

    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Gagal membuat kompetisi' },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { requireUser, getCatalogAccess } from '@/lib/supabase/auth';
import { searchCompetitions, createCompetition } from '@/lib/services/competitions';
import { competitionWithStagesSchema } from '@/lib/validators/competition';
import type { CompetitionCategory, CompetitionLevel, CompetitionStatus } from '@/types';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

export async function GET(request: NextRequest) {
  try {
    await requireUser();
    const { searchParams } = new URL(request.url);

    const rawQ = searchParams.get('q');
    if (rawQ && rawQ.length > 200) {
      throw new ServiceError(400, 'Kata kunci pencarian maksimal 200 karakter');
    }
    const query = rawQ?.trim() || undefined;

    const rawCat = searchParams.get('category');
    const validCategories: CompetitionCategory[] = [
      'hackathon',
      'ctf',
      'business_case',
      'ui_ux',
      'data_science',
      'bootcamp',
      'other',
    ];
    if (rawCat && !validCategories.includes(rawCat as CompetitionCategory)) {
      throw new ServiceError(400, 'Kategori kompetisi tidak valid');
    }
    const category = (rawCat as CompetitionCategory) || undefined;

    const rawLevel = searchParams.get('level');
    const validLevels: CompetitionLevel[] = ['national', 'international'];
    if (rawLevel && !validLevels.includes(rawLevel as CompetitionLevel)) {
      throw new ServiceError(400, 'Tingkat kompetisi tidak valid');
    }
    const level = (rawLevel as CompetitionLevel) || undefined;

    const rawStatus = searchParams.get('status');
    const validStatuses: CompetitionStatus[] = [
      'upcoming',
      'open',
      'closing_soon',
      'ongoing',
      'ended',
      'unscheduled',
    ];
    if (rawStatus && !validStatuses.includes(rawStatus as CompetitionStatus)) {
      throw new ServiceError(400, 'Status kompetisi tidak valid');
    }
    const status = (rawStatus as CompetitionStatus) || undefined;

    const isFreeParam = searchParams.get('is_free');
    let isFree: boolean | undefined;
    if (isFreeParam !== null) {
      if (isFreeParam !== 'true' && isFreeParam !== 'false') {
        throw new ServiceError(400, 'Parameter is_free hanya boleh "true" atau "false"');
      }
      isFree = isFreeParam === 'true';
    }

    const rawLimit = searchParams.get('limit');
    let limit = 50;
    if (rawLimit !== null) {
      const parsedLimit = parseInt(rawLimit, 10);
      if (isNaN(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
        throw new ServiceError(400, 'Limit harus berupa bilangan bulat antara 1 dan 100');
      }
      limit = parsedLimit;
    }

    const rawOffset = searchParams.get('offset');
    let offset = 0;
    if (rawOffset !== null) {
      const parsedOffset = parseInt(rawOffset, 10);
      if (isNaN(parsedOffset) || parsedOffset < 0) {
        throw new ServiceError(400, 'Offset harus berupa bilangan bulat non-negatif');
      }
      offset = parsedOffset;
    }

    const competitions = await searchCompetitions({
      query,
      category,
      level,
      status,
      isFree,
      limit,
      offset,
    });

    return NextResponse.json(
      { success: true, data: competitions },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status, headers: { 'Cache-Control': 'private, no-store' } });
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
      throw new ServiceError(401, 'Anda harus masuk untuk menambahkan kompetisi');
    }

    const { canCreateCompetition } = await getCatalogAccess(supabase);
    if (!canCreateCompetition) {
      throw new ServiceError(403, 'Akun ini hanya dapat mengakses kompetisi yang ditetapkan');
    }

    const body = await request.json();
    const parseResult = competitionWithStagesSchema.safeParse(body);

    if (!parseResult.success) {
      throw new ServiceError(400, parseResult.error.issues[0]?.message || 'Data formulir tidak valid', parseResult.error.format());
    }

    const created = await createCompetition(parseResult.data, user.id);

    return NextResponse.json({ success: true, data: created }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status, headers: { 'Cache-Control': 'private, no-store' } });
  }
}

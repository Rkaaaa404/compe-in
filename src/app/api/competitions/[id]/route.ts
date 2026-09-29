import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  getCompetitionById,
  getCompetitionBySlug,
  updateCompetition,
  deleteCompetition,
} from '@/lib/services/competitions';
import { competitionWithStagesSchema } from '@/lib/validators/competition';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;

    // Check if UUID or slug
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
    const competition = isUuid
      ? await getCompetitionById(id)
      : await getCompetitionBySlug(id);

    if (!competition) {
      return NextResponse.json(
        { success: false, error: 'Kompetisi tidak ditemukan' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: competition });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Gagal mengambil detail kompetisi' },
      { status: 500 }
    );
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
      return NextResponse.json(
        { success: false, error: 'Anda harus masuk untuk mengubah kompetisi' },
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

    const updated = await updateCompetition(id, parseResult.data, user.id);

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Gagal memperbarui kompetisi' },
      { status: 500 }
    );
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
      return NextResponse.json(
        { success: false, error: 'Anda harus masuk untuk menghapus kompetisi' },
        { status: 401 }
      );
    }

    await deleteCompetition(id, user.id);

    return NextResponse.json({ success: true, message: 'Kompetisi berhasil dihapus' });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Gagal menghapus kompetisi' },
      { status: 500 }
    );
  }
}

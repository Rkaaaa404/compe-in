import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  getUserCompetitions,
  joinCompetition,
  unjoinCompetition,
} from '@/lib/services/user-competitions';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized. Silakan masuk terlebih dahulu.' },
        { status: 401 }
      );
    }

    const competitions = await getUserCompetitions(user.id);
    return NextResponse.json({ success: true, competitions });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Gagal memuat kompetisi diikuti' },
      { status: 500 }
    );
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
      return NextResponse.json(
        { success: false, error: 'Unauthorized. Silakan masuk untuk mengikuti kompetisi.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { competitionId, registeredStageId, feePaidIdr, notes } = body;

    if (!competitionId) {
      return NextResponse.json(
        { success: false, error: 'ID Kompetisi diperlukan' },
        { status: 400 }
      );
    }

    const joined = await joinCompetition({
      userId: user.id,
      competitionId,
      registeredStageId: registeredStageId || undefined,
      feePaidIdr: feePaidIdr !== undefined ? Number(feePaidIdr) : undefined,
      notes: notes || undefined,
    });

    return NextResponse.json({ success: true, joined });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Gagal mengikuti kompetisi' },
      { status: 500 }
    );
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
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { competitionId } = body;

    if (!competitionId) {
      return NextResponse.json(
        { success: false, error: 'ID Kompetisi diperlukan' },
        { status: 400 }
      );
    }

    await unjoinCompetition(user.id, competitionId);
    return NextResponse.json({ success: true, message: 'Berhasil berhenti mengikuti kompetisi' });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Gagal menghapus kompetisi' },
      { status: 500 }
    );
  }
}

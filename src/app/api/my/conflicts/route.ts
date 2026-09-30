import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkTimeConflicts } from '@/lib/services/conflicts';

export async function GET(request: Request) {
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

    const { searchParams } = new URL(request.url);
    const newCompetitionId = searchParams.get('newCompetitionId') || undefined;

    const result = await checkTimeConflicts(user.id, newCompetitionId);

    return NextResponse.json({
      success: true,
      has_conflicts: result.has_conflicts,
      conflicts: result.conflicts,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Gagal memeriksa bentrok waktu' },
      { status: 500 }
    );
  }
}

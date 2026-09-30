import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyCompetition } from '@/lib/services/competitions';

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
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const verifiedAt = await verifyCompetition(id, user.id);
    return NextResponse.json({ success: true, verifiedAt });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Gagal memverifikasi kompetisi' },
      { status: 500 }
    );
  }
}

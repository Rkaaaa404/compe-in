import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkTimeConflicts } from '@/lib/services/conflicts';
import { conflictCheckSchema } from '@/lib/validators/competition';
import { ServiceError, handleRouteError } from '@/lib/services/errors';

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      throw new ServiceError(401, 'Unauthorized');
    }

    const { searchParams } = new URL(request.url);
    const newCompetitionIdParam = searchParams.get('newCompetitionId');

    let newCompetitionId: string | undefined;
    if (newCompetitionIdParam) {
      const parsed = conflictCheckSchema.safeParse({
        newCompetitionId: newCompetitionIdParam,
      });
      if (!parsed.success) {
        throw new ServiceError(400, 'ID kompetisi baru tidak valid');
      }
      newCompetitionId = parsed.data.newCompetitionId;
    }

    const result = await checkTimeConflicts(user.id, newCompetitionId);

    return NextResponse.json({
      success: true,
      has_conflicts: result.has_conflicts,
      conflicts: result.conflicts,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, { status: errorResponse.status, headers: { 'Cache-Control': 'private, no-store' } });
  }
}

import { NextResponse } from 'next/server';
import { formatInTimeZone } from 'date-fns-tz';
import { requireUser } from '@/lib/supabase/auth';
import { getUserCompetitions } from '@/lib/services/user-competitions';
import { computeTimeConflicts } from '@/lib/services/conflicts';
import { handleRouteError } from '@/lib/services/errors';
import { APP_TIME_ZONE } from '@/lib/utils/dates';
import { buildScheduleMarkdown } from '@/lib/utils/schedule-export';

/** Downloads the signed-in user's followed competitions as a Markdown schedule. */
export async function GET() {
  try {
    const { user } = await requireUser();
    const competitions = await getUserCompetitions(user.id);
    const now = new Date();
    const { conflicts } = computeTimeConflicts(competitions, null, now);
    const body = buildScheduleMarkdown(competitions, conflicts, now);
    const date = formatInTimeZone(now, APP_TIME_ZONE, 'yyyy-MM-dd');

    return new NextResponse(body, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="compein-jadwal-${date}.md"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err: unknown) {
    const errorResponse = handleRouteError(err);
    return NextResponse.json(errorResponse.body, {
      status: errorResponse.status,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }
}

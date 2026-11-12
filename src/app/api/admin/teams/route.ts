import { adminCreateTeam, adminListTeams } from '@/lib/services/admin-users';
import { adminCreateTeamSchema } from '@/lib/validators/admin-users';
import { jsonError, jsonOk, parseBody } from '@/lib/utils/route-helpers';

export async function GET(request: Request) {
  try {
    const q = (new URL(request.url).searchParams.get('q') ?? '').trim().slice(0, 120);
    const teams = await adminListTeams(q);
    return jsonOk({ teams });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { name, ownerId } = await parseBody(request, adminCreateTeamSchema, 'Data tim tidak valid');
    const team = await adminCreateTeam(name, ownerId);
    return jsonOk({ team });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

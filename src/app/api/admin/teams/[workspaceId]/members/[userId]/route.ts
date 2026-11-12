import { adminRemoveTeamMember, adminSetTeamMember } from '@/lib/services/admin-users';
import { adminSetTeamMemberSchema } from '@/lib/validators/admin-users';
import { assertUuid, jsonError, jsonOk, parseBody } from '@/lib/utils/route-helpers';

type Context = { params: Promise<{ workspaceId: string; userId: string }> };

async function ids(context: Context) {
  const { workspaceId, userId } = await context.params;
  return { workspaceId: assertUuid(workspaceId, 'Tim'), userId: assertUuid(userId, 'Pengguna') };
}

export async function PUT(request: Request, context: Context) {
  try {
    const { workspaceId, userId } = await ids(context);
    const { role } = await parseBody(request, adminSetTeamMemberSchema, 'Peran anggota tidak valid');
    const result = await adminSetTeamMember(workspaceId, userId, role);
    return jsonOk({ role: result.role });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const { workspaceId, userId } = await ids(context);
    await adminRemoveTeamMember(workspaceId, userId);
    return jsonOk();
  } catch (err: unknown) {
    return jsonError(err);
  }
}

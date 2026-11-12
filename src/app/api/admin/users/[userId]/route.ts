import { adminSetUserRole } from '@/lib/services/admin-users';
import { adminSetUserRoleSchema } from '@/lib/validators/admin-users';
import { assertUuid, jsonError, jsonOk, parseBody } from '@/lib/utils/route-helpers';

export async function PATCH(request: Request, context: { params: Promise<{ userId: string }> }) {
  try {
    const userId = assertUuid((await context.params).userId, 'Pengguna');
    const { role } = await parseBody(request, adminSetUserRoleSchema, 'Peran pengguna tidak valid');
    const result = await adminSetUserRole(userId, role);
    return jsonOk({ role: result.role });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

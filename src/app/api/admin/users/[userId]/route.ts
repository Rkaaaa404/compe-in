import { adminDeleteUser, adminSetUserBan, adminSetUserRole } from '@/lib/services/admin-users';
import { adminUpdateUserSchema } from '@/lib/validators/admin-users';
import { assertUuid, jsonError, jsonOk, parseBody } from '@/lib/utils/route-helpers';

export async function PATCH(request: Request, context: { params: Promise<{ userId: string }> }) {
  try {
    const userId = assertUuid((await context.params).userId, 'Pengguna');
    const body = await parseBody(request, adminUpdateUserSchema, 'Permintaan pembaruan pengguna tidak valid');
    if ('role' in body) {
      const result = await adminSetUserRole(userId, body.role);
      return jsonOk({ role: result.role });
    }
    const result = await adminSetUserBan(userId, body.banned, body.reason);
    return jsonOk({
      banned: result.banned,
      banned_at: result.banned_at,
      ban_reason: result.ban_reason,
    });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ userId: string }> }) {
  try {
    const userId = assertUuid((await context.params).userId, 'Pengguna');
    await adminDeleteUser(userId);
    return jsonOk({ deleted: true });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

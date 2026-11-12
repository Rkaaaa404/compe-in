import { adminListUsers } from '@/lib/services/admin-users';
import { ADMIN_USERS_PAGE_SIZE, adminSearchSchema } from '@/lib/validators/admin-users';
import { ServiceError } from '@/lib/services/errors';
import { jsonError, jsonOk } from '@/lib/utils/route-helpers';

export async function GET(request: Request) {
  try {
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const parsed = adminSearchSchema.safeParse(params);
    if (!parsed.success) throw new ServiceError(400, 'Parameter pencarian tidak valid');
    const { q, page } = parsed.data;
    const result = await adminListUsers(q, ADMIN_USERS_PAGE_SIZE, (page - 1) * ADMIN_USERS_PAGE_SIZE);
    return jsonOk({ ...result, page, pageSize: ADMIN_USERS_PAGE_SIZE });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

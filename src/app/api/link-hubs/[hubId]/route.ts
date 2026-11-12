import { deleteHub } from '@/lib/services/link-hubs';
import { assertUuid, jsonError, jsonOk } from '@/lib/utils/route-helpers';

interface RouteContext {
  params: Promise<{ hubId: string }>;
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    await deleteHub(assertUuid((await context.params).hubId, 'Link hub'));
    return jsonOk();
  } catch (err: unknown) {
    return jsonError(err);
  }
}

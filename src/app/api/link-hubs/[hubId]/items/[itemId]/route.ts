import { deleteHubItem, updateHubItem } from '@/lib/services/link-hubs';
import { linkHubItemPatchSchema } from '@/lib/validators/link-hubs';
import { assertUuid, jsonError, jsonOk, parseBody } from '@/lib/utils/route-helpers';

interface RouteContext {
  params: Promise<{ hubId: string; itemId: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { hubId, itemId } = await context.params;
    const patch = await parseBody(request, linkHubItemPatchSchema, 'Data link tidak valid');
    return jsonOk({ item: await updateHubItem(assertUuid(hubId, 'Link hub'), assertUuid(itemId, 'Link'), patch) });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { hubId, itemId } = await context.params;
    await deleteHubItem(assertUuid(hubId, 'Link hub'), assertUuid(itemId, 'Link'));
    return jsonOk();
  } catch (err: unknown) {
    return jsonError(err);
  }
}

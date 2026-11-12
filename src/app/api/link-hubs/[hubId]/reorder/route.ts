import { reorderHubItems } from '@/lib/services/link-hubs';
import { reorderLinkHubSchema } from '@/lib/validators/link-hubs';
import { assertUuid, jsonError, jsonOk, parseBody } from '@/lib/utils/route-helpers';

interface RouteContext {
  params: Promise<{ hubId: string }>;
}

export async function PUT(request: Request, context: RouteContext) {
  try {
    const hubId = assertUuid((await context.params).hubId, 'Link hub');
    const { orderedIds } = await parseBody(request, reorderLinkHubSchema, 'Urutan link tidak valid');
    await reorderHubItems(hubId, orderedIds);
    return jsonOk();
  } catch (err: unknown) {
    return jsonError(err);
  }
}

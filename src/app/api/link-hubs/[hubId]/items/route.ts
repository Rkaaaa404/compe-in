import { addHubItem } from '@/lib/services/link-hubs';
import { linkHubItemSchema } from '@/lib/validators/link-hubs';
import { assertUuid, jsonError, jsonOk, parseBody } from '@/lib/utils/route-helpers';

interface RouteContext {
  params: Promise<{ hubId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const hubId = assertUuid((await context.params).hubId, 'Link hub');
    const input = await parseBody(request, linkHubItemSchema, 'Data link tidak valid');
    return jsonOk({ item: await addHubItem(hubId, input) });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

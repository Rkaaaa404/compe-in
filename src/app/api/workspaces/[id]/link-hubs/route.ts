import { createHub, listHubsForWorkspace } from '@/lib/services/link-hubs';
import { createLinkHubSchema } from '@/lib/validators/link-hubs';
import { assertUuid, jsonError, jsonOk, parseBody } from '@/lib/utils/route-helpers';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const workspaceId = assertUuid((await context.params).id, 'Workspace');
    return jsonOk({ hubs: await listHubsForWorkspace(workspaceId) });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const workspaceId = assertUuid((await context.params).id, 'Workspace');
    const { competitionId } = await parseBody(request, createLinkHubSchema, 'Data link hub tidak valid');
    return jsonOk({ hub: await createHub(workspaceId, competitionId) });
  } catch (err: unknown) {
    return jsonError(err);
  }
}

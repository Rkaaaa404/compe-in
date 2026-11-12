import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { z } from 'zod/v4';
import { createTestUser, cleanupTestUser, getAdminClient, type TestUser } from './helpers';

const idSchema = z.object({ id: z.string().uuid() }).passthrough();
type DbResult = { data: unknown; error: { message: string; code?: string } | null };

function parsed<S extends z.ZodType>(result: DbResult, schema: S): z.output<S> {
  expect(result.error).toBeNull();
  return schema.parse(result.data);
}

function expectError(result: DbResult, pattern: RegExp) {
  expect(result.error).not.toBeNull();
  expect(result.error?.message).toMatch(pattern);
}

describe('Admin user and team management', () => {
  let admin: TestUser;
  let otherAdmin: TestUser;
  let alice: TestUser;
  let bob: TestUser;
  const fixtureClient = getAdminClient();
  const createdWorkspaceIds: string[] = [];
  const createdCompIds: string[] = [];

  beforeAll(async () => {
    admin = await createTestUser('admin-mgr');
    otherAdmin = await createTestUser('admin-other');
    alice = await createTestUser('admin-alice');
    bob = await createTestUser('admin-bob');
    for (const u of [admin, otherAdmin]) {
      expect((await fixtureClient.from('users').update({ role: 'admin' }).eq('id', u.id)).error).toBeNull();
    }
  });

  afterAll(async () => {
    for (const id of createdCompIds) await fixtureClient.from('competitions').delete().eq('id', id);
    for (const id of createdWorkspaceIds) await fixtureClient.from('workspaces').delete().eq('id', id);
    for (const u of [admin, otherAdmin, alice, bob]) if (u) await cleanupTestUser(u.id);
  });

  async function adminCreateTeam(name: string, ownerId: string) {
    const team = parsed(await admin.client.rpc('admin_create_team', { p_name: name, p_owner_id: ownerId }), idSchema);
    createdWorkspaceIds.push(team.id);
    return team;
  }

  it('refuses every admin RPC for non-admins', async () => {
    const team = await adminCreateTeam('Guarded team', alice.id);
    const calls: Array<[string, Record<string, unknown>]> = [
      ['admin_list_users', {}],
      ['admin_list_teams', {}],
      ['admin_set_user_role', { p_user_id: bob.id, p_role: 'admin' }],
      ['admin_create_team', { p_name: 'Nope', p_owner_id: bob.id }],
      ['admin_set_team_member', { p_workspace_id: team.id, p_user_id: bob.id, p_role: 'viewer' }],
      ['admin_remove_team_member', { p_workspace_id: team.id, p_user_id: alice.id }],
    ];
    for (const [fn, args] of calls) {
      expectError(await bob.client.rpc(fn, args), /FORBIDDEN/);
    }
  });

  it('lists users with their teams and filters by search', async () => {
    const team = await adminCreateTeam('Directory team', alice.id);
    const page = parsed(
      await admin.client.rpc('admin_list_users', { p_search: alice.email, p_limit: 10, p_offset: 0 }),
      z.object({
        total: z.number(),
        users: z.array(z.object({ id: z.string(), role: z.string(), teams: z.array(z.object({ workspace_id: z.string(), role: z.string() })) })),
      })
    );
    expect(page.total).toBe(1);
    expect(page.users[0].id).toBe(alice.id);
    expect(page.users[0].teams).toContainEqual(expect.objectContaining({ workspace_id: team.id, role: 'owner' }));
  });

  it('creates a team for another owner and manages its members', async () => {
    const team = await adminCreateTeam('Assigned team', alice.id);

    const teams = parsed(await admin.client.rpc('admin_list_teams', { p_search: 'Assigned team' }), z.array(idSchema));
    expect(teams.map((t) => t.id)).toContain(team.id);

    // Admin is not a member, alice is the owner.
    const { data: aliceView } = await alice.client.rpc('list_my_workspaces', { p_workspace_id: team.id });
    expect((aliceView as { workspaces: { role: string }[] }).workspaces[0].role).toBe('owner');
    expectError(await admin.client.rpc('list_my_workspaces', { p_workspace_id: team.id }), /WORKSPACE_NOT_FOUND/);

    // Add bob as viewer, then promote to editor.
    expect((await admin.client.rpc('admin_set_team_member', { p_workspace_id: team.id, p_user_id: bob.id, p_role: 'viewer' })).error).toBeNull();
    expect((await admin.client.rpc('admin_set_team_member', { p_workspace_id: team.id, p_user_id: bob.id, p_role: 'editor' })).error).toBeNull();
    const { data: member } = await fixtureClient.from('workspace_members').select('role').eq('workspace_id', team.id).eq('user_id', bob.id).single();
    expect(member?.role).toBe('editor');

    // The owner cannot be changed or removed.
    expectError(await admin.client.rpc('admin_set_team_member', { p_workspace_id: team.id, p_user_id: alice.id, p_role: 'viewer' }), /FORBIDDEN/);
    expectError(await admin.client.rpc('admin_remove_team_member', { p_workspace_id: team.id, p_user_id: alice.id }), /FORBIDDEN/);

    // Personal workspaces are not teams.
    const { data: personal } = await fixtureClient.from('workspaces').select('id').eq('owner_id', bob.id).eq('kind', 'personal').single();
    expectError(await admin.client.rpc('admin_set_team_member', { p_workspace_id: personal!.id, p_user_id: alice.id, p_role: 'viewer' }), /WORKSPACE_NOT_FOUND/);

    // Remove bob; removing again reports not found.
    expect((await admin.client.rpc('admin_remove_team_member', { p_workspace_id: team.id, p_user_id: bob.id })).error).toBeNull();
    expectError(await admin.client.rpc('admin_remove_team_member', { p_workspace_id: team.id, p_user_id: bob.id }), /WORKSPACE_NOT_FOUND/);
  });

  it('changes global roles but never lets an admin demote themselves', async () => {
    expectError(await admin.client.rpc('admin_set_user_role', { p_user_id: admin.id, p_role: 'user' }), /FORBIDDEN/);
    expectError(await admin.client.rpc('admin_set_user_role', { p_user_id: bob.id, p_role: 'owner' }), /INVALID_HIERARCHY/);

    expect((await admin.client.rpc('admin_set_user_role', { p_user_id: bob.id, p_role: 'admin' })).error).toBeNull();
    expect((await bob.client.rpc('is_admin')).data).toBe(true);
    expect((await admin.client.rpc('admin_set_user_role', { p_user_id: bob.id, p_role: 'user' })).error).toBeNull();
    expect((await bob.client.rpc('is_admin')).data).toBe(false);

    // The other admin can still be demoted by a different admin.
    expect((await admin.client.rpc('admin_set_user_role', { p_user_id: otherAdmin.id, p_role: 'user' })).error).toBeNull();
  });

  it('lets an admin target a team they do not belong to as a competition audience', async () => {
    const team = await adminCreateTeam('Audience team', alice.id);
    const result = parsed(
      await admin.client.rpc('create_competition_with_stages', {
        p_competition: {
          name: 'Admin audience fixture',
          slug: `admin-aud-${crypto.randomUUID()}`,
          category: 'hackathon',
          visibility: 'teams',
          audience_workspace_ids: [team.id],
        },
        p_stages: [],
      }),
      z.object({ competition: idSchema })
    );
    createdCompIds.push(result.competition.id);

    expect((await alice.client.rpc('can_view_competition', { p_competition_id: result.competition.id })).data).toBe(true);
    expect((await bob.client.rpc('can_view_competition', { p_competition_id: result.competition.id })).data).toBe(false);

    // After the admin assigns bob, bob can see it too.
    expect((await admin.client.rpc('admin_set_team_member', { p_workspace_id: team.id, p_user_id: bob.id, p_role: 'viewer' })).error).toBeNull();
    expect((await bob.client.rpc('can_view_competition', { p_competition_id: result.competition.id })).data).toBe(true);
  });
});

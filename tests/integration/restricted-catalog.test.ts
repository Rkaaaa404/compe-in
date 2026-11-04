import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { z } from 'zod/v4';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createTestUser,
  cleanupTestUser,
  getAdminClient,
  getAnonClient,
  type TestUser,
} from './helpers';

const idSchema = z.object({ id: z.string().uuid() });
const numericSchema = z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]);
const competitionSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  created_by: z.string().uuid(),
  visibility: z.enum(['public', 'teams']),
  prize_pool_idr: numericSchema.nullable(),
  prize_details: z.string().nullable(),
  team_size_min: z.number().nullable(),
  team_size_max: z.number().nullable(),
  last_verified_at: z.string().nullable(),
  image_path: z.string().nullable(),
}).passthrough();

const stageSchema = z.object({
  id: z.string().uuid(),
  competition_id: z.string().uuid(),
  name: z.string(),
  type: z.string(),
  start_date: z.string(),
  end_date: z.string(),
  is_attendance_required: z.boolean(),
  is_free: z.boolean(),
  price_idr: z.number().nullable(),
  price_note: z.string().nullable(),
  sort_order: z.number(),
}).passthrough();

const mutationSchema = z.object({
  competition: competitionSchema.extend({ audience_workspace_ids: z.array(z.string().uuid()) }),
  stages: z.array(stageSchema),
});

type DbResult = { data: unknown; error: { message: string; code?: string } | null };

function parsed<S extends z.ZodType>(result: DbResult, schema: S): z.output<S> {
  if (result.error) throw new Error(`Database error [${result.error.code || 'UNKNOWN'}]: ${result.error.message}`);
  const parse = schema.safeParse(result.data);
  if (!parse.success) throw new Error(`Schema mismatch: ${JSON.stringify(parse.error.format())}`);
  return parse.data;
}

function stageInput(patch: Record<string, unknown> = {}) {
  return {
    name: 'Pendaftaran',
    type: 'registration',
    is_attendance_required: false,
    start_date: new Date().toISOString(),
    end_date: new Date(Date.now() + 14 * 86400000).toISOString(),
    is_free: true,
    price_idr: 0,
    price_note: null,
    sort_order: 0,
    ...patch,
  };
}

async function createCompetition(
  creator: TestUser,
  name: string,
  visibility: 'public' | 'teams' = 'public',
  audienceWorkspaceIds: string[] = []
) {
  const slug = `comp-${Math.random().toString(36).substring(2, 8)}`;
  const res = await creator.client.rpc('create_competition_with_stages', {
    p_competition: {
      name,
      slug,
      category: 'hackathon',
      level: 'national',
      organizer: 'Test Org',
      visibility,
      audience_workspace_ids: audienceWorkspaceIds,
    },
    p_stages: [stageInput({ name: `${name} Stage 1` })],
  });
  return parsed(res, mutationSchema);
}

describe('Restricted Catalog Access Integration Scenarios', () => {
  const adminClient = getAdminClient();
  const anonClient = getAnonClient();
  const cleanupUserIds: string[] = [];

  let adminUser: TestUser;
  let normalUser: TestUser;

  beforeAll(async () => {
    adminUser = await createTestUser('cat-admin', 'admin');
    normalUser = await createTestUser('cat-normal', 'user');
    cleanupUserIds.push(adminUser.id, normalUser.id);
  });

  afterAll(async () => {
    for (const uid of cleanupUserIds) {
      try {
        await cleanupTestUser(uid);
      } catch (err) {
        console.warn('Cleanup error for user', uid, err);
      }
    }
  });

  it('Scenario 1: Pre-provisioning identity, grants, and initial session filtering', async () => {
    // Create 4 public competitions and 1 private team competition
    const comp1 = await createCompetition(adminUser, 'Public Hackathon 1');
    const comp2 = await createCompetition(adminUser, 'Public Hackathon 2');
    const comp3 = await createCompetition(adminUser, 'Public Hackathon 3');
    const comp4 = await createCompetition(adminUser, 'Public Hackathon 4 - Unallowed');

    // Create a team workspace for private competition
    const teamWsRes = await adminUser.client.rpc('create_team_workspace', {
      p_name: 'Admin Team Private',
    });
    const teamWsId = idSchema.parse(teamWsRes.data).id;
    const compPrivate = await createCompetition(adminUser, 'Private Team Hackathon', 'teams', [teamWsId]);

    const suffix = Math.random().toString(36).substring(2, 8);
    const preEmail = `restricted-${suffix}@example.com`;

    // 1. Pre-provision catalog_access_profiles row with user_id = null
    const { data: profileRow, error: pErr } = await adminClient
      .from('catalog_access_profiles')
      .insert({ email: preEmail })
      .select('id, email, user_id')
      .single();
    expect(pErr).toBeNull();
    expect(profileRow?.user_id).toBeNull();

    // 2. Insert exactly 3 grants (comp1, comp2, comp3)
    const { error: gErr } = await adminClient.from('catalog_access_grants').insert([
      { profile_id: profileRow!.id, competition_id: comp1.competition.id },
      { profile_id: profileRow!.id, competition_id: comp2.competition.id },
      { profile_id: profileRow!.id, competition_id: comp3.competition.id },
    ]);
    expect(gErr).toBeNull();

    // 3. User signs up with preEmail
    const restrictedUser = await createTestUser('restricted', 'user', preEmail);
    cleanupUserIds.push(restrictedUser.id);

    // Verify profile is now bound to restrictedUser.id
    const { data: boundProfile } = await adminClient
      .from('catalog_access_profiles')
      .select('id, email, user_id')
      .eq('id', profileRow!.id)
      .single();
    expect(boundProfile?.user_id).toBe(restrictedUser.id);

    // 4. Restricted user's very first session reads catalog
    const { data: userComps, error: readErr } = await restrictedUser.client
      .from('competitions')
      .select('id, name')
      .order('name');
    expect(readErr).toBeNull();

    const compIds = (userComps || []).map((c: { id: string }) => c.id);
    expect(compIds).toContain(comp1.competition.id);
    expect(compIds).toContain(comp2.competition.id);
    expect(compIds).toContain(comp3.competition.id);
    expect(compIds).not.toContain(comp4.competition.id);
    expect(compIds).not.toContain(compPrivate.competition.id);

    // 5. Unrestricted normal user sees all public competitions
    const { data: normalComps } = await normalUser.client
      .from('competitions')
      .select('id');
    const normalIds = (normalComps || []).map((c: { id: string }) => c.id);
    expect(normalIds).toContain(comp1.competition.id);
    expect(normalIds).toContain(comp2.competition.id);
    expect(normalIds).toContain(comp3.competition.id);
    expect(normalIds).toContain(comp4.competition.id);
  });

  it('Scenario 2: Zero grants, profile tamper resistance, delete/recreate persistence', async () => {
    const suffix = Math.random().toString(36).substring(2, 8);
    const zeroEmail = `zero-${suffix}@example.com`;

    // 1. Pre-provision with ZERO grants
    const { data: zeroProfile } = await adminClient
      .from('catalog_access_profiles')
      .insert({ email: zeroEmail })
      .select('id')
      .single();

    const zeroUser = await createTestUser('zero', 'user', zeroEmail);
    cleanupUserIds.push(zeroUser.id);

    // 2. User sees zero competitions
    const { data: zeroComps } = await zeroUser.client.from('competitions').select('id');
    expect(zeroComps).toEqual([]);

    // 3. User cannot read or write catalog_access_profiles or catalog_access_grants directly
    const { data: pRead, error: pReadErr } = await zeroUser.client
      .from('catalog_access_profiles')
      .select('*');
    expect(pRead).toBeNull();
    expect(pReadErr).not.toBeNull();

    const { error: pWriteErr } = await zeroUser.client
      .from('catalog_access_profiles')
      .insert({ email: 'hacker@example.com' });
    expect(pWriteErr).not.toBeNull();

    const { error: gWriteErr } = await zeroUser.client
      .from('catalog_access_grants')
      .insert({ profile_id: zeroProfile!.id, competition_id: zeroProfile!.id });
    expect(gWriteErr).not.toBeNull();

    // 4. Delete zeroUser and recreate at same email: restriction re-applies
    await cleanupTestUser(zeroUser.id);

    const { data: unboundProfile } = await adminClient
      .from('catalog_access_profiles')
      .select('user_id')
      .eq('id', zeroProfile!.id)
      .single();
    expect(unboundProfile?.user_id).toBeNull();

    // Recreate user with same email
    const recreatedUser = await createTestUser('zero-reborn', 'user', zeroEmail);
    cleanupUserIds.push(recreatedUser.id);

    const { data: reboundProfile } = await adminClient
      .from('catalog_access_profiles')
      .select('user_id')
      .eq('id', zeroProfile!.id)
      .single();
    expect(reboundProfile?.user_id).toBe(recreatedUser.id);

    const { data: reboundComps } = await recreatedUser.client.from('competitions').select('id');
    expect(reboundComps).toEqual([]);
  });

  it('Scenario 3: Direct detail leaks, enrollment visibility, work item provenance on deletion', async () => {
    const allowedComp = await createCompetition(adminUser, 'Allowed For Provenance');
    const hiddenComp = await createCompetition(adminUser, 'Hidden For Provenance');

    const suffix = Math.random().toString(36).substring(2, 8);
    const userEmail = `prov-${suffix}@example.com`;

    const { data: profile } = await adminClient
      .from('catalog_access_profiles')
      .insert({ email: userEmail })
      .select('id')
      .single();

    await adminClient.from('catalog_access_grants').insert({
      profile_id: profile!.id,
      competition_id: allowedComp.competition.id,
    });

    const restUser = await createTestUser('prov-user', 'user', userEmail);
    cleanupUserIds.push(restUser.id);

    // 1. Direct query of hidden competition ID and stages returns null/empty
    const { data: hiddenDirect } = await restUser.client
      .from('competitions')
      .select('*')
      .eq('id', hiddenComp.competition.id)
      .maybeSingle();
    expect(hiddenDirect).toBeNull();

    const { data: hiddenStages } = await restUser.client
      .from('stages')
      .select('*')
      .eq('competition_id', hiddenComp.competition.id);
    expect(hiddenStages).toEqual([]);

    // 2. Direct RPC can_view_competition returns false for hidden, true for allowed
    const { data: canViewHidden } = await restUser.client.rpc('can_view_competition', {
      p_competition_id: hiddenComp.competition.id,
    });
    expect(canViewHidden).toBe(false);

    const { data: canViewAllowed } = await restUser.client.rpc('can_view_competition', {
      p_competition_id: allowedComp.competition.id,
    });
    expect(canViewAllowed).toBe(true);

    // 3. Historical enrollment: insert enrollment for hiddenComp via admin
    await adminClient.from('user_competitions').insert({
      user_id: restUser.id,
      competition_id: hiddenComp.competition.id,
    });
    // Restricted user querying own user_competitions does NOT see hiddenComp
    const { data: ownJoins } = await restUser.client
      .from('user_competitions')
      .select('competition_id')
      .eq('competition_id', hiddenComp.competition.id);
    expect(ownJoins).toEqual([]);

    // But restricted user CAN delete their own enrollment row
    const { error: unjoinErr } = await restUser.client
      .from('user_competitions')
      .delete()
      .eq('competition_id', hiddenComp.competition.id);
    expect(unjoinErr).toBeNull();

    // 4. Standalone project collaboration in personal workspace works
    const { data: personalWs } = await restUser.client
      .from('workspaces')
      .select('id')
      .eq('kind', 'personal')
      .single();

    const { data: standaloneProject, error: sErr } = await adminClient
      .from('work_items')
      .insert({
        workspace_id: personalWs!.id,
        kind: 'project',
        title: 'Standalone Project',
      })
      .select('id, source_competition_id')
      .single();
    expect(sErr).toBeNull();
    expect(standaloneProject?.source_competition_id).toBeNull();

    const { data: canViewStandalone } = await restUser.client.rpc('can_view_work_item', {
      p_item_id: standaloneProject!.id,
    });
    expect(canViewStandalone).toBe(true);

    // 5. Public catalog deletion provenance:
    // Create a disposable public competition, attach project in a shared team, then delete catalog row.
    const disposableComp = await createCompetition(adminUser, 'Disposable Public Comp');
    await adminClient.from('catalog_access_grants').insert({
      profile_id: profile!.id,
      competition_id: disposableComp.competition.id,
    });

    const sharedTeamRes = await adminUser.client.rpc('create_team_workspace', {
      p_name: 'Shared Team Provenance',
    });
    const sharedTeamId = idSchema.parse(sharedTeamRes.data).id;
    await adminClient.from('workspace_members').insert([
      { workspace_id: sharedTeamId, user_id: restUser.id, role: 'editor' },
      { workspace_id: sharedTeamId, user_id: normalUser.id, role: 'editor' },
    ]);

    const { data: attachedProj } = await adminClient
      .from('work_items')
      .insert({
        workspace_id: sharedTeamId,
        kind: 'project',
        competition_id: disposableComp.competition.id,
        title: 'Project with Public Source',
      })
      .select('id, competition_id, source_competition_id')
      .single();
    expect(attachedProj?.source_competition_id).toBe(disposableComp.competition.id);

    // Before deletion: both restUser and normalUser can view the work item
    const beforeRest = await restUser.client.rpc('can_view_work_item', { p_item_id: attachedProj!.id });
    expect(beforeRest.data).toBe(true);
    const beforeNorm = await normalUser.client.rpc('can_view_work_item', { p_item_id: attachedProj!.id });
    expect(beforeNorm.data).toBe(true);

    // Delete disposableComp from catalog
    await adminClient.from('competitions').delete().eq('id', disposableComp.competition.id);

    // Verify on delete set null cleared competition_id but preserved source_competition_id
    const { data: detachedProj } = await adminClient
      .from('work_items')
      .select('id, competition_id, source_competition_id')
      .eq('id', attachedProj!.id)
      .single();
    expect(detachedProj?.competition_id).toBeNull();
    expect(detachedProj?.source_competition_id).toBe(disposableComp.competition.id);

    // Restricted user CANNOT view the detached root (source competition was deleted)
    const afterRest = await restUser.client.rpc('can_view_work_item', { p_item_id: attachedProj!.id });
    expect(afterRest.data).toBe(false);

    // Unrestricted normalUser CAN still view the detached root (detached public behavior preserved)
    const afterNorm = await normalUser.client.rpc('can_view_work_item', { p_item_id: attachedProj!.id });
    expect(afterNorm.data).toBe(true);
  });

  it('Scenario 4: Collaboration on allowed vs hidden competitions, and create rejection', async () => {
    const allowedComp = await createCompetition(adminUser, 'Allowed Collaboration');
    const hiddenComp = await createCompetition(adminUser, 'Hidden Collaboration');

    const suffix = Math.random().toString(36).substring(2, 8);
    const userEmail = `collab-${suffix}@example.com`;

    const { data: profile } = await adminClient
      .from('catalog_access_profiles')
      .insert({ email: userEmail })
      .select('id')
      .single();

    await adminClient.from('catalog_access_grants').insert({
      profile_id: profile!.id,
      competition_id: allowedComp.competition.id,
    });

    const restUser = await createTestUser('collab-user', 'user', userEmail);
    cleanupUserIds.push(restUser.id);

    // 1. Restricted user CAN update allowed competition content and stages
    const updateRes = await restUser.client.rpc('update_competition_with_stages', {
      p_competition_id: allowedComp.competition.id,
      p_competition: {
        name: 'Allowed Collaboration Updated',
        category: 'hackathon',
        visibility: 'public',
        audience_workspace_ids: [],
      },
      p_stages: [stageInput({ name: 'Updated Stage 1' })],
    });
    expect(updateRes.error).toBeNull();

    // 2. Restricted user CANNOT update hidden competition
    const hiddenUpdateRes = await restUser.client.rpc('update_competition_with_stages', {
      p_competition_id: hiddenComp.competition.id,
      p_competition: {
        name: 'Attempted Hijack',
        category: 'hackathon',
        visibility: 'public',
        audience_workspace_ids: [],
      },
      p_stages: [stageInput()],
    });
    expect(hiddenUpdateRes.error).not.toBeNull();
    expect(hiddenUpdateRes.error?.message).toContain('Kompetisi tidak ditemukan');

    // 3. Restricted user CANNOT create a new competition (SQLSTATE 42501)
    const createAttempt = await restUser.client.rpc('create_competition_with_stages', {
      p_competition: {
        name: 'Restricted Create Attempt',
        slug: `attempt-${suffix}`,
        category: 'hackathon',
        visibility: 'public',
        audience_workspace_ids: [],
      },
      p_stages: [stageInput()],
    });
    expect(createAttempt.error).not.toBeNull();
    expect(createAttempt.error?.message).toContain('Akun ini hanya dapat mengakses kompetisi yang ditetapkan');
    expect(createAttempt.error?.code).toBe('42501');

    // Verify row was not created
    const { data: checkCreated } = await adminClient
      .from('competitions')
      .select('id')
      .eq('name', 'Restricted Create Attempt');
    expect(checkCreated).toEqual([]);
  });

  it('Scenario 5: Anonymous REST reads and RPCs are denied', async () => {
    // Competitions table select
    const { data: anonComps, error: compErr } = await anonClient
      .from('competitions')
      .select('id, name');
    expect(anonComps || []).toEqual([]);

    // Stages table select
    const { data: anonStages, error: stageErr } = await anonClient
      .from('stages')
      .select('id, name');
    expect(anonStages || []).toEqual([]);

    // Competition audiences select
    const { data: anonAudiences, error: audErr } = await anonClient
      .from('competition_audiences')
      .select('*');
    expect(anonAudiences || []).toEqual([]);

    // can_view_competition RPC execute revoked
    const { data: rpcView, error: rpcErr } = await anonClient.rpc('can_view_competition', {
      p_competition_id: '00000000-0000-0000-0000-000000000000',
    });
    expect(rpcView).toBeNull();
    expect(rpcErr).not.toBeNull();

    // is_catalog_restricted RPC execute revoked
    const { data: rpcRestricted, error: rpcRestErr } = await anonClient.rpc('is_catalog_restricted');
    expect(rpcRestricted).toBeNull();
    expect(rpcRestErr).not.toBeNull();
  });

  it('Scenario 6: Instant revocation with active token without logout', async () => {
    const compA = await createCompetition(adminUser, 'Revocation Test Comp');

    const suffix = Math.random().toString(36).substring(2, 8);
    const userEmail = `revoke-${suffix}@example.com`;

    const { data: profile } = await adminClient
      .from('catalog_access_profiles')
      .insert({ email: userEmail })
      .select('id')
      .single();

    await adminClient.from('catalog_access_grants').insert({
      profile_id: profile!.id,
      competition_id: compA.competition.id,
    });

    const user = await createTestUser('revoke-user', 'user', userEmail);
    cleanupUserIds.push(user.id);

    // Initial query: sees compA
    const { data: initialRead } = await user.client
      .from('competitions')
      .select('id')
      .eq('id', compA.competition.id);
    expect(initialRead).toHaveLength(1);

    // Admin revokes the grant
    const { error: delErr } = await adminClient
      .from('catalog_access_grants')
      .delete()
      .eq('profile_id', profile!.id)
      .eq('competition_id', compA.competition.id);
    expect(delErr).toBeNull();

    // Immediately query with existing user client (same token, no re-login)
    const { data: afterRevoke } = await user.client
      .from('competitions')
      .select('id')
      .eq('id', compA.competition.id);
    expect(afterRevoke).toEqual([]);

    // Verify user does NOT revert to seeing all public competitions
    const { data: allCompsAfterRevoke } = await user.client
      .from('competitions')
      .select('id');
    expect(allCompsAfterRevoke).toEqual([]);
  });
});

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

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);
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
const workspaceSchema = idSchema.extend({ revision: numericSchema });
const itemSchema = idSchema.extend({ title: z.string() }).passthrough();
const dependencySchema = z.object({ predecessor_id: z.string().uuid(), successor_id: z.string().uuid() }).passthrough();
const overviewSchema = z.object({
  items: z.array(itemSchema),
  dependencies: z.array(dependencySchema),
  official_stages: z.array(stageSchema),
});
const planSchema = z.object({
  revision: numericSchema,
  items: z.array(itemSchema),
  dependencies: z.array(dependencySchema),
  changes: z.object({
    shifted: z.array(z.object({ item_id: z.string().uuid() }).passthrough()),
    deleted_item_ids: z.array(z.string().uuid()),
    removed_dependencies: z.array(dependencySchema),
    converted_summary_ids: z.array(z.string().uuid()),
  }),
  warnings: z.array(z.object({ item_id: z.string().uuid() }).passthrough()),
});

type Competition = z.infer<typeof competitionSchema>;
type Stage = z.infer<typeof stageSchema>;
type DbResult = { data: unknown; error: { message: string } | null };

function parsed<S extends z.ZodType>(result: DbResult, schema: S): z.output<S> {
  expect(result.error).toBeNull();
  return schema.parse(result.data);
}

function stageInput(stage?: Stage, patch: Record<string, unknown> = {}) {
  return {
    ...(stage ? { id: stage.id } : {}),
    name: stage?.name ?? 'Pendaftaran',
    type: stage?.type ?? 'registration',
    is_attendance_required: stage?.is_attendance_required ?? false,
    start_date: stage?.start_date ?? new Date().toISOString(),
    end_date: stage?.end_date ?? new Date(Date.now() + 14 * 86400000).toISOString(),
    is_free: stage?.is_free ?? true,
    price_idr: stage?.price_idr ?? 0,
    price_note: stage?.price_note ?? null,
    sort_order: stage?.sort_order ?? 0,
    ...patch,
  };
}

function content(comp: Competition, patch: Record<string, unknown> = {}) {
  return { name: comp.name, category: 'hackathon', image_path: comp.image_path, ...patch };
}

async function readCompetition(client: SupabaseClient, id: string) {
  const result = await client.from('competitions').select('*').eq('id', id).maybeSingle();
  if (result.error?.code === '42501') return null;
  return parsed(result, competitionSchema.nullable());
}

async function readStages(client: SupabaseClient, id: string) {
  const result = await client.from('stages').select('*').eq('competition_id', id).order('sort_order');
  if (result.error?.code === '42501') return [];
  return parsed(result, z.array(stageSchema));
}

async function overview(client: SupabaseClient, workspaceId: string) {
  return parsed(await client.rpc('get_project_overview', { p_workspace_id: workspaceId }), overviewSchema);
}

async function workspace(client: SupabaseClient, id?: string) {
  const query = client.from('workspaces').select('id, revision');
  return parsed(await (id ? query.eq('id', id) : query.eq('kind', 'personal')).single(), workspaceSchema);
}

function expectNoHidden(result: unknown, hiddenIds: string[], hiddenTitles: string[]) {
  // Covers every returned array/field, not only the top-level item list.
  const serialized = JSON.stringify(result);
  for (const secret of [...hiddenIds, ...hiddenTitles]) expect(serialized).not.toContain(secret);
}

describe('Competition Access & Privacy Scenarios', () => {
  let userA: TestUser;
  let userB: TestUser;
  let userC: TestUser;
  let admin: TestUser;
  // getTestEnv validates an explicit local target before these clients or fixtures exist.
  const fixtureClient = getAdminClient();
  const anonClient = getAnonClient();
  const createdCompIds: string[] = [];
  const createdStoragePaths: string[] = [];
  const createdWorkspaceIds: string[] = [];

  beforeAll(async () => {
    userA = await createTestUser('author-a');
    userB = await createTestUser('member-b');
    userC = await createTestUser('outsider-c');
    admin = await createTestUser('admin', 'admin');
  });

  afterAll(async () => {
    for (const id of createdCompIds) await fixtureClient.from('competitions').delete().eq('id', id);
    for (const path of createdStoragePaths) await fixtureClient.storage.from('competition-posters').remove([path]);
    // Bindings intentionally outlive competitions and objects; remove only this suite's fixture history.
    if (createdCompIds.length) {
      await fixtureClient.from('competition_poster_bindings').delete().in('competition_id', createdCompIds);
    }
    for (const id of createdWorkspaceIds) await fixtureClient.from('workspaces').delete().eq('id', id);
    if (userA) await cleanupTestUser(userA.id);
    if (userB) await cleanupTestUser(userB.id);
    if (userC) await cleanupTestUser(userC.id);
    if (admin) await cleanupTestUser(admin.id);
  });

  async function createTeam(user: TestUser, name: string) {
    const team = parsed(await user.client.rpc('create_team_workspace', { p_name: name }), idSchema);
    createdWorkspaceIds.push(team.id);
    return team;
  }

  async function createCompetition(user: TestUser, patch: Record<string, unknown> = {}) {
    const result = parsed(await user.client.rpc('create_competition_with_stages', {
      p_competition: {
        name: 'Access fixture competition', slug: `access-${crypto.randomUUID()}`, category: 'hackathon',
        visibility: 'public', audience_workspace_ids: [], ...patch,
      },
      p_stages: [stageInput()],
    }), mutationSchema);
    createdCompIds.push(result.competition.id);
    return result;
  }

  async function addMember(workspaceId: string, user: TestUser, role: 'editor' | 'viewer') {
    // Membership rows are fixture setup; all authorization observations use real sessions.
    const result = await fixtureClient.from('workspace_members').insert({ workspace_id: workspaceId, user_id: user.id, role });
    expect(result.error).toBeNull();
  }

  async function manageTeam(teamId: string, command: Record<string, unknown>) {
    const current = await workspace(userA.client, teamId);
    const result = await userA.client.rpc('manage_workspace', {
      p_workspace_id: teamId, p_expected_revision: current.revision, p_command: command,
    });
    parsed(result, z.object({ success: z.literal(true) }));
  }

  async function uploadPoster() {
    const path = `${userA.id}/${crypto.randomUUID()}.png`;
    createdStoragePaths.push(path);
    expect((await userA.client.storage.from('competition-posters').upload(path, TINY_PNG, { contentType: 'image/png' })).error).toBeNull();
    return path;
  }

  async function expectDownload(client: SupabaseClient, path: string, allowed: boolean) {
    const result = await client.storage.from('competition-posters').download(path);
    if (allowed) {
      expect(result.error).toBeNull();
      expect(result.data).not.toBeNull();
      expect(Buffer.from(await result.data!.arrayBuffer())).toEqual(TINY_PNG);
    } else {
      expect(result.error).not.toBeNull();
      expect(result.data).toBeNull();
    }
  }

  it('Scenario 1: metadata, collaborative writes, immutable ownership, and atomic rollback', async () => {
    const team = await createTeam(userA, 'Metadata audience');
    const created = await createCompetition(userA, {
      name: 'Public Collaborative Hackathon', prize_pool_idr: 25000000,
      prize_details: 'Juara 1 Rp15.000.000; juara 2 Rp10.000.000 dan sertifikat', team_size_min: 2, team_size_max: 4,
      created_by: userB.id, last_verified_at: new Date().toISOString(),
    });
    const comp = created.competition;
    const stage = created.stages[0];
    expect(comp).toMatchObject({ created_by: userA.id, prize_pool_idr: 25000000, team_size_min: 2, team_size_max: 4, last_verified_at: null });
    expect(await readCompetition(userB.client, comp.id)).toMatchObject({ name: comp.name });
    const anonCompRes = await anonClient.from('competitions').select('*').eq('id', comp.id).maybeSingle();
    expect(anonCompRes.error?.code).toBe('42501');
    const anonStagesRes = await anonClient.from('stages').select('*').eq('competition_id', comp.id);
    expect(anonStagesRes.error?.code).toBe('42501');

    const updated = parsed(await userB.client.rpc('update_competition_with_stages', {
      p_competition_id: comp.id,
      p_competition: content(comp, {
        name: 'Collaboratively edited', prize_pool_idr: 30000000, prize_details: 'Hadiah diperbarui B', team_size_max: 5,
        created_by: userB.id, slug: 'forged-slug', last_verified_at: new Date().toISOString(),
        visibility: 'public', audience_workspace_ids: [],
      }),
      p_stages: [stageInput(stage, { name: 'Pendaftaran diperbarui B', is_free: false, price_idr: 50000 })],
    }), mutationSchema);
    expect(updated.competition).toMatchObject({ created_by: userA.id, slug: comp.slug, prize_pool_idr: 30000000, team_size_min: 2, team_size_max: 5, last_verified_at: null });
    expect(updated.stages[0]).toMatchObject({ id: stage.id, name: 'Pendaftaran diperbarui B', price_idr: 50000 });

    const audienceAttempt = await userB.client.rpc('update_competition_with_stages', {
      p_competition_id: comp.id, p_competition: content(updated.competition, { visibility: 'teams', audience_workspace_ids: [team.id] }),
      p_stages: updated.stages.map((s) => stageInput(s)),
    });
    expect(audienceAttempt.error?.message).toContain('izin untuk mengubah audiens');
    expect((await userB.client.from('competitions').update({ name: 'Direct forgery' }).eq('id', comp.id)).error).not.toBeNull();
    expect((await userB.client.from('competitions').insert({ name: 'Direct insert', slug: `direct-${crypto.randomUUID()}`, category: 'hackathon', created_by: userB.id })).error).not.toBeNull();
    expect((await userB.client.from('stages').update({ name: 'Direct stage forgery' }).eq('id', stage.id)).error).not.toBeNull();
    expect((await userB.client.from('stages').insert({ ...stageInput(), competition_id: comp.id })).error).not.toBeNull();
    expect((await userB.client.from('stages').delete().eq('id', stage.id)).error).not.toBeNull();
    expect((await userB.client.from('competition_audiences').insert({ competition_id: comp.id, workspace_id: team.id })).error).not.toBeNull();
    const deletedByB = await userB.client.from('competitions').delete().eq('id', comp.id).select('id');
    expect(deletedByB.data ?? []).toHaveLength(0);
    expect(await readCompetition(userA.client, comp.id)).not.toBeNull();

    // Verification is privileged even inside SECURITY DEFINER RPCs.
    const verifiedAt = new Date().toISOString();
    expect((await admin.client.from('competitions').update({ last_verified_at: verifiedAt }).eq('id', comp.id)).error).toBeNull();
    const verified = await readCompetition(userA.client, comp.id);
    expect(verified?.last_verified_at).not.toBeNull();
    const directVerify = await userB.client.from('competitions').update({ last_verified_at: '2099-01-01T00:00:00.000Z' }).eq('id', comp.id).select('id');
    expect(parsed(directVerify, z.array(idSchema))).toEqual([]);
    expect((await readCompetition(userA.client, comp.id))?.last_verified_at).toBe(verified?.last_verified_at);
    const forged = parsed(await userB.client.rpc('update_competition_with_stages', {
      p_competition_id: comp.id, p_competition: content(updated.competition, { name: 'Content invalidates verification', last_verified_at: '2099-01-01T00:00:00.000Z' }),
      p_stages: updated.stages.map((s) => stageInput(s)),
    }), mutationSchema);
    expect(forged.competition.last_verified_at).toBeNull();

    const enrollment = parsed(await userB.client.rpc('upsert_user_competition', {
      p_competition_id: comp.id, p_patch: { registered_stage_id: stage.id, fee_paid_idr: 50000 },
    }), idSchema);
    const before = await readCompetition(userA.client, comp.id);
    const stagesBefore = await readStages(userA.client, comp.id);
    const foreign = await createCompetition(userA);
    // A valid first stage change followed by an invalid stage must roll back the parent and all stage writes.
    for (const invalid of [
      { patch: { team_size_min: 5, team_size_max: 2 }, stages: [stageInput(stage, { name: 'Must roll back' })] },
      { patch: { prize_pool_idr: 1.5 }, stages: [stageInput(stage)] },
      { patch: { prize_pool_idr: 999999999999999 + 1 }, stages: [stageInput(stage)] },
      { patch: { prize_pool_idr: 77, visibility: 'teams', audience_workspace_ids: [team.id] }, stages: [stageInput(stage, { name: 'Must roll back' }), stageInput(undefined, { end_date: '2000-01-01T00:00:00Z' })] },
      { patch: { prize_pool_idr: 77 }, stages: [stageInput(stage), stageInput(foreign.stages[0])] },
      { patch: { prize_pool_idr: 77 }, stages: [stageInput(stage), stageInput(stage)] },
      { patch: { visibility: 'teams', audience_workspace_ids: [team.id, crypto.randomUUID()] }, stages: [stageInput(stage)] },
    ]) {
      const result = await userA.client.rpc('update_competition_with_stages', {
        p_competition_id: comp.id, p_competition: content(forged.competition, { name: 'Must not persist', ...invalid.patch }), p_stages: invalid.stages,
      });
      expect(result.error).not.toBeNull();
      expect(await readCompetition(userA.client, comp.id)).toEqual(before);
      expect(await readStages(userA.client, comp.id)).toEqual(stagesBefore);
      expect(parsed(await userB.client.from('user_competitions').select('registered_stage_id, fee_paid_idr').eq('id', enrollment.id).single(), z.object({ registered_stage_id: z.string().uuid(), fee_paid_idr: z.number() }))).toEqual({ registered_stage_id: stage.id, fee_paid_idr: 50000 });
      expect(parsed(await userA.client.from('competition_audiences').select('workspace_id').eq('competition_id', comp.id), z.array(z.object({ workspace_id: z.string().uuid() })))).toEqual([]);
    }

    const privateResult = parsed(await userA.client.rpc('update_competition_with_stages', {
      p_competition_id: comp.id, p_competition: content(forged.competition, { visibility: 'teams', audience_workspace_ids: [team.id] }), p_stages: stagesBefore.map((s) => stageInput(s)),
    }), mutationSchema);
    expect(privateResult.competition.visibility).toBe('teams');
    expect(await readCompetition(userB.client, comp.id)).toBeNull();
    const moderationTeam = await createTeam(userB, 'Admin-selected audience');
    expect((await admin.client.from('competitions').update({ last_verified_at: new Date().toISOString() }).eq('id', comp.id)).error).toBeNull();
    expect((await readCompetition(admin.client, comp.id))?.last_verified_at).not.toBeNull();
    const moderatedPrivate = parsed(await admin.client.rpc('update_competition_with_stages', {
      p_competition_id: comp.id, p_competition: content(privateResult.competition, { visibility: 'teams', audience_workspace_ids: [moderationTeam.id] }), p_stages: stagesBefore.map((s) => stageInput(s)),
    }), mutationSchema);
    expect(moderatedPrivate.competition).toMatchObject({ audience_workspace_ids: [moderationTeam.id], last_verified_at: null });
    expect(await readCompetition(userA.client, comp.id)).toBeNull();
    expect(await readCompetition(userB.client, comp.id)).not.toBeNull();
    const moderated = parsed(await admin.client.rpc('update_competition_with_stages', {
      p_competition_id: comp.id, p_competition: content(moderatedPrivate.competition, { name: 'Administrator moderation', visibility: 'public', audience_workspace_ids: [] }), p_stages: stagesBefore.map((s) => stageInput(s)),
    }), mutationSchema);
    expect(moderated.competition).toMatchObject({ name: 'Administrator moderation', created_by: userA.id, slug: comp.slug });
    expect(parsed(await userA.client.from('competitions').delete().eq('id', comp.id).select('id'), z.array(idSchema))).toEqual([{ id: comp.id }]);
    expect(await readCompetition(admin.client, comp.id)).toBeNull();
  });

  it('Scenario 2: multi-team access, revocation, project graph privacy, and fail-closed recovery', async () => {
    const teamX = await createTeam(userA, 'Audience X');
    const teamY = await createTeam(userA, 'Audience Y');
    const unrelated = await createTeam(userB, 'Not an audience team');
    await addMember(teamX.id, userB, 'viewer');
    await addMember(teamY.id, userB, 'editor');
    const created = await createCompetition(userA, { name: 'Private Multi-Team CTF', visibility: 'teams', audience_workspace_ids: [teamX.id, teamY.id] });
    const comp = created.competition;
    const stage = created.stages[0];
    expect(await readCompetition(userB.client, comp.id)).not.toBeNull();
    expect(await readStages(userB.client, comp.id)).toHaveLength(1);
    const audienceRows = z.array(z.object({ workspace_id: z.string().uuid() }));
    expect(parsed(await userB.client.from('competition_audiences').select('workspace_id').eq('competition_id', comp.id), audienceRows)).toHaveLength(2);
    parsed(await userB.client.rpc('update_competition_with_stages', {
      p_competition_id: comp.id, p_competition: content(comp, { prize_details: 'Kolaborasi oleh viewer X', visibility: 'teams', audience_workspace_ids: [teamY.id, teamX.id] }), p_stages: [stageInput(stage)],
    }), mutationSchema);

    for (const client of [userC.client, anonClient]) {
      expect(await readCompetition(client, comp.id)).toBeNull();
      expect(await readStages(client, comp.id)).toEqual([]);
      const audRes = await client.from('competition_audiences').select('workspace_id').eq('competition_id', comp.id);
      if (audRes.error?.code === '42501') {
        expect(audRes.error.code).toBe('42501');
      } else {
        expect(parsed(audRes, audienceRows)).toEqual([]);
      }
      const stgRes = await client.from('stages').select('id, end_date, competitions!inner(id)').eq('competition_id', comp.id).gte('end_date', new Date().toISOString());
      if (stgRes.error?.code === '42501') {
        expect(stgRes.error.code).toBe('42501');
      } else {
        expect(parsed(stgRes, z.array(idSchema))).toEqual([]);
      }
    }
    for (const registeredStageId of [stage.id, null]) {
      expect((await userC.client.from('user_competitions').insert({ user_id: userC.id, competition_id: comp.id, registered_stage_id: registeredStageId })).error).not.toBeNull();
      expect((await userC.client.rpc('upsert_user_competition', { p_competition_id: comp.id, p_patch: { registered_stage_id: registeredStageId } })).error?.message).toContain('Kompetisi tidak ditemukan');
    }

    parsed(await userB.client.rpc('upsert_user_competition', { p_competition_id: comp.id, p_patch: { registered_stage_id: stage.id, notes: 'Retained enrollment' } }), idSchema);
    const personal = await workspace(userB.client);
    const root = parsed(await userB.client.from('work_items').select('id').eq('workspace_id', personal.id).eq('competition_id', comp.id).single(), idSchema);
    const hiddenTaskId = crypto.randomUUID();
    const publicComp = await createCompetition(userA, { name: 'Visible independent catalog post' });
    const independentComp = await createCompetition(userA, { name: 'Visible unconnected catalog post' });
    const connectedRootId = crypto.randomUUID();
    const independentRootId = crypto.randomUUID();
    const connectedTaskId = crypto.randomUUID();
    const independentTaskId = crypto.randomUUID();
    const hiddenTitle = 'Hidden competition task title';
    // Seed a full scheduling graph while B can still see all of it.
    expect((await fixtureClient.from('work_items').insert([
      { id: hiddenTaskId, workspace_id: personal.id, kind: 'task', project_id: root.id, parent_id: root.id, title: hiddenTitle, start_date: '2026-11-10', end_date: '2026-11-11', target_deadline: '2026-11-09' },
      { id: connectedRootId, workspace_id: personal.id, kind: 'project', title: 'Visible connected project', competition_id: publicComp.competition.id },
      { id: independentRootId, workspace_id: personal.id, kind: 'project', title: 'Visible independent project', competition_id: independentComp.competition.id },
    ])).error).toBeNull();
    expect((await fixtureClient.from('work_items').insert([
      { id: connectedTaskId, workspace_id: personal.id, kind: 'task', project_id: connectedRootId, parent_id: connectedRootId, title: 'Visible connected task', start_date: '2026-11-12', end_date: '2026-11-13' },
      { id: independentTaskId, workspace_id: personal.id, kind: 'task', project_id: independentRootId, parent_id: independentRootId, title: 'Visible independent task', start_date: '2026-11-10', end_date: '2026-11-11' },
    ])).error).toBeNull();
    expect((await fixtureClient.from('work_dependencies').insert({ workspace_id: personal.id, predecessor_id: hiddenTaskId, successor_id: connectedTaskId })).error).toBeNull();
    expect((await overview(userB.client, personal.id)).items.map((i) => i.id)).toEqual(expect.arrayContaining([root.id, hiddenTaskId]));

    // Membership/role is insufficient when a team is not in the competition audience.
    const target = await workspace(userB.client, unrelated.id);
    expect((await userB.client.rpc('plan_workspace_change', {
      p_workspace_id: unrelated.id, p_expected_revision: target.revision,
      p_command: { type: 'create_project', item_id: crypto.randomUUID(), competition_id: comp.id }, p_apply: true,
    })).error?.message).toContain('FORBIDDEN');
    expect((await userB.client.rpc('move_personal_project', {
      p_project_id: root.id, p_target_workspace_id: unrelated.id, p_source_revision: personal.revision, p_target_revision: target.revision, p_apply: true,
    })).error?.message).toContain('FORBIDDEN');

    await manageTeam(teamX.id, { type: 'remove_member', user_id: userB.id });
    expect(await readCompetition(userB.client, comp.id)).not.toBeNull();
    expect((await overview(userB.client, personal.id)).items.map((i) => i.id)).toContain(hiddenTaskId);
    await manageTeam(teamY.id, { type: 'remove_member', user_id: userB.id });
    expect(await readCompetition(userB.client, comp.id)).toBeNull();
    expect(await readStages(userB.client, comp.id)).toEqual([]);
    expect(parsed(await userB.client.from('competition_audiences').select('workspace_id').eq('competition_id', comp.id), audienceRows)).toEqual([]);
    expect(parsed(await userB.client.from('work_items').select('id').in('id', [root.id, hiddenTaskId]), z.array(idSchema))).toEqual([]);
    expect(parsed(await userB.client.from('work_dependencies').select('*').eq('workspace_id', personal.id), z.array(dependencySchema))).toEqual([]);
    const hiddenIds = [root.id, hiddenTaskId, stage.id, comp.id];
    const hiddenTitles = [comp.name, hiddenTitle];
    const revokedOverview = await overview(userB.client, personal.id);
    expectNoHidden(revokedOverview, hiddenIds, hiddenTitles);
    expect(revokedOverview.items.map((i) => i.id)).toContain(independentTaskId);
    expect(revokedOverview.official_stages.map((s) => s.id)).not.toContain(stage.id);
    // Enrollment remains stored, but embedded competition data is unavailable after access loss.
    const enrolled = parsed(await userB.client.from('user_competitions').select('id, competitions(id)').eq('competition_id', comp.id).single(), idSchema.extend({ competitions: z.null() }));
    const directEnrollmentEdit = await userB.client.from('user_competitions').update({ registered_stage_id: null, notes: 'Forbidden after revocation' }).eq('id', enrolled.id).select('id');
    expect(parsed(directEnrollmentEdit, z.array(idSchema))).toEqual([]);
    expect(parsed(await userB.client.from('user_competitions').select('notes, registered_stage_id').eq('id', enrolled.id).single(), z.object({ notes: z.string(), registered_stage_id: z.string().uuid() }))).toEqual({ notes: 'Retained enrollment', registered_stage_id: stage.id });
    expect((await userB.client.rpc('upsert_user_competition', { p_competition_id: comp.id, p_patch: { registered_stage_id: null } })).error?.message).toContain('Kompetisi tidak ditemukan');
    expect((await userB.client.rpc('update_competition_with_stages', { p_competition_id: comp.id, p_competition: content(comp), p_stages: [stageInput(stage)] })).error?.message).toBe('Kompetisi tidak ditemukan');

    for (const apply of [false, true]) {
      const revision = (await workspace(userB.client, personal.id)).revision;
      const result = parsed(await userB.client.rpc('plan_workspace_change', {
        p_workspace_id: personal.id, p_expected_revision: revision, p_command: { type: 'update_item', item_id: independentTaskId, patch: { title: apply ? 'Applied independent edit' : 'Preview independent edit' } }, p_apply: apply,
      }), planSchema);
      expectNoHidden(result, hiddenIds, hiddenTitles);
      expect(result.items.map((i) => i.id)).toContain(independentTaskId);
      const connected = await userB.client.rpc('plan_workspace_change', {
        p_workspace_id: personal.id, p_expected_revision: result.revision,
        p_command: { type: 'update_item', item_id: connectedTaskId, patch: { end_date: '2026-11-15' } }, p_apply: apply,
      });
      expect(connected.error?.message).toBe('FORBIDDEN: Perubahan melibatkan proyek yang tidak dapat diakses');
      expectNoHidden(connected.error, hiddenIds, hiddenTitles);
    }
    // Authorization also precedes the create_project idempotent shortcut.
    const revokedRevision = (await workspace(userB.client, personal.id)).revision;
    for (const command of [
      { type: 'create_project', item_id: root.id, competition_id: comp.id },
      { type: 'update_item', item_id: hiddenTaskId, patch: { title: 'Forbidden' } },
      { type: 'create_task', item_id: crypto.randomUUID(), parent_id: root.id, title: 'Forbidden child' },
      { type: 'add_dependency', predecessor_id: independentTaskId, successor_id: hiddenTaskId },
    ]) {
      const result = await userB.client.rpc('plan_workspace_change', { p_workspace_id: personal.id, p_expected_revision: revokedRevision, p_command: command, p_apply: false });
      expect(result.error?.message).toContain('FORBIDDEN');
      expectNoHidden(result.error, hiddenIds, hiddenTitles);
    }
    const revokedMove = await userB.client.rpc('move_personal_project', {
      p_project_id: root.id, p_target_workspace_id: unrelated.id, p_source_revision: revokedRevision, p_target_revision: target.revision, p_apply: false,
    });
    expect(revokedMove.error?.message).toContain('FORBIDDEN');
    expectNoHidden(revokedMove.error, hiddenIds, hiddenTitles);
    expect(parsed(await userB.client.from('user_competitions').delete().eq('id', enrolled.id).select('id'), z.array(idSchema))).toEqual([{ id: enrolled.id }]);

    await addMember(teamX.id, userB, 'editor');
    expect(await readCompetition(userB.client, comp.id)).not.toBeNull();
    expect((await overview(userB.client, personal.id)).items.map((i) => i.id)).toEqual(expect.arrayContaining([root.id, hiddenTaskId]));
    expect(await readStages(userB.client, comp.id)).toHaveLength(1);
    await manageTeam(teamX.id, { type: 'delete' });
    await manageTeam(teamY.id, { type: 'delete' });
    for (const client of [userA.client, userB.client, userC.client, anonClient]) expect(await readCompetition(client, comp.id)).toBeNull();
    expect(await readCompetition(admin.client, comp.id)).toMatchObject({ visibility: 'teams' });
    expect(parsed(await admin.client.from('competition_audiences').select('workspace_id').eq('competition_id', comp.id), audienceRows)).toEqual([]);
    expectNoHidden(await overview(userB.client, personal.id), hiddenIds, hiddenTitles);
    const recovered = parsed(await admin.client.rpc('update_competition_with_stages', {
      p_competition_id: comp.id, p_competition: content(comp, { visibility: 'public', audience_workspace_ids: [] }), p_stages: [stageInput(stage)],
    }), mutationSchema);
    expect(recovered.competition.visibility).toBe('public');
    expect(await readCompetition(userB.client, comp.id)).not.toBeNull();
    expect((await overview(userB.client, personal.id)).items.map((i) => i.id)).toContain(hiddenTaskId);
  });

  it('Scenario 3: poster binding history, uploader revocation, and deleted private snapshot provenance', async () => {
    const team = await createTeam(userA, 'Poster audience');
    await addMember(team.id, userB, 'editor');
    const firstPath = await uploadPoster();
    await expectDownload(userA.client, firstPath, true); // Never-bound owned drafts are readable.
    const created = await createCompetition(userA, { name: 'Restricted Poster Competition', visibility: 'teams', audience_workspace_ids: [team.id], image_path: firstPath });
    const comp = created.competition;
    await expectDownload(userB.client, firstPath, true);
    await expectDownload(userC.client, firstPath, false);
    await expectDownload(anonClient, firstPath, false);
    const rebind = await userA.client.rpc('create_competition_with_stages', {
      p_competition: { name: 'Public theft attempt', slug: `theft-${crypto.randomUUID()}`, category: 'hackathon', visibility: 'public', audience_workspace_ids: [], image_path: firstPath }, p_stages: [stageInput()],
    });
    expect(rebind.error?.message).toContain('Poster digunakan kompetisi lain');

    parsed(await userB.client.rpc('upsert_user_competition', { p_competition_id: comp.id, p_patch: { notes: 'Poster provenance project' } }), idSchema);
    const personal = await workspace(userB.client);
    const root = parsed(await userB.client.from('work_items').select('id, restricted_competition_id').eq('workspace_id', personal.id).eq('competition_id', comp.id).single(), idSchema.extend({ restricted_competition_id: z.string().uuid() }));
    expect(root.restricted_competition_id).toBe(comp.id);
    const childId = crypto.randomUUID();
    expect((await fixtureClient.from('work_items').insert({ id: childId, workspace_id: personal.id, kind: 'task', project_id: root.id, parent_id: root.id, title: 'Private retained child' })).error).toBeNull();
    expect((await overview(userB.client, personal.id)).items.map((i) => i.id)).toEqual(expect.arrayContaining([root.id, childId]));

    // Transfer team ownership, then remove uploader A without changing poster ownership.
    await manageTeam(team.id, { type: 'transfer_ownership', user_id: userB.id });
    const teamAfterTransfer = await workspace(userB.client, team.id);
    parsed(await userB.client.rpc('manage_workspace', { p_workspace_id: team.id, p_expected_revision: teamAfterTransfer.revision, p_command: { type: 'remove_member', user_id: userA.id } }), z.object({ success: z.literal(true) }));
    expect(await readCompetition(userA.client, comp.id)).toBeNull();
    await expectDownload(userA.client, firstPath, false);
    await expectDownload(userB.client, firstPath, true);
    await addMember(team.id, userA, 'editor');
    await expectDownload(userA.client, firstPath, true);

    const secondPath = await uploadPoster();
    const replaced = parsed(await userA.client.rpc('update_competition_with_stages', {
      p_competition_id: comp.id, p_competition: content(comp, { image_path: secondPath }), p_stages: created.stages.map((s) => stageInput(s)),
    }), mutationSchema);
    expect(replaced.competition.image_path).toBe(secondPath);
    await expectDownload(userA.client, firstPath, false); // Replacement must not restore uploader draft access.
    await expectDownload(userB.client, firstPath, false);
    await expectDownload(userB.client, secondPath, true);
    // Historical reattachment belongs to the original post and uploader, not a collaborator.
    expect((await userB.client.rpc('update_competition_with_stages', {
      p_competition_id: comp.id, p_competition: content(comp, { image_path: firstPath }), p_stages: created.stages.map((s) => stageInput(s)),
    })).error?.message).toContain('unggahan Anda sendiri');

    expect(parsed(await userA.client.from('competitions').delete().eq('id', comp.id).select('id'), z.array(idSchema))).toEqual([{ id: comp.id }]);
    await expectDownload(userA.client, firstPath, false);
    await expectDownload(userA.client, secondPath, false); // Deletion cannot turn either object into an owned draft.
    await expectDownload(userB.client, secondPath, false);
    expect(parsed(await userB.client.from('work_items').select('id').in('id', [root.id, childId]), z.array(idSchema))).toEqual([]);
    expectNoHidden(await overview(userB.client, personal.id), [root.id, childId, comp.id], [comp.name, 'Private retained child']);
    // Restore only the catalog/audience fixture at the same ID, proving the snapshot rows
    // were retained and the FK cleared without losing their private provenance.
    const recoveryTeam = await createTeam(userA, 'Provenance recovery audience');
    const restoredFixture = await fixtureClient.from('competitions').insert({ id: comp.id, created_by: userA.id, name: comp.name, slug: comp.slug, category: 'hackathon', visibility: 'teams' });
    expect(restoredFixture.error).toBeNull();
    expect((await fixtureClient.from('competition_audiences').insert({ competition_id: comp.id, workspace_id: recoveryTeam.id })).error).toBeNull();
    await addMember(recoveryTeam.id, userB, 'viewer');
    const retainedRoot = parsed(await userB.client.from('work_items').select('id, competition_id, restricted_competition_id').eq('id', root.id).single(), idSchema.extend({ competition_id: z.null(), restricted_competition_id: z.string().uuid() }));
    expect(retainedRoot.restricted_competition_id).toBe(comp.id);
    expect(parsed(await userB.client.from('work_items').select('id').eq('id', childId).single(), idSchema).id).toBe(childId);
    // No current image references the old paths, even after catalog fixture restoration.
    await expectDownload(userA.client, secondPath, false);

    const sharedPath = await uploadPoster();
    // Service role only seeds a legacy state that predates the no-cross-post-binding rule.
    const legacyIds = [crypto.randomUUID(), crypto.randomUUID()];
    createdCompIds.push(...legacyIds);
    expect((await fixtureClient.from('competitions').insert(legacyIds.map((id) => ({
      id, created_by: userA.id, name: 'Legacy public shared poster', slug: `legacy-${id}`, category: 'hackathon', visibility: 'public', image_path: sharedPath,
    })))).error).toBeNull();
    await expectDownload(userC.client, sharedPath, true);
    const legacyComp = await readCompetition(userA.client, legacyIds[0]);
    expect(legacyComp).not.toBeNull();
    const privatize = await userA.client.rpc('update_competition_with_stages', {
      p_competition_id: legacyIds[0], p_competition: content(competitionSchema.parse(legacyComp), { visibility: 'teams', audience_workspace_ids: [recoveryTeam.id] }), p_stages: [stageInput()],
    });
    expect(privatize.error?.message).toBe('Poster digunakan kompetisi lain; unggah poster baru atau hapus poster');
    expect(await readCompetition(userC.client, legacyIds[0])).toMatchObject({ visibility: 'public', image_path: sharedPath });
    expect(parsed(await userA.client.from('competition_audiences').select('workspace_id').eq('competition_id', legacyIds[0]), z.array(z.object({ workspace_id: z.string().uuid() })))).toEqual([]);
    const safePrivatize = parsed(await userA.client.rpc('update_competition_with_stages', {
      p_competition_id: legacyIds[0], p_competition: content(competitionSchema.parse(legacyComp), { image_path: null, visibility: 'teams', audience_workspace_ids: [recoveryTeam.id] }), p_stages: [stageInput()],
    }), mutationSchema);
    expect(safePrivatize.competition).toMatchObject({ visibility: 'teams', image_path: null });
    await expectDownload(userC.client, sharedPath, true); // The second public legacy post remains intact.
  });

  it('Scenario 4: optional zero-stage competitions, public and restricted visibility, and payload contract validation', async () => {
    // 1. Authenticated author creates public competition with []
    const publicCompResult = parsed(await userA.client.rpc('create_competition_with_stages', {
      p_competition: {
        name: 'Public Zero Stage Hackathon',
        slug: `public-zero-${crypto.randomUUID()}`,
        category: 'hackathon',
        visibility: 'public',
        audience_workspace_ids: [],
      },
      p_stages: [],
    }), mutationSchema);
    const compId = publicCompResult.competition.id;
    createdCompIds.push(compId);
    expect(publicCompResult.stages).toEqual([]);

    // 2. Anon receives permission denied; authenticated userB can read
    const anonCompRes = await anonClient.from('competitions').select('*').eq('id', compId).maybeSingle();
    expect(anonCompRes.error?.code).toBe('42501');
    const anonStagesRes = await anonClient.from('stages').select('*').eq('competition_id', compId);
    expect(anonStagesRes.error?.code).toBe('42501');
    const userBComp = await readCompetition(userB.client, compId);
    expect(userBComp).not.toBeNull();
    expect(userBComp?.name).toBe('Public Zero Stage Hackathon');

    // 3. Visible collaborator (userB) edits prize/team with []
    const updatedByB = parsed(await userB.client.rpc('update_competition_with_stages', {
      p_competition_id: compId,
      p_competition: content(publicCompResult.competition, {
        prize_pool_idr: 50000000,
        prize_details: 'Juara 1: Rp 30.000.000',
        team_size_min: 2,
        team_size_max: 4,
      }),
      p_stages: [],
    }), mutationSchema);
    expect(updatedByB.competition.prize_pool_idr).toBe(50000000);
    expect(updatedByB.competition.team_size_min).toBe(2);
    expect(updatedByB.competition.team_size_max).toBe(4);
    expect(updatedByB.stages).toEqual([]);

    // 4. Author adds one complete timed stage and IDs/content persist
    const newStagePayload = stageInput(undefined, { name: 'Tahap Final Terjadwal', price_idr: 0, is_free: true });
    const withStage = parsed(await userA.client.rpc('update_competition_with_stages', {
      p_competition_id: compId,
      p_competition: content(updatedByB.competition),
      p_stages: [newStagePayload],
    }), mutationSchema);
    expect(withStage.stages).toHaveLength(1);
    expect(withStage.stages[0].name).toBe('Tahap Final Terjadwal');
    const stageId = withStage.stages[0].id;

    // 5. Attempt with nonarray / null stage payload fails and leaves prior metadata/stage intact
    for (const badStages of [null, 'not-an-array', 123]) {
      const failAttempt = await userA.client.rpc('update_competition_with_stages', {
        p_competition_id: compId,
        p_competition: content(withStage.competition, { name: 'Attempt Should Fail' }),
        p_stages: badStages as unknown as Record<string, unknown>[],
      });
      expect(failAttempt.error).not.toBeNull();
    }
    const compAfterBad = await readCompetition(userA.client, compId);
    expect(compAfterBad?.name).toBe('Public Zero Stage Hackathon');
    const stagesAfterBad = await readStages(userA.client, compId);
    expect(stagesAfterBad).toHaveLength(1);
    expect(stagesAfterBad[0].id).toBe(stageId);

    // 6. Outsider cannot read or edit a restricted zero-stage competition
    const restrictedTeam = await createTeam(userA, 'Restricted Zero Stage Team');
    const restrictedCompResult = parsed(await userA.client.rpc('create_competition_with_stages', {
      p_competition: {
        name: 'Restricted Zero Stage Hackathon',
        slug: `restricted-zero-${crypto.randomUUID()}`,
        category: 'hackathon',
        visibility: 'teams',
        audience_workspace_ids: [restrictedTeam.id],
      },
      p_stages: [],
    }), mutationSchema);
    const restrictedId = restrictedCompResult.competition.id;
    createdCompIds.push(restrictedId);

    // userC is an outsider: cannot read
    const outsiderRead = await readCompetition(userC.client, restrictedId);
    expect(outsiderRead).toBeNull();
    // userC cannot edit
    const outsiderEdit = await userC.client.rpc('update_competition_with_stages', {
      p_competition_id: restrictedId,
      p_competition: content(restrictedCompResult.competition, { name: 'Outsider Hacked' }),
      p_stages: [],
    });
    expect(outsiderEdit.error?.message).toContain('Kompetisi tidak ditemukan');
  });
});

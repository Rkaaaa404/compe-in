import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHash } from 'node:crypto';
import { z } from 'zod/v4';
import {
  createTestUser,
  cleanupTestUser,
  getAdminClient,
  type TestUser,
} from './helpers';

const idSchema = z.object({ id: z.string().uuid() }).passthrough();
type DbResult = { data: unknown; error: { message: string; code?: string } | null };

function parsed<S extends z.ZodType>(result: DbResult, schema: S): z.output<S> {
  expect(result.error).toBeNull();
  return schema.parse(result.data);
}

/** YYYY-MM-DD in WIB for an instant. */
function wibDate(d: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

describe('Link hubs, follow status and Telegram reminders', () => {
  let owner: TestUser;
  let editor: TestUser;
  let viewer: TestUser;
  let outsider: TestUser;
  const fixtureClient = getAdminClient();
  const createdCompIds: string[] = [];
  const createdWorkspaceIds: string[] = [];

  beforeAll(async () => {
    owner = await createTestUser('hub-owner');
    editor = await createTestUser('hub-editor');
    viewer = await createTestUser('hub-viewer');
    outsider = await createTestUser('hub-outsider');
  });

  afterAll(async () => {
    for (const id of createdCompIds) await fixtureClient.from('competitions').delete().eq('id', id);
    for (const id of createdWorkspaceIds) await fixtureClient.from('workspaces').delete().eq('id', id);
    for (const u of [owner, editor, viewer, outsider]) if (u) await cleanupTestUser(u.id);
  });

  async function createTeam(name: string) {
    const team = parsed(await owner.client.rpc('create_team_workspace', { p_name: name }), idSchema);
    createdWorkspaceIds.push(team.id);
    return team;
  }

  async function addMember(workspaceId: string, user: TestUser, role: 'editor' | 'viewer') {
    expect((await fixtureClient.from('workspace_members').insert({ workspace_id: workspaceId, user_id: user.id, role })).error).toBeNull();
  }

  async function createCompetition(patch: Record<string, unknown> = {}, stages: Record<string, unknown>[] = []) {
    const result = parsed(await owner.client.rpc('create_competition_with_stages', {
      p_competition: { name: 'Hub fixture', slug: `hub-${crypto.randomUUID()}`, category: 'hackathon', visibility: 'public', audience_workspace_ids: [], ...patch },
      p_stages: stages,
    }), z.object({ competition: idSchema, stages: z.array(idSchema) }));
    createdCompIds.push(result.competition.id);
    return result;
  }

  it('enforces member read, editor write and competition visibility on hubs', async () => {
    const team = await createTeam('Hub team');
    await addMember(team.id, editor, 'editor');
    await addMember(team.id, viewer, 'viewer');
    const { competition } = await createCompetition();

    // Viewers and outsiders cannot create hubs.
    for (const user of [viewer, outsider]) {
      const res = await user.client.from('link_hubs').insert({ workspace_id: team.id, competition_id: competition.id, created_by: user.id });
      expect(res.error).not.toBeNull();
    }

    const hub = parsed(
      await editor.client.from('link_hubs').insert({ workspace_id: team.id, competition_id: competition.id, created_by: editor.id }).select('id').single(),
      idSchema
    );
    // One hub per (workspace, competition).
    expect((await owner.client.from('link_hubs').insert({ workspace_id: team.id, competition_id: competition.id, created_by: owner.id })).error?.code).toBe('23505');

    const item = parsed(
      await editor.client.from('link_hub_items').insert({ hub_id: hub.id, label: 'Drive', url: 'https://drive.google.com/x', category: 'drive', created_by: editor.id }).select('id').single(),
      idSchema
    );

    // Members read; outsiders see nothing.
    expect(parsed(await viewer.client.from('link_hub_items').select('id').eq('hub_id', hub.id), z.array(idSchema))).toHaveLength(1);
    expect(parsed(await outsider.client.from('link_hub_items').select('id').eq('hub_id', hub.id), z.array(idSchema))).toEqual([]);
    expect(parsed(await outsider.client.from('link_hubs').select('id').eq('id', hub.id), z.array(idSchema))).toEqual([]);

    // Viewer writes are denied or affect no rows.
    expect((await viewer.client.from('link_hub_items').insert({ hub_id: hub.id, label: 'X', url: 'https://x.io', created_by: viewer.id })).error).not.toBeNull();
    expect(parsed(await viewer.client.from('link_hub_items').update({ label: 'Hacked' }).eq('id', item.id).select('id'), z.array(idSchema))).toEqual([]);
    expect(parsed(await viewer.client.from('link_hub_items').delete().eq('id', item.id).select('id'), z.array(idSchema))).toEqual([]);
    expect((await viewer.client.rpc('reorder_link_hub_items', { p_hub_id: hub.id, p_ordered_ids: [item.id] })).error?.message).toContain('FORBIDDEN');

    // Non-http URLs are rejected by the table constraint.
    expect((await editor.client.from('link_hub_items').insert({ hub_id: hub.id, label: 'Bad', url: 'javascript:alert(1)', created_by: editor.id })).error).not.toBeNull();

    // Reorder must list exactly the hub's items.
    const second = parsed(
      await owner.client.from('link_hub_items').insert({ hub_id: hub.id, label: 'Repo', url: 'https://github.com/x', category: 'repo', created_by: owner.id }).select('id').single(),
      idSchema
    );
    expect((await editor.client.rpc('reorder_link_hub_items', { p_hub_id: hub.id, p_ordered_ids: [second.id] })).error?.message).toContain('INVALID_HIERARCHY');
    expect((await editor.client.rpc('reorder_link_hub_items', { p_hub_id: hub.id, p_ordered_ids: [second.id, item.id] })).error).toBeNull();
    const ordered = parsed(await viewer.client.from('link_hub_items').select('id').eq('hub_id', hub.id).order('sort_order'), z.array(idSchema));
    expect(ordered.map((r) => r.id)).toEqual([second.id, item.id]);

    // Removing the viewer from the team revokes read access immediately.
    expect((await fixtureClient.from('workspace_members').delete().eq('workspace_id', team.id).eq('user_id', viewer.id)).error).toBeNull();
    expect(parsed(await viewer.client.from('link_hub_items').select('id').eq('hub_id', hub.id), z.array(idSchema))).toEqual([]);
  });

  it('hides hubs whose competition the member can no longer see', async () => {
    const audience = await createTeam('Audience team');
    const hubTeam = await createTeam('Hub team (not audience)');
    await addMember(audience.id, editor, 'editor');
    await addMember(hubTeam.id, editor, 'editor');
    const { competition } = await createCompetition({ visibility: 'teams', audience_workspace_ids: [audience.id] });

    const hub = parsed(
      await editor.client.from('link_hubs').insert({ workspace_id: hubTeam.id, competition_id: competition.id, created_by: editor.id }).select('id').single(),
      idSchema
    );
    expect(parsed(await editor.client.from('link_hubs').select('id').eq('id', hub.id), z.array(idSchema))).toHaveLength(1);

    // Editor loses competition access (leaves the audience team) → hub disappears, writes fail.
    expect((await fixtureClient.from('workspace_members').delete().eq('workspace_id', audience.id).eq('user_id', editor.id)).error).toBeNull();
    expect(parsed(await editor.client.from('link_hubs').select('id').eq('id', hub.id), z.array(idSchema))).toEqual([]);
    expect((await editor.client.from('link_hub_items').insert({ hub_id: hub.id, label: 'X', url: 'https://x.io', created_by: editor.id })).error).not.toBeNull();
  });

  it('stores follow status through upsert_user_competition', async () => {
    const { competition } = await createCompetition();
    const joined = parsed(await editor.client.rpc('upsert_user_competition', { p_competition_id: competition.id, p_patch: {} }),
      z.object({ progress_status: z.string(), status_updated_at: z.string().nullable() }).passthrough());
    expect(joined.progress_status).toBe('interested');

    const updated = parsed(await editor.client.rpc('upsert_user_competition', { p_competition_id: competition.id, p_patch: { progress_status: 'waiting_announcement' } }),
      z.object({ progress_status: z.string() }).passthrough());
    expect(updated.progress_status).toBe('waiting_announcement');

    // Patching other fields keeps the status.
    const notes = parsed(await editor.client.rpc('upsert_user_competition', { p_competition_id: competition.id, p_patch: { notes: 'catatan' } }),
      z.object({ progress_status: z.string() }).passthrough());
    expect(notes.progress_status).toBe('waiting_announcement');

    expect((await editor.client.rpc('upsert_user_competition', { p_competition_id: competition.id, p_patch: { progress_status: 'champion' } })).error?.message).toContain('Status keikutsertaan tidak valid');
  });

  it('links Telegram with single-use tokens and selects H-3 reminders by status', async () => {
    const token = parsed(await editor.client.rpc('create_telegram_link_token'), z.string().regex(/^[0-9a-f]{48}$/));
    // Tokens are stored hashed and are not readable by users.
    expect((await editor.client.from('telegram_link_tokens').select('*')).error).not.toBeNull();
    const stored = await fixtureClient.from('telegram_link_tokens').select('token_hash').eq('user_id', editor.id).single();
    expect(stored.data?.token_hash).toBe(createHash('sha256').update(token).digest('hex'));

    // Only the service role may consume tokens.
    expect((await editor.client.rpc('consume_telegram_link_token', { p_token: token, p_chat_id: 424242 })).error).not.toBeNull();

    const chatId = 900000000 + Math.floor(Math.random() * 99999);
    expect(parsed(await fixtureClient.rpc('consume_telegram_link_token', { p_token: token, p_chat_id: chatId }), z.string())).toBeTruthy();
    // Single use.
    expect((await fixtureClient.rpc('consume_telegram_link_token', { p_token: token, p_chat_id: chatId })).data).toBeNull();
    expect(parsed(await editor.client.from('telegram_links').select('chat_id').single(), z.object({ chat_id: z.number() })).chat_id).toBe(chatId);
    // Other users cannot see the link.
    expect(parsed(await viewer.client.from('telegram_links').select('chat_id'), z.array(z.unknown()))).toEqual([]);

    // Deadlines exactly 3 WIB days from "today" (16:59 UTC = 23:59 WIB).
    const today = wibDate(new Date());
    const target = new Date(`${today}T16:59:00Z`);
    target.setUTCDate(target.getUTCDate() + 3);
    const start = new Date(target.getTime() - 7 * 86400000).toISOString();
    const end = target.toISOString();
    const { competition, stages } = await createCompetition({}, [
      { name: 'Pendaftaran', type: 'registration', is_attendance_required: false, start_date: start, end_date: end, is_free: true, price_idr: 0, price_note: null, sort_order: 0 },
      { name: 'Submisi', type: 'submission', is_attendance_required: false, start_date: start, end_date: end, is_free: true, price_idr: 0, price_note: null, sort_order: 1 },
    ]);
    const [regStage, subStage] = stages;

    const due = async () => {
      const res = parsed(await fixtureClient.rpc('due_telegram_reminders', { p_today: today }),
        z.array(z.object({ user_id: z.string(), stage_id: z.string(), kind: z.string() }).passthrough()));
      return res.filter((r) => r.user_id === editor.id).map((r) => `${r.kind}:${r.stage_id}`).sort();
    };

    parsed(await editor.client.rpc('upsert_user_competition', { p_competition_id: competition.id, p_patch: {} }), idSchema);
    expect(await due()).toEqual([`registration:${regStage.id}`, `submission:${subStage.id}`].sort());

    parsed(await editor.client.rpc('upsert_user_competition', { p_competition_id: competition.id, p_patch: { progress_status: 'registered' } }), idSchema);
    expect(await due()).toEqual([`submission:${subStage.id}`]);

    // Logged reminders are not selected again.
    expect((await fixtureClient.from('telegram_reminder_log').insert({ user_id: editor.id, stage_id: subStage.id, kind: 'submission' })).error).toBeNull();
    expect(await due()).toEqual([]);
    expect((await fixtureClient.from('telegram_reminder_log').delete().eq('user_id', editor.id)).error).toBeNull();

    parsed(await editor.client.rpc('upsert_user_competition', { p_competition_id: competition.id, p_patch: { progress_status: 'submitted' } }), idSchema);
    expect(await due()).toEqual([]);

    // Disabled reminders select nothing; unlink removes the row.
    parsed(await editor.client.rpc('upsert_user_competition', { p_competition_id: competition.id, p_patch: { progress_status: 'preparing_submission' } }), idSchema);
    expect((await editor.client.rpc('set_telegram_reminders', { p_enabled: false })).error).toBeNull();
    expect(await due()).toEqual([]);
    expect((await editor.client.rpc('unlink_telegram')).error).toBeNull();
    expect(parsed(await editor.client.from('telegram_links').select('chat_id'), z.array(z.unknown()))).toEqual([]);
  });
});

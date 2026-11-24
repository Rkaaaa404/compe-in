import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { CompetitionWithStages, JoinedCompetition } from '@/types';

vi.mock('@/lib/services/competitions', () => ({
  searchCompetitions: vi.fn(),
  getCompetitionBySlug: vi.fn(),
  getCompetitionById: vi.fn(),
  getAllCompetitionsWithStages: vi.fn(),
}));
vi.mock('@/lib/services/user-competitions', () => ({ getUserCompetitions: vi.fn() }));
vi.mock('@/lib/services/telegram', () => ({ getTelegramLinkStatus: vi.fn() }));
vi.mock('@/lib/services/workspaces', () => ({ listMyWorkspaces: vi.fn() }));
vi.mock('@/lib/services/link-hubs', () => ({ listHubsForWorkspace: vi.fn(), getHub: vi.fn() }));
vi.mock('@/lib/ai/fetch-source', () => ({ fetchSourceText: vi.fn() }));
vi.mock('@/lib/ai/extract', () => ({ extractCompetition: vi.fn() }));
vi.mock('@/lib/ai/guidebook', () => ({ answerFromGuidebook: vi.fn() }));

import { createAgentTools } from '@/lib/ai/agent-tools';
import * as competitions from '@/lib/services/competitions';
import { getUserCompetitions } from '@/lib/services/user-competitions';
import { getTelegramLinkStatus } from '@/lib/services/telegram';
import { listMyWorkspaces } from '@/lib/services/workspaces';
import { listHubsForWorkspace } from '@/lib/services/link-hubs';
import { fetchSourceText } from '@/lib/ai/fetch-source';
import { extractCompetition } from '@/lib/ai/extract';
import { answerFromGuidebook } from '@/lib/ai/guidebook';

const opts = { toolCallId: 't', messages: [], context: {} };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const run = async (t: any, input: unknown) => t.execute(input, opts);

const C_ID = '11111111-1111-4111-8111-111111111111';
const STAGE_ID = '22222222-2222-4222-8222-222222222222';
const WS_ID = '33333333-3333-4333-8333-333333333333';

const comp = {
  id: C_ID,
  name: 'DBS AI Camp',
  slug: 'dbs-ai-camp',
  status: 'open',
  guidebook_url: 'https://example.com/guide.pdf',
  website_url: null,
  stages: [{ id: STAGE_ID, name: 'Final Project', type: 'submission' }],
} as unknown as CompetitionWithStages;

const joinedComp = {
  competition: comp,
  stages: comp.stages,
  user_competition: { progress_status: 'registered', current_stage_id: null },
  current_stage: null,
} as unknown as JoinedCompetition;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(competitions.getCompetitionBySlug).mockResolvedValue(null);
  vi.mocked(competitions.getCompetitionById).mockResolvedValue(null);
  vi.mocked(competitions.searchCompetitions).mockResolvedValue([]);
  vi.mocked(getUserCompetitions).mockResolvedValue([]);
});

describe('agent proposal tools', () => {
  it('proposeFollow resolves a name via search and returns a follow card', async () => {
    vi.mocked(competitions.searchCompetitions).mockResolvedValue([{ id: C_ID, name: 'DBS AI Camp', slug: 'dbs-ai-camp' }] as never);
    vi.mocked(competitions.getCompetitionById).mockResolvedValue(comp);
    const out = await run(createAgentTools('u1').proposeFollow, { competition: 'ai camp dbs' });
    expect(out).toMatchObject({
      ok: true,
      action: { kind: 'follow', competitionId: C_ID, competitionName: 'DBS AI Camp' },
    });
    expect(out.note).toContain('BELUM berubah');
  });

  it('proposeFollow refuses unknown, ambiguous and already-followed competitions', async () => {
    const tools = createAgentTools('u1');
    expect(await run(tools.proposeFollow, { competition: 'nope' })).toMatchObject({ ok: false });

    vi.mocked(competitions.searchCompetitions).mockResolvedValue([
      { id: 'a', name: 'Hack A', slug: 'a' },
      { id: 'b', name: 'Hack B', slug: 'b' },
    ] as never);
    expect(await run(tools.proposeFollow, { competition: 'hack' })).toMatchObject({
      ok: false,
      candidates: [{ slug: 'a' }, { slug: 'b' }],
    });

    vi.mocked(competitions.getCompetitionBySlug).mockResolvedValue(comp);
    vi.mocked(getUserCompetitions).mockResolvedValue([joinedComp]);
    expect(await run(createAgentTools('u1').proposeFollow, { competition: 'dbs-ai-camp' })).toMatchObject({
      ok: false,
      message: expect.stringContaining('sudah mengikuti'),
    });
  });

  it('status and stage proposals only work on followed competitions', async () => {
    expect(await run(createAgentTools('u1').proposeStatusChange, { competition: 'DBS AI Camp', status: 'submitted' })).toMatchObject({ ok: false });

    vi.mocked(getUserCompetitions).mockResolvedValue([joinedComp]);
    const tools = createAgentTools('u1');
    expect(await run(tools.proposeStatusChange, { competition: 'dbs ai', status: 'submitted' })).toMatchObject({
      ok: true,
      action: { kind: 'set_status', from: 'registered', to: 'submitted' },
    });
    expect(await run(tools.proposeStageChange, { competition: 'DBS AI Camp', stage: 'final' })).toMatchObject({
      ok: true,
      action: { kind: 'set_stage', stageId: STAGE_ID, stageName: 'Final Project', fromStageName: null },
    });
    expect(await run(tools.proposeStageChange, { competition: 'DBS AI Camp', stage: 'Semifinal' })).toMatchObject({
      ok: false,
      available_stages: ['Final Project'],
    });
  });

  it('telegram proposal requires a linked account', async () => {
    vi.mocked(getTelegramLinkStatus).mockResolvedValue({ linked: false, remindersEnabled: false, linkedAt: null });
    expect(await run(createAgentTools('u1').proposeTelegramReminders, { enabled: true })).toMatchObject({ ok: false });
    vi.mocked(getTelegramLinkStatus).mockResolvedValue({ linked: true, remindersEnabled: false, linkedAt: null });
    expect(await run(createAgentTools('u1').proposeTelegramReminders, { enabled: true })).toMatchObject({
      ok: true,
      action: { kind: 'telegram_reminders', enabled: true },
    });
  });

  it('proposeAddHubLink rejects viewers and unsafe URLs', async () => {
    vi.mocked(competitions.getCompetitionBySlug).mockResolvedValue(comp);
    vi.mocked(listHubsForWorkspace).mockResolvedValue([]);
    vi.mocked(listMyWorkspaces).mockResolvedValue({
      workspaces: [{ id: WS_ID, name: 'Tim Garuda', kind: 'team', role: 'viewer' }],
      members: [],
    } as never);
    const tools = createAgentTools('u1');
    const input = { workspace: 'garuda', competition: 'dbs-ai-camp', label: 'Repo', url: 'https://github.com/x/y' };
    expect(await run(tools.proposeAddHubLink, input)).toMatchObject({ ok: false, message: expect.stringContaining('viewer') });
    expect(await run(tools.proposeAddHubLink, { ...input, url: 'javascript:alert(1)' })).toMatchObject({ ok: false });

    vi.mocked(listMyWorkspaces).mockResolvedValue({
      workspaces: [{ id: WS_ID, name: 'Tim Garuda', kind: 'team', role: 'editor' }],
      members: [],
    } as never);
    expect(await run(createAgentTools('u1').proposeAddHubLink, input)).toMatchObject({
      ok: true,
      action: { kind: 'add_hub_link', workspaceId: WS_ID, hubId: null, url: 'https://github.com/x/y', category: 'other' },
    });
  });
});

describe('agent import, guidebook and attachment tools', () => {
  it('draftCompetitionFromUrl returns an import card with the source URL', async () => {
    vi.mocked(fetchSourceText).mockResolvedValue('Lomba X pendaftaran 1-10 Desember');
    vi.mocked(extractCompetition).mockResolvedValue({ name: 'Lomba X', category: 'hackathon', stages: [] } as never);
    const out = await run(createAgentTools('u1').draftCompetitionFromUrl, { url: 'https://lomba.example/x' });
    expect(out).toMatchObject({
      ok: true,
      action: { kind: 'import_draft', draft: { name: 'Lomba X', source_url: 'https://lomba.example/x' } },
    });
  });

  it('only exposes the attachment tool when an image was sent', () => {
    expect('draftCompetitionFromAttachment' in createAgentTools('u1')).toBe(false);
    expect('draftCompetitionFromAttachment' in createAgentTools('u1', { dataUrl: 'data:image/png;base64,AA', mediaType: 'image/png' })).toBe(true);
  });

  it('askGuidebook prefers the guidebook URL and reports when none exists', async () => {
    vi.mocked(competitions.getCompetitionBySlug).mockResolvedValue(comp);
    vi.mocked(answerFromGuidebook).mockResolvedValue({ answer: 'Maks 3 orang', source_url: comp.guidebook_url!, source_kind: 'pdf' });
    const out = await run(createAgentTools('u1').askGuidebook, { competition: 'dbs-ai-camp', question: 'maksimal anggota?' });
    expect(answerFromGuidebook).toHaveBeenCalledWith(comp.guidebook_url, 'maksimal anggota?', 'DBS AI Camp', undefined);
    expect(out).toMatchObject({ ok: true, answer: 'Maks 3 orang', used_guidebook: true });

    vi.mocked(competitions.getCompetitionBySlug).mockResolvedValue({ ...comp, guidebook_url: null } as CompetitionWithStages);
    expect(await run(createAgentTools('u1').askGuidebook, { competition: 'dbs-ai-camp', question: 'syarat?' })).toMatchObject({ ok: false });
  });
});

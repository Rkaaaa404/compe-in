import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  createTestUser,
  cleanupTestUser,
  getAdminClient,
  getAnonClient,
  type TestUser,
} from './helpers';

describe('Workspace Project Management Integration Suite', { timeout: 120_000 }, () => {
  const adminClient = getAdminClient();
  const anonClient = getAnonClient();

  const createdUserIds: string[] = [];
  const createdCompIds: string[] = [];

  // Helper to create catalog competition
  async function createCatalogCompetition(name: string, createdBy: string): Promise<string> {
    const slug = `comp-${Math.random().toString(36).substring(2, 8)}`;
    const { data, error } = await adminClient
      .from('competitions')
      .insert({
        name,
        slug,
        category: 'hackathon',
        level: 'national',
        created_by: createdBy,
      })
      .select('id')
      .single();

    if (error || !data) {
      throw new Error(`Failed to create competition fixture: ${error?.message}`);
    }
    createdCompIds.push(data.id);
    return data.id;
  }

  afterAll(async () => {
    // Cleanup users (will cascade their workspaces and projects)
    for (const uid of createdUserIds) {
      await cleanupTestUser(uid);
    }
    // Cleanup catalog competitions
    for (const cid of createdCompIds) {
      try {
        await adminClient.from('competitions').delete().eq('id', cid);
      } catch {
        // ignore
      }
    }
  });

  // ---------------------------------------------------------------------------
  // Scenario 1: Permission, privacy, and revocation
  // ---------------------------------------------------------------------------
  it('Scenario 1: permissions, privacy boundaries, and revocation', async () => {
    const userA = await createTestUser('uA');
    const userB = await createTestUser('uB');
    const userV = await createTestUser('uV');
    const userC = await createTestUser('uC', 'admin'); // Global catalog admin, outsider to Team A
    createdUserIds.push(userA.id, userB.id, userV.id, userC.id);

    const compId = await createCatalogCompetition('Hackathon Nasional 2026', userA.id);

    // 1. User A creates Team A
    const { data: teamWsData, error: teamWsErr } = await userA.client.rpc(
      'create_team_workspace',
      { p_name: 'Team Alpha' }
    );
    expect(teamWsErr).toBeNull();
    const teamWsId = teamWsData.id;

    // 2. Add B as editor, V as viewer
    await adminClient.from('workspace_members').insert([
      { workspace_id: teamWsId, user_id: userB.id, role: 'editor' },
      { workspace_id: teamWsId, user_id: userV.id, role: 'viewer' },
    ]);

    // 3. User A joins competition with private notes and fee in personal enrollment
    await adminClient.from('user_competitions').insert({
      user_id: userA.id,
      competition_id: compId,
      fee_paid_idr: 150000,
      notes: 'Private strategy notes for User A',
    });

    // Verify User A personal workspace has a project for compId
    const { data: personalWs } = await adminClient
      .from('workspaces')
      .select('id')
      .eq('owner_id', userA.id)
      .eq('kind', 'personal')
      .single();
    expect(personalWs).toBeDefined();

    const { data: personalProj } = await adminClient
      .from('work_items')
      .select('*')
      .eq('workspace_id', personalWs!.id)
      .eq('competition_id', compId)
      .single();
    expect(personalProj).toBeDefined();

    // 4. In Team A, User A creates a team project
    const projId = crypto.randomUUID();
    const { data: teamPlanResult, error: teamPlanErr } = await userA.client.rpc(
      'plan_workspace_change',
      {
        p_workspace_id: teamWsId,
        p_expected_revision: 0,
        p_command: {
          type: 'create_project',
          item_id: projId,
          competition_id: compId,
        },
        p_apply: true,
      }
    );
    expect(teamPlanErr).toBeNull();
    expect(teamPlanResult.revision).toBe(1);

    // 5. User B (Editor) can read and add tasks in Team A
    const taskId = crypto.randomUUID();
    const { error: bTaskErr } = await userB.client.rpc('plan_workspace_change', {
      p_workspace_id: teamWsId,
      p_expected_revision: 1,
      p_command: {
        type: 'create_task',
        item_id: taskId,
        parent_id: projId,
        title: 'Task by B',
        assignee_id: userB.id,
        start_date: '2026-11-01',
        end_date: '2026-11-03',
      },
      p_apply: true,
    });
    expect(bTaskErr).toBeNull();

    // 6. User B CANNOT read User A's personal project D or private registration notes
    const { data: bPersonalRead } = await userB.client
      .from('work_items')
      .select('*')
      .eq('id', personalProj!.id);
    expect(bPersonalRead).toHaveLength(0);

    const { data: bNotesRead } = await userB.client
      .from('user_competitions')
      .select('*')
      .eq('user_id', userA.id);
    expect(bNotesRead).toHaveLength(0);

    // 7. User V (Viewer) reads team overview, but CANNOT mutate
    const { data: vOverview, error: vOverviewErr } = await userV.client.rpc(
      'get_project_overview',
      { p_workspace_id: teamWsId }
    );
    expect(vOverviewErr).toBeNull();
    expect(vOverview.items.length).toBeGreaterThanOrEqual(2);

    const { error: vMutateErr } = await userV.client.rpc('plan_workspace_change', {
      p_workspace_id: teamWsId,
      p_expected_revision: 2,
      p_command: {
        type: 'create_task',
        item_id: crypto.randomUUID(),
        parent_id: projId,
        title: 'Task by Viewer',
      },
      p_apply: true,
    });
    expect(vMutateErr?.message).toContain('FORBIDDEN');

    // 8. Anonymous and Outsider User C (even with admin role) have NO access to Team A
    const { error: anonErr } = await anonClient.rpc('get_project_overview', {
      p_workspace_id: teamWsId,
    });
    expect(anonErr).toBeDefined();

    const { error: cErr } = await userC.client.rpc('get_project_overview', {
      p_workspace_id: teamWsId,
    });
    expect(cErr?.message).toContain('WORKSPACE_NOT_FOUND');

    // 9. Direct PostgREST table writes fail even for editor B
    const { error: directWriteErr } = await userB.client.from('work_items').insert({
      workspace_id: teamWsId,
      kind: 'task',
      project_id: projId,
      parent_id: projId,
      title: 'Hacked Direct Task',
    });
    expect(directWriteErr).toBeDefined();

    // 10. User A removes User B from Team A
    const { error: removeErr } = await userA.client.rpc('manage_workspace', {
      p_workspace_id: teamWsId,
      p_expected_revision: 2,
      p_command: { type: 'remove_member', user_id: userB.id },
    });
    expect(removeErr).toBeNull();

    // Verify B's session immediately loses read and write access
    const { error: bRevokedReadErr } = await userB.client.rpc('get_project_overview', {
      p_workspace_id: teamWsId,
    });
    expect(bRevokedReadErr?.message).toContain('WORKSPACE_NOT_FOUND');

    const { error: bRevokedWriteErr } = await userB.client.rpc('plan_workspace_change', {
      p_workspace_id: teamWsId,
      p_expected_revision: 3,
      p_command: {
        type: 'create_task',
        item_id: crypto.randomUUID(),
        parent_id: projId,
        title: 'Task after removal',
      },
      p_apply: true,
    });
    expect(bRevokedWriteErr?.message).toContain('FORBIDDEN');

    // Verify task created by B survives, but B's assignee_id is now NULL
    const { data: survivingTask } = await adminClient
      .from('work_items')
      .select('*')
      .eq('id', taskId)
      .single();
    expect(survivingTask).toBeDefined();
    expect(survivingTask.assignee_id).toBeNull();
  });

  // ---------------------------------------------------------------------------
  // Scenario 2: Invitation atomicity and security
  // ---------------------------------------------------------------------------
  it('Scenario 2: invitation atomicity, single-use race, and role bounds', async () => {
    const owner = await createTestUser('invOwner');
    const user1 = await createTestUser('invU1');
    const user2 = await createTestUser('invU2');
    createdUserIds.push(owner.id, user1.id, user2.id);

    // Create Team
    const { data: teamWs } = await owner.client.rpc('create_team_workspace', {
      p_name: 'Invite Test Team',
    });
    const wsId = teamWs.id;

    // Verify cannot create invitation on personal workspace
    const { data: pWs } = await adminClient
      .from('workspaces')
      .select('id')
      .eq('owner_id', owner.id)
      .eq('kind', 'personal')
      .single();

    const { error: personalInvErr } = await owner.client.rpc('create_workspace_invitation', {
      p_workspace_id: pWs!.id,
      p_role: 'editor',
    });
    expect(personalInvErr?.message).toContain('FORBIDDEN');

    // Owner creates single-use editor invitation
    const { data: invData, error: invErr } = await owner.client.rpc(
      'create_workspace_invitation',
      {
        p_workspace_id: wsId,
        p_role: 'editor',
      }
    );
    expect(invErr).toBeNull();
    const token = invData.token;
    expect(token).toBeDefined();
    expect(token.length).toBe(64); // 32 bytes in hex

    // Inspection check before accept
    const { data: inspected, error: inspectErr } = await user1.client.rpc(
      'inspect_workspace_invitation',
      { p_token: token }
    );
    expect(inspectErr).toBeNull();
    expect(inspected.workspace_name).toBe('Invite Test Team');
    expect(inspected.role).toBe('editor');

    // Race two users concurrently accepting the same single-use token
    const [res1, res2] = await Promise.allSettled([
      user1.client.rpc('accept_workspace_invitation', { p_token: token }),
      user2.client.rpc('accept_workspace_invitation', { p_token: token }),
    ]);

    const successes = [res1, res2].filter(
      (r) => r.status === 'fulfilled' && !r.value.error
    );
    const failures = [res1, res2].filter(
      (r) =>
        r.status === 'rejected' || (r.status === 'fulfilled' && r.value.error)
    );

    // Exactly one winner joined!
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    // Identify winner and loser
    const winnerUser = (res1.status === 'fulfilled' && !res1.value.error) ? user1 : user2;
    const loserUser = winnerUser.id === user1.id ? user2 : user1;

    // Loser retry fails
    const { error: loserRetryErr } = await loserUser.client.rpc('accept_workspace_invitation', {
      p_token: token,
    });
    expect(loserRetryErr?.message).toContain('WORKSPACE_NOT_FOUND');

    // Winner retry is idempotent and returns current membership
    const { data: winnerRetry, error: winnerRetryErr } = await winnerUser.client.rpc(
      'accept_workspace_invitation',
      { p_token: token }
    );
    expect(winnerRetryErr).toBeNull();
    expect(winnerRetry.success).toBe(true);

    // Winner removed cannot rejoin using consumed token
    await adminClient
      .from('workspace_members')
      .delete()
      .eq('workspace_id', wsId)
      .eq('user_id', winnerUser.id);

    const { error: rejoinErr } = await winnerUser.client.rpc('accept_workspace_invitation', {
      p_token: token,
    });
    expect(rejoinErr?.message).toContain('WORKSPACE_NOT_FOUND');
  });

  // ---------------------------------------------------------------------------
  // Scenario 3: Scheduling, push-only calendar logic, and concurrency
  // ---------------------------------------------------------------------------
  it('Scenario 3: calendar-day push-only scheduling, locks, and revision concurrency', async () => {
    const owner = await createTestUser('schedOwner');
    createdUserIds.push(owner.id);

    const compId = await createCatalogCompetition('Hackathon Scheduling Test', owner.id);

    const { data: ws } = await owner.client.rpc('create_team_workspace', {
      p_name: 'Schedule Team',
    });
    const wsId = ws.id;

    const projId = crypto.randomUUID();
    const leafA = crypto.randomUUID();
    const leafB = crypto.randomUUID();
    const leafC = crypto.randomUUID();
    const leafD = crypto.randomUUID();

    // Create project root
    await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 0,
      p_command: { type: 'create_project', item_id: projId, competition_id: compId },
      p_apply: true,
    });

    // Create Leaf A: Nov 1–3, 2026
    await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 1,
      p_command: {
        type: 'create_task',
        item_id: leafA,
        parent_id: projId,
        title: 'Task A',
        start_date: '2026-11-01',
        end_date: '2026-11-03',
      },
      p_apply: true,
    });

    // Create Leaf B: Nov 2–3, 2026 (duration = 2 days)
    await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 2,
      p_command: {
        type: 'create_task',
        item_id: leafB,
        parent_id: projId,
        title: 'Task B',
        start_date: '2026-11-02',
        end_date: '2026-11-03',
      },
      p_apply: true,
    });

    // Create Leaf C: Nov 4, 2026 (duration = 1 day)
    await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 3,
      p_command: {
        type: 'create_task',
        item_id: leafC,
        parent_id: projId,
        title: 'Task C',
        start_date: '2026-11-04',
        end_date: '2026-11-04',
      },
      p_apply: true,
    });

    // Create Independent Leaf D: Nov 2–4, 2026
    await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 4,
      p_command: {
        type: 'create_task',
        item_id: leafD,
        parent_id: projId,
        title: 'Task D (Independent)',
        start_date: '2026-11-02',
        end_date: '2026-11-04',
      },
      p_apply: true,
    });

    // 1. Add dependency A -> B:
    // A finishes Nov 3. B must start at max(Nov 2, Nov 3 + 1 day = Nov 4).
    // B duration is 2 days -> Nov 4–5.
    const { data: addDepResult } = await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 5,
      p_command: {
        type: 'add_dependency',
        predecessor_id: leafA,
        successor_id: leafB,
      },
      p_apply: true,
    });

    const bAfterDep = addDepResult.items.find((i: { id: string }) => i.id === leafB);
    expect(bAfterDep.start_date).toBe('2026-11-04');
    expect(bAfterDep.end_date).toBe('2026-11-05');

    // 2. Add dependency B -> C:
    // B finishes Nov 5. C must start Nov 6. Duration 1 -> Nov 6–6.
    const { data: addDepCResult } = await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 6,
      p_command: {
        type: 'add_dependency',
        predecessor_id: leafB,
        successor_id: leafC,
      },
      p_apply: true,
    });

    const cAfterDep = addDepCResult.items.find((i: { id: string }) => i.id === leafC);
    expect(cAfterDep.start_date).toBe('2026-11-06');
    expect(cAfterDep.end_date).toBe('2026-11-06');

    // Independent D remains untouched: Nov 2–4
    const dItem = addDepCResult.items.find((i: { id: string }) => i.id === leafD);
    expect(dItem.start_date).toBe('2026-11-02');
    expect(dItem.end_date).toBe('2026-11-04');

    // 3. Extend A to Nov 5:
    // A: Nov 1–5.
    // B: pushed to Nov 6–7 (duration 2).
    // C: pushed to Nov 8–8 (duration 1).
    const { data: extendAResult } = await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 7,
      p_command: {
        type: 'update_item',
        item_id: leafA,
        patch: { end_date: '2026-11-05' },
      },
      p_apply: true,
    });

    const bAfterExtend = extendAResult.items.find((i: { id: string }) => i.id === leafB);
    expect(bAfterExtend.start_date).toBe('2026-11-06');
    expect(bAfterExtend.end_date).toBe('2026-11-07');

    const cAfterExtend = extendAResult.items.find((i: { id: string }) => i.id === leafC);
    expect(cAfterExtend.start_date).toBe('2026-11-08');
    expect(cAfterExtend.end_date).toBe('2026-11-08');

    // 4. Shorten A back to Nov 2 or remove A -> B: B and C STAY PUT (no pull-forward!)
    const { data: removeDepResult } = await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 8,
      p_command: {
        type: 'remove_dependency',
        predecessor_id: leafA,
        successor_id: leafB,
      },
      p_apply: true,
    });

    const bAfterRemove = removeDepResult.items.find((i: { id: string }) => i.id === leafB);
    expect(bAfterRemove.start_date).toBe('2026-11-06');
    expect(bAfterRemove.end_date).toBe('2026-11-07');

    // 5. Concurrency test: two edits with same revision
    const [edit1, edit2] = await Promise.allSettled([
      owner.client.rpc('plan_workspace_change', {
        p_workspace_id: wsId,
        p_expected_revision: 9,
        p_command: { type: 'update_item', item_id: leafD, patch: { title: 'Edit 1' } },
        p_apply: true,
      }),
      owner.client.rpc('plan_workspace_change', {
        p_workspace_id: wsId,
        p_expected_revision: 9,
        p_command: { type: 'update_item', item_id: leafD, patch: { title: 'Edit 2' } },
        p_apply: true,
      }),
    ]);

    const editSuccess = [edit1, edit2].filter((r) => r.status === 'fulfilled' && !r.value.error);
    const editConflict = [edit1, edit2].filter(
      (r) => r.status === 'rejected' || (r.status === 'fulfilled' && r.value.error?.message?.includes('STALE_REVISION'))
    );
    expect(editSuccess).toHaveLength(1);
    expect(editConflict).toHaveLength(1);

    // 6. Locked task conflict: mark C in_progress, then try to push B so it pushes C -> MUST FAIL!
    // Get latest revision
    const { data: wsLatest } = await adminClient.from('workspaces').select('revision').eq('id', wsId).single();
    const currRev = wsLatest!.revision;

    // Mark C in_progress
    await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: currRev,
      p_command: { type: 'update_item', item_id: leafC, patch: { status: 'in_progress', progress: 20 } },
      p_apply: true,
    });

    // Attempt to push B so it finishes on Nov 10 (which would require pushing C past Nov 8)
    const { error: lockConflictErr } = await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: currRev + 1,
      p_command: { type: 'update_item', item_id: leafB, patch: { end_date: '2026-11-10' } },
      p_apply: true,
    });
    expect(lockConflictErr?.message).toContain('LOCKED_TASK_CONFLICT');

    // Verify zero partial shifts occurred on failure: C is still Nov 8
    const { data: cUnshifted } = await adminClient.from('work_items').select('*').eq('id', leafC).single();
    expect(cUnshifted.start_date).toBe('2026-11-08');
  });

  // ---------------------------------------------------------------------------
  // Scenario 4: Hierarchy, graph cycles, and progress rollups
  // ---------------------------------------------------------------------------
  it('Scenario 4: hierarchy nesting, cycle rejection, and leaf progress rollups', async () => {
    const owner = await createTestUser('hierOwner');
    createdUserIds.push(owner.id);

    const compId = await createCatalogCompetition('Hierarchy & Rollup Test', owner.id);

    const { data: ws } = await owner.client.rpc('create_team_workspace', {
      p_name: 'Hierarchy Team',
    });
    const wsId = ws.id;

    const projId = crypto.randomUUID();
    const leaf1 = crypto.randomUUID();
    const groupId = crypto.randomUUID();
    const leaf2 = crypto.randomUUID();
    const leaf3 = crypto.randomUUID();
    const leaf4 = crypto.randomUUID();

    // Create Project Root
    await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 0,
      p_command: { type: 'create_project', item_id: projId, competition_id: compId },
      p_apply: true,
    });

    // Create Leaf 1: Done (100%)
    await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 1,
      p_command: {
        type: 'create_task',
        item_id: leaf1,
        parent_id: projId,
        title: 'Leaf 1 (Done)',
        start_date: '2026-11-01',
        end_date: '2026-11-02',
      },
      p_apply: true,
    });
    await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 2,
      p_command: {
        type: 'update_item',
        item_id: leaf1,
        patch: { status: 'done' },
      },
      p_apply: true,
    });

    // Wrap Leaf 2 under Group:
    // Create Leaf 2 under projId
    await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 3,
      p_command: {
        type: 'create_task',
        item_id: leaf2,
        parent_id: projId,
        title: 'Leaf 2',
        start_date: '2026-11-03',
        end_date: '2026-11-04',
      },
      p_apply: true,
    });

    // Wrap Leaf 2 into Group
    await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 4,
      p_command: {
        type: 'wrap_task',
        item_id: leaf2,
        group_id: groupId,
        title: 'Group of 3',
      },
      p_apply: true,
    });

    // Create Leaf 3 and Leaf 4 under Group
    await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 5,
      p_command: {
        type: 'create_task',
        item_id: leaf3,
        parent_id: groupId,
        title: 'Leaf 3',
        start_date: '2026-11-05',
        end_date: '2026-11-06',
      },
      p_apply: true,
    });

    const { data: addLeaf4Result } = await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 6,
      p_command: {
        type: 'create_task',
        item_id: leaf4,
        parent_id: groupId,
        title: 'Leaf 4',
        start_date: '2026-11-07',
        end_date: '2026-11-08',
      },
      p_apply: true,
    });

    // Rollup check:
    // Root has 1 done leaf (100) + 3 todo leaves (0, 0, 0) = 4 leaves total.
    // Progress = floor(100 / 4) = 25%.
    // Group has 3 todo leaves = 0%.
    const rootRow = addLeaf4Result.items.find((i: { id: string }) => i.id === projId);
    const groupRow = addLeaf4Result.items.find((i: { id: string }) => i.id === groupId);

    expect(rootRow.leaf_count).toBe(4);
    expect(rootRow.progress).toBe(25);
    expect(rootRow.status).toBe('in_progress');
    expect(rootRow.start_date).toBe('2026-11-01');
    expect(rootRow.end_date).toBe('2026-11-08');

    expect(groupRow.leaf_count).toBe(3);
    expect(groupRow.progress).toBe(0);
    expect(groupRow.status).toBe('todo');

    // Update one nested leaf (leaf 3) to 50%:
    // Total leaf progress: 100 + 0 + 50 + 0 = 150.
    // Root progress: floor(150 / 4) = 37%.
    const { data: updateLeaf3Result } = await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 7,
      p_command: {
        type: 'update_item',
        item_id: leaf3,
        patch: { progress: 50 },
      },
      p_apply: true,
    });

    const rootAfterLeaf3 = updateLeaf3Result.items.find((i: { id: string }) => i.id === projId);
    expect(rootAfterLeaf3.progress).toBe(37);

    // Reject cycle: add dependency from Group -> Leaf 1 (since Leaf 1 -> Leaf 2 would cycle)
    // First link Leaf 1 -> Group
    await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 8,
      p_command: {
        type: 'add_dependency',
        predecessor_id: leaf1,
        successor_id: groupId,
      },
      p_apply: true,
    });

    // Now try to link Leaf 4 -> Leaf 1 -> MUST BE REJECTED with DEPENDENCY_CYCLE
    const { error: cycleErr } = await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 9,
      p_command: {
        type: 'add_dependency',
        predecessor_id: leaf4,
        successor_id: leaf1,
      },
      p_apply: true,
    });
    expect(cycleErr?.message).toContain('DEPENDENCY_CYCLE');

    // Reject self-parenting and reparenting under descendant
    const { error: selfParentErr } = await owner.client.rpc('plan_workspace_change', {
      p_workspace_id: wsId,
      p_expected_revision: 9,
      p_command: {
        type: 'reparent_task',
        item_id: groupId,
        parent_id: leaf3,
      },
      p_apply: true,
    });
    expect(selfParentErr?.message).toContain('INVALID_HIERARCHY');
  });

  // ---------------------------------------------------------------------------
  // Scenario 5: Explicit sharing and catalog deletion survival
  // ---------------------------------------------------------------------------
  it('Scenario 5: explicit project move and catalog survival', async () => {
    const ownerA = await createTestUser('moveOwnerA');
    const memberB = await createTestUser('moveMemberB');
    createdUserIds.push(ownerA.id, memberB.id);

    const compId = await createCatalogCompetition('Move & Catalog Survival Comp', ownerA.id);

    // 1. User A creates Team A, B is editor
    const { data: teamA } = await ownerA.client.rpc('create_team_workspace', {
      p_name: 'Move Target Team',
    });
    const teamAId = teamA.id;
    await adminClient.from('workspace_members').insert({
      workspace_id: teamAId,
      user_id: memberB.id,
      role: 'editor',
    });

    // 2. User A joins competition in personal workspace
    await adminClient.from('user_competitions').insert({
      user_id: ownerA.id,
      competition_id: compId,
      fee_paid_idr: 75000,
      notes: 'Confidential personal notes',
    });

    const { data: pWs } = await adminClient
      .from('workspaces')
      .select('id, revision')
      .eq('owner_id', ownerA.id)
      .eq('kind', 'personal')
      .single();
    const personalWsId = pWs!.id;

    const { data: personalProj } = await adminClient
      .from('work_items')
      .select('id')
      .eq('workspace_id', personalWsId)
      .eq('competition_id', compId)
      .single();
    const personalProjId = personalProj!.id;

    // Add a task under personal project
    const pTaskId = crypto.randomUUID();
    await adminClient.from('work_items').insert({
      id: pTaskId,
      workspace_id: personalWsId,
      kind: 'task',
      project_id: personalProjId,
      parent_id: personalProjId,
      title: 'Secret Personal Task',
      start_date: '2026-11-10',
      end_date: '2026-11-12',
      status: 'todo',
      progress: 0,
    });

    // User B cannot see personalProjId
    const { data: bInitialSee } = await memberB.client
      .from('work_items')
      .select('*')
      .eq('id', pTaskId);
    expect(bInitialSee).toHaveLength(0);

    // 3. Move personal project to Team A
    const { data: moveResult, error: moveErr } = await ownerA.client.rpc(
      'move_personal_project',
      {
        p_project_id: personalProjId,
        p_target_workspace_id: teamAId,
        p_source_revision: pWs!.revision,
        p_target_revision: 0,
        p_apply: true,
      }
    );
    expect(moveErr).toBeNull();
    expect(moveResult.success).toBe(true);
    expect(moveResult.task_count).toBe(2); // root + task

    // Verify task IDs, dates, progress are stable and now in Team A
    const { data: bNowSee } = await memberB.client
      .from('work_items')
      .select('*')
      .eq('id', pTaskId)
      .single();
    expect(bNowSee).toBeDefined();
    expect(bNowSee.workspace_id).toBe(teamAId);
    expect(bNowSee.title).toBe('Secret Personal Task');
    expect(bNowSee.start_date).toBe('2026-11-10');

    // Verify personal enrollment notes and fees are STILL strictly private
    const { data: bNotesAttempt } = await memberB.client
      .from('user_competitions')
      .select('*')
      .eq('user_id', ownerA.id);
    expect(bNotesAttempt).toHaveLength(0);

    // 4. Catalog fixture deletion survival:
    // Delete catalog competition row
    await adminClient.from('competitions').delete().eq('id', compId);

    // Assert detached project root and its tasks SURVIVE in Team A with competition_id = null!
    const { data: survivingTeamProj } = await adminClient
      .from('work_items')
      .select('*')
      .eq('id', personalProjId)
      .single();
    expect(survivingTeamProj).toBeDefined();
    expect(survivingTeamProj.competition_id).toBeNull();
    expect(survivingTeamProj.title).toBe('Move & Catalog Survival Comp');

    const { data: survivingTeamTask } = await adminClient
      .from('work_items')
      .select('*')
      .eq('id', pTaskId)
      .single();
    expect(survivingTeamTask).toBeDefined();
    expect(survivingTeamTask.title).toBe('Secret Personal Task');
  });

  // ---------------------------------------------------------------------------
  // Scenario 6: Participation and backfill boundaries
  // ---------------------------------------------------------------------------
  it('Scenario 6: enrollment triggers, unjoin survival, and distinct roots', async () => {
    const user = await createTestUser('enrollUser');
    createdUserIds.push(user.id);

    const compId = await createCatalogCompetition('Enrollment Boundary Comp', user.id);

    // 1. Verify user was created with a personal workspace
    const { data: pWs } = await adminClient
      .from('workspaces')
      .select('*')
      .eq('owner_id', user.id)
      .eq('kind', 'personal')
      .single();
    expect(pWs).toBeDefined();
    expect(pWs.name).toBe('Personal');

    // 2. New enrollment creates exactly one personal project root
    const { data: joinData, error: joinErr } = await user.client.rpc('upsert_user_competition', {
      p_competition_id: compId,
      p_patch: { notes: 'First join' },
    });
    expect(joinErr).toBeNull();

    const { data: personalRoots } = await adminClient
      .from('work_items')
      .select('*')
      .eq('workspace_id', pWs.id)
      .eq('competition_id', compId);
    expect(personalRoots).toHaveLength(1);
    const rootId = personalRoots![0].id;

    // 3. Metadata UPSERT update does NOT create a duplicate root
    await user.client.rpc('upsert_user_competition', {
      p_competition_id: compId,
      p_patch: { fee_paid_idr: 50000, notes: 'Updated notes' },
    });

    const { data: personalRootsAfterUpdate } = await adminClient
      .from('work_items')
      .select('*')
      .eq('workspace_id', pWs.id)
      .eq('competition_id', compId);
    expect(personalRootsAfterUpdate).toHaveLength(1);

    // Add a private task under the root
    const taskId = crypto.randomUUID();
    await adminClient.from('work_items').insert({
      id: taskId,
      workspace_id: pWs.id,
      kind: 'task',
      project_id: rootId,
      parent_id: rootId,
      title: 'Persistent Personal Task',
    });

    // 4. Unjoin removes registration record but PRESERVES task plan
    await adminClient
      .from('user_competitions')
      .delete()
      .eq('user_id', user.id)
      .eq('competition_id', compId);

    const { data: rootsAfterUnjoin } = await adminClient
      .from('work_items')
      .select('*')
      .eq('id', rootId);
    expect(rootsAfterUnjoin).toHaveLength(1);

    const { data: taskAfterUnjoin } = await adminClient
      .from('work_items')
      .select('*')
      .eq('id', taskId);
    expect(taskAfterUnjoin).toHaveLength(1);
  });
});

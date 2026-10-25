import { requireUser } from '@/lib/supabase/auth';
import { ServiceError } from '@/lib/services/errors';
import type {
  ProjectFilters,
  ProjectOverview,
  Workspace,
  WorkspaceMember,
  WorkItem,
  WorkDependency,
  WorkspaceCommand,
  WorkspaceChangeResult,
  WorkspaceManagementCommand,
  WorkspaceInvitation,
  CreatedInvitation,
  InspectedInvitation,
  ProjectMoveResult,
} from '@/types/project-management';
import type { Stage } from '@/types';

/**
 * Maps known PostgreSQL exception messages / codes from our workspace RPCs
 * to structured ServiceErrors with stable status codes and details.code.
 */
export function mapDatabaseError(err: unknown): ServiceError {
  if (err instanceof ServiceError) return err;
  const rawMessage =
    err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
      ? err.message
      : 'Terjadi kesalahan basis data';

  // Check for prefixes like "LOCKED_TASK_CONFLICT: ..."
  const match = rawMessage.match(
    /\b(WORKSPACE_NOT_FOUND|FORBIDDEN|STALE_REVISION|PROJECT_ALREADY_EXISTS|EXTERNAL_DEPENDENCIES|LOCKED_TASK_CONFLICT|DEPENDENCY_CYCLE|DEPENDENCY_REQUIRES_SCHEDULE|INVALID_HIERARCHY|INVALID_PROGRESS)\b(?::\s*(.*))?/
  );

  if (match) {
    const code = match[1];
    const detail = match[2] ? match[2].trim() : rawMessage;

    switch (code) {
      case 'WORKSPACE_NOT_FOUND':
        return new ServiceError(404, detail, { code });
      case 'FORBIDDEN':
        return new ServiceError(403, detail, { code });
      case 'STALE_REVISION':
      case 'PROJECT_ALREADY_EXISTS':
      case 'EXTERNAL_DEPENDENCIES':
      case 'LOCKED_TASK_CONFLICT':
        return new ServiceError(409, detail, { code });
      case 'DEPENDENCY_CYCLE':
      case 'DEPENDENCY_REQUIRES_SCHEDULE':
      case 'INVALID_HIERARCHY':
      case 'INVALID_PROGRESS':
        return new ServiceError(400, detail, { code });
    }
  }

  return new ServiceError(500, rawMessage);
}

/**
 * Fetches authorized project overview from get_project_overview RPC,
 * and applies non-security filters in memory while preserving unfiltered rollups.
 */
export async function getProjectOverview(filters: ProjectFilters = {}): Promise<ProjectOverview> {
  const { user, supabase } = await requireUser();

  const { data, error } = await supabase.rpc('get_project_overview', {
    p_workspace_id: filters.workspace_id || null,
  });

  if (error) {
    throw mapDatabaseError(error);
  }

  const raw = data as {
    workspaces?: Workspace[];
    members?: WorkspaceMember[];
    items?: WorkItem[];
    dependencies?: WorkDependency[];
    official_stages?: Stage[];
  };

  const allWorkspaces = raw.workspaces || [];
  const allMembers = raw.members || [];
  const allItems = raw.items || [];
  const allDependencies = raw.dependencies || [];
  const allStages = raw.official_stages || [];

  // Filter items in memory according to filters: project_id, assignee, status
  let filteredItems = allItems;

  if (filters.project_id) {
    filteredItems = filteredItems.filter(
      (item) => item.id === filters.project_id || item.project_id === filters.project_id
    );
  }

  const hasAssigneeFilter = !!filters.assignee;
  const hasStatusFilter = !!filters.status;

  if (hasAssigneeFilter || hasStatusFilter) {
    // Determine child map to identify leaf tasks
    const parentIdSet = new Set<string>();
    for (const item of allItems) {
      if (item.parent_id) parentIdSet.add(item.parent_id);
    }

    // Find matching leaves
    const matchingLeafIds = new Set<string>();
    for (const item of filteredItems) {
      if (item.kind === 'task' && !parentIdSet.has(item.id)) {
        let matchesAssignee = true;
        if (filters.assignee === 'me') {
          matchesAssignee = item.assignee_id === user.id;
        } else if (filters.assignee === 'unassigned') {
          matchesAssignee = !item.assignee_id;
        } else if (filters.assignee) {
          matchesAssignee = item.assignee_id === filters.assignee;
        }

        let matchesStatus = true;
        if (filters.status) {
          matchesStatus = item.status === filters.status;
        }

        if (matchesAssignee && matchesStatus) {
          matchingLeafIds.add(item.id);
        }
      }
    }

    // Build ancestor chain for all matching leaves
    const itemMap = new Map<string, WorkItem>();
    for (const item of allItems) {
      itemMap.set(item.id, item);
    }

    const retainedItemIds = new Set<string>();
    for (const leafId of matchingLeafIds) {
      let curr: WorkItem | undefined = itemMap.get(leafId);
      while (curr) {
        retainedItemIds.add(curr.id);
        if (curr.parent_id) {
          curr = itemMap.get(curr.parent_id);
        } else {
          break;
        }
      }
    }

    filteredItems = filteredItems.filter((item) => retainedItemIds.has(item.id));
  }

  const visibleItemIds = new Set<string>(filteredItems.map((i) => i.id));

  // Only retain dependencies where both endpoints are visible
  const filteredDependencies = allDependencies.filter(
    (dep) => visibleItemIds.has(dep.predecessor_id) && visibleItemIds.has(dep.successor_id)
  );

  // Retain official stages for visible project roots
  const visibleCompIds = new Set<string>(
    filteredItems
      .filter((i) => i.kind === 'project' && i.competition_id)
      .map((i) => i.competition_id!)
  );

  const filteredStages = allStages.filter((s) => visibleCompIds.has(s.competition_id));

  return {
    workspaces: allWorkspaces,
    members: allMembers,
    items: filteredItems,
    dependencies: filteredDependencies,
    official_stages: filteredStages,
  };
}

/**
 * Preview workspace schedule / hierarchy change without committing.
 */
export async function previewWorkspaceChange(
  workspaceId: string,
  expectedRevision: number,
  command: WorkspaceCommand
): Promise<WorkspaceChangeResult> {
  const { supabase } = await requireUser();

  const { data, error } = await supabase.rpc('plan_workspace_change', {
    p_workspace_id: workspaceId,
    p_expected_revision: expectedRevision,
    p_command: command,
    p_apply: false,
  });

  if (error) {
    throw mapDatabaseError(error);
  }

  return data as WorkspaceChangeResult;
}

/**
 * Commit workspace schedule / hierarchy change atomically.
 */
export async function applyWorkspaceChange(
  workspaceId: string,
  expectedRevision: number,
  command: WorkspaceCommand
): Promise<WorkspaceChangeResult> {
  const { supabase } = await requireUser();

  const { data, error } = await supabase.rpc('plan_workspace_change', {
    p_workspace_id: workspaceId,
    p_expected_revision: expectedRevision,
    p_command: command,
    p_apply: true,
  });

  if (error) {
    throw mapDatabaseError(error);
  }

  return data as WorkspaceChangeResult;
}

/**
 * Creates a team workspace with caller as owner.
 */
export async function createTeamWorkspace(name: string): Promise<Workspace> {
  const { supabase } = await requireUser();

  const { data, error } = await supabase.rpc('create_team_workspace', {
    p_name: name,
  });

  if (error) {
    throw mapDatabaseError(error);
  }

  return data as Workspace;
}

/**
 * Manage workspace (rename, roles, remove, leave, transfer, delete).
 */
export async function manageWorkspace(
  workspaceId: string,
  expectedRevision: number,
  command: WorkspaceManagementCommand
): Promise<unknown> {
  const { supabase } = await requireUser();

  const { data, error } = await supabase.rpc('manage_workspace', {
    p_workspace_id: workspaceId,
    p_expected_revision: expectedRevision,
    p_command: command,
  });

  if (error) {
    throw mapDatabaseError(error);
  }

  return data;
}

/**
 * Create a single-use team invitation.
 */
export async function createWorkspaceInvitation(
  workspaceId: string,
  role: 'editor' | 'viewer'
): Promise<CreatedInvitation> {
  const { supabase } = await requireUser();

  const { data, error } = await supabase.rpc('create_workspace_invitation', {
    p_workspace_id: workspaceId,
    p_role: role,
  });

  if (error) {
    throw mapDatabaseError(error);
  }

  return data as CreatedInvitation;
}

/**
 * List invitations for a team (owner-only).
 */
export async function listWorkspaceInvitations(
  workspaceId: string
): Promise<WorkspaceInvitation[]> {
  const { supabase } = await requireUser();

  const { data, error } = await supabase.rpc('list_workspace_invitations', {
    p_workspace_id: workspaceId,
  });

  if (error) {
    throw mapDatabaseError(error);
  }

  return (data || []) as WorkspaceInvitation[];
}

/**
 * Revoke an invitation (owner-only).
 */
export async function revokeWorkspaceInvitation(
  workspaceId: string,
  invitationId: string
): Promise<void> {
  const { supabase } = await requireUser();

  // Verify invitation belongs to workspaceId
  const { data: invList, error: listError } = await supabase.rpc('list_workspace_invitations', {
    p_workspace_id: workspaceId,
  });

  if (listError) {
    throw mapDatabaseError(listError);
  }

  const items = Array.isArray(invList) ? (invList as WorkspaceInvitation[]) : [];
  const existsInWorkspace = items.some((i) => i.id === invitationId);
  if (!existsInWorkspace) {
    throw new ServiceError(404, 'Undangan tidak ditemukan dalam workspace ini');
  }

  const { error } = await supabase.rpc('revoke_workspace_invitation', {
    p_invitation_id: invitationId,
  });

  if (error) {
    throw mapDatabaseError(error);
  }
}

/**
 * Inspect invitation token (authenticated, returns safe workspace name & role).
 */
export async function inspectWorkspaceInvitation(token: string): Promise<InspectedInvitation> {
  const { supabase } = await requireUser();

  const { data, error } = await supabase.rpc('inspect_workspace_invitation', {
    p_token: token,
  });

  if (error) {
    throw mapDatabaseError(error);
  }

  return data as InspectedInvitation;
}

/**
 * Accept an invitation token.
 */
export async function acceptWorkspaceInvitation(
  token: string
): Promise<{ success: boolean; workspace_id: string; role: string }> {
  const { supabase } = await requireUser();

  const { data, error } = await supabase.rpc('accept_workspace_invitation', {
    p_token: token,
  });

  if (error) {
    throw mapDatabaseError(error);
  }

  return data as { success: boolean; workspace_id: string; role: string };
}

/**
 * Move a personal project to a team workspace (preview or commit).
 */
export async function movePersonalProject(
  projectId: string,
  targetWorkspaceId: string,
  sourceRevision: number,
  targetRevision: number,
  apply: boolean
): Promise<ProjectMoveResult> {
  const { supabase } = await requireUser();

  const { data, error } = await supabase.rpc('move_personal_project', {
    p_project_id: projectId,
    p_target_workspace_id: targetWorkspaceId,
    p_source_revision: sourceRevision,
    p_target_revision: targetRevision,
    p_apply: apply,
  });

  if (error) {
    throw mapDatabaseError(error);
  }

  return data as ProjectMoveResult;
}

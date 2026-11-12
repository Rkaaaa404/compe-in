import { requireUser } from '@/lib/supabase/auth';
import { ServiceError } from '@/lib/services/errors';
import type {
  Workspace,
  WorkspaceListing,
  WorkspaceManagementCommand,
  WorkspaceInvitation,
  CreatedInvitation,
  InspectedInvitation,
} from '@/types/workspaces';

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

  // Check for prefixes like "FORBIDDEN: ..."
  const match = rawMessage.match(
    /\b(WORKSPACE_NOT_FOUND|FORBIDDEN|STALE_REVISION|INVALID_HIERARCHY)\b(?::\s*(.*))?/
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
        return new ServiceError(409, detail, { code });
      case 'INVALID_HIERARCHY':
        return new ServiceError(400, detail, { code });
    }
  }

  return new ServiceError(500, rawMessage);
}

/**
 * Lists the caller's workspaces (personal + teams) with their members.
 */
export async function listMyWorkspaces(workspaceId?: string): Promise<WorkspaceListing> {
  const { supabase } = await requireUser();

  const { data, error } = await supabase.rpc('list_my_workspaces', {
    p_workspace_id: workspaceId ?? null,
  });

  if (error) {
    throw mapDatabaseError(error);
  }

  const raw = (data ?? {}) as Partial<WorkspaceListing>;
  return { workspaces: raw.workspaces ?? [], members: raw.members ?? [] };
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

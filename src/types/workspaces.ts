export type WorkspaceKind = 'personal' | 'team';
export type WorkspaceRole = 'owner' | 'editor' | 'viewer';

export interface Workspace {
  id: string;
  name: string;
  kind: WorkspaceKind;
  owner_id: string;
  role: WorkspaceRole;
  revision: number;
  created_at: string;
}

export interface WorkspaceMember {
  workspace_id: string;
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  role: WorkspaceRole;
}

export interface WorkspaceInvitation {
  id: string;
  role: 'editor' | 'viewer';
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  accepted_at: string | null;
  accepted_by: string | null;
}

export interface CreatedInvitation {
  id: string;
  token: string;
  role: 'editor' | 'viewer';
  expires_at: string;
}

export interface InspectedInvitation {
  workspace_name: string;
  role: 'editor' | 'viewer';
}

export interface WorkspaceListing {
  workspaces: Workspace[];
  members: WorkspaceMember[];
}

export type WorkspaceManagementCommand =
  | { type: 'rename'; name: string }
  | { type: 'set_member_role'; user_id: string; role: 'editor' | 'viewer' }
  | { type: 'remove_member'; user_id: string }
  | { type: 'leave' }
  | { type: 'transfer_ownership'; user_id: string }
  | { type: 'delete' };

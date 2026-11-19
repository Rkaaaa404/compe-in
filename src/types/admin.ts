export type GlobalRole = 'user' | 'admin';
export type TeamMemberRole = 'editor' | 'viewer';

export interface AdminUserTeam {
  workspace_id: string;
  name: string;
  role: 'owner' | TeamMemberRole;
}

export interface AdminUser {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  role: GlobalRole;
  created_at: string;
  banned_at: string | null;
  ban_reason: string | null;
  teams: AdminUserTeam[];
}

export interface AdminUserPage {
  users: AdminUser[];
  total: number;
}

export interface AdminTeam {
  id: string;
  name: string;
  owner_id: string;
  owner_name: string;
  member_count: number;
  revision: number;
  created_at: string;
}

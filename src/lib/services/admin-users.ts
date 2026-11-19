import { requireUser } from '@/lib/supabase/auth';
import { mapDatabaseError } from '@/lib/services/workspaces';
import type {
  AdminAccessSettings,
  AdminTeam,
  AdminUserPage,
  GlobalRole,
  TeamMemberRole,
} from '@/types/admin';

// All functions call admin-only RPCs; the database enforces is_admin() and
// returns FORBIDDEN (mapped to 403) for everyone else.

async function callRpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw mapDatabaseError(error);
  return data as T;
}

export async function adminListUsers(search: string, limit: number, offset: number): Promise<AdminUserPage> {
  const raw = await callRpc<Partial<AdminUserPage> | null>('admin_list_users', {
    p_search: search || null,
    p_limit: limit,
    p_offset: offset,
  });
  return { users: raw?.users ?? [], total: raw?.total ?? 0 };
}

export function adminSetUserRole(userId: string, role: GlobalRole) {
  return callRpc<{ success: boolean; role: GlobalRole }>('admin_set_user_role', {
    p_user_id: userId,
    p_role: role,
  });
}

export function adminSetUserBan(userId: string, banned: boolean, reason?: string | null) {
  return callRpc<{
    success: boolean;
    banned: boolean;
    banned_at: string | null;
    ban_reason: string | null;
  }>('admin_set_user_ban', {
    p_user_id: userId,
    p_banned: banned,
    p_reason: reason?.trim() || null,
  });
}

export function adminDeleteUser(userId: string) {
  return callRpc<{ success: boolean }>('admin_delete_user', {
    p_user_id: userId,
  });
}

export async function adminListTeams(search: string): Promise<AdminTeam[]> {
  const raw = await callRpc<AdminTeam[] | null>('admin_list_teams', { p_search: search || null });
  return raw ?? [];
}

export function adminCreateTeam(name: string, ownerId: string) {
  return callRpc<{ id: string; name: string; owner_id: string }>('admin_create_team', {
    p_name: name,
    p_owner_id: ownerId,
  });
}

export function adminSetTeamMember(workspaceId: string, userId: string, role: TeamMemberRole) {
  return callRpc<{ success: boolean; role: TeamMemberRole }>('admin_set_team_member', {
    p_workspace_id: workspaceId,
    p_user_id: userId,
    p_role: role,
  });
}

export function adminRemoveTeamMember(workspaceId: string, userId: string) {
  return callRpc<{ success: boolean }>('admin_remove_team_member', {
    p_workspace_id: workspaceId,
    p_user_id: userId,
  });
}

export async function adminGetAccessSettings(): Promise<AdminAccessSettings> {
  const raw = await callRpc<Partial<AdminAccessSettings> | null>('admin_get_access_settings', {});
  return {
    invite_only: Boolean(raw?.invite_only),
    allowed_emails: raw?.allowed_emails ?? [],
  };
}

export function adminSetInviteOnly(enabled: boolean) {
  return callRpc<{ success: boolean; invite_only: boolean }>('admin_set_invite_only', {
    p_enabled: enabled,
  });
}

export function adminAddAllowedEmail(email: string, note?: string | null) {
  return callRpc<{ success: boolean; email: string; note: string | null }>('admin_add_allowed_email', {
    p_email: email,
    p_note: note?.trim() || null,
  });
}

export function adminRemoveAllowedEmail(email: string) {
  return callRpc<{ success: boolean }>('admin_remove_allowed_email', {
    p_email: email,
  });
}

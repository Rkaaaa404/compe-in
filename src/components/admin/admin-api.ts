import type { AdminAccessSettings, AdminTeam, AdminUserPage } from '@/types/admin';
import { apiFetch } from '@/lib/utils/api-fetch';

/** Small fetch wrapper for /api/admin/*: throws the API error message on failure. */
export async function adminFetch<T = Record<string, unknown>>(
  url: string,
  init?: { method?: string; body?: unknown; signal?: AbortSignal }
): Promise<T> {
  const res = await apiFetch(url, {
    method: init?.method ?? 'GET',
    headers: init?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
    signal: init?.signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(typeof data.error === 'string' ? data.error : 'Permintaan gagal diproses');
  }
  return data as T;
}

export type UsersResponse = AdminUserPage & { page: number; pageSize: number };
export type TeamsResponse = { teams: AdminTeam[] };

export function fetchAdminTeams(q = '', signal?: AbortSignal) {
  return adminFetch<TeamsResponse>(`/api/admin/teams?q=${encodeURIComponent(q)}`, { signal }).then((d) => d.teams);
}

export function fetchAdminUsers(q: string, page: number, signal?: AbortSignal) {
  return adminFetch<UsersResponse>(`/api/admin/users?q=${encodeURIComponent(q)}&page=${page}`, { signal });
}

export function fetchAdminAccessSettings(signal?: AbortSignal) {
  return adminFetch<AdminAccessSettings>('/api/admin/access', { signal });
}

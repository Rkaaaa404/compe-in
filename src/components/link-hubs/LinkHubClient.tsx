'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  FolderGit2,
  Globe,
  Link2,
  Loader2,
  MessageCircle,
  Palette,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Workspace } from '@/types/workspaces';
import {
  LINK_HUB_CATEGORIES,
  LINK_HUB_CATEGORY_LABELS,
  type LinkHubCategory,
  type LinkHubCompetition,
  type LinkHubDetail,
  type LinkHubItem,
} from '@/types/link-hubs';
import { safeLinkHref } from '@/lib/utils/links';
import { InstagramIcon } from '@/components/ui/Icons';
import { apiFetch } from '@/lib/utils/api-fetch';

const CATEGORY_ICONS: Record<LinkHubCategory, typeof Link2> = {
  drive: FolderOpen,
  repo: FolderGit2,
  design: Palette,
  doc: FileText,
  submission: Upload,
  communication: MessageCircle,
  other: Link2,
};

interface LinkHubClientProps {
  workspace: Workspace;
  competition: LinkHubCompetition;
  hub: LinkHubDetail | null;
  canEdit: boolean;
}

interface DraftItem {
  label: string;
  url: string;
  category: LinkHubCategory;
}

const EMPTY_DRAFT: DraftItem = { label: '', url: '', category: 'other' };

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

async function request<T = Record<string, unknown>>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await apiFetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok || !data.success) throw new Error(data.error || 'Permintaan gagal');
  return data as T;
}

export function LinkHubClient({ workspace, competition, hub, canEdit }: LinkHubClientProps) {
  const router = useRouter();
  const [items, setItems] = useState<LinkHubItem[]>(hub?.items ?? []);
  const [filter, setFilter] = useState<LinkHubCategory | 'all'>('all');
  const [draft, setDraft] = useState<DraftItem>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<DraftItem>(EMPTY_DRAFT);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const workspaceLabel = workspace.kind === 'personal' ? 'Personal' : workspace.name;

  const officialLinks = useMemo(
    () =>
      [
        { key: 'website', label: 'Website resmi', url: safeLinkHref(competition.website_url), Icon: Globe },
        { key: 'guidebook', label: 'Guidebook', url: safeLinkHref(competition.guidebook_url), Icon: BookOpen },
        { key: 'instagram', label: 'Instagram', url: safeLinkHref(competition.instagram_url), Icon: InstagramIcon },
      ].filter((l): l is typeof l & { url: string } => !!l.url && /^https?:/i.test(l.url)),
    [competition]
  );

  const usedCategories = useMemo(
    () => LINK_HUB_CATEGORIES.filter((c) => items.some((i) => i.category === c)),
    [items]
  );
  const visibleItems = filter === 'all' ? items : items.filter((i) => i.category === filter);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setBusy(null);
    }
  };

  const handleCreateHub = () =>
    run('create-hub', async () => {
      await request(`/api/workspaces/${workspace.id}/link-hubs`, 'POST', { competitionId: competition.id });
      router.refresh();
    });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hub) return;
    run('add', async () => {
      const { item } = await request<{ item: LinkHubItem }>(`/api/link-hubs/${hub.id}/items`, 'POST', draft);
      setItems((cur) => [...cur, item]);
      setDraft(EMPTY_DRAFT);
    });
  };

  const handleSaveEdit = (itemId: string) => {
    if (!hub) return;
    run(`edit-${itemId}`, async () => {
      const { item } = await request<{ item: LinkHubItem }>(`/api/link-hubs/${hub.id}/items/${itemId}`, 'PATCH', editDraft);
      setItems((cur) => cur.map((i) => (i.id === itemId ? item : i)));
      setEditingId(null);
    });
  };

  const handleDelete = (item: LinkHubItem) => {
    if (!hub || !window.confirm(`Hapus link "${item.label}"?`)) return;
    run(`delete-${item.id}`, async () => {
      await request(`/api/link-hubs/${hub.id}/items/${item.id}`, 'DELETE');
      setItems((cur) => cur.filter((i) => i.id !== item.id));
    });
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    if (!hub) return;
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const previous = items;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    setItems(next);
    run('reorder', async () => {
      try {
        await request(`/api/link-hubs/${hub.id}/reorder`, 'PUT', { orderedIds: next.map((i) => i.id) });
      } catch (err) {
        setItems(previous);
        throw err;
      }
    });
  };

  const handleDeleteHub = () => {
    if (!hub || !window.confirm('Hapus link hub ini beserta semua link di dalamnya?')) return;
    run('delete-hub', async () => {
      await request(`/api/link-hubs/${hub.id}`, 'DELETE');
      router.push(`/workspaces/${workspace.id}`);
    });
  };

  const handleCopy = async (item: LinkHubItem) => {
    try {
      await navigator.clipboard.writeText(item.url);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 1500);
    } catch {
      setError('Gagal menyalin tautan');
    }
  };

  const inputClass =
    'min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted focus:border-accent focus:outline-none';

  const renderFields = (value: DraftItem, onChange: (v: DraftItem) => void) => (
    <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
      <input
        aria-label="Judul link"
        required
        maxLength={80}
        placeholder="Judul, mis. Folder Drive tim"
        value={value.label}
        onChange={(e) => onChange({ ...value, label: e.target.value })}
        className={inputClass}
      />
      <input
        aria-label="URL"
        required
        maxLength={2048}
        inputMode="url"
        placeholder="https://..."
        value={value.url}
        onChange={(e) => onChange({ ...value, url: e.target.value })}
        className={inputClass}
      />
      <select
        aria-label="Kategori"
        value={value.category}
        onChange={(e) => onChange({ ...value, category: e.target.value as LinkHubCategory })}
        className={inputClass}
      >
        {LINK_HUB_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {LINK_HUB_CATEGORY_LABELS[c]}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="space-y-6">
      <Link
        href={`/workspaces/${workspace.id}`}
        className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-foreground"
      >
        <ArrowLeft size={13} /> {workspaceLabel}
      </Link>

      {/* Header */}
      <header className="space-y-2 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/10 text-accent">
          <Link2 size={26} />
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{competition.name}</h1>
        <p className="text-sm text-muted">
          Link hub <span className="font-semibold text-foreground">{workspaceLabel}</span>
          {competition.organizer && <> · {competition.organizer}</>}
        </p>
        <Link
          href={`/competitions/${competition.slug}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
        >
          Lihat detail kompetisi <ExternalLink size={12} />
        </Link>
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-300">
          {error}
        </p>
      )}

      {/* Official links */}
      {officialLinks.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2">
          {officialLinks.map(({ key, label, url, Icon }) => (
            <a
              key={key}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-foreground transition-colors hover:border-accent hover:text-accent"
            >
              <Icon size={14} />
              {label}
            </a>
          ))}
        </div>
      )}

      {!hub ? (
        <div className="space-y-4 rounded-3xl border border-dashed border-border bg-surface p-8 text-center">
          <p className="text-sm text-muted">
            Belum ada link hub untuk kompetisi ini. Kumpulkan Drive, repository, desain, form submisi, dan grup chat tim di satu halaman.
          </p>
          {canEdit && (
            <button
              type="button"
              onClick={handleCreateHub}
              disabled={busy !== null}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              {busy === 'create-hub' ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              Buat Link Hub
            </button>
          )}
        </div>
      ) : (
        <>
          {usedCategories.length > 1 && (
            <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Filter kategori">
              {(['all', ...usedCategories] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={filter === c}
                  onClick={() => setFilter(c)}
                  className={`min-h-[32px] rounded-full border px-3 text-xs font-semibold transition-colors ${
                    filter === c
                      ? 'border-accent bg-accent text-accent-foreground'
                      : 'border-border bg-surface text-muted hover:text-foreground'
                  }`}
                >
                  {c === 'all' ? 'Semua' : LINK_HUB_CATEGORY_LABELS[c]}
                </button>
              ))}
            </div>
          )}

          {/* Links */}
          {items.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted">
              {canEdit ? 'Belum ada link. Tambahkan link pertama tim di bawah.' : 'Belum ada link di hub ini.'}
            </p>
          ) : (
            <ul className="space-y-3">
              {visibleItems.map((item) => {
                const index = items.findIndex((i) => i.id === item.id);
                const Icon = CATEGORY_ICONS[item.category];
                const href = safeLinkHref(item.url);

                if (editingId === item.id) {
                  return (
                    <li key={item.id} className="space-y-2 rounded-2xl border border-accent bg-surface p-3">
                      {renderFields(editDraft, setEditDraft)}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-border px-3 text-xs font-semibold text-muted hover:text-foreground"
                        >
                          <X size={14} /> Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(item.id)}
                          disabled={busy !== null}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-60"
                        >
                          {busy === `edit-${item.id}` ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                          Simpan
                        </button>
                      </div>
                    </li>
                  );
                }

                return (
                  <li
                    key={item.id}
                    className="group flex items-center gap-2 rounded-2xl border border-border bg-surface p-2 shadow-xs transition-all hover:border-accent hover:shadow-md"
                  >
                    <a
                      href={href ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-[48px] min-w-0 flex-1 items-center gap-3 rounded-xl px-2"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                        <Icon size={18} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-foreground">{item.label}</span>
                        <span className="block truncate text-xs text-muted">
                          {LINK_HUB_CATEGORY_LABELS[item.category]} · {hostOf(item.url)}
                        </span>
                      </span>
                    </a>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => handleCopy(item)}
                        aria-label={`Salin tautan ${item.label}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground"
                      >
                        {copiedId === item.id ? <Check size={15} className="text-emerald-500" /> : <Copy size={15} />}
                      </button>
                      {canEdit && (
                        <>
                          {filter === 'all' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleMove(index, -1)}
                                disabled={index === 0 || busy !== null}
                                aria-label={`Naikkan ${item.label}`}
                                className="hidden h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground disabled:opacity-30 sm:flex"
                              >
                                <ArrowUp size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMove(index, 1)}
                                disabled={index === items.length - 1 || busy !== null}
                                aria-label={`Turunkan ${item.label}`}
                                className="hidden h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground disabled:opacity-30 sm:flex"
                              >
                                <ArrowDown size={15} />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.id);
                              setEditDraft({ label: item.label, url: item.url, category: item.category });
                            }}
                            aria-label={`Ubah ${item.label}`}
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            disabled={busy !== null}
                            aria-label={`Hapus ${item.label}`}
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-red-500/10 hover:text-red-500 disabled:opacity-30"
                          >
                            {busy === `delete-${item.id}` ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {canEdit && (
            <form onSubmit={handleAdd} className="space-y-2 rounded-2xl border border-border bg-surface p-4 shadow-xs">
              <h2 className="text-sm font-bold text-foreground">Tambah link</h2>
              {renderFields(draft, setDraft)}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy !== null || !draft.label.trim() || !draft.url.trim()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-50"
                >
                  {busy === 'add' ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                  Tambah
                </button>
              </div>
            </form>
          )}

          {canEdit && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={handleDeleteHub}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-red-500 disabled:opacity-50"
              >
                <Trash2 size={13} /> Hapus link hub
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

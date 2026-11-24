'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Share2,
  Edit,
  Trash2,
  Check,
  Loader2,
} from 'lucide-react';
import type { CompetitionWithStages } from '@/types';
import { apiFetch } from '@/lib/utils/api-fetch';

interface CompetitionActionsProps {
  competition: CompetitionWithStages;
  currentUserId?: string | null;
  isAdmin?: boolean;
}

export function CompetitionActions({
  competition,
  currentUserId,
  isAdmin = false,
}: CompetitionActionsProps) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (showDeleteConfirm && !deleteDialogRef.current?.open) {
      deleteDialogRef.current?.showModal();
    }
  }, [showDeleteConfirm]);

  const canEdit = Boolean(currentUserId);
  const canDelete =
    isAdmin || Boolean(currentUserId && competition.created_by === currentUserId);
  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback
    }
  };

  const handleDelete = async () => {
    try {
      setIsDeleting(true);
      const res = await apiFetch(`/api/competitions/${competition.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Gagal menghapus kompetisi');
      }
      router.push('/dashboard');
      router.refresh();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal menghapus';
      alert(message);
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {/* Share button */}
      <button
        type="button"
        onClick={handleShare}
        className="flex min-h-11 items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface border border-border text-xs font-semibold text-foreground hover:bg-surface-hover transition-colors shadow-sm focus-visible:outline-2 focus-visible:outline-accent"
      >
        {copied ? (
          <>
            <Check size={14} className="text-emerald-500" />
            <span className="text-emerald-500">Tersalin!</span>
          </>
        ) : (
          <>
            <Share2 size={14} />
            <span>Bagikan</span>
          </>
        )}
      </button>
      {competition.visibility === 'teams' && (
        <p className="order-last basis-full text-xs text-muted">
          Penerima harus menjadi anggota salah satu tim audiens. Tautan tidak memberikan akses.
        </p>
      )}
      {/* Edit button */}
      {canEdit && (
        <Link
          href={`/competitions/${competition.slug}/edit`}
          className="flex min-h-11 items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface border border-border text-xs font-semibold text-foreground hover:bg-surface-hover transition-colors shadow-sm focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Edit size={14} />
          <span>Edit</span>
        </Link>
      )}

      {/* Delete button */}
      {canDelete && (
        <>
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            aria-label="Hapus kompetisi"
            className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs font-semibold text-rose-500 hover:bg-rose-500/20 transition-colors focus-visible:outline-2 focus-visible:outline-accent"
          >
            <Trash2 size={14} />
            <span className="hidden sm:inline">Hapus</span>
          </button>

          {showDeleteConfirm && (
            <dialog
              ref={deleteDialogRef}
              aria-labelledby="delete-competition-title"
              onCancel={(event) => {
                if (isDeleting) event.preventDefault();
                else setShowDeleteConfirm(false);
              }}
              className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-border bg-surface p-0 text-foreground shadow-xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
            >
              <div className="p-6 space-y-4">
                <h3 id="delete-competition-title" className="text-base font-bold text-foreground">
                  Hapus Kompetisi?
                </h3>
                <p className="text-xs text-muted">
                  Apakah Anda yakin ingin menghapus &quot;{competition.name}&quot;? Tindakan ini tidak dapat dibatalkan.
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowDeleteConfirm(false)}
                    disabled={isDeleting}
                    autoFocus
                    className="min-h-11 px-4 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={isDeleting}
                    className="flex min-h-11 items-center gap-2 px-4 py-2 rounded-xl bg-rose-500 text-white text-xs font-semibold hover:bg-rose-600 transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {isDeleting && <Loader2 size={14} className="animate-spin" />}
                    <span>Ya, Hapus</span>
                  </button>
                </div>
              </div>
            </dialog>
          )}
        </>
      )}
    </div>
  );
}

'use client';

import { useState } from 'react';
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

  const canEdit =
    isAdmin || (currentUserId && competition.created_by === currentUserId);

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
      const res = await fetch(`/api/competitions/${competition.id}`, {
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
        className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface border border-border text-xs font-semibold text-foreground hover:bg-surface-hover transition-colors shadow-sm"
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

      {/* Edit button */}
      {canEdit && (
        <Link
          href={`/competitions/${competition.slug}/edit`}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface border border-border text-xs font-semibold text-foreground hover:bg-surface-hover transition-colors shadow-sm"
        >
          <Edit size={14} />
          <span>Edit</span>
        </Link>
      )}

      {/* Delete button */}
      {canEdit && (
        <>
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs font-semibold text-rose-500 hover:bg-rose-500/20 transition-colors"
          >
            <Trash2 size={14} />
            <span className="hidden sm:inline">Hapus</span>
          </button>

          {showDeleteConfirm && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
              <div className="w-full max-w-sm rounded-2xl bg-surface border border-border p-6 shadow-xl space-y-4">
                <h3 className="text-base font-bold text-foreground">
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
                    className="px-4 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-surface-hover transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={isDeleting}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-500 text-white text-xs font-semibold hover:bg-rose-600 transition-colors"
                  >
                    {isDeleting && <Loader2 size={14} className="animate-spin" />}
                    <span>Ya, Hapus</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

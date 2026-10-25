'use client';

import { useEffect, useRef } from 'react';
import {
  Calendar,
  AlertTriangle,
  ArrowRight,
  Check,
  X,
  Trash2,
  FolderTree,
  Loader2,
} from 'lucide-react';
import type { WorkspaceChangeResult, WorkItem } from '@/types/project-management';

interface SchedulePreviewDialogProps {
  isOpen: boolean;
  result: WorkspaceChangeResult | null;
  allItems: WorkItem[];
  isApplying: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function SchedulePreviewDialog({
  isOpen,
  result,
  allItems,
  isApplying,
  onConfirm,
  onClose,
}: SchedulePreviewDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  if (!isOpen || !result) return null;

  const itemMap = new Map<string, WorkItem>();
  for (const item of allItems) {
    itemMap.set(item.id, item);
  }
  for (const item of result.items) {
    itemMap.set(item.id, item);
  }

  const { shifted, deleted_item_ids, removed_dependencies, converted_summary_ids } =
    result.changes;
  const warnings = result.warnings || [];

  const hasStructuralChanges =
    deleted_item_ids.length > 0 ||
    removed_dependencies.length > 0 ||
    converted_summary_ids.length > 0;

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        if (!isApplying) onClose();
      }}
      className="fixed inset-0 z-50 m-auto w-full max-w-2xl rounded-2xl border border-border bg-surface p-0 text-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Calendar className="h-5 w-5 text-accent" />
            <h2 className="text-base font-semibold text-foreground">
              Pratinjau Perubahan Jadwal
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isApplying}
            className="rounded-lg p-1 text-muted hover:bg-surface-hover hover:text-foreground transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5 text-xs">
          <p className="text-muted leading-relaxed">
            Perubahan ini dihitung secara otomatis oleh sistem penjadwalan kalender (hanya mendorong mundur jika diperlukan). Pastikan tanggal dan dampak struktur di bawah sudah sesuai sebelum disimpan ke workspace.
          </p>

          {/* Warnings Section */}
          {warnings.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-amber-500">
                <AlertTriangle size={15} />
                <span>Peringatan Target Deadline Terlewati ({warnings.length})</span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-amber-600 dark:text-amber-400">
                {warnings.map((w, idx) => {
                  const it = itemMap.get(w.item_id);
                  return (
                    <li key={idx}>
                      <span className="font-medium text-foreground">{it?.title || w.item_id}</span>: Tanggal selesai yang baru melampaui target deadline ({it?.target_deadline || 'ditetapkan'}).
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Shifted Tasks Section */}
          <div>
            <h3 className="font-semibold text-foreground mb-2 flex items-center justify-between">
              <span>Tugas yang Bergeser Otomatis</span>
              <span className="text-muted font-normal">
                {shifted.length > 0 ? `${shifted.length} tugas terdorong` : 'Tidak ada pergeseran'}
              </span>
            </h3>

            {shifted.length === 0 ? (
              <div className="rounded-xl border border-border bg-background/50 p-4 text-center text-muted">
                Tidak ada tugas lain yang terdorong akibat perubahan ini.
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-border">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-border bg-surface-hover/50 text-[11px] font-semibold text-muted">
                      <th className="p-2.5">Tugas</th>
                      <th className="p-2.5">Jadwal Lama</th>
                      <th className="p-2.5 text-center"></th>
                      <th className="p-2.5">Jadwal Baru</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-background">
                    {shifted.map((s) => {
                      const it = itemMap.get(s.item_id);
                      return (
                        <tr key={s.item_id} className="hover:bg-surface-hover/30">
                          <td className="p-2.5 font-medium text-foreground">
                            {it?.title || s.item_id}
                          </td>
                          <td className="p-2.5 text-muted font-mono whitespace-nowrap">
                            {s.old_start} s/d {s.old_end}
                          </td>
                          <td className="p-2.5 text-center text-accent">
                            <ArrowRight size={13} className="inline" />
                          </td>
                          <td className="p-2.5 font-semibold text-foreground font-mono whitespace-nowrap">
                            {s.new_start} s/d {s.new_end}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Structural Changes Section */}
          {hasStructuralChanges && (
            <div className="rounded-xl border border-border bg-background/60 p-4 space-y-2">
              <h4 className="font-semibold text-foreground flex items-center gap-1.5">
                <FolderTree size={14} className="text-accent" />
                <span>Dampak Struktur & Dependensi</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                {deleted_item_ids.length > 0 && (
                  <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-2">
                    <div className="text-rose-500 font-medium">Item Dihapus</div>
                    <div className="text-base font-bold text-foreground">
                      {deleted_item_ids.length}
                    </div>
                  </div>
                )}
                {removed_dependencies.length > 0 && (
                  <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2">
                    <div className="text-amber-500 font-medium">Link Dependensi Terhapus</div>
                    <div className="text-base font-bold text-foreground">
                      {removed_dependencies.length}
                    </div>
                  </div>
                )}
                {converted_summary_ids.length > 0 && (
                  <div className="rounded-lg border border-accent/20 bg-accent/5 p-2">
                    <div className="text-accent font-medium">Dikonversi ke Kelompok</div>
                    <div className="text-base font-bold text-foreground">
                      {converted_summary_ids.length}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-3 border-t border-border px-6 py-3.5 bg-surface-hover/20">
          <button
            type="button"
            onClick={onClose}
            disabled={isApplying}
            className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-muted hover:bg-surface-hover hover:text-foreground transition-colors disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isApplying}
            className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover transition-colors shadow-sm disabled:opacity-50"
          >
            {isApplying ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Check size={14} />
            )}
            <span>Konfirmasi & Simpan</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}

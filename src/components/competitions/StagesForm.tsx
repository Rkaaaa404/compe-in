'use client';

import {
  STAGE_TYPE_LABELS,
  ATTENDANCE_REQUIRED_TYPES,
  type StageType,
} from '@/types';
import type { StageDraft } from '@/lib/validators/competition';
import { toDateTimeInput } from '@/lib/utils/dates';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  AlertCircle,
  Clock,
  Coins,
} from 'lucide-react';

interface StagesFormProps {
  stages: StageDraft[];
  onChange: (stages: StageDraft[]) => void;
  errors?: Record<string, string>;
  isAiExtracted?: boolean;
}

export function StagesForm({
  stages,
  onChange,
  errors,
  isAiExtracted = false,
}: StagesFormProps) {
  const handleAddStage = (defaultType: StageType = 'registration') => {
    const nowIso = new Date().toISOString();
    const endIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const newStage: StageDraft = {
      name:
        defaultType === 'registration'
          ? `Registrasi Batch ${stages.filter((s) => s.type === 'registration').length + 1}`
          : defaultType === 'submission'
            ? 'Pengumpulan Berkas'
            : defaultType === 'event'
              ? 'Babak Final'
              : 'Tahap Baru',
      type: defaultType,
      is_attendance_required: ATTENDANCE_REQUIRED_TYPES.includes(defaultType),
      start_date: toDateTimeInput(nowIso),
      end_date: toDateTimeInput(endIso),
      is_free: true,
      price_idr: 0,
      price_note: '',
      sort_order: stages.length,
    };

    onChange([...stages, newStage]);
  };

  const handleUpdateStage = (index: number, updates: Partial<StageDraft>) => {
    const updated = [...stages];
    const current = updated[index];

    // If type changed, auto-update is_attendance_required default if user hasn't explicitly customized
    if (updates.type && updates.type !== current.type && updates.is_attendance_required === undefined) {
      updates.is_attendance_required = ATTENDANCE_REQUIRED_TYPES.includes(updates.type);
    }

    updated[index] = { ...current, ...updates };
    onChange(updated);
  };

  const handleRemoveStage = (index: number) => {
    if (stages.length <= 1) {
      alert('Minimal harus ada 1 tahap kompetisi.');
      return;
    }
    const updated = stages.filter((_, i) => i !== index);
    // Re-index sort order while preserving original stage id
    onChange(updated.map((s, idx) => ({ ...s, sort_order: idx })));
  };

  const handleMove = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= stages.length) return;

    const updated = [...stages];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;

    onChange(updated.map((s, idx) => ({ ...s, sort_order: idx })));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Clock size={18} className="text-accent" />
            Tahapan & Jadwal Kompetisi
          </h3>
          <p className="text-xs text-muted">
            Atur timeline mulai dari pendaftaran, pengumpulan karya, hingga acara puncak (WIB).
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center sm:gap-2">
          <button
            type="button"
            onClick={() => handleAddStage('registration')}
            className="flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2.5 sm:py-1.5 min-h-[42px] sm:min-h-0 rounded-lg text-xs font-medium bg-surface border border-border hover:bg-surface-hover text-foreground transition-colors"
          >
            <Plus size={14} /> <span className="truncate">+ Batch</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddStage('submission')}
            className="flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2.5 sm:py-1.5 min-h-[42px] sm:min-h-0 rounded-lg text-xs font-medium bg-surface border border-border hover:bg-surface-hover text-foreground transition-colors"
          >
            <Plus size={14} /> <span className="truncate">+ Submit</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddStage('event')}
            className="flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2.5 sm:py-1.5 min-h-[42px] sm:min-h-0 rounded-lg text-xs font-medium bg-surface border border-border hover:bg-surface-hover text-foreground transition-colors"
          >
            <Plus size={14} /> <span className="truncate">+ Acara</span>
          </button>
        </div>
      </div>

      {isAiExtracted && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3.5 flex items-start gap-3">
          <AlertCircle className="text-amber-500 shrink-0 mt-0.5" size={18} />
          <div className="text-xs text-amber-500 space-y-1">
            <p className="font-semibold">
              Perhatian: Tanggal dan biaya di bawah diekstrak otomatis oleh AI.
            </p>
            <p className="text-amber-500/90">
              Pastikan Anda mengecek kembali kebenaran tanggal mulai, batas akhir (deadline), dan biaya pendaftaran sebelum menyimpan. Tanggal yang tidak diketahui tetap kosong.
            </p>
          </div>
        </div>
      )}

      {stages.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center">
          <p className="text-sm text-muted mb-3">Belum ada tahapan yang ditambahkan.</p>
          <button
            type="button"
            onClick={() => handleAddStage('registration')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-accent text-accent-foreground text-sm font-medium hover:bg-accent-hover transition-colors"
          >
            <Plus size={16} /> Tambah Tahap Pertama
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {stages.map((stage, index) => {
            const nameError = errors?.[`stages.${index}.name`];
            const startError = errors?.[`stages.${index}.start_date`];
            const endError = errors?.[`stages.${index}.end_date`];
            const isFreeError = errors?.[`stages.${index}.is_free`];
            const priceError = errors?.[`stages.${index}.price_idr`];

            const hasDateError =
              stage.start_date &&
              stage.end_date &&
              new Date(stage.end_date) < new Date(stage.start_date);

            return (
              <div
                key={stage.id || index}
                className={`relative rounded-xl border p-4 sm:p-5 transition-all ${
                  isAiExtracted
                    ? 'border-amber-500/30 bg-amber-500/[0.02]'
                    : 'border-border bg-surface'
                }`}
              >
                {/* Stage Header */}
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent/15 text-accent text-xs font-bold">
                      {index + 1}
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                      Tahap {index + 1}
                    </span>
                    {stage.is_attendance_required && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-500 border border-rose-500/25">
                        Wajib Hadir
                      </span>
                    )}
                    {stage.type === 'registration' && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          stage.is_free === true
                            ? 'bg-blue-500/15 text-blue-500 border-blue-500/25'
                            : stage.is_free === false
                              ? 'bg-amber-500/15 text-amber-500 border-amber-500/25'
                              : 'bg-zinc-500/15 text-muted border-border'
                        }`}
                      >
                        {stage.is_free === true
                          ? 'Gratis'
                          : stage.is_free === false
                            ? 'Berbayar'
                            : 'Biaya Belum Ditentukan'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => handleMove(index, 'up')}
                      title="Pindahkan ke atas"
                      className="flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground disabled:opacity-30 disabled:hover:text-muted transition-colors"
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      type="button"
                      disabled={index === stages.length - 1}
                      onClick={() => handleMove(index, 'down')}
                      title="Pindahkan ke bawah"
                      className="flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground disabled:opacity-30 disabled:hover:text-muted transition-colors"
                    >
                      <ArrowDown size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveStage(index)}
                      title="Hapus tahap"
                      className="flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-muted hover:bg-rose-500/10 hover:text-rose-500 transition-colors ml-0.5"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                {/* Stage Fields Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                  {/* Name */}
                  <div className="sm:col-span-6">
                    <label className="block text-xs font-medium text-foreground mb-1">
                      Nama Tahap <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={stage.name}
                      onChange={(e) =>
                        handleUpdateStage(index, { name: e.target.value })
                      }
                      placeholder="Contoh: Pendaftaran Gelombang 1"
                      className={`w-full px-3.5 py-2.5 min-h-[42px] rounded-lg bg-background border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-accent ${
                        nameError ? 'border-red-500' : 'border-border'
                      }`}
                      required
                    />
                    {nameError && (
                      <p className="text-[11px] text-red-500 mt-1">{nameError}</p>
                    )}
                  </div>

                  {/* Type */}
                  <div className="sm:col-span-6">
                    <label className="block text-xs font-medium text-foreground mb-1">
                      Kategori Tahap <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={stage.type}
                      onChange={(e) =>
                        handleUpdateStage(index, {
                          type: e.target.value as StageType,
                        })
                      }
                      className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
                    >
                      {Object.entries(STAGE_TYPE_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Start Date */}
                  <div className="sm:col-span-6">
                    <label className="block text-xs font-medium text-foreground mb-1">
                      Waktu Mulai (WIB) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="datetime-local"
                      value={stage.start_date || ''}
                      onChange={(e) =>
                        handleUpdateStage(index, { start_date: e.target.value })
                      }
                      className={`w-full px-3.5 py-2.5 min-h-[42px] rounded-lg bg-background border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-accent ${
                        startError ? 'border-red-500' : 'border-border'
                      }`}
                      required
                    />
                    {startError && (
                      <p className="text-[11px] text-red-500 mt-1">{startError}</p>
                    )}
                  </div>

                  {/* End Date */}
                  <div className="sm:col-span-6">
                    <label className="block text-xs font-medium text-foreground mb-1">
                      Batas Waktu / Selesai (WIB) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="datetime-local"
                      value={stage.end_date || ''}
                      onChange={(e) =>
                        handleUpdateStage(index, { end_date: e.target.value })
                      }
                      className={`w-full px-3.5 py-2.5 min-h-[42px] rounded-lg bg-background border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-accent ${
                        endError || hasDateError ? 'border-red-500' : 'border-border'
                      }`}
                      required
                    />
                    {(endError || hasDateError) && (
                      <p className="text-[11px] text-red-500 mt-1">
                        {endError || 'Batas waktu harus setelah tanggal mulai.'}
                      </p>
                    )}
                  </div>

                  {/* Attendance Required Toggle */}
                  <div className="sm:col-span-12 py-1">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={stage.is_attendance_required}
                        onChange={(e) =>
                          handleUpdateStage(index, {
                            is_attendance_required: e.target.checked,
                          })
                        }
                        className="rounded border-border text-accent focus:ring-accent h-4 w-4"
                      />
                      <span className="text-xs text-foreground font-medium">
                        Tahap ini membutuhkan kehadiran waktu nyata (Live / Offline / Pitching)
                      </span>
                    </label>
                    <p className="text-[11px] text-muted ml-6">
                      Tahap yang memerlukan kehadiran akan dipindai oleh sistem untuk mendeteksi bentrok jadwal dengan kompetisi lain yang kamu ikuti.
                    </p>
                  </div>

                  {/* Fee Section */}
                  <div className="sm:col-span-12 pt-2 border-t border-border/60">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                      <span className="text-xs font-medium text-foreground flex items-center gap-1 shrink-0">
                        <Coins size={14} className="text-emerald-500" />
                        Biaya Pendaftaran:
                      </span>

                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateStage(index, {
                              is_free: true,
                              price_idr: 0,
                            })
                          }
                          className={`flex items-center justify-center px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium border transition-colors ${
                            stage.is_free === true
                              ? 'bg-accent/15 border-accent text-accent font-semibold'
                              : 'bg-background border-border text-muted hover:text-foreground'
                          }`}
                        >
                          Gratis (Free)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateStage(index, {
                              is_free: false,
                              price_idr: stage.price_idr && stage.price_idr > 0 ? stage.price_idr : 50000,
                            })
                          }
                          className={`flex items-center justify-center px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium border transition-colors ${
                            stage.is_free === false
                              ? 'bg-accent/15 border-accent text-accent font-semibold'
                              : 'bg-background border-border text-muted hover:text-foreground'
                          }`}
                        >
                          Berbayar (Paid)
                        </button>
                        {stage.is_free === null && (
                          <span className="text-xs text-amber-500 font-medium">
                            (Belum ditentukan — pilih Gratis atau Berbayar)
                          </span>
                        )}
                      </div>

                      {stage.is_free === false && (
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2 sm:mt-0">
                          <div className="relative">
                            <span className="absolute left-3 top-2 text-xs font-semibold text-muted">
                              Rp
                            </span>
                            <input
                              type="number"
                              min="1"
                              step="5000"
                              placeholder="Nominal biaya (IDR)"
                              value={stage.price_idr ?? ''}
                              onChange={(e) =>
                                handleUpdateStage(index, {
                                  price_idr: parseInt(e.target.value, 10) || 0,
                                })
                              }
                              className={`w-full pl-9 pr-3 py-2.5 min-h-[42px] rounded-lg bg-background border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-accent ${
                                priceError ? 'border-red-500' : 'border-border'
                              }`}
                            />
                            {priceError && (
                              <p className="text-[11px] text-red-500 mt-1">{priceError}</p>
                            )}
                          </div>
                          <div>
                            <input
                              type="text"
                              placeholder="Catatan (misal: per tim / early bird)"
                              value={stage.price_note || ''}
                              onChange={(e) =>
                                handleUpdateStage(index, {
                                  price_note: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-background border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                    {isFreeError && (
                      <p className="text-[11px] text-red-500 mt-1">{isFreeError}</p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {stages.length > 0 && (
        <div className="pt-2 flex justify-center">
          <button
            type="button"
            onClick={() => handleAddStage('registration')}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-surface border border-border hover:bg-surface-hover text-xs font-semibold text-foreground transition-all shadow-sm"
          >
            <Plus size={15} /> Tambah Tahap Baru
          </button>
        </div>
      )}
    </div>
  );
}

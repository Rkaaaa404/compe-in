'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, AlertCircle, Info } from 'lucide-react';
import { STAGE_TYPE_LABELS, STAGE_TYPE_COLORS, type StageType } from '@/types';

export function CalendarLegend() {
  const [isOpen, setIsOpen] = useState(false);

  const stageTypes: StageType[] = [
    'registration',
    'submission',
    'evaluation',
    'event',
    'announcement',
    'workshop',
    'mentoring',
    'networking',
  ];

  return (
    <div className="rounded-xl border border-border bg-surface text-sm transition-all duration-200">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-medium text-muted hover:text-foreground transition-colors"
      >
        <span className="flex items-center gap-1.5 font-semibold text-foreground">
          <Info size={14} className="text-accent" />
          Keterangan Warna & Simbol
        </span>
        <div className="flex items-center gap-2">
          {/* Quick inline preview when closed */}
          {!isOpen && (
            <div className="hidden sm:flex items-center gap-3 text-[11px]">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-blue-500" /> Registrasi
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-500" /> Pengumpulan
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> Acara/Final
              </span>
              <span className="flex items-center gap-1 text-accent font-medium">
                <AlertCircle size={12} /> Wajib Hadir
              </span>
            </div>
          )}
          {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </div>
      </button>

      {isOpen && (
        <div className="border-t border-border px-4 py-3 bg-surface-hover/30">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-3">
            {stageTypes.map((type) => {
              const colors = STAGE_TYPE_COLORS[type];
              return (
                <div key={type} className="flex items-center gap-2 text-xs">
                  <span className={`h-2.5 w-2.5 rounded-full ${colors.dot} shrink-0`} />
                  <span className="text-muted">{STAGE_TYPE_LABELS[type]}</span>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-border/60 text-xs text-muted">
            <div className="flex items-center gap-1.5 text-foreground font-medium">
              <span className="flex h-4 w-4 items-center justify-center rounded bg-accent/15 text-accent text-[10px]">
                ●
              </span>
              <span>Hari Ini: Kolom tanggal berlatar aksen lembut</span>
            </div>
            <div className="flex items-center gap-1.5 text-foreground font-medium">
              <span className="flex items-center text-amber-500">
                <AlertCircle size={14} />
              </span>
              <span>Wajib Hadir (Attendance Required): Memerlukan partisipasi langsung, dihitung dalam deteksi bentrok jadwal</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

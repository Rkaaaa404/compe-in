import Link from 'next/link';
import { formatDate } from '@/lib/utils/dates';
import { Flame, ArrowRight } from 'lucide-react';
import type { Competition, Stage } from '@/types';

interface UpcomingItem {
  competition: Competition;
  stage: Stage;
  days_remaining: number;
}

interface UpcomingDeadlinesBarProps {
  items: UpcomingItem[];
}

export function UpcomingDeadlinesBar({ items }: UpcomingDeadlinesBarProps) {
  if (!items || items.length === 0) return null;

  return (
    <div className="rounded-2xl border border-accent/25 bg-accent/[0.04] p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs sm:text-sm font-bold text-foreground flex items-center gap-2">
          <Flame size={16} className="text-amber-500 animate-pulse" />
          <span>Batas Waktu Terdekat</span>
        </h3>
        <span className="text-[11px] text-muted hidden sm:inline">
          Jangan sampai terlewat jadwal registrasi!
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {items.slice(0, 3).map(({ competition, stage, days_remaining }) => {
          const isUrgent = days_remaining <= 3;
          const isWarning = days_remaining <= 7 && !isUrgent;

          return (
            <Link
              key={stage.id}
              href={`/competitions/${competition.slug}`}
              className="flex items-center justify-between p-3 rounded-xl bg-surface border border-border/80 hover:border-accent/40 hover:shadow-sm transition-all group"
            >
              <div className="min-w-0 flex-1 mr-2">
                <h4 className="text-xs font-bold text-foreground truncate group-hover:text-accent transition-colors">
                  {competition.name}
                </h4>
                <p className="text-[11px] text-muted truncate mt-0.5">
                  {stage.name} · {formatDate(stage.end_date)}
                </p>
              </div>

              <div className="shrink-0 flex items-center gap-1.5">
                <span
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap ${
                    isUrgent
                      ? 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
                      : isWarning
                        ? 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                        : 'bg-accent/15 text-accent border border-accent/30'
                  }`}
                >
                  {days_remaining === 0
                    ? 'Hari Ini!'
                    : `${days_remaining} hari lagi`}
                </span>
                <ArrowRight
                  size={12}
                  className="text-muted group-hover:text-foreground group-hover:translate-x-0.5 transition-transform"
                />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

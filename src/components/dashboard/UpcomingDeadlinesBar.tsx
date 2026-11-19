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
    <div className="celestial-card-ornate rounded-2xl p-5 sm:p-6 space-y-3.5">
      <div className="flex items-center justify-between">
        <h3 className="text-xs sm:text-sm font-bold text-foreground flex items-center gap-2">
          <span className="text-gold" aria-hidden="true">✦</span>
          <Flame size={15} className="text-amber-600 dark:text-amber-300" />
          <span className="tracking-wide">Batas Waktu Terdekat</span>
        </h3>
        <span className="text-[11px] text-muted hidden sm:inline italic font-display text-sm">
          Jangan sampai terlewat jadwal registrasi
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {items.slice(0, 3).map(({ competition, stage, days_remaining }) => {
          const isUrgent = days_remaining <= 3;
          const isWarning = days_remaining <= 7 && !isUrgent;

          return (
            <Link
              key={stage.id}
              href={`/competitions/${competition.slug}`}
              className="flex items-center justify-between p-3.5 rounded-xl bg-parchment/60 dark:bg-background/60 border border-border hover:border-gold hover:shadow-[var(--glow-gold)] transition-all group"
            >
              <div className="min-w-0 flex-1 mr-2">
                <h4 className="text-xs font-bold text-foreground truncate group-hover:text-primary transition-colors">
                  {competition.name}
                </h4>
                <p className="text-[11px] text-muted truncate mt-0.5 tabular-nums">
                  {stage.name} · {formatDate(stage.end_date)}
                </p>
              </div>

              <div className="shrink-0 flex items-center gap-1.5">
                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap tabular-nums ${
                    isUrgent
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                      : isWarning
                        ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30'
                        : 'bg-accent/15 text-accent border border-accent/30'
                  }`}
                >
                  {days_remaining === 0
                    ? 'Hari Ini!'
                    : `${days_remaining} hari lagi`}
                </span>
                <ArrowRight
                  size={12}
                  className="text-gold group-hover:translate-x-0.5 transition-transform"
                />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

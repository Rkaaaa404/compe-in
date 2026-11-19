import Link from 'next/link';
import Image from 'next/image';
import {
  CATEGORY_LABELS,
  LEVEL_LABELS,
  STATUS_LABELS,
  type CompetitionCard as CompetitionCardType,
} from '@/types';
import { formatDate, formatIDR } from '@/lib/utils/dates';
import { isDataStale } from '@/lib/utils/status';
import { getPosterUrl } from '@/lib/utils/posters';
import { formatTeamSize } from '@/lib/utils/competitions';
import {
  Building,
  Clock,
  Coins,
  Layers,
  AlertTriangle,
  ArrowUpRight,
  Trophy,
  Users,
} from 'lucide-react';

interface CompetitionCardProps {
  competition: CompetitionCardType;
}

export function CompetitionCard({ competition }: CompetitionCardProps) {
  const isStale = isDataStale(competition.last_verified_at);
  const daysRemaining = competition.days_remaining;
  const posterUrl = getPosterUrl(competition.image_path);
  const teamSizeText = formatTeamSize(competition.team_size_min, competition.team_size_max);
  return (
    <Link
      href={`/competitions/${competition.slug}`}
      className="celestial-card interactive-press group relative flex min-w-0 flex-col justify-between rounded-2xl hover:border-gold hover:shadow-[var(--glow-gold)] hover:-translate-y-0.5 overflow-hidden focus-visible:outline-2 focus-visible:outline-gold"
    >
      {/* Top Banner & Badges — Genshin / Project Amber curved bottom-right cutout */}
      <div>
        <div className="relative h-36 sm:h-40 w-full overflow-hidden bg-parchment rounded-br-[28px] border-b border-border/60">
          {posterUrl ? (
            <Image
              src={posterUrl}
              alt={competition.name}
              fill
              className="object-cover group-hover:scale-105 transition-transform duration-300"
              unoptimized
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-primary/20 via-gold-soft/20 to-accent/15 flex items-center justify-center">
              <Trophy size={38} className="text-gold/60 group-hover:scale-110 transition-transform duration-300" />
            </div>
          )}

          {/* Soft Scrim Overlay */}
          <div className="absolute inset-0 bg-gradient-to-t from-background/70 via-transparent to-black/25" />

          {/* Top Badges Overlay */}
          <div className="absolute top-2.5 inset-x-2.5 sm:top-3 sm:inset-x-3 flex items-start justify-between gap-1.5 pointer-events-none">
            {/* Category, Level, & Team Badges */}
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-popover/95 backdrop-blur-md text-foreground border border-gold-soft/50 shadow-xs shrink-0">
                {CATEGORY_LABELS[competition.category]}
              </span>
              {competition.level && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-black/45 backdrop-blur-md text-white border border-white/20 shrink-0">
                  {LEVEL_LABELS[competition.level]}
                </span>
              )}
              {competition.visibility === 'teams' && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-popover/95 text-accent border border-accent/35 shadow-xs shrink-0">
                  Khusus tim
                </span>
              )}
            </div>

            {/* Status Pill */}
            <div className="shrink-0">
              <span
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide backdrop-blur-md border inline-flex items-center gap-1.5 whitespace-nowrap ${competition.status === 'upcoming'
                    ? 'bg-popover/90 text-indigo-700 dark:text-indigo-300 border-indigo-500/35'
                    : competition.status === 'open'
                      ? 'bg-popover/90 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                      : competition.status === 'closing_soon'
                        ? 'bg-popover/90 text-amber-800 dark:text-amber-300 border-amber-500/35'
                        : competition.status === 'ongoing'
                          ? 'bg-popover/90 text-primary border-primary/35'
                          : competition.status === 'unscheduled'
                            ? 'bg-popover/90 text-zinc-700 dark:text-zinc-300 border-zinc-500/35'
                            : 'bg-popover/90 text-slate-700 dark:text-slate-300 border-slate-500/35'
                  }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current shrink-0" aria-hidden="true" />
                {STATUS_LABELS[competition.status]}
              </span>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-5 space-y-2.5 sm:space-y-3">
          {/* Title */}
          <div>
            <h3 className="font-bold text-base text-foreground line-clamp-2 group-hover:text-primary transition-colors leading-snug">
              {competition.name}
            </h3>
            {competition.organizer && (
              <p className="text-xs text-muted flex items-center gap-1.5 mt-1 truncate">
                <Building size={13} className="text-accent shrink-0" />
                <span className="truncate">{competition.organizer}</span>
              </p>
            )}
            {competition.prize_pool_idr !== null ? (
              <p className="text-xs text-foreground flex items-center gap-1.5 mt-1 font-semibold truncate">
                <Trophy size={13} className="text-amber-500 shrink-0" />
                <span className="truncate">Total hadiah {formatIDR(competition.prize_pool_idr)}</span>
              </p>
            ) : competition.prize_details ? (
              <p className="text-xs text-foreground flex items-center gap-1.5 mt-1 font-semibold truncate">
                <Trophy size={13} className="text-amber-500 shrink-0" />
                <span className="truncate">Penghargaan Resmi & Non-tunai</span>
              </p>
            ) : null}
            {teamSizeText && (
              <p className="text-xs text-muted flex items-center gap-1.5 mt-0.5 truncate">
                <Users size={13} className="text-muted shrink-0" />
                <span className="truncate">{teamSizeText}</span>
              </p>
            )}
          </div>

          {/* Nearest Deadline Widget */}
          {competition.nearest_deadline && (
            <div
              className={`rounded-xl p-2.5 border text-xs flex items-center justify-between gap-2 ${daysRemaining !== null && daysRemaining <= 3
                  ? 'bg-rose-500/10 border-rose-500/25 text-rose-500'
                  : daysRemaining !== null && daysRemaining <= 7
                    ? 'bg-amber-500/10 border-amber-500/25 text-amber-500'
                    : 'bg-background border-border text-foreground'
                }`}
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1 truncate">
                <Clock size={13} className="shrink-0" />
                <span className="truncate font-medium">
                  {competition.nearest_stage_name || (competition.status === 'upcoming' ? 'Mendatang' : 'Batas Waktu')}: {formatDate(competition.nearest_deadline)}
                </span>
              </div>
              <span className="font-bold text-[11px] shrink-0 whitespace-nowrap">
                {daysRemaining === 0
                  ? 'Hari Ini!'
                  : daysRemaining !== null && daysRemaining > 0
                    ? `${daysRemaining} hari lagi`
                    : 'Berakhir'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Footer Meta */}
      <div className="p-3.5 sm:p-5 pt-0">
        <div className="pt-3 border-t border-border flex items-center justify-between gap-2 text-xs text-muted">
          {/* Price / Fee */}
          <div className="flex items-center gap-1.5 font-semibold shrink-0">
            <Coins size={13} className="text-accent" />
            {competition.is_free === true ? (
              <span className="text-emerald-500 font-bold">Gratis</span>
            ) : competition.is_free === false ? (
              competition.min_price_idr ? (
                <span className="text-foreground">
                  Mulai {formatIDR(competition.min_price_idr)}
                </span>
              ) : (
                <span className="text-foreground">Berbayar</span>
              )
            ) : (
              <span className="text-muted">Biaya belum diketahui</span>
            )}
          </div>

          {/* Stages & Freshness */}
          <div className="flex items-center gap-2 shrink-0">
            {isStale && (
              <span
                title={
                  competition.last_verified_at
                    ? 'Data belum diverifikasi lebih dari 30 hari'
                    : 'Belum diverifikasi'
                }
                className="text-amber-500 flex items-center gap-1 text-[11px]"
              >
                <AlertTriangle size={13} />
              </span>
            )}
            {competition.stages_count !== undefined && (
              <span className="flex items-center gap-1 text-[11px]">
                <Layers size={12} /> {competition.stages_count} Tahap
              </span>
            )}
            <ArrowUpRight
              size={14}
              className="text-muted group-hover:text-accent group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform"
            />
          </div>
        </div>
      </div>
    </Link>
  );
}

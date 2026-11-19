'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  CATEGORY_LABELS,
  LEVEL_LABELS,
  STATUS_LABELS,
  type CompetitionCard as CompetitionCardType,
  type CompetitionCategory,
  type CompetitionLevel,
  type Competition,
  type Stage,
} from '@/types';
import { CompetitionCard } from './CompetitionCard';
import { UpcomingDeadlinesBar } from './UpcomingDeadlinesBar';
import {
  Search,
  X,
  Plus,
  RotateCcw,
} from 'lucide-react';

type DashboardStatusFilter = 'all' | 'registration_open' | 'upcoming' | 'ongoing' | 'ended';

const DASHBOARD_STATUS_OPTIONS: { value: DashboardStatusFilter; label: string }[] = [
  { value: 'all', label: 'Semua Status' },
  { value: 'registration_open', label: 'Pendaftaran Dibuka' },
  { value: 'upcoming', label: STATUS_LABELS.upcoming },
  { value: 'ongoing', label: STATUS_LABELS.ongoing },
  { value: 'ended', label: STATUS_LABELS.ended },
];

interface UpcomingItem {
  competition: Competition;
  stage: Stage;
  days_remaining: number;
}

interface DashboardClientProps {
  initialCompetitions: CompetitionCardType[];
  upcomingDeadlines: UpcomingItem[];
  canCreateCompetition: boolean;
}
export function DashboardClient({
  initialCompetitions,
  upcomingDeadlines,
  canCreateCompetition,
}: DashboardClientProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<
    CompetitionCategory | 'all'
  >('all');
  const [selectedStatus, setSelectedStatus] = useState<DashboardStatusFilter>('all');
  const [selectedLevel, setSelectedLevel] = useState<
    CompetitionLevel | 'all'
  >('all');
  const [priceFilter, setPriceFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [sortBy, setSortBy] = useState<'deadline' | 'newest' | 'name'>('deadline');

  const categoriesList: Array<{ id: CompetitionCategory | 'all'; label: string }> = [
    { id: 'all', label: 'Semua Kategori' },
    { id: 'hackathon', label: CATEGORY_LABELS.hackathon },
    { id: 'ctf', label: CATEGORY_LABELS.ctf },
    { id: 'business_case', label: CATEGORY_LABELS.business_case },
    { id: 'ui_ux', label: CATEGORY_LABELS.ui_ux },
    { id: 'data_science', label: CATEGORY_LABELS.data_science },
    { id: 'other', label: CATEGORY_LABELS.other },
  ];

  // Filter & sort logic
  const filteredCompetitions = useMemo(() => {
    let result = [...initialCompetitions];

    // Text search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.organizer && c.organizer.toLowerCase().includes(q)) ||
          (c.description && c.description.toLowerCase().includes(q))
      );
    }

    // Category filter
    if (selectedCategory !== 'all') {
      result = result.filter((c) => c.category === selectedCategory);
    }

    // Status filter
    if (selectedStatus === 'registration_open') {
      result = result.filter(
        (c) => c.status === 'open' || c.status === 'closing_soon'
      );
    } else if (selectedStatus !== 'all') {
      result = result.filter((c) => c.status === selectedStatus);
    }

    // Level filter
    if (selectedLevel !== 'all') {
      result = result.filter((c) => c.level === selectedLevel);
    }

    // Free / Paid filter
    if (priceFilter === 'free') {
      result = result.filter((c) => c.is_free === true);
    } else if (priceFilter === 'paid') {
      result = result.filter((c) => c.is_free === false);
    }

    // Sorting
    result.sort((a, b) => {
      if (sortBy === 'deadline') {
        // Active deadlines first, then null deadlines
        if (a.days_remaining !== null && b.days_remaining !== null) {
          return a.days_remaining - b.days_remaining;
        }
        if (a.days_remaining !== null) return -1;
        if (b.days_remaining !== null) return 1;
        return 0;
      }
      if (sortBy === 'newest') {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      return 0;
    });

    return result;
  }, [
    initialCompetitions,
    searchQuery,
    selectedCategory,
    selectedStatus,
    selectedLevel,
    priceFilter,
    sortBy,
  ]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedCategory !== 'all' ||
    selectedStatus !== 'all' ||
    selectedLevel !== 'all' ||
    priceFilter !== 'all';

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedStatus('all');
    setSelectedLevel('all');
    setPriceFilter('all');
    setSortBy('deadline');
  };

  // Compute category counts
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: initialCompetitions.length };
    initialCompetitions.forEach((c) => {
      counts[c.category] = (counts[c.category] || 0) + 1;
    });
    return counts;
  }, [initialCompetitions]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Hero Header */}
      <div className="text-center max-w-2xl mx-auto space-y-3 pt-1">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-soft/60 bg-parchment/80 dark:bg-surface/90 px-3.5 py-1 text-[11px] font-semibold tracking-[0.14em] uppercase text-primary shadow-2xs">
          <span className="text-gold" aria-hidden="true">✦</span>
          Katalog Kompetisi
        </span>
        <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-wide text-foreground leading-tight">
          Temukan &amp; Pantau <span className="italic text-primary">Kompetisi</span>
        </h1>
        <p className="text-sm sm:text-base text-muted max-w-xl mx-auto">
          Pusat informasi terlengkap hackathon, CTF, UI/UX, dan perlombaan teknologi dengan pelacakan jadwal terpadu.
        </p>
        <div className="celestial-divider max-w-xs mx-auto pt-1" role="separator">
          <span className="text-xs text-gold select-none" aria-hidden="true">✦</span>
        </div>
      </div>

      {/* Upcoming Deadlines Highlight Bar */}
      {upcomingDeadlines.length > 0 && (
        <UpcomingDeadlinesBar items={upcomingDeadlines} />
      )}

      {/* Search & Filter Controls */}
      <div className="celestial-card rounded-2xl p-4 sm:p-5 space-y-4">
        {/* Search Input Bar */}
        <div className="relative max-w-3xl mx-auto">
          <Search
            size={18}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-gold"
          />
          <input
            type="text"
            placeholder="Cari berdasarkan nama lomba, penyelenggara, atau topik..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-full border border-gold-soft/50 bg-parchment/60 dark:bg-background/70 py-3 pl-11 pr-11 text-sm text-foreground placeholder:text-muted focus:outline-none focus:border-gold focus:shadow-[var(--glow-gold)] transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted hover:text-foreground p-1"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Category Pills (Horizontal Scroll on Mobile) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none touch-momentum -mx-1 px-1 sm:mx-0 sm:px-0 justify-start sm:justify-center">
          {categoriesList.map((cat) => {
            const count = categoryCounts[cat.id] || 0;
            const isSelected = selectedCategory === cat.id;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`shrink-0 flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 rounded-full text-xs font-semibold transition-all ${
                  isSelected
                    ? 'bg-cta text-cta-foreground border border-gold-soft shadow-[var(--glow-gold)]'
                    : 'bg-parchment/70 dark:bg-background/60 border border-border text-muted hover:text-foreground hover:border-gold-soft'
                }`}
              >
                <span>{cat.label}</span>
                {count > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] tabular-nums ${
                      isSelected
                        ? 'bg-white/20 dark:bg-black/15 text-cta-foreground'
                        : 'bg-surface text-muted'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Sub-Filters: Status, Price, Level, Sort */}
        <div className="space-y-2 pt-3 border-t border-border/70 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
              {/* Status Selector */}
              <select
                value={selectedStatus}
                onChange={(e) =>
                  setSelectedStatus(e.target.value as DashboardStatusFilter)
                }
                className="w-full sm:w-auto px-3 py-2 sm:py-1.5 min-h-[42px] sm:min-h-0 rounded-xl bg-surface border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
              >
                {DASHBOARD_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {/* Price Filter */}
              <select
                value={priceFilter}
                onChange={(e) =>
                  setPriceFilter(e.target.value as 'all' | 'free' | 'paid')
                }
                className="w-full sm:w-auto px-3 py-2 sm:py-1.5 min-h-[42px] sm:min-h-0 rounded-xl bg-surface border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
              >
                <option value="all">Semua Biaya</option>
                <option value="free">Gratis (Free)</option>
                <option value="paid">Berbayar</option>
              </select>

              {/* Level Filter */}
              <select
                value={selectedLevel}
                onChange={(e) =>
                  setSelectedLevel(e.target.value as CompetitionLevel | 'all')
                }
                className="w-full sm:w-auto px-3 py-2 sm:py-1.5 min-h-[42px] sm:min-h-0 rounded-xl bg-surface border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
              >
                <option value="all">Semua Tingkat</option>
                {Object.entries(LEVEL_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>

              {/* Mobile Sort selector */}
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'deadline' | 'newest' | 'name')
                }
                className="w-full sm:w-auto px-3 py-2 sm:py-1.5 min-h-[42px] sm:min-h-0 rounded-xl bg-surface border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-accent font-medium sm:hidden"
              >
                <option value="deadline">Batas Waktu</option>
                <option value="newest">Terbaru</option>
                <option value="name">Nama (A-Z)</option>
              </select>
            </div>

            {/* Desktop Sort Selector & Active Filters Reset */}
            <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="flex items-center gap-1.5 text-accent hover:underline font-semibold py-1.5 px-2 rounded-lg hover:bg-accent/10 transition-colors"
                >
                  <RotateCcw size={12} /> Reset Filter
                </button>
              )}

              <div className="hidden sm:flex items-center gap-2">
                <span className="text-muted">Urutkan:</span>
                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as 'deadline' | 'newest' | 'name')
                  }
                  className="px-3 py-1.5 rounded-xl bg-surface border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-accent font-medium"
                >
                  <option value="deadline">Batas Waktu Terdekat</option>
                  <option value="newest">Terbaru Ditambahkan</option>
                  <option value="name">Nama (A-Z)</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Results Header / Count */}
      <div className="flex items-center justify-between text-xs text-muted">
        <span>
          Menampilkan <strong className="text-foreground">{filteredCompetitions.length}</strong>{' '}
          kompetisi
        </span>

        {canCreateCompetition && (
          <Link
            href="/competitions/new"
            className="inline-flex items-center gap-1.5 text-accent hover:underline font-semibold"
          >
            <Plus size={14} /> Tambah Kompetisi
          </Link>
        )}
      </div>

      {/* Competitions Grid */}
      {filteredCompetitions.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredCompetitions.map((competition) => (
            <CompetitionCard key={competition.id} competition={competition} />
          ))}
        </div>
      ) : (
        /* Empty State */
        <div className="text-center py-16 rounded-2xl border border-dashed border-border bg-surface/50 p-8 space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-surface border border-border text-muted">
            <Search size={24} />
          </div>
          <div>
            <h3 className="text-base font-bold text-foreground">
              Tidak Ada Kompetisi yang Cocok
            </h3>
            <p className="text-xs text-muted max-w-sm mx-auto mt-1">
              Coba sesuaikan kata kunci pencarian atau ubah filter kategori dan status.
            </p>
          </div>

          <div className="flex items-center justify-center gap-3 pt-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-4 py-2 rounded-xl bg-surface border border-border text-xs font-semibold text-foreground hover:bg-surface-hover transition-colors"
              >
                Hapus Semua Filter
              </button>
            )}
            {canCreateCompetition && (
              <Link
                href="/competitions/new"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-accent-foreground text-xs font-semibold hover:bg-accent-hover transition-colors"
              >
                <Plus size={14} /> Daftarkan Kompetisi Baru
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

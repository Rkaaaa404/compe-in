import type { Metadata } from 'next';
import Link from 'next/link';
import { Search, Plus } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Dashboard',
  description: 'Cari dan temukan kompetisi hackathon, CTF, business case, dan lainnya.',
};

/**
 * Dashboard page — competition search and discovery.
 * Shell for M1; will be populated in M3 with search, filters, and cards.
 */
export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Temukan <span className="text-accent">Kompetisi</span>
        </h1>
        <p className="mt-2 text-muted">
          Cari hackathon, CTF, business case, dan kompetisi lainnya.
        </p>
      </div>

      {/* Search bar placeholder */}
      <div className="mx-auto max-w-2xl mb-8">
        <div className="relative">
          <Search
            size={20}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            type="text"
            placeholder="Cari kompetisi..."
            className="w-full rounded-xl border border-border bg-surface py-3.5 pl-12 pr-4 text-sm text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/50 focus:border-accent transition-all"
            disabled
          />
        </div>
      </div>

      {/* Filter chips placeholder */}
      <div className="mx-auto max-w-4xl mb-8 flex flex-wrap gap-2 justify-center">
        {['Semua', 'Hackathon', 'CTF', 'Business Case', 'UI/UX', 'Data Science'].map(
          (label) => (
            <button
              key={label}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                label === 'Semua'
                  ? 'bg-accent text-accent-foreground'
                  : 'bg-surface border border-border text-muted hover:bg-surface-hover'
              }`}
              disabled
            >
              {label}
            </button>
          )
        )}
      </div>

      {/* Empty state */}
      <div className="text-center py-20 text-muted">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-surface border border-border mb-4">
          <Search size={28} className="text-muted" />
        </div>
        <h2 className="text-lg font-semibold text-foreground mb-1">
          Belum ada kompetisi
        </h2>
        <p className="text-sm max-w-md mx-auto">
          Kompetisi yang ditambahkan akan muncul di sini. 
          Mulai dengan menambah kompetisi pertamamu!
        </p>
        <div className="mt-5">
          <Link
            href="/competitions/new"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-accent-foreground text-xs font-semibold hover:bg-accent-hover transition-colors shadow-sm"
          >
            <Plus size={16} /> Tambah Kompetisi Baru
          </Link>
        </div>
      </div>
    </div>
  );
}

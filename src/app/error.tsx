'use client';

import { useEffect } from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';
import Link from 'next/link';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled Application Error:', error);
  }, [error]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-24 text-center">
      <div className="inline-flex p-4 rounded-2xl bg-rose-500/10 text-rose-500 mb-6 border border-rose-500/20 shadow-sm">
        <AlertTriangle size={48} />
      </div>
      <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
        Terjadi Kesalahan Operasional
      </h1>
      <p className="mt-3 text-sm text-muted max-w-md mx-auto">
        {error.message ||
          'Sistem mengalami kendala saat memuat data. Silakan coba muat ulang atau kembali ke dashboard.'}
      </p>
      <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-6 py-2.5 text-sm font-semibold text-accent-foreground shadow-md hover:bg-accent-hover transition-all"
        >
          <RefreshCw size={16} />
          Coba Lagi
        </button>
        <Link
          href="/dashboard"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface px-6 py-2.5 text-sm font-semibold text-muted hover:text-foreground hover:bg-surface-hover transition-colors"
        >
          <Home size={16} />
          Kembali ke Dashboard
        </Link>
      </div>
    </div>
  );
}

'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { safeReturnPath } from '@/lib/utils/navigation';
import { Trophy } from 'lucide-react';

function LoginContent() {
  const searchParams = useSearchParams();
  const urlError = searchParams.get('error');
  const rawNext = searchParams.get('next') || searchParams.get('redirectTo');
  const safeNext = safeReturnPath(rawNext);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const supabase = createClient();

  const handleLogin = async () => {
    if (!supabase) {
      setLoginError('Koneksi Supabase belum dikonfigurasi. Silakan periksa file .env.local.');
      return;
    }

    try {
      setIsSubmitting(true);
      setLoginError(null);
      const { error: signInError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
        },
      });

      if (signInError) {
        setLoginError(signInError.message || 'Gagal masuk. Silakan coba lagi.');
        setIsSubmitting(false);
      }
    } catch {
      setLoginError('Terjadi kesalahan saat memproses masuk. Silakan coba lagi.');
      setIsSubmitting(false);
    }
  };

  const errorMessage =
    loginError ||
    (urlError === 'auth_unavailable'
      ? 'Layanan autentikasi belum dikonfigurasi atau tidak dapat diakses.'
      : urlError === 'auth_callback_failed'
      ? 'Gagal memproses masuk dari Google. Silakan coba lagi.'
      : urlError
      ? 'Gagal masuk. Silakan coba lagi.'
      : null);
  return (
    <div className="flex min-h-[80vh] items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-8 text-center">
        {/* Logo */}
        <div className="space-y-3">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-accent/10">
            <Trophy size={32} className="text-accent" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight">
            <span className="text-accent">Compe</span>
            <span className="text-foreground">-In</span>
          </h1>
          <p className="text-muted text-sm">
            Temukan, kelola, dan lacak kompetisi dalam satu tempat.
          </p>
        </div>

        {/* Error message */}
        {errorMessage && (
          <div
            role="alert"
            aria-live="polite"
            className="rounded-lg bg-red-500/10 border border-red-500/20 p-3 text-sm text-red-500"
          >
            {errorMessage}
          </div>
        )}

        {!supabase && (
          <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-3 text-xs text-amber-500 text-left">
            <span className="font-semibold">Perhatian:</span> Supabase belum dikonfigurasi. Periksa kredensial di <code>.env.local</code>.
          </div>
        )}

        {/* Login button */}
        <button
          onClick={handleLogin}
          disabled={!supabase || isSubmitting}
          className="w-full flex items-center justify-center gap-3 rounded-xl bg-surface border border-border px-6 py-3.5 text-sm font-semibold text-foreground hover:bg-surface-hover disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm hover:shadow-md min-h-[44px]"
        >
          {/* Google icon */}
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          {isSubmitting ? 'Memproses masuk...' : 'Masuk dengan Google'}
        </button>

        <p className="text-xs text-muted">
          Masuk dengan Google diperlukan untuk mengakses Compe-In, melihat kalender, detail kompetisi, serta mengelola jadwal.
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[80vh] items-center justify-center">
          <div className="animate-pulse text-muted">Memuat...</div>
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}

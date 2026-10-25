'use client';

import { Trophy, LogIn, Calendar, AlertTriangle, ShieldCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export function MyLoginPrompt() {
  const handleLogin = async () => {
    const supabase = createClient();
    if (!supabase) return;
    const currentPath = window.location.pathname + window.location.search + window.location.hash;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(currentPath)}`,
      },
    });
    if (error) {
      alert(`Gagal masuk dengan Google: ${error.message}`);
    }
  };

  return (
    <div className="mx-auto max-w-3xl py-12 px-4 text-center space-y-6">
      <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-accent/10 text-accent ring-8 ring-accent/5">
        <Trophy size={40} />
      </div>

      <div className="space-y-2">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
          Timeline & Pelacak Kompetisi Pribadi
        </h1>
        <p className="text-base text-muted max-w-xl mx-auto">
          Masuk dengan akun Google Anda untuk mengaktifkan Gantt chart, melacak batch pendaftaran, dan mendeteksi bentrok jadwal antar kompetisi secara otomatis.
        </p>
      </div>

      {/* Feature perks */}
      <div className="grid sm:grid-cols-3 gap-4 pt-4 text-left">
        <div className="rounded-2xl border border-border bg-surface p-4.5 space-y-2 shadow-xs">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/10 text-accent">
            <Calendar size={18} />
          </div>
          <h3 className="font-bold text-sm text-foreground">Gantt Timeline Visual</h3>
          <p className="text-xs text-muted">
            Semua tahapan kompetisi yang Anda ikuti dipetakan dalam timeline linier yang mudah dibaca.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4.5 space-y-2 shadow-xs">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500">
            <AlertTriangle size={18} />
          </div>
          <h3 className="font-bold text-sm text-foreground">Deteksi Bentrok Otomatis</h3>
          <p className="text-xs text-muted">
            Sistem otomatis memperingatkan bila ada dua babak final atau sesi presentasi di tanggal yang sama.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4.5 space-y-2 shadow-xs">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
            <ShieldCheck size={18} />
          </div>
          <h3 className="font-bold text-sm text-foreground">Catatan & Biaya</h3>
          <p className="text-xs text-muted">
            Catat batch pendaftaran, biaya yang Anda bayarkan, dan target tim di satu tempat.
          </p>
        </div>
      </div>

      {/* CTA Button */}
      <div className="pt-6">
        <button
          onClick={handleLogin}
          className="inline-flex items-center gap-2.5 rounded-2xl bg-accent px-6 py-3.5 text-sm font-bold text-accent-foreground hover:bg-accent-hover transition-all shadow-md hover:shadow-lg hover:scale-[1.02]"
        >
          <LogIn size={18} />
          <span>Masuk dengan Google</span>
        </button>
      </div>
    </div>
  );
}

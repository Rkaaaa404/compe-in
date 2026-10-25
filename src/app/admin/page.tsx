import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { ShieldAlert, ArrowLeft, LogIn } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { getAllCompetitionsWithStages } from '@/lib/services/competitions';
import { AdminClient } from '@/components/admin/AdminClient';
import AdminLoading from './loading';

export const metadata: Metadata = {
  title: 'Admin Panel & Kurasi Data | Compe-In',
  description:
    'Kelola kompetisi terdaftar, verifikasi validitas tanggal/tahapan, cegah data usang, dan kurasi database Compe-In.',
};

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // If no user is logged in
  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <div className="inline-flex p-4 rounded-2xl bg-amber-500/10 text-amber-500 mb-6 border border-amber-500/20">
          <ShieldAlert size={48} />
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          Autentikasi Diperlukan
        </h1>
        <p className="mt-3 text-muted text-sm sm:text-base max-w-md mx-auto">
          Halaman Admin Panel dibatasi khusus untuk tim pengelola Compe-In. Silakan login terlebih dahulu menggunakan akun administrator.
        </p>
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            href="/login?next=/admin"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-6 py-2.5 text-sm font-semibold text-accent-foreground shadow-lg shadow-accent/25 hover:bg-accent/90 transition-all"
          >
            <LogIn size={16} />
            Masuk dengan Akun Admin
          </Link>
          <Link
            href="/dashboard"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface px-6 py-2.5 text-sm font-semibold text-muted hover:text-foreground hover:bg-surface-hover transition-colors"
          >
            <ArrowLeft size={16} />
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  // Check admin privileges in DB
  let isAdmin = false;
  if (user) {
    const { data: profile } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single();

    isAdmin = profile?.role === 'admin';
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <div className="inline-flex p-4 rounded-2xl bg-rose-500/10 text-rose-500 mb-6 border border-rose-500/20">
          <ShieldAlert size={48} />
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          Akses Ditolak (403 Forbidden)
        </h1>
        <p className="mt-3 text-muted text-sm sm:text-base max-w-md mx-auto">
          Akun <span className="font-semibold text-foreground">{user?.email}</span> tidak terdaftar sebagai Administrator Compe-In.
        </p>
        <div className="mt-8 flex justify-center">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl bg-surface border border-border px-6 py-2.5 text-sm font-semibold text-foreground hover:bg-surface-hover transition-colors"
          >
            <ArrowLeft size={16} />
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Suspense fallback={<AdminLoading />}>
        <AdminData userEmail={user?.email || null} />
      </Suspense>
    </div>
  );
}

async function AdminData({ userEmail }: { userEmail: string | null }) {
  const competitions = await getAllCompetitionsWithStages();
  return (
    <AdminClient
      initialCompetitions={competitions}
      currentUserEmail={userEmail}
    />
  );
}

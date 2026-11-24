import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { requirePageUser, getCatalogAccess } from '@/lib/supabase/auth';
import { NewCompetitionClient } from '@/components/competitions/NewCompetitionClient';

export const metadata: Metadata = {
  title: 'Tambah Kompetisi Baru | Compe-In',
  description:
    'Daftarkan kompetisi baru agar terorganisir di kalender dan dapat dilacak jadwalnya.',
};

export const dynamic = 'force-dynamic';

export default async function NewCompetitionPage({
  searchParams,
}: {
  searchParams: Promise<{ draft?: string }>;
}) {
  const { supabase, role } = await requirePageUser('/competitions/new');
  const { canCreateCompetition } = await getCatalogAccess(supabase);

  if (!canCreateCompetition) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <div className="inline-flex p-4 rounded-2xl bg-amber-500/10 text-amber-500 mb-6 border border-amber-500/20">
          <ShieldAlert size={48} />
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          Akses Ditolak (403 Forbidden)
        </h1>
        <p className="mt-3 text-muted text-sm sm:text-base max-w-md mx-auto">
          Akun ini hanya dapat mengakses kompetisi yang ditetapkan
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

  const { draft } = await searchParams;
  return <NewCompetitionClient isAdmin={role === 'admin'} fromChatDraft={draft === 'chat'} />;
}

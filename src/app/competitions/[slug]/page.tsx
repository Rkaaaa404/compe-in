import { notFound } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { getCompetitionBySlug } from '@/lib/services/competitions';
import { requirePageUser } from '@/lib/supabase/auth';
import {
  CATEGORY_LABELS,
  LEVEL_LABELS,
  STAGE_TYPE_LABELS,
  STATUS_LABELS,
  type Stage,
  type UserCompetition,
} from '@/types';
import { isDataStale } from '@/lib/utils/status';
import {
  formatDate,
  formatDateTime,
  daysUntil,
  formatIDR,
} from '@/lib/utils/dates';
import { getNearestDeadline } from '@/lib/utils/status';
import { getPosterUrl } from '@/lib/utils/posters';
import { formatTeamSize, formatPreLineText } from '@/lib/utils/competitions';
import { CompetitionActions } from '@/components/competitions/CompetitionActions';
import { CompetitionLinkHubsCard } from '@/components/link-hubs/CompetitionLinkHubsCard';
import { JoinButton } from '@/components/competitions/JoinButton';
import { InstagramIcon } from '@/components/ui/Icons';
import {
  Calendar,
  Clock,
  Coins,
  Globe,
  FileText,
  Phone,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Building,
  Sparkles,
  BookOpen,
  ChevronDown,
  Trophy,
} from 'lucide-react';

const QISKIT_WORKSHOP_SESSIONS = [
  {
    session: 1,
    title: 'QFF Opening & Intro to Quantum Information',
    dateStr: '7 Okt 2026',
    timeStr: '16:00 WIB',
    format: 'Online (Zoom / YT Live)',
    speaker: 'Riza Alaudin Syah, M.Sc. & Dr. Muhammad Taufiqi, M.Si',
    topic: 'Pengenalan komputasi kuantum, qubit, superposisi, dan ekosistem riset IBM Quantum.',
  },
  {
    session: 2,
    title: 'Foundation of Quantum Circuit',
    dateStr: '12 Okt 2026',
    timeStr: '16:00 WIB',
    format: 'Online',
    speaker: 'ITS Quantum Academic Team',
    topic: 'Prinsip sirkuit kuantum, quantum logic gates (Pauli-X, Hadamard, CNOT), dan visualisasi Bloch sphere.',
  },
  {
    session: 3,
    title: 'Opening Ceremony & Launching ITS Quantum Hub',
    dateStr: '14 Okt 2026',
    timeStr: '10:00 WIB',
    format: 'Hybrid (ITS Surabaya & Zoom)',
    speaker: 'Pimpinan ITS & IBM Quantum Executive',
    topic: 'Peresmian ITS Quantum Hub, sosialisasi roadmap kuantum Indonesia, dan sesi networking komunitas.',
  },
  {
    session: 4,
    title: 'Quantum Algorithm',
    dateStr: '26 Okt 2026',
    timeStr: '16:00 WIB',
    format: 'Online',
    speaker: 'Quantum Research Fellow',
    topic: 'Algoritma fundamental kuantum: Deutsch-Jozsa, Grover search, Shor factorization, & quantum speedup.',
  },
  {
    session: 5,
    title: 'Introduction to Qiskit',
    dateStr: '28 Okt 2026',
    timeStr: '20:00 WIB',
    format: 'Online',
    speaker: 'IBM Quantum Specialist',
    topic: 'Hands-on masterclass SDK Qiskit 1.x, Quantum Circuit Composer, dan deployment ke cloud real QPU IBM.',
  },
  {
    session: 6,
    title: 'Quantum Mechanics',
    dateStr: '4 Nov 2026',
    timeStr: '16:00 WIB',
    format: 'Online',
    speaker: 'Fisika Kuantum ITS',
    topic: 'Fondasi mekanika kuantum, operator linear, matriks densitas, dan decoherence untuk komputasi.',
  },
  {
    session: 7,
    title: 'Quantum Teleportation & Entanglement',
    dateStr: '11 Nov 2026',
    timeStr: '16:00 WIB',
    format: 'Online',
    speaker: 'Quantum Network Specialist',
    topic: 'Prinsip teleportasi kuantum, superdense coding, EPR pairs, dan protokol komunikasi kuantum.',
  },
  {
    session: 8,
    title: 'Quantum AI & Machine Learning',
    dateStr: '18 Nov 2026',
    timeStr: '16:00 WIB',
    format: 'Online',
    speaker: 'QML Practitioner & Researcher',
    topic: 'Quantum Machine Learning (QML), Quantum Neural Networks (QNN), Variational Quantum Eigensolver (VQE), & frontiers.',
  },
];

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function CompetitionDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const { user, supabase } = await requirePageUser(`/competitions/${slug}`);
  const competition = await getCompetitionBySlug(slug);

  if (!competition) {
    notFound();
  }

  let isAdmin = false;
  let userJoinData: UserCompetition | null = null;

  const [{ data: profile }, { data: joinRow }] = await Promise.all([
    supabase.from('users').select('role').eq('id', user.id).single(),
    supabase
      .from('user_competitions')
      .select('*')
      .eq('user_id', user.id)
      .eq('competition_id', competition.id)
      .maybeSingle(),
  ]);

  isAdmin = profile?.role === 'admin';
  userJoinData = joinRow;

  const nearestStage = getNearestDeadline(competition.stages);
  const daysRemaining = nearestStage ? daysUntil(nearestStage.end_date) : null;

  // Check data freshness (> 30 days or null)
  const isStale = isDataStale(competition.last_verified_at);
  // Filter registration stages for batch comparison table
  const registrationStages = competition.stages.filter(
    (s) => s.type === 'registration'
  );

  const posterUrl = getPosterUrl(competition.image_path);
  const teamSizeText = formatTeamSize(competition.team_size_min, competition.team_size_max);
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Top back navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard"
          className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-muted hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft size={15} /> Kembali ke Dashboard
        </Link>

        <CompetitionActions
          competition={competition}
          currentUserId={user?.id}
          isAdmin={isAdmin}
        />
      </div>

      {/* Hero Banner Header */}
      <div className="relative rounded-3xl overflow-hidden border border-border bg-surface shadow-sm">
        {posterUrl ? (
          <div className="relative h-48 sm:h-72 w-full overflow-hidden bg-background">
            <Image
              src={posterUrl}
              alt={competition.name}
              fill
              className="object-cover"
              priority
              unoptimized
            />
            <div className="absolute inset-0 bg-gradient-to-t from-background/90 via-background/40 to-transparent" />
          </div>
        ) : (
          <div className="h-28 sm:h-36 w-full bg-gradient-to-r from-primary/30 via-accent/20 to-primary/10 border-b border-border/50" />
        )}

        <div className="p-5 sm:p-8 space-y-4">
          {/* Status & Category Pills */}
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold tracking-wide ${
                competition.status === 'upcoming'
                  ? 'bg-indigo-500/15 text-indigo-500 border border-indigo-500/25'
                  : competition.status === 'open'
                    ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/25'
                    : competition.status === 'closing_soon'
                      ? 'bg-amber-500/15 text-amber-500 border border-amber-500/25'
                      : competition.status === 'ongoing'
                        ? 'bg-blue-500/15 text-blue-500 border border-blue-500/25'
                        : competition.status === 'unscheduled'
                          ? 'bg-zinc-500/15 text-muted border border-border'
                          : 'bg-slate-500/15 text-slate-500 border border-slate-500/25'
              }`}
            >
              ● {STATUS_LABELS[competition.status]}
            </span>

            <span className="px-3 py-1 rounded-full text-xs font-medium bg-surface border border-border text-foreground">
              {CATEGORY_LABELS[competition.category]}
            </span>

            {competition.level && (
              <span className="px-3 py-1 rounded-full text-xs font-medium bg-surface border border-border text-muted">
                {LEVEL_LABELS[competition.level]}
              </span>
            )}
            {competition.visibility === 'teams' && (
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-primary/20 text-accent border border-accent/30">
                Khusus tim
              </span>
            )}
          </div>

          {/* Title & Organizer */}
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-foreground tracking-tight">
              {competition.name}
            </h1>
            {competition.organizer && (
              <p className="text-sm sm:text-base text-muted mt-1.5 flex items-center gap-2">
                <Building size={16} className="text-accent shrink-0" />
                {competition.organizer}
              </p>
            )}
          </div>

          {/* Data Freshness Indicator */}
          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs border-t border-border/70 text-muted">
            <div className="flex items-center gap-2 flex-wrap">
              {isStale && (
                <span className="inline-flex items-center gap-1 text-amber-500 font-semibold">
                  <AlertTriangle size={14} /> Data mungkin usang
                </span>
              )}
              <span>
                Terakhir diverifikasi:{' '}
                {competition.last_verified_at
                  ? formatDate(competition.last_verified_at)
                  : 'Baru ditambahkan'}
              </span>
            </div>

            {competition.source_url && (
              <a
                href={competition.source_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-accent hover:underline font-medium"
              >
                Lihat Sumber Data Asli <ExternalLink size={12} />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Quick-Action Card (lg:hidden) */}
      <div className="lg:hidden space-y-4">
        <div className="rounded-2xl border border-accent/40 bg-accent/5 p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-foreground text-sm">
              <Sparkles size={18} className="text-accent" />
              <span>{userJoinData ? 'Status Pendaftaran' : 'Ikuti Kompetisi'}</span>
            </div>
            {nearestStage && daysRemaining !== null && (
              <span
                className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                  daysRemaining <= 3
                    ? 'bg-rose-500/20 text-rose-500 border border-rose-500/30'
                    : daysRemaining <= 7
                      ? 'bg-amber-500/20 text-amber-500 border border-amber-500/30'
                      : 'bg-accent/20 text-accent border border-accent/30'
                }`}
              >
                {daysRemaining === 0
                  ? 'Hari Ini!'
                  : daysRemaining > 0
                    ? `${daysRemaining} Hari Lagi`
                    : 'Selesai'}
              </span>
            )}
          </div>
          <p className="text-xs text-muted leading-relaxed">
            {userJoinData
              ? competition.stages.length === 0
                ? 'Keikutsertaan tercatat pada daftar kompetisi Anda. Belum ada jadwal untuk kalender atau deteksi bentrok.'
                : 'Anda telah mengikuti kompetisi ini. Seluruh jadwal dan batas waktu telah tersimpan di kalender & timeline pribadi Anda.'
              : competition.stages.length === 0
                ? 'Keikutsertaan dapat dicatat, tetapi belum ada jadwal untuk kalender atau deteksi bentrok.'
                : 'Ikuti kompetisi ini untuk memasukkannya ke timeline pribadi, melacak status keikutsertaan, dan mendapatkan pengingat deadline via Telegram.'}
          </p>
          <JoinButton
            competition={competition}
            isJoined={!!userJoinData}
            registeredStageId={userJoinData?.registered_stage_id}
            feePaidIdr={userJoinData?.fee_paid_idr}
            notes={userJoinData?.notes}
            progressStatus={userJoinData?.progress_status}
            className="w-full justify-center min-h-[44px]"
            size="lg"
          />

          {/* Quick External Links on Mobile */}
          {(competition.website_url || competition.guidebook_url) && (
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-accent/20">
              {competition.website_url && (
                <a
                  href={competition.website_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-1.5 p-2 rounded-xl bg-surface border border-border text-xs font-semibold text-foreground hover:bg-surface-hover transition-colors min-h-[40px]"
                >
                  <Globe size={13} className="text-accent" /> Website
                </a>
              )}
              {competition.guidebook_url && (
                <a
                  href={competition.guidebook_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-1.5 p-2 rounded-xl bg-surface border border-border text-xs font-semibold text-foreground hover:bg-surface-hover transition-colors min-h-[40px]"
                >
                  <BookOpen size={13} className="text-accent" /> Panduan
                </a>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Grid: Content (8 cols) + Sidebar (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Details & Timeline */}
        <div className="lg:col-span-8 space-y-8">
          {/* Nearest Deadline Widget */}
          {nearestStage && (
            <div className="rounded-2xl border border-accent/30 bg-accent/5 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-accent">
                  Batas Waktu Terdekat
                </span>
                <h3 className="text-base font-bold text-foreground">
                  {nearestStage.name}
                </h3>
                <p className="text-xs text-muted">
                  Deadline: {formatDateTime(nearestStage.end_date)}
                </p>
              </div>

              <div className="text-left sm:text-right shrink-0">
                {daysRemaining !== null && (
                  <div
                    className={`inline-block px-4 py-2 rounded-xl text-sm font-bold ${
                      daysRemaining <= 3
                        ? 'bg-rose-500/20 text-rose-500 border border-rose-500/30'
                        : daysRemaining <= 7
                          ? 'bg-amber-500/20 text-amber-500 border border-amber-500/30'
                          : 'bg-accent/20 text-accent border border-accent/30'
                    }`}
                  >
                    {daysRemaining === 0
                      ? 'Hari Ini Terakhir!'
                      : daysRemaining > 0
                        ? `${daysRemaining} Hari Lagi`
                        : 'Sudah Berakhir'}
                  </div>
                )}
              </div>
            </div>
          )}
          {/* Prize & Team Size */}
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm space-y-4">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Trophy size={20} className="text-amber-500" />
              Hadiah & Ketentuan Tim
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="p-4 rounded-xl bg-background border border-border space-y-1">
                <span className="text-xs text-muted">Total Hadiah</span>
                <p className="text-base font-bold text-foreground">
                  {competition.prize_pool_idr !== null
                    ? formatIDR(competition.prize_pool_idr)
                    : competition.prize_details
                      ? 'Penghargaan & Non-tunai'
                      : 'Belum diinformasikan'}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-background border border-border space-y-1">
                <span className="text-xs text-muted">Ukuran Tim</span>
                <p className="text-base font-bold text-foreground">
                  {teamSizeText ?? 'Belum diinformasikan'}
                </p>
              </div>
            </div>
            {competition.prize_details && (
              <div className="pt-2 border-t border-border/60">
                <h3 className="text-xs font-semibold text-muted mb-1.5">Rincian Hadiah</h3>
                <div className="text-sm text-foreground/90 whitespace-pre-line leading-relaxed break-words [overflow-wrap:anywhere]">
                  {formatPreLineText(competition.prize_details)}
                </div>
              </div>
            )}
          </div>


          {/* Description */}
          {competition.description && (
            <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm space-y-3">
              <h2 className="text-lg font-bold text-foreground">
                Tentang Kompetisi
              </h2>
              <div className="text-sm text-foreground/90 whitespace-pre-line leading-relaxed break-words [overflow-wrap:anywhere]">
                {formatPreLineText(competition.description)}
              </div>
            </div>
          )}

          {/* Stages Timeline */}
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm space-y-6">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div>
                <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                  <Calendar size={20} className="text-accent" />
                  Alur & Jadwal Tahapan
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Seluruh tahapan kegiatan dari awal hingga penganugerahan pemenang.
                </p>
              </div>
              <span className="text-xs font-semibold text-muted">
                {competition.stages.length} Tahap
              </span>
            </div>

            {competition.slug === 'huawei-ict-competition-2026-2027' && (
              <div className="rounded-xl border border-accent/30 bg-accent/5 p-4 flex items-start gap-3 text-xs text-foreground/90 leading-relaxed">
                <Sparkles size={16} className="text-accent shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    Catatan Jadwal: Tahapan Lengkap Huawei ICT
                  </p>
                  <p className="text-muted leading-relaxed">
                    Jadwal tahapan di bawah merangkum alur resmi mulai dari registrasi akademi, seleksi nasional di Indonesia, final regional Asia Pasifik, hingga <strong>Puncak Global Final</strong> di Shenzhen, Tiongkok (Mei 2027) sesuai buku panduan <em>Huawei ICT Competition Manual 2026_2027.pdf</em>. Biaya pendaftaran dan akomodasi finalis ditanggung sepenuhnya (gratis).
                  </p>
                </div>
              </div>
            )}
            {competition.stages.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-6 text-center">
                <p className="text-xs sm:text-sm text-muted">
                  Jadwal lengkap belum tersedia. Tanggal atau tahapan yang sudah diumumkan tercantum pada deskripsi; tidak ada deadline kalender yang diasumsikan.
                </p>
              </div>
            ) : (
              <div className="relative pl-6 space-y-8 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-border">
              {competition.stages.map((stage: Stage) => {
                const isPast = new Date(stage.end_date) < new Date();
                const isNow =
                  new Date(stage.start_date) <= new Date() &&
                  new Date(stage.end_date) >= new Date();

                return (
                  <div key={stage.id} className="relative group">
                    {/* Node Dot */}
                    <span
                      className={`absolute -left-6 top-1 h-5 w-5 rounded-full border-2 flex items-center justify-center transition-all ${
                        isNow
                          ? 'bg-accent border-accent text-accent-foreground ring-4 ring-accent/20'
                          : isPast
                            ? 'bg-surface border-muted/50 text-muted'
                            : 'bg-surface border-border text-foreground'
                      }`}
                    >
                      {isPast ? (
                        <CheckCircle2 size={12} className="text-muted" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      )}
                    </span>

                    {/* Stage Card */}
                    <div
                      className={`rounded-xl border p-4 sm:p-5 transition-all ${
                        isNow
                          ? 'bg-accent/[0.04] border-accent/40 shadow-sm'
                          : 'bg-background border-border/80'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-bold text-foreground">
                            {stage.name}
                          </h3>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-surface border border-border text-muted">
                            {STAGE_TYPE_LABELS[stage.type]}
                          </span>
                          {stage.is_attendance_required && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/15 text-rose-500 border border-rose-500/25">
                              Wajib Hadir
                            </span>
                          )}
                        </div>

                        {/* Fee Badge */}
                        <div className="text-xs font-semibold">
                          {stage.is_free ? (
                            <span className="text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-md">
                              Gratis
                            </span>
                          ) : (
                            <span className="text-foreground bg-surface border border-border px-2 py-0.5 rounded-md">
                              {stage.price_idr ? formatIDR(stage.price_idr) : 'Berbayar'}
                              {stage.price_note ? ` (${stage.price_note})` : ''}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Dates */}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 text-xs text-muted mt-2.5">
                        <div className="flex items-center gap-1.5">
                          <Clock size={13} className="text-accent shrink-0" />
                          <span>
                            <span className="text-muted/80">Mulai:</span> {formatDateTime(stage.start_date)}
                          </span>
                        </div>
                        <span className="hidden sm:inline text-border">•</span>
                        <div className="flex items-center gap-1.5">
                          <Clock size={13} className="text-accent shrink-0 sm:hidden" />
                          <span>
                            <span className="text-muted/80">Deadline:</span> {formatDateTime(stage.end_date)}
                          </span>
                        </div>
                      </div>

                      {/* Workshop Session Breakdown (e.g. Qiskit Training Series) */}
                      {competition.slug === 'qiskit-fall-fest-its-2026' && stage.type === 'workshop' && (
                        <div className="mt-4 pt-3.5 border-t border-border/60">
                          <details open className="group rounded-xl border border-border bg-surface/60 overflow-hidden text-xs">
                            <summary className="flex items-center justify-between p-3.5 cursor-pointer font-bold text-foreground bg-surface-hover/40 hover:bg-surface-hover/70 transition-colors select-none list-none">
                              <span className="flex items-center gap-2">
                                <BookOpen size={14} className="text-accent" />
                                <span>Agenda Sesi Training Series (8 Sesi Terjadwal)</span>
                              </span>
                              <ChevronDown size={14} className="text-muted transition-transform duration-200 group-open:rotate-180" />
                            </summary>
                            <div className="p-3.5 pt-2 border-t border-border/40 space-y-2.5">
                              <p className="text-[11px] text-muted leading-relaxed">
                                Pelatihan ini merupakan <strong>rangkaian 8 sesi berkala daring/hybrid</strong> pada tanggal tertentu (bukan kelas harian nonstop). Peserta bebas mengatur kehadiran pada sesi berikut:
                              </p>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-2">
                                {QISKIT_WORKSHOP_SESSIONS.map((sess) => (
                                  <div
                                    key={sess.session}
                                    className="p-2.5 rounded-lg border border-border/70 bg-background/80 flex flex-col justify-between gap-1.5"
                                  >
                                    <div>
                                      <div className="flex items-center justify-between gap-2 mb-1">
                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-accent/15 text-accent">
                                          Sesi {sess.session}
                                        </span>
                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-surface border border-border text-muted">
                                          {sess.format}
                                        </span>
                                      </div>
                                      <h4 className="font-bold text-foreground text-xs leading-snug">
                                        {sess.title}
                                      </h4>
                                      <p className="text-[11px] text-muted/90 mt-1 line-clamp-2">
                                        {sess.topic}
                                      </p>
                                    </div>
                                    <div className="pt-1.5 border-t border-border/30 flex items-center justify-between text-[10px] text-muted">
                                      <span className="font-semibold text-accent">
                                        {sess.dateStr} • {sess.timeStr}
                                      </span>
                                      <span className="truncate max-w-[130px] text-right" title={sess.speaker}>
                                        {sess.speaker}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </details>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </div>

          {/* Registration Batch Comparison Table */}
          {registrationStages.length > 1 && (
            <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Coins size={18} className="text-accent" />
                Perbandingan Biaya & Batch Pendaftaran
              </h2>

              <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 scrollbar-none touch-momentum">
                <table className="w-full min-w-[500px] text-left text-xs">
                  <thead className="border-b border-border bg-background text-muted">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Gelombang</th>
                      <th className="py-2.5 px-3 font-semibold">Periode</th>
                      <th className="py-2.5 px-3 font-semibold">Biaya</th>
                      <th className="py-2.5 px-3 font-semibold">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {registrationStages.map((stage) => (
                      <tr key={stage.id} className="hover:bg-surface-hover/50">
                        <td className="py-3 px-3 font-medium text-foreground">
                          {stage.name}
                        </td>
                        <td className="py-3 px-3 text-muted">
                          {formatDate(stage.start_date)} - {formatDate(stage.end_date)}
                        </td>
                        <td className="py-3 px-3 font-bold text-foreground">
                          {stage.is_free
                            ? 'Gratis'
                            : stage.price_idr
                              ? formatIDR(stage.price_idr)
                              : 'Berbayar'}
                        </td>
                        <td className="py-3 px-3 text-muted">
                          {stage.price_note || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Links & Info Sidebar */}
        <div className="lg:col-span-4 space-y-6">
          {/* Join Action Card */}
          <div className="rounded-2xl border border-accent/40 bg-accent/5 p-6 shadow-sm space-y-3">
            <div className="flex items-center gap-2 font-bold text-foreground">
              <Sparkles size={18} className="text-accent" />
              <span>{userJoinData ? 'Status Pendaftaran' : 'Ikuti Kompetisi'}</span>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              {userJoinData
                ? competition.stages.length === 0
                  ? 'Keikutsertaan tercatat pada daftar kompetisi Anda. Belum ada jadwal untuk kalender atau deteksi bentrok.'
                  : 'Anda telah mengikuti kompetisi ini. Seluruh jadwal dan batas waktu telah tersimpan di kalender & timeline pribadi Anda.'
                : competition.stages.length === 0
                  ? 'Keikutsertaan dapat dicatat, tetapi belum ada jadwal untuk kalender atau deteksi bentrok.'
                  : 'Ikuti kompetisi ini untuk memasukkannya ke timeline pribadi, melacak status keikutsertaan, dan mendapatkan pengingat deadline via Telegram.'}
            </p>
            <JoinButton
              competition={competition}
              isJoined={!!userJoinData}
              registeredStageId={userJoinData?.registered_stage_id}
              feePaidIdr={userJoinData?.fee_paid_idr}
              notes={userJoinData?.notes}
              progressStatus={userJoinData?.progress_status}
              className="w-full justify-center"
              size="lg"
            />
          </div>

          <CompetitionLinkHubsCard competitionId={competition.id} />

          {/* Quick Info Box */}
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-foreground uppercase tracking-wider text-muted">
              Ringkasan Info
            </h3>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between py-1 border-b border-border/60">
                <span className="text-muted">Kategori</span>
                <span className="font-semibold text-foreground">
                  {CATEGORY_LABELS[competition.category]}
                </span>
              </div>

              <div className="flex justify-between py-1 border-b border-border/60">
                <span className="text-muted">Tingkat</span>
                <span className="font-semibold text-foreground">
                  {competition.level ? LEVEL_LABELS[competition.level] : '-'}
                </span>
              </div>

              <div className="flex justify-between py-1 border-b border-border/60">
                <span className="text-muted">Status</span>
                <span className="font-semibold text-foreground">
                  {STATUS_LABELS[competition.status]}
                </span>
              </div>

              <div className="flex justify-between py-1 border-b border-border/60">
                <span className="text-muted">Jumlah Tahap</span>
                <span className="font-semibold text-foreground">
                  {competition.stages.length} Tahap
                </span>
              </div>
            </div>
          </div>

          {/* External Links */}
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Globe size={16} className="text-accent" />
              Tautan & Kontak Resmi
            </h3>

            <div className="space-y-2.5">
              {competition.website_url ? (
                <a
                  href={competition.website_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between p-3 rounded-xl bg-background border border-border hover:bg-surface-hover text-xs font-semibold text-foreground transition-all group"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Globe size={15} className="text-accent" /> Website Resmi
                  </span>
                  <ExternalLink
                    size={14}
                    className="text-muted group-hover:text-foreground shrink-0"
                  />
                </a>
              ) : null}

              {competition.guidebook_url ? (
                <a
                  href={competition.guidebook_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between p-3 rounded-xl bg-background border border-border hover:bg-surface-hover text-xs font-semibold text-foreground transition-all group"
                >
                  <span className="flex items-center gap-2 truncate">
                    <FileText size={15} className="text-rose-500" /> Buku Panduan (PDF)
                  </span>
                  <ExternalLink
                    size={14}
                    className="text-muted group-hover:text-foreground shrink-0"
                  />
                </a>
              ) : null}

              {competition.instagram_url ? (
                <a
                  href={competition.instagram_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between p-3 rounded-xl bg-background border border-border hover:bg-surface-hover text-xs font-semibold text-foreground transition-all group"
                >
                  <span className="flex items-center gap-2 truncate">
                    <InstagramIcon size={15} className="text-pink-500" /> Instagram
                  </span>
                  <ExternalLink
                    size={14}
                    className="text-muted group-hover:text-foreground shrink-0"
                  />
                </a>
              ) : null}

              {competition.contact_url ? (
                <div className="p-3 rounded-xl bg-background border border-border text-xs space-y-1">
                  <span className="flex items-center gap-2 text-muted font-medium">
                    <Phone size={14} className="text-emerald-500" /> Narahubung Panitia
                  </span>
                  <p className="font-semibold text-foreground pl-5 break-all">
                    {competition.contact_url}
                  </p>
                </div>
              ) : null}

              {!competition.website_url &&
                !competition.guidebook_url &&
                !competition.instagram_url &&
                !competition.contact_url && (
                  <p className="text-xs text-muted">
                    Tidak ada tautan eksternal yang dicantumkan.
                  </p>
                )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

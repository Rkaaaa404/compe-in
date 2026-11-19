'use client';

import { useState, useEffect, useId, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { createClient } from '@/lib/supabase/client';
import { getPosterUrl, isPosterObjectKey } from '@/lib/utils/posters';
import { compressPosterImage } from '@/lib/utils/image-compression';
import {
  CATEGORY_LABELS,
  LEVEL_LABELS,
  type CompetitionCategory,
  type CompetitionLevel,
} from '@/types';
import {
  competitionSchema,
  competitionWithStagesSchema,
  stageDraftSchema,
  draftToApiPayload,
  type CompetitionDraft,
  type CompetitionWithStagesFormData,
  type StageDraft,
} from '@/lib/validators/competition';
import { toDateTimeInput } from '@/lib/utils/dates';
import { StagesForm } from './StagesForm';
import { InstagramIcon } from '@/components/ui/Icons';
import {
  Trophy,
  Users,
  Shield,
  Eye,
  Lock,
  Upload,
  Globe,
  FileText,
  Phone,
  CheckCircle,
  AlertCircle,
  Loader2,
  ExternalLink,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';

interface CompetitionFormProps {
  initialData?: CompetitionDraft;
  onSubmit: (data: CompetitionWithStagesFormData) => Promise<void>;
  submitButtonText?: string;
  isAiExtracted?: boolean;
  canManageAudience?: boolean;
  /** Admins can choose any team as the audience, not only their own. */
  isAdmin?: boolean;
}
export function CompetitionForm({
  initialData,
  onSubmit,
  submitButtonText = 'Simpan Kompetisi',
  isAiExtracted = false,
  canManageAudience = true,
  isAdmin = false,
}: CompetitionFormProps) {
  const formId = useId();
  const [formData, setFormData] = useState<CompetitionDraft>(() => {
    if (initialData) {
      return {
        ...initialData,
        competition: {
          ...initialData.competition,
          prize_pool_idr: initialData.competition.prize_pool_idr ?? null,
          prize_details: initialData.competition.prize_details || '',
          team_size_min: initialData.competition.team_size_min ?? null,
          team_size_max: initialData.competition.team_size_max ?? null,
          visibility: initialData.competition.visibility ?? 'public',
          audience_workspace_ids: initialData.competition.audience_workspace_ids ?? [],
        },
      };
    }
    const now = new Date();
    const future = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    return {
      competition: {
        name: '',
        description: '',
        category: 'hackathon',
        level: null,
        organizer: '',
        website_url: '',
        guidebook_url: '',
        source_url: '',
        instagram_url: '',
        linkedin_url: '',
        contact_url: '',
        image_path: '',
        prize_pool_idr: null,
        prize_details: '',
        team_size_min: null,
        team_size_max: null,
        visibility: 'public',
        audience_workspace_ids: [],
      },
      stages: [
        {
          name: 'Pendaftaran Batch 1',
          type: 'registration',
          is_attendance_required: false,
          start_date: toDateTimeInput(now.toISOString()),
          end_date: toDateTimeInput(future.toISOString()),
          is_free: true,
          price_idr: 0,
          price_note: '',
          sort_order: 0,
        },
      ],
    };
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  // User teams for audience selection
  const [teams, setTeams] = useState<Array<{ id: string; name: string; kind: string }>>([]);
  const [teamsLoading, setTeamsLoading] = useState(true);
  const [teamsError, setTeamsError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    // Admins may target any team (enforced again by resolve_competition_audience);
    // other creators can only pick teams they belong to.
    fetch(isAdmin ? '/api/admin/teams' : '/api/workspaces', { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error('Gagal memuat daftar tim');
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        if (data.success && isAdmin && Array.isArray(data.teams)) {
          setTeams(data.teams.map((t: { id: string; name: string }) => ({ id: t.id, name: t.name, kind: 'team' })));
        } else if (data.success && Array.isArray(data.workspaces)) {
          setTeams(data.workspaces.filter((w: { kind?: string }) => w.kind === 'team'));
        } else {
          setTeamsError('Gagal memuat daftar tim');
        }
      })
      .catch(() => {
        if (active) setTeamsError('Gagal memuat daftar tim');
      })
      .finally(() => {
        if (active) setTeamsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);
  const [teamFilter, setTeamFilter] = useState('');
  const visibleTeams = useMemo(() => {
    const q = teamFilter.trim().toLowerCase();
    return q ? teams.filter((t) => t.name.toLowerCase().includes(q)) : teams;
  }, [teams, teamFilter]);

  // AI Caption Refiner state
  const [isRefineOpen, setIsRefineOpen] = useState(false);
  const [rawCaption, setRawCaption] = useState('');
  const [isRefining, setIsRefining] = useState(false);
  const [refinedPreview, setRefinedPreview] = useState<string | null>(null);
  const [refineError, setRefineError] = useState<string | null>(null);

  const handleRefineCaption = async (overrideCaption?: string) => {
    const textToProcess = overrideCaption !== undefined ? overrideCaption : rawCaption;
    if (!textToProcess.trim()) {
      setRefineError('Masukkan atau tempelkan teks caption terlebih dahulu.');
      return;
    }

    setRefineError(null);
    setIsRefining(true);
    try {
      const res = await fetch('/api/refine-description', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caption: textToProcess,
          competitionName: formData.competition.name || undefined,
        }),
      });

      const data = await res.json();
      if (!data.success || !data.description) {
        throw new Error(data.error || 'Gagal merapikan deskripsi');
      }

      setRefinedPreview(data.description);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses caption.';
      setRefineError(message);
      setIsRefining(false);
    }
  };

  const handleApplyRefined = () => {
    if (!refinedPreview) return;
    handleCompetitionChange('description', refinedPreview);
    setIsRefineOpen(false);
    setRefinedPreview(null);
    setRawCaption('');
  };

  const handleSampleCaption = () => {
    const sample = `🔥🚀 HALO WARGA TECH!! PROUDLY PRESENT: UI HACKFEST 2026 🎉🏆 Siapkan tim kalian 3 orang buat bikin solusi AI terbaik. Total hadiah 25 JUTA RUPIAH!! E-sertif buat semua peserta yaaa. Terbuka untuk seluruh mhs D3/D4/S1 se-Indonesia. Jangan lupa follow @uihackfest dan tag 3 temen kalian di kolom komentar!! #lomba #hackathon #infolomba #fyp #coding`;
    setRawCaption(sample);
    handleRefineCaption(sample);
  };

  const handleCompetitionChange = (field: keyof CompetitionDraft['competition'], value: unknown) => {
    setFormData((prev) => ({
      ...prev,
      competition: {
        ...prev.competition,
        [field]: value,
      },
    }));
  };

  const handleStagesChange = (stages: StageDraft[]) => {
    setFormData((prev) => ({
      ...prev,
      stages,
    }));
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedMimes: Record<string, 'jpg' | 'png' | 'webp' | 'gif'> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
    };

    const ext = allowedMimes[file.type.toLowerCase()];
    if (!ext) {
      alert('Format gambar tidak didukung. Harap unggah file JPEG, PNG, WebP, atau GIF.');
      e.target.value = '';
      return;
    }

    if (file.size > 5242880) {
      alert('Ukuran file gambar maksimal adalah 5 MB.');
      e.target.value = '';
      return;
    }

    setIsUploading(true);
    try {
      const supabase = createClient();
      if (!supabase) {
        throw new Error('Koneksi Supabase belum dikonfigurasi');
      }
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        throw new Error('Anda harus masuk terlebih dahulu untuk mengunggah poster.');
      }

      // Auto-resize (max 1200px) & compress to WebP (< ~350 KB) before upload
      const compressed = await compressPosterImage(file, ext);
      const filePath = `${user.id}/${crypto.randomUUID()}.${compressed.ext}`;

      const { data: uploadData, error: uploadErr } = await supabase.storage
        .from('competition-posters')
        .upload(filePath, compressed.blob, {
          contentType: compressed.contentType,
          upsert: false,
        });

      if (uploadErr || !uploadData) {
        throw new Error(uploadErr?.message || 'Gagal mengunggah gambar ke storage');
      }

      handleCompetitionChange('image_path', uploadData.path);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal mengunggah poster';
      alert(message);
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setValidationErrors({});
    if (isUploading || isSubmitting) return;

    const fieldErrors: Record<string, string> = {};

    // Validate competition fields
    const compDataToValidate = { ...formData.competition };
    if (!canManageAudience) {
      delete (compDataToValidate as Record<string, unknown>).visibility;
      delete (compDataToValidate as Record<string, unknown>).audience_workspace_ids;
    }
    const compResult = competitionSchema.safeParse(compDataToValidate);
    if (!compResult.success) {
      compResult.error.issues.forEach((issue) => {
        fieldErrors[`competition.${issue.path.join('.')}`] = issue.message;
      });
    }
    if (compDataToValidate.prize_pool_idr != null &&
        (!Number.isInteger(compDataToValidate.prize_pool_idr) ||
         compDataToValidate.prize_pool_idr < 0 ||
         compDataToValidate.prize_pool_idr > 999999999999999)) {
      fieldErrors['competition.prize_pool_idr'] =
        'Total hadiah harus berupa bilangan bulat antara 0 dan 999999999999999 IDR';
    }
    for (const field of ['team_size_min', 'team_size_max'] as const) {
      const value = compDataToValidate[field];
      if (value != null && (!Number.isInteger(value) || value < 1 || value > 2147483647)) {
        fieldErrors[`competition.${field}`] =
          'Jumlah anggota harus berupa bilangan bulat antara 1 dan 2147483647';
      }
    }
    if (formData.competition.visibility === 'teams' &&
        formData.competition.image_path &&
        !isPosterObjectKey(formData.competition.image_path)) {
      fieldErrors['competition.image_path'] =
        'Unggah poster untuk kompetisi khusus tim atau hapus URL poster publik';
    }
    if (canManageAudience && formData.competition.visibility === 'teams') {
      const originalIds = initialData?.competition.audience_workspace_ids ?? [];
      const additions = (formData.competition.audience_workspace_ids ?? [])
        .filter((id) => !originalIds.includes(id));
      if (additions.some((id) => !teams.some((team) => team.id === id)) ||
          (additions.length > 0 && (teamsLoading || teamsError))) {
        fieldErrors['competition.audience_workspace_ids'] =
          'Daftar tim belum berhasil dimuat. Pilih tim dari daftar yang tersedia.';
      }
    }

    // Validate stage drafts
    if (formData.stages && formData.stages.length > 0) {
      formData.stages.forEach((stage, idx) => {
        const stageRes = stageDraftSchema.safeParse(stage);
        if (!stageRes.success) {
          stageRes.error.issues.forEach((issue) => {
            fieldErrors[`stages.${idx}.${issue.path.join('.')}`] = issue.message;
          });
        }
      });
    }

    if (Object.keys(fieldErrors).length > 0) {
      setValidationErrors(fieldErrors);
      setErrorMessage(
        'Ada data yang belum lengkap atau format tidak sesuai. Silakan periksa kembali bagian yang bertanda merah.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    try {
      setIsSubmitting(true);
      const apiPayload = draftToApiPayload({
        ...formData,
        competition: compDataToValidate,
      });
      const apiResult = competitionWithStagesSchema.safeParse(apiPayload);

      if (!apiResult.success) {
        apiResult.error.issues.forEach((issue) => {
          fieldErrors[issue.path.join('.')] = issue.message;
        });
        setValidationErrors(fieldErrors);
        setErrorMessage('Validasi data gagal. Periksa kolom yang ditandai.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      await onSubmit(apiResult.data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan data.';
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-8">
      {errorMessage && (
        <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-4 flex items-start gap-3">
          <AlertCircle className="text-rose-500 shrink-0 mt-0.5" size={20} />
          <div>
            <h4 className="text-sm font-semibold text-rose-500">Gagal Menyimpan</h4>
            <p className="text-xs text-rose-500/90 mt-0.5">{errorMessage}</p>
          </div>
        </div>
      )}

      {isAiExtracted && (
        <div className="rounded-xl bg-teal-500/10 border border-teal-500/25 p-4 flex items-start gap-3">
          <CheckCircle className="text-accent shrink-0 mt-0.5" size={20} />
          <div>
            <h4 className="text-sm font-semibold text-foreground">
              Formulir Terisi dari Smart Import!
            </h4>
            <p className="text-xs text-muted mt-0.5">
              Data di bawah telah disesuaikan dengan hasil analisis AI. Harap periksa setiap kolom dan ubah jika ada bagian yang kurang tepat sebelum menekan tombol simpan.
            </p>
          </div>
        </div>
      )}

      {/* Section 1: Informasi Utama */}
      <div className="rounded-2xl border border-border bg-surface p-5 sm:p-7 shadow-sm space-y-5">
        <h3 className="text-base font-semibold text-foreground flex items-center gap-2 border-b border-border pb-3">
          <Trophy size={18} className="text-accent" />
          Informasi Utama Kompetisi
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          {/* Nama Kompetisi */}
          <div className="sm:col-span-12">
            <label htmlFor={`${formId}-name`} className="block text-xs font-medium text-foreground mb-1">
              Nama Kompetisi <span className="text-red-500">*</span>
            </label>
            <input
              id={`${formId}-name`}
              type="text"
              required
              placeholder="Contoh: Hackathon Nasional Gemastik XIX 2026"
              value={formData.competition.name}
              onChange={(e) => handleCompetitionChange('name', e.target.value)}
              className="w-full px-3.5 py-2.5 min-h-11 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            />
            {validationErrors['competition.name'] && (
              <p className="text-xs text-red-500 mt-1">
                {validationErrors['competition.name']}
              </p>
            )}
          </div>

          {/* Penyelenggara */}
          <div className="sm:col-span-6">
            <label htmlFor={`${formId}-organizer`} className="block text-xs font-medium text-foreground mb-1">
              Penyelenggara (Institusi / Kampus / Organisasi)
            </label>
            <input
              id={`${formId}-organizer`}
              type="text"
              placeholder="Contoh: BEM FASILKOM UI & Google Developer Student Club"
              value={formData.competition.organizer || ''}
              onChange={(e) =>
                handleCompetitionChange('organizer', e.target.value)
              }
              className="w-full px-3.5 py-2.5 min-h-11 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          {/* Kategori */}
          <div className="sm:col-span-3">
            <label htmlFor={`${formId}-category`} className="block text-xs font-medium text-foreground mb-1">
              Kategori Bidang <span className="text-red-500">*</span>
            </label>
            <select
              id={`${formId}-category`}
              value={formData.competition.category}
              onChange={(e) =>
                handleCompetitionChange(
                  'category',
                  e.target.value as CompetitionCategory
                )
              }
              className="w-full px-3.5 py-2.5 min-h-11 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            >
              {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {/* Tingkat */}
          <div className="sm:col-span-3">
            <label htmlFor={`${formId}-level`} className="block text-xs font-medium text-foreground mb-1">
              Tingkat Kompetisi
            </label>
            <select
              id={`${formId}-level`}
              value={formData.competition.level ?? ''}
              onChange={(e) =>
                handleCompetitionChange(
                  'level',
                  e.target.value ? (e.target.value as CompetitionLevel) : null
                )
              }
              className="w-full px-3.5 py-2.5 min-h-11 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="">Pilih Tingkat (Opsional)</option>
              {Object.entries(LEVEL_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {/* Deskripsi */}
          <div className="sm:col-span-12 space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <label htmlFor={`${formId}-description`} className="block text-xs font-medium text-foreground">
                Deskripsi Singkat / Ketentuan Kompetisi
              </label>

              <button
                type="button"
                onClick={() => setIsRefineOpen(!isRefineOpen)}
                className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg bg-accent/10 border border-accent/25 text-accent text-xs font-semibold hover:bg-accent/20 focus-visible:outline-2 focus-visible:outline-accent"
              >
                <Sparkles size={13} />
                <span>{isRefineOpen ? 'Tutup Asisten AI' : 'Rapikan dari Caption Medsos (AI)'}</span>
              </button>
            </div>

            {/* Expandable Caption Refiner Assistant */}
            {isRefineOpen && (
              <div className="rounded-xl border border-accent/30 bg-accent/[0.03] p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Wand2 size={14} className="text-accent" />
                      Auto-Format Deskripsi dari Caption Berantakan
                    </h4>
                    <p className="text-[11px] text-muted mt-0.5">
                      Tempel caption Instagram / WhatsApp yang banyak emoji & hashtag. AI akan menyaringnya menjadi deskripsi terstruktur (Tema, Syarat Peserta, Hadiah).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsRefineOpen(false)}
                    aria-label="Tutup asisten AI"
                    className="inline-flex min-h-11 min-w-11 items-center justify-center text-muted hover:text-foreground rounded-md focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <X size={15} />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <textarea
                    aria-label="Caption yang akan dirapikan"
                    rows={4}
                    placeholder="Tempel caption broadcast atau postingan lomba yang berantakan di sini..."
                    value={rawCaption}
                    onChange={(e) => setRawCaption(e.target.value)}
                    disabled={isRefining}
                    className="w-full px-3 py-2 rounded-lg bg-background border border-border text-xs text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-accent"
                  />
                  {refineError && (
                    <p className="text-[11px] text-rose-500">{refineError}</p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                  <button
                    type="button"
                    onClick={handleSampleCaption}
                    disabled={isRefining}
                    className="min-h-11 text-[11px] text-muted hover:text-foreground underline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    Coba Contoh Caption Berantakan
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRefineCaption()}
                    disabled={isRefining || !rawCaption.trim()}
                    className="inline-flex min-h-11 items-center gap-2 px-4 py-2 rounded-lg bg-accent text-accent-foreground text-xs font-semibold hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {isRefining ? (
                      <>
                        <Loader2 size={13} className="animate-spin" />
                        <span>Merapikan dengan AI...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={13} />
                        <span>Format Deskripsi</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Preview Result */}
                {refinedPreview && (
                  <div className="mt-3 pt-3 border-t border-accent/20 space-y-2.5">
                    <span className="text-[11px] font-bold text-accent uppercase tracking-wider block">
                      Hasil Format AI:
                    </span>
                    <div className="rounded-lg bg-background border border-border p-3 text-xs text-foreground/90 whitespace-pre-line max-h-48 overflow-y-auto leading-relaxed">
                      {refinedPreview}
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setRefinedPreview(null)}
                        className="min-h-11 px-3 py-1.5 rounded-lg text-xs font-medium text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={handleApplyRefined}
                        className="inline-flex min-h-11 items-center gap-1.5 px-4 py-1.5 rounded-lg bg-accent text-accent-foreground text-xs font-semibold hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        <CheckCircle size={13} />
                        <span>Terapkan ke Kolom Deskripsi</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <textarea
              id={`${formId}-description`}
              rows={5}
              placeholder="Jelaskan tema lomba, eligibility peserta, gambaran umum, hadiah, atau ketentuan lainnya..."
              value={formData.competition.description || ''}
              onChange={(e) =>
                handleCompetitionChange('description', e.target.value)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent leading-relaxed"
            />
          </div>
        </div>
      </div>
      {/* Section: Hadiah & Ukuran Tim */}
      <div className="rounded-2xl border border-border bg-surface p-5 sm:p-7 shadow-sm space-y-4">
        <h3 className="text-base font-semibold text-foreground flex items-center gap-2 border-b border-border pb-3">
          <Trophy size={18} className="text-accent" />
          Hadiah
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor={`${formId}-prize`} className="block text-xs font-medium text-foreground mb-1">
              Total hadiah (IDR)
            </label>
            <input
              id={`${formId}-prize`}
              step={1}
              type="number"
              min={0}
              max={999999999999999}
              placeholder="Contoh: 25000000 (kosongkan jika belum ada)"
              aria-invalid={Boolean(validationErrors['competition.prize_pool_idr'])}
              value={formData.competition.prize_pool_idr ?? ''}
              onChange={(e) =>
                handleCompetitionChange('prize_pool_idr', e.target.value === '' ? null : Number(e.target.value))
              }
              className="w-full px-3.5 py-2.5 min-h-11 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            />
            {validationErrors['competition.prize_pool_idr'] && (
              <p className="text-xs text-rose-500 mt-1">
                {validationErrors['competition.prize_pool_idr']}
              </p>
            )}
          </div>

          <div>
            <label htmlFor={`${formId}-prize-details`} className="block text-xs font-medium text-foreground mb-1">
              Rincian hadiah
            </label>
            <textarea
              id={`${formId}-prize-details`}
              rows={2}
              maxLength={5000}
              placeholder="Contoh: Juara 1 Rp15.000.000, Juara 2 Rp10.000.000 dan sertifikat..."
              value={formData.competition.prize_details || ''}
              onChange={(e) =>
                handleCompetitionChange('prize_details', e.target.value)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
            />
            {validationErrors['competition.prize_details'] && (
              <p className="text-xs text-rose-500 mt-1">
                {validationErrors['competition.prize_details']}
              </p>
            )}
          </div>

          <h3 className="sm:col-span-2 flex items-center gap-2 border-b border-border pb-3 text-base font-semibold text-foreground">
            <Users size={18} className="text-accent" /> Ukuran Tim
          </h3>
          <div>
            <label htmlFor={`${formId}-team-min`} className="block text-xs font-medium text-foreground mb-1">
              Minimal anggota
            </label>
            <input
              id={`${formId}-team-min`}
              max={2147483647}
              step={1}
              type="number"
              min={1}
              placeholder="Contoh: 2 (isi 1 untuk individu)"
              aria-invalid={Boolean(validationErrors['competition.team_size_min'])}
              value={formData.competition.team_size_min ?? ''}
              onChange={(e) =>
                handleCompetitionChange('team_size_min', e.target.value === '' ? null : Number(e.target.value))
              }
              className="w-full px-3.5 py-2.5 min-h-11 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            />
            {validationErrors['competition.team_size_min'] && (
              <p className="text-xs text-rose-500 mt-1">
                {validationErrors['competition.team_size_min']}
              </p>
            )}
          </div>

          <div>
            <label htmlFor={`${formId}-team-max`} className="block text-xs font-medium text-foreground mb-1">
              Maksimal anggota
            </label>
            <input
              id={`${formId}-team-max`}
              max={2147483647}
              step={1}
              type="number"
              min={1}
              placeholder="Contoh: 4 (isi 1 untuk individu)"
              aria-invalid={Boolean(validationErrors['competition.team_size_max'])}
              value={formData.competition.team_size_max ?? ''}
              onChange={(e) =>
                handleCompetitionChange('team_size_max', e.target.value === '' ? null : Number(e.target.value))
              }
              className="w-full px-3.5 py-2.5 min-h-11 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            />
            {validationErrors['competition.team_size_max'] && (
              <p className="text-xs text-rose-500 mt-1">
                {validationErrors['competition.team_size_max']}
              </p>
            )}
          </div>

          <div className="sm:col-span-2 text-[11px] text-muted">
            Isi 1–1 untuk kompetisi individu. Kosongkan batas yang belum diinformasikan oleh panitia.
          </div>
        </div>
      </div>

      {/* Section 2: Poster & Gambar */}
      <div className="rounded-2xl border border-border bg-surface p-5 sm:p-7 shadow-sm space-y-4">
        <h3 className="text-base font-semibold text-foreground flex items-center gap-2 border-b border-border pb-3">
          <Upload size={18} className="text-accent" />
          Poster Banner Kompetisi
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
          <div className="sm:col-span-4">
            <div className="relative aspect-[16/9] w-full rounded-xl border-2 border-dashed border-border flex items-center justify-center overflow-hidden bg-background">
              {getPosterUrl(formData.competition.image_path ?? null) ? (
                <Image
                  src={getPosterUrl(formData.competition.image_path ?? null)!}
                  alt="Poster preview"
                  fill
                  className="object-cover"
                  unoptimized
                />
              ) : (
                <div className="text-center p-4">
                  <Upload className="mx-auto h-8 w-8 text-muted mb-2" />
                  <p className="text-xs text-muted">Belum ada poster</p>
                </div>
              )}
            </div>
          </div>

          <div className="sm:col-span-8 space-y-3">
            <div>
              <label htmlFor={`${formId}-poster-upload`} className="block text-xs font-medium text-foreground mb-1">
                Unggah File Gambar Poster (JPEG, PNG, WebP, GIF — Maks 5 MB)
              </label>
              <input
                id={`${formId}-poster-upload`}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleImageUpload}
                disabled={isUploading}
                className="w-full min-h-11 text-xs text-muted file:mr-3 file:min-h-11 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-surface-hover file:text-foreground hover:file:bg-border cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent"
              />
              {isUploading && (
                <p className="text-xs text-accent mt-1 flex items-center gap-1">
                  <Loader2 size={13} className="animate-spin" /> Mengunggah...
                </p>
              )}
            </div>

            <div className="relative">
              <label htmlFor={`${formId}-poster-url`} className="text-[11px] text-muted block mb-1">
                Atau masukkan URL gambar langsung (khusus kompetisi publik):
              </label>
              <input
                id={`${formId}-poster-url`}
                type="url"
                placeholder="https://example.com/poster.jpg"
                value={isPosterObjectKey(formData.competition.image_path ?? '') ? '' : formData.competition.image_path || ''}
                onChange={(e) =>
                  handleCompetitionChange('image_path', e.target.value)
                }
                disabled={formData.competition.visibility === 'teams'}
                className="w-full min-h-11 px-3 py-2.5 rounded-lg bg-background border border-border text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-50 disabled:cursor-not-allowed"
              />
              {formData.competition.visibility === 'teams' && (
                <p className="text-[11px] text-amber-500 mt-1">
                  Kompetisi khusus tim memerlukan poster yang diunggah secara aman atau kosongkan poster.
                </p>
              )}
            </div>
            {formData.competition.image_path && (
              <button
                type="button"
                onClick={() => handleCompetitionChange('image_path', '')}
                disabled={isUploading}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-xs font-semibold text-foreground hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
              >
                <X size={14} /> Hapus poster
              </button>
            )}
            {validationErrors['competition.image_path'] && (
              <p role="alert" className="text-xs text-rose-500">{validationErrors['competition.image_path']}</p>
            )}
          </div>
        </div>
      </div>

      {/* Section 3: Tahapan & Timeline (StagesForm) */}
      <div className="rounded-2xl border border-border bg-surface p-5 sm:p-7 shadow-sm">
        <StagesForm
          stages={formData.stages}
          onChange={handleStagesChange}
          errors={validationErrors}
          isAiExtracted={isAiExtracted}
        />
        {validationErrors['stages'] && (
          <p className="text-xs text-red-500 mt-2">
            {validationErrors['stages']}
          </p>
        )}
      </div>

      {/* Section 4: Tautan & Narahubung */}
      <div className="rounded-2xl border border-border bg-surface p-5 sm:p-7 shadow-sm space-y-4">
        <h3 className="text-base font-semibold text-foreground flex items-center gap-2 border-b border-border pb-3">
          <Globe size={18} className="text-accent" />
          Tautan Penting & Kontak Panitia
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor={`${formId}-website`} className="block text-xs font-medium text-foreground mb-1 flex items-center gap-1.5">
              <Globe size={14} className="text-muted" /> Website Resmi Lomba
            </label>
            <input
              id={`${formId}-website`}
              type="url"
              placeholder="https://..."
              value={formData.competition.website_url || ''}
              onChange={(e) =>
                handleCompetitionChange('website_url', e.target.value)
              }
              className="w-full px-3.5 py-2.5 min-h-11 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            />
            {validationErrors['competition.website_url'] && (
              <p className="mt-1 text-xs text-rose-500">{validationErrors['competition.website_url']}</p>
            )}
          </div>

          <div>
            <label htmlFor={`${formId}-guidebook`} className="block text-xs font-medium text-foreground mb-1 flex items-center gap-1.5">
              <FileText size={14} className="text-muted" /> Link Guidebook / Buku Panduan (PDF)
            </label>
            <input
              id={`${formId}-guidebook`}
              type="url"
              placeholder="https://.../guidebook.pdf"
              value={formData.competition.guidebook_url || ''}
              onChange={(e) =>
                handleCompetitionChange('guidebook_url', e.target.value)
              }
              className="w-full px-3.5 py-2.5 min-h-11 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            />
            {validationErrors['competition.guidebook_url'] && (
              <p className="mt-1 text-xs text-rose-500">{validationErrors['competition.guidebook_url']}</p>
            )}
          </div>

          <div>
            <label htmlFor={`${formId}-instagram`} className="block text-xs font-medium text-foreground mb-1 flex items-center gap-1.5">
              <InstagramIcon size={14} className="text-muted" /> Link Akun Instagram
            </label>
            <input
              id={`${formId}-instagram`}
              type="url"
              placeholder="https://instagram.com/..."
              value={formData.competition.instagram_url || ''}
              onChange={(e) =>
                handleCompetitionChange('instagram_url', e.target.value)
              }
              className="w-full px-3.5 py-2.5 min-h-11 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            />
            {validationErrors['competition.instagram_url'] && (
              <p className="mt-1 text-xs text-rose-500">{validationErrors['competition.instagram_url']}</p>
            )}
          </div>

          <div>
            <label htmlFor={`${formId}-contact`} className="block text-xs font-medium text-foreground mb-1 flex items-center gap-1.5">
              <Phone size={14} className="text-muted" /> Kontak Panitia / WhatsApp Narahubung
            </label>
            <input
              id={`${formId}-contact`}
              type="text"
              placeholder="081234567890 (Kak Panitia)"
              value={formData.competition.contact_url || ''}
              onChange={(e) =>
                handleCompetitionChange('contact_url', e.target.value)
              }
              className="w-full px-3.5 py-2.5 min-h-11 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            />
            {validationErrors['competition.contact_url'] && (
              <p className="mt-1 text-xs text-rose-500">{validationErrors['competition.contact_url']}</p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor={`${formId}-source`} className="block text-xs font-medium text-foreground mb-1 flex items-center gap-1.5">
              <ExternalLink size={14} className="text-muted" /> Link Sumber Informasi Asli (Source URL)
            </label>
            <input
              id={`${formId}-source`}
              type="url"
              placeholder="Link postingan atau sumber saat Anda menemukan kompetisi ini"
              value={formData.competition.source_url || ''}
              onChange={(e) =>
                handleCompetitionChange('source_url', e.target.value)
              }
              className="w-full px-3.5 py-2.5 min-h-11 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            />
            {validationErrors['competition.source_url'] && (
              <p className="mt-1 text-xs text-rose-500">{validationErrors['competition.source_url']}</p>
            )}
            <p className="text-[11px] text-muted mt-1">
              Disimpan untuk keperluan audit kebaruan data (&quot;Terakhir diverifikasi&quot;) agar peserta dapat memeriksa kembali info asli dari panitia.
            </p>
          </div>
        </div>
      </div>

      {/* Section: Visibilitas & Audiens */}
      <div className="rounded-2xl border border-border bg-surface p-5 sm:p-7 shadow-sm space-y-4">
        <h3 className="text-base font-semibold text-foreground flex items-center gap-2 border-b border-border pb-3">
          <Shield size={18} className="text-accent" />
          Visibilitas
        </h3>

        {canManageAudience ? (
          <div className="space-y-4">
            <div role="group" aria-label="Visibilitas kompetisi" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label
                className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                  formData.competition.visibility !== 'teams'
                    ? 'border-accent bg-accent/5 ring-1 ring-accent'
                    : 'border-border bg-background hover:bg-surface-hover'
                }`}
              >
                <input
                  type="radio"
                  name={`${formId}-visibility`}
                  value="public"
                  checked={formData.competition.visibility !== 'teams'}
                  onChange={() => {
                    handleCompetitionChange('visibility', 'public');
                    handleCompetitionChange('audience_workspace_ids', []);
                  }}
                  className="mt-1 text-accent focus:ring-accent"
                />
                <div>
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Eye size={14} className="text-emerald-500" /> Publik
                  </span>
                  <p className="text-[11px] text-muted mt-0.5">
                    Dapat dilihat dan dicari oleh seluruh pengguna terdaftar Compe-In.
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                  formData.competition.visibility === 'teams'
                    ? 'border-accent bg-accent/5 ring-1 ring-accent'
                    : 'border-border bg-background hover:bg-surface-hover'
                }`}
              >
                <input
                  type="radio"
                  name={`${formId}-visibility`}
                  value="teams"
                  checked={formData.competition.visibility === 'teams'}
                  onChange={() => {
                    handleCompetitionChange('visibility', 'teams');
                  }}
                  className="mt-1 text-accent focus:ring-accent"
                />
                <div>
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Lock size={14} className="text-accent" /> Khusus tim
                  </span>
                  <p className="text-[11px] text-muted mt-0.5">
                    Hanya dapat dilihat dan diakses oleh anggota tim yang Anda pilih.
                  </p>
                </div>
              </label>
            </div>

            {formData.competition.visibility === 'teams' && (
              <div className="p-4 rounded-xl bg-background border border-border space-y-3">
                <div className="flex items-center justify-between">
                  <p id={`${formId}-audience-label`} className="text-xs font-semibold text-foreground">
                    Pilih Tim Audiens (Minimal 1 Tim)
                  </p>
                  {teamsLoading && (
                    <span className="text-[11px] text-muted flex items-center gap-1">
                      <Loader2 size={12} className="animate-spin" /> Memuat tim...
                    </span>
                  )}
                </div>

                {teamsError && (
                  <p className="text-xs text-rose-500">{teamsError}</p>
                )}

                {!teamsLoading && !teamsError && teams.length === 0 ? (
                  <div className="text-xs text-muted space-y-1">
                    <p>{isAdmin ? 'Belum ada tim di Compe-In.' : 'Anda belum tergabung dalam tim manapun.'}</p>
                    <p>
                      Silakan buat tim terlebih dahulu di{' '}
                      <Link
                        href={isAdmin ? '/admin' : '/workspaces'}
                        className="inline-flex min-h-11 items-center text-accent underline font-semibold focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        {isAdmin ? 'Panel Admin → Tim' : 'Kelola Tim'}
                      </Link>{' '}
                      sebelum membuat kompetisi khusus tim.
                    </p>
                  </div>
                ) : (
                  <>
                  {teams.length > 6 && (
                    <input
                      type="search"
                      value={teamFilter}
                      onChange={(e) => setTeamFilter(e.target.value)}
                      placeholder="Cari tim..."
                      aria-label="Cari tim audiens"
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
                    />
                  )}
                  {isAdmin && (
                    <p className="text-[11px] text-muted">
                      Sebagai admin, Anda dapat memilih tim mana pun. Anggota tim bisa diatur di Panel Admin → Pengguna.
                    </p>
                  )}
                  <div role="group" aria-labelledby={`${formId}-audience-label`} className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto">
                    {visibleTeams.map((team) => {
                      const isSelected = (formData.competition.audience_workspace_ids || []).includes(team.id);
                      return (
                        <label
                          key={team.id}
                          className="flex min-h-11 items-center gap-2.5 p-2.5 rounded-lg border border-border bg-surface hover:bg-surface-hover cursor-pointer text-xs focus-within:ring-2 focus-within:ring-accent"
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              const current = formData.competition.audience_workspace_ids || [];
                              const next = e.target.checked
                                ? [...current, team.id]
                                : current.filter((id) => id !== team.id);
                              handleCompetitionChange('audience_workspace_ids', next);
                            }}
                            className="rounded border-border text-accent focus:ring-accent"
                          />
                          <span className="font-medium text-foreground truncate">{team.name}</span>
                        </label>
                      );
                    })}
                  </div>
                  </>
                )}

                {/* Unavailable existing audience IDs chips */}
                {(() => {
                  const unavailableIds = (formData.competition.audience_workspace_ids || []).filter(
                    (id) => !teams.some((t) => t.id === id)
                  );
                  if (teamsLoading || unavailableIds.length === 0) return null;
                  return (
                    <div className="pt-2 border-t border-border/60">
                      <span className="text-[11px] text-muted block mb-1.5">
                        Tim yang sebelumnya dipilih (tidak berada dalam daftar tim aktif Anda):
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {unavailableIds.map((id) => (
                          <span
                            key={id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface border border-border text-[11px] text-muted"
                          >
                            <span>Tim tidak tersedia ({id.slice(0, 8)}...)</span>
                            <button
                              type="button"
                              onClick={() => {
                                const current = formData.competition.audience_workspace_ids || [];
                                handleCompetitionChange(
                                  'audience_workspace_ids',
                                  current.filter((x) => x !== id)
                                );
                              }}
                              className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-rose-500 rounded-lg focus-visible:outline-2 focus-visible:outline-accent"
                              aria-label={`Hapus tim ${id.slice(0, 8)} dari audiens`}
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {validationErrors['competition.audience_workspace_ids'] && (
                  <p className="text-xs text-rose-500 mt-1">
                    {validationErrors['competition.audience_workspace_ids']}
                  </p>
                )}
              </div>
            )}
            {validationErrors['competition.visibility'] && (
              <p className="text-xs text-rose-500">{validationErrors['competition.visibility']}</p>
            )}
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-background border border-border space-y-1 text-xs">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              {formData.competition.visibility === 'teams' ? (
                <>
                  <Lock size={14} className="text-amber-500" />
                  <span>Khusus tim ({formData.competition.audience_workspace_ids?.length || 0} tim)</span>
                </>
              ) : (
                <>
                  <Eye size={14} className="text-emerald-500" />
                  <span>Publik</span>
                </>
              )}
            </div>
            <p className="text-muted text-[11px]">
              Pengaturan visibilitas dan audiens hanya dapat diubah oleh pembuat kompetisi atau administrator.
            </p>
          </div>
        )}
        <p className="text-xs text-muted">
          Penerima tautan kompetisi khusus tim harus menjadi anggota salah satu tim audiens.
          Menyalin tautan tidak memberikan akses.
        </p>
      </div>
      {/* Submit Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-border">
        <p className="text-xs text-muted">
          Perubahan disimpan sesuai visibilitas kompetisi; kompetisi khusus tim hanya tersedia bagi audiens terpilih.
        </p>

        <button
          type="submit"
          disabled={isSubmitting || isUploading}
          className="w-full sm:w-auto min-h-[48px] flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-xl bg-accent text-accent-foreground font-semibold text-base sm:text-sm hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md hover:shadow-lg"
        >
          {isSubmitting ? (
            <>
              <Loader2 size={18} className="animate-spin" />
              <span>Menyimpan...</span>
            </>
          ) : (
            <span>{submitButtonText}</span>
          )}
        </button>
      </div>
    </form>
  );
}

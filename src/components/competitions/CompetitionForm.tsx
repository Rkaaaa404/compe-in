'use client';

import { useState } from 'react';
import Image from 'next/image';
import { createClient } from '@/lib/supabase/client';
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
}

export function CompetitionForm({
  initialData,
  onSubmit,
  submitButtonText = 'Simpan Kompetisi',
  isAiExtracted = false,
}: CompetitionFormProps) {
  const [formData, setFormData] = useState<CompetitionDraft>(() => {
    if (initialData) return initialData;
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

    const allowedMimes: Record<string, string> = {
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

      const filePath = `${user.id}/${crypto.randomUUID()}.${ext}`;

      const { data: uploadData, error: uploadErr } = await supabase.storage
        .from('competition-posters')
        .upload(filePath, file, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadErr || !uploadData) {
        throw new Error(uploadErr?.message || 'Gagal mengunggah gambar ke storage');
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from('competition-posters').getPublicUrl(filePath);

      handleCompetitionChange('image_path', publicUrl);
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

    const fieldErrors: Record<string, string> = {};

    // Validate competition fields
    const compResult = competitionSchema.safeParse(formData.competition);
    if (!compResult.success) {
      compResult.error.issues.forEach((issue) => {
        fieldErrors[`competition.${issue.path.join('.')}`] = issue.message;
      });
    }

    // Validate stage drafts
    if (!formData.stages || formData.stages.length === 0) {
      fieldErrors['stages'] = 'Minimal satu tahap harus ditambahkan';
    } else {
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
      const apiPayload = draftToApiPayload(formData);
      const apiResult = competitionWithStagesSchema.safeParse(apiPayload);

      if (!apiResult.success) {
        apiResult.error.issues.forEach((issue) => {
          fieldErrors[issue.path.join('.')] = issue.message;
        });
        setValidationErrors(fieldErrors);
        setErrorMessage('Validasi format data gagal. Periksa tanggal atau biaya.');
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
    <form onSubmit={handleSubmit} className="space-y-8">
      {errorMessage && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-4 flex items-start gap-3">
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
            <label className="block text-xs font-medium text-foreground mb-1">
              Nama Kompetisi <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="Contoh: Hackathon Nasional Gemastik XIX 2026"
              value={formData.competition.name}
              onChange={(e) => handleCompetitionChange('name', e.target.value)}
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            />
            {validationErrors['competition.name'] && (
              <p className="text-xs text-red-500 mt-1">
                {validationErrors['competition.name']}
              </p>
            )}
          </div>

          {/* Penyelenggara */}
          <div className="sm:col-span-6">
            <label className="block text-xs font-medium text-foreground mb-1">
              Penyelenggara (Institusi / Kampus / Organisasi)
            </label>
            <input
              type="text"
              placeholder="Contoh: BEM FASILKOM UI & Google Developer Student Club"
              value={formData.competition.organizer || ''}
              onChange={(e) =>
                handleCompetitionChange('organizer', e.target.value)
              }
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          {/* Kategori */}
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-foreground mb-1">
              Kategori Bidang <span className="text-red-500">*</span>
            </label>
            <select
              value={formData.competition.category}
              onChange={(e) =>
                handleCompetitionChange(
                  'category',
                  e.target.value as CompetitionCategory
                )
              }
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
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
            <label className="block text-xs font-medium text-foreground mb-1">
              Tingkat Kompetisi
            </label>
            <select
              value={formData.competition.level ?? ''}
              onChange={(e) =>
                handleCompetitionChange(
                  'level',
                  e.target.value ? (e.target.value as CompetitionLevel) : null
                )
              }
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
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
              <label className="block text-xs font-medium text-foreground">
                Deskripsi Singkat / Ketentuan Kompetisi
              </label>

              <button
                type="button"
                onClick={() => setIsRefineOpen(!isRefineOpen)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-accent/10 border border-accent/25 text-accent text-xs font-semibold hover:bg-accent/20 transition-all shadow-sm"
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
                    className="text-muted hover:text-foreground p-1 rounded-md"
                  >
                    <X size={15} />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <textarea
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
                    className="text-[11px] text-muted hover:text-foreground underline"
                  >
                    Coba Contoh Caption Berantakan
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRefineCaption()}
                    disabled={isRefining || !rawCaption.trim()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-accent text-accent-foreground text-xs font-semibold hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm"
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
                        className="px-3 py-1.5 rounded-lg text-xs font-medium text-muted hover:text-foreground"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={handleApplyRefined}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors shadow-sm"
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

      {/* Section 2: Poster & Gambar */}
      <div className="rounded-2xl border border-border bg-surface p-5 sm:p-7 shadow-sm space-y-4">
        <h3 className="text-base font-semibold text-foreground flex items-center gap-2 border-b border-border pb-3">
          <Upload size={18} className="text-accent" />
          Poster Banner Kompetisi
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
          <div className="sm:col-span-4">
            <div className="relative aspect-[16/9] w-full rounded-xl border-2 border-dashed border-border flex items-center justify-center overflow-hidden bg-background">
              {formData.competition.image_path ? (
                <Image
                  src={formData.competition.image_path}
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
              <label className="block text-xs font-medium text-foreground mb-1">
                Unggah File Gambar Poster (JPEG, PNG, WebP, GIF — Maks 5 MB)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleImageUpload}
                disabled={isUploading}
                className="text-xs text-muted file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-surface-hover file:text-foreground hover:file:bg-border cursor-pointer disabled:opacity-50"
              />
              {isUploading && (
                <p className="text-xs text-accent mt-1 flex items-center gap-1">
                  <Loader2 size={13} className="animate-spin" /> Mengunggah...
                </p>
              )}
            </div>

            <div className="relative">
              <span className="text-[11px] text-muted block mb-1">
                Atau masukkan URL gambar langsung:
              </span>
              <input
                type="url"
                placeholder="https://example.com/poster.jpg"
                value={formData.competition.image_path || ''}
                onChange={(e) =>
                  handleCompetitionChange('image_path', e.target.value)
                }
                className="w-full px-3 py-1.5 rounded-lg bg-background border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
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
            <label className="block text-xs font-medium text-foreground mb-1 flex items-center gap-1.5">
              <Globe size={14} className="text-muted" /> Website Resmi Lomba
            </label>
            <input
              type="url"
              placeholder="https://..."
              value={formData.competition.website_url || ''}
              onChange={(e) =>
                handleCompetitionChange('website_url', e.target.value)
              }
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1 flex items-center gap-1.5">
              <FileText size={14} className="text-muted" /> Link Guidebook / Buku Panduan (PDF)
            </label>
            <input
              type="url"
              placeholder="https://.../guidebook.pdf"
              value={formData.competition.guidebook_url || ''}
              onChange={(e) =>
                handleCompetitionChange('guidebook_url', e.target.value)
              }
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1 flex items-center gap-1.5">
              <InstagramIcon size={14} className="text-muted" /> Link Akun Instagram
            </label>
            <input
              type="url"
              placeholder="https://instagram.com/..."
              value={formData.competition.instagram_url || ''}
              onChange={(e) =>
                handleCompetitionChange('instagram_url', e.target.value)
              }
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1 flex items-center gap-1.5">
              <Phone size={14} className="text-muted" /> Kontak Panitia / WhatsApp Narahubung
            </label>
            <input
              type="text"
              placeholder="081234567890 (Kak Panitia)"
              value={formData.competition.contact_url || ''}
              onChange={(e) =>
                handleCompetitionChange('contact_url', e.target.value)
              }
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-foreground mb-1 flex items-center gap-1.5">
              <ExternalLink size={14} className="text-muted" /> Link Sumber Informasi Asli (Source URL)
            </label>
            <input
              type="url"
              placeholder="Link postingan atau sumber saat Anda menemukan kompetisi ini"
              value={formData.competition.source_url || ''}
              onChange={(e) =>
                handleCompetitionChange('source_url', e.target.value)
              }
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
            />
            <p className="text-[11px] text-muted mt-1">
              Disimpan untuk keperluan audit kebaruan data (&quot;Terakhir diverifikasi&quot;) agar peserta dapat memeriksa kembali info asli dari panitia.
            </p>
          </div>
        </div>
      </div>

      {/* Submit Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-border">
        <p className="text-xs text-muted">
          Dengan menyimpan, kompetisi akan dipublikasikan dan dapat dicari di Compe-In.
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

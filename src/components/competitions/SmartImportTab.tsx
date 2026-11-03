'use client';

import { useState } from 'react';
import {
  Sparkles,
  Link as LinkIcon,
  FileText,
  Loader2,
  AlertTriangle,
  Lightbulb,
} from 'lucide-react';
import type { CompetitionDraft, StageDraft } from '@/lib/validators/competition';
import { toDateTimeInput } from '@/lib/utils/dates';

interface SmartImportTabProps {
  onExtracted: (data: CompetitionDraft) => void;
}

export function SmartImportTab({ onExtracted }: SmartImportTabProps) {
  const [importMode, setImportMode] = useState<'url' | 'text'>('url');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState('');
  const [error, setError] = useState<string | null>(null);

  const sampleGuidebookText = `PANDUAN HACKATHON NASIONAL "INNOVATECH 2026"
Diselenggarakan oleh BEM Fakultas Ilmu Komputer Universitas Indonesia & PT Tech Gemilang.

Kategori: Software Engineering & AI Hackathon
Tingkat: Nasional (Mahasiswa D3/D4/S1 seluruh Indonesia)
Total hadiah Rp25.000.000; juara 1 Rp15.000.000, juara 2 Rp10.000.000 dan sertifikat; tim 2–4 orang.

Jadwal & Tahapan Kegiatan:
1. Pendaftaran Early Bird: 10 Oktober 2026 s.d. 25 Oktober 2026. Biaya: Rp 50.000 per tim.
2. Pendaftaran Reguler: 26 Oktober 2026 s.d. 10 November 2026. Biaya: Rp 100.000 per tim.
3. Pengumpulan Proposal Ide & Pitch Deck (Submission): Deadline 15 November 2026 pukul 23:59 WIB. Gratis.
4. Pengumuman 10 Tim Finalis: 20 November 2026.
5. Technical Meeting & Mentoring: 25 November 2026 via Zoom (Wajib Hadir).
6. Grand Final Demo Day & Awarding: 1 Desember 2026 s.d. 2 Desember 2026 offline di Kampus UI Depok (Wajib Hadir).

Informasi Tambahan:
Website: https://innovatech2026.id
Guidebook: https://innovatech2026.id/guidebook.pdf
Instagram: @innovatech_ui
Narahubung WhatsApp: 081298765432 (Kak Sarah)`;

  const handleExtract = async (overridePayload?: { url?: string; text?: string }) => {
    setError(null);
    setIsLoading(true);

    let targetUrl: string | undefined;
    let targetText: string | undefined;

    if (overridePayload) {
      targetUrl = overridePayload.url;
      targetText = overridePayload.text;
    } else if (importMode === 'url') {
      targetUrl = url.trim();
    } else {
      targetText = text.trim();
    }

    if (!targetUrl && !targetText) {
      setError(
        importMode === 'url'
          ? 'Masukkan URL informasi kompetisi terlebih dahulu.'
          : 'Tempelkan teks panduan atau caption kompetisi terlebih dahulu.'
      );
      setIsLoading(false);
      return;
    }

    try {
      setLoadingStep('Membaca informasi sumber...');
      const response = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: targetUrl || undefined,
          text: targetText || undefined,
        }),
      });

      setLoadingStep('Menganalisis jadwal dan tahapan...');
      const result = await response.json();

      if (!result.success || !result.data) {
        let errorMsg = result.error || 'Gagal mengekstrak informasi lomba.';
        if (result.details && typeof result.details === 'object') {
          const d = result.details as Record<string, { _errors?: string[] }>;
          const fieldErrors = Object.entries(d).flatMap(([field, val]) =>
            val?._errors?.length
              ? val._errors.map((e) => (field === '_errors' ? e : `${field}: ${e}`))
              : []
          );
          if (fieldErrors.length > 0) {
            errorMsg = `${errorMsg} (${fieldErrors.join(', ')})`;
          }
        }
        throw new Error(errorMsg);
      }

      const extracted = result.data;

      // Transform extracted into CompetitionDraft with strict WIB dates
      const rawStages = Array.isArray(extracted.stages) ? extracted.stages : [];
      const formattedStages: StageDraft[] = rawStages.map(
        (s: Record<string, unknown>, idx: number) => {
          const isFree = typeof s.is_free === 'boolean' ? s.is_free : null;
          const priceIdr =
            typeof s.price_idr === 'number'
              ? s.price_idr
              : isFree === true
                ? 0
                : null;

          return {
            name: typeof s.name === 'string' ? s.name : `Tahap ${idx + 1}`,
            type: (typeof s.type === 'string' ? s.type : 'registration') as StageDraft['type'],
            is_attendance_required: Boolean(s.is_attendance_required),
            start_date: typeof s.start_date === 'string' ? toDateTimeInput(s.start_date) : '',
            end_date: typeof s.end_date === 'string' ? toDateTimeInput(s.end_date) : '',
            is_free: isFree,
            price_idr: priceIdr,
            price_note: typeof s.price_note === 'string' ? s.price_note : '',
            sort_order: idx,
          };
        }
      );

      const formattedData: CompetitionDraft = {
        competition: {
          name: typeof extracted.name === 'string' ? extracted.name : '',
          description: typeof extracted.description === 'string' ? extracted.description : '',
          category: typeof extracted.category === 'string' ? extracted.category : 'other',
          level: typeof extracted.level === 'string' && (extracted.level === 'national' || extracted.level === 'international') ? extracted.level : null,
          organizer: typeof extracted.organizer === 'string' ? extracted.organizer : '',
          website_url: typeof extracted.website_url === 'string' ? extracted.website_url : (targetUrl?.startsWith('http') ? targetUrl : ''),
          guidebook_url: typeof extracted.guidebook_url === 'string' ? extracted.guidebook_url : '',
          source_url: typeof extracted.source_url === 'string' ? extracted.source_url : (targetUrl || ''),
          instagram_url: typeof extracted.instagram_url === 'string' ? extracted.instagram_url : '',
          linkedin_url: '',
          contact_url: typeof extracted.contact_url === 'string' ? extracted.contact_url : '',
          image_path: '',
          prize_pool_idr: typeof extracted.prize_pool_idr === 'number' ? extracted.prize_pool_idr : null,
          prize_details: typeof extracted.prize_details === 'string' ? extracted.prize_details : '',
          team_size_min: typeof extracted.team_size_min === 'number' ? extracted.team_size_min : null,
          team_size_max: typeof extracted.team_size_max === 'number' ? extracted.team_size_max : null,
          visibility: 'public',
          audience_workspace_ids: [],
        },
        stages: formattedStages,
      };

      setLoadingStep('Selesai!');
      onExtracted(formattedData);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses data dengan AI.';
      setError(message);
    } finally {
      setIsLoading(false);
      setLoadingStep('');
    }
  };

  const handleUseSampleText = () => {
    setImportMode('text');
    setText(sampleGuidebookText);
    handleExtract({ text: sampleGuidebookText });
  };

  return (
    <div className="rounded-2xl border border-accent/20 bg-surface/80 p-5 sm:p-7 backdrop-blur-sm shadow-sm space-y-6">
      {/* Header banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent/10 text-accent text-xs font-semibold">
            <Sparkles size={14} /> Smart Import (Didukung AI)
          </div>
          <h2 className="text-xl font-bold text-foreground">
            Ekstrak Otomatis dari Link atau Panduan
          </h2>
          <p className="text-xs sm:text-sm text-muted">
            Tempel link website kompetisi atau teks panduan/buku panduan. AI akan mengenali nama, kategori, penyelenggara, dan seluruh jadwal tahapan secara instan.
          </p>
        </div>

        <button
          type="button"
          onClick={handleUseSampleText}
          disabled={isLoading}
          className="self-start sm:self-center shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-accent/15 text-accent hover:bg-accent/25 border border-accent/30 transition-all"
        >
          <Lightbulb size={14} /> Coba Contoh Hackathon
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="flex rounded-xl bg-background p-1 border border-border max-w-sm">
        <button
          type="button"
          onClick={() => setImportMode('url')}
          className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
            importMode === 'url'
              ? 'bg-surface text-foreground shadow-sm'
              : 'text-muted hover:text-foreground'
          }`}
        >
          <LinkIcon size={14} /> Tautan URL Lomba
        </button>
        <button
          type="button"
          onClick={() => setImportMode('text')}
          className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
            importMode === 'text'
              ? 'bg-surface text-foreground shadow-sm'
              : 'text-muted hover:text-foreground'
          }`}
        >
          <FileText size={14} /> Tempel Teks Panduan
        </button>
      </div>

      {/* Input Area */}
      {importMode === 'url' ? (
        <div className="space-y-2">
          <label className="block text-xs font-medium text-foreground">
            Alamat Website / Landing Page Kompetisi
          </label>
          <div className="relative">
            <input
              type="url"
              placeholder="https://hackathon.example.com atau link pengumuman lomba"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={isLoading}
              className="w-full px-4 py-3 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
          <p className="text-[11px] text-muted">
            Tips: Jika link dilindungi login atau bot protection, Anda dapat menyalin teks pengumuman dan menggunakan tab &quot;Tempel Teks Panduan&quot;.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <label className="block text-xs font-medium text-foreground">
            Teks Panduan / Caption Instagram / Ketentuan Lomba
          </label>
          <textarea
            rows={7}
            placeholder="Salin dan tempel teks jadwal, tahapan, dan biaya pendaftaran dari booklet, guidebook PDF, atau postingan lomba di sini..."
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={isLoading}
            className="w-full px-4 py-3 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent leading-relaxed font-mono text-xs"
          />
          <div className="flex items-center justify-between text-[11px] text-muted">
            <span>Mendukung teks panduan dan booklet hingga 60.000 karakter.</span>
            <span className={text.length > 60000 ? 'text-rose-500 font-semibold' : ''}>
              {text.length.toLocaleString('id-ID')} / 60.000
            </span>
          </div>
        </div>
      )}

      {/* Error alert */}
      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3.5 flex items-start gap-3">
          <AlertTriangle className="text-rose-500 shrink-0 mt-0.5" size={18} />
          <p className="text-xs text-rose-500">{error}</p>
        </div>
      )}

      {/* Action Button */}
      <div className="flex items-center justify-between gap-4 pt-2">
        <p className="text-xs text-muted hidden sm:block">
          ⚡ Ekstraksi otomatis memangkas waktu input hingga 80%.
        </p>

        <button
          type="button"
          onClick={() => handleExtract()}
          disabled={isLoading || (importMode === 'url' ? !url : !text)}
          className="w-full sm:w-auto flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-accent text-accent-foreground text-sm font-semibold hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md hover:shadow-lg"
        >
          {isLoading ? (
            <>
              <Loader2 size={18} className="animate-spin" />
              <span>{loadingStep || 'Mengekstrak data...'}</span>
            </>
          ) : (
            <>
              <Sparkles size={18} />
              <span>Ekstrak dengan AI</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

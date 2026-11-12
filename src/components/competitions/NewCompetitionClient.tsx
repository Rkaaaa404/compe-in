'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { SmartImportTab } from '@/components/competitions/SmartImportTab';
import { CompetitionForm } from '@/components/competitions/CompetitionForm';
import type {
  CompetitionDraft,
  CompetitionWithStagesFormData,
} from '@/lib/validators/competition';
import {
  Sparkles,
  PenTool,
  ArrowLeft,
  RotateCcw,
} from 'lucide-react';

export function NewCompetitionClient({ isAdmin = false }: { isAdmin?: boolean }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'smart' | 'manual'>('smart');
  const [extractedData, setExtractedData] = useState<CompetitionDraft | null>(null);
  const [isAiExtracted, setIsAiExtracted] = useState(false);

  const handleExtracted = (data: CompetitionDraft) => {
    setExtractedData({
      ...data,
      competition: { ...data.competition, visibility: 'public', audience_workspace_ids: [] },
    });
    setIsAiExtracted(true);
  };

  const handleResetExtraction = () => {
    setExtractedData(null);
    setIsAiExtracted(false);
  };

  const handleSubmit = async (data: CompetitionWithStagesFormData) => {
    const response = await fetch('/api/competitions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });

    const result = await response.json();

    if (!result.success) {
      throw new Error(result.error || 'Gagal menyimpan kompetisi');
    }

    const slug = result.data.slug;
    router.push(`/competitions/${slug}`);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Top back navigation */}
      <div className="flex items-center justify-between">
        <Link
          href="/dashboard"
          className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-muted hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft size={15} /> Kembali ke Dashboard
        </Link>
      </div>

      {/* Header title */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
          Tambah Kompetisi Baru
        </h1>
        <p className="text-sm text-muted mt-1">
          Daftarkan kompetisi baru agar terorganisir di kalender dan dapat dilacak jadwalnya.
        </p>
      </div>

      {/* Tab Switcher */}
      <div className="flex rounded-2xl bg-surface border border-border p-1.5 shadow-sm max-w-md">
        <button
          type="button"
          aria-pressed={activeTab === 'smart'}
          aria-controls="smart-import-panel"
          onClick={() => {
            setActiveTab('smart');
          }}
          className={`min-h-11 flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold transition-all focus-visible:outline-2 focus-visible:outline-accent ${
            activeTab === 'smart'
              ? 'bg-accent text-accent-foreground shadow-sm'
              : 'text-muted hover:text-foreground'
          }`}
        >
          <Sparkles size={15} /> Smart Import (AI)
        </button>
        <button
          type="button"
          aria-pressed={activeTab === 'manual'}
          aria-controls="manual-entry-panel"
          onClick={() => {
            setActiveTab('manual');
          }}
          className={`min-h-11 flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold transition-all focus-visible:outline-2 focus-visible:outline-accent ${
            activeTab === 'manual'
              ? 'bg-accent text-accent-foreground shadow-sm'
              : 'text-muted hover:text-foreground'
          }`}
        >
          <PenTool size={15} /> Input Manual
        </button>
      </div>

      {/* Main Tab Content */}
      <div id="smart-import-panel" hidden={activeTab !== 'smart'}>
        {extractedData ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-surface border border-border rounded-xl p-3 px-4">
              <span className="text-xs text-muted">
                Menampilkan hasil analisis AI. Silakan koreksi formulir di bawah ini.
              </span>
              <button
                type="button"
                onClick={handleResetExtraction}
                className="flex min-h-11 items-center gap-1.5 text-xs text-accent hover:underline font-medium focus-visible:outline-2 focus-visible:outline-accent"
              >
                <RotateCcw size={13} /> Ekstrak Ulang
              </button>
            </div>

            <CompetitionForm
              key="ai-form"
              initialData={extractedData}
              onSubmit={handleSubmit}
              submitButtonText="Konfirmasi & Publikasikan Kompetisi"
              isAiExtracted={isAiExtracted}
              isAdmin={isAdmin}
            />
          </div>
        ) : (
          <SmartImportTab onExtracted={handleExtracted} />
        )}
      </div>
      <div id="manual-entry-panel" hidden={activeTab !== 'manual'}>
        <CompetitionForm
          key="manual-form"
          onSubmit={handleSubmit}
          submitButtonText="Publikasikan Kompetisi"
          isAdmin={isAdmin}
        />
      </div>
    </div>
  );
}

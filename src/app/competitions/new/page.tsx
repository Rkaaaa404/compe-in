'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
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
  LogIn,
  RotateCcw,
} from 'lucide-react';

export default function NewCompetitionPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'smart' | 'manual'>('smart');
  const [extractedData, setExtractedData] = useState<CompetitionDraft | null>(null);
  const [isAiExtracted, setIsAiExtracted] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(() => {
    const client = createClient();
    return client ? null : false;
  });

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data: { user } }) => {
      setIsAuthenticated(!!user);
    });
  }, []);

  const handleExtracted = (data: CompetitionDraft) => {
    setExtractedData(data);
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
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-foreground transition-colors"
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

      {isAuthenticated === false ? (
        <div className="rounded-2xl bg-surface border border-border p-8 text-center max-w-xl mx-auto space-y-4 shadow-sm">
          <div className="inline-flex p-4 rounded-2xl bg-accent/10 text-accent mb-2 border border-accent/20">
            <LogIn size={36} />
          </div>
          <h3 className="text-xl font-bold tracking-tight text-foreground">
            Autentikasi Diperlukan
          </h3>
          <p className="text-xs sm:text-sm text-muted max-w-md mx-auto">
            Untuk menambahkan kompetisi dan menggunakan fitur ekstraksi AI Compe-In, Anda harus masuk terlebih dahulu menggunakan akun Google.
          </p>
          <div className="pt-2">
            <Link
              href="/login?next=/competitions/new"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-accent text-accent-foreground text-sm font-semibold hover:bg-accent-hover transition-colors shadow-sm"
            >
              <LogIn size={16} /> Masuk dengan Google
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Tab Switcher */}
          <div className="flex rounded-2xl bg-surface border border-border p-1.5 shadow-sm max-w-md">
            <button
              type="button"
              onClick={() => {
                setActiveTab('smart');
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold transition-all ${
                activeTab === 'smart'
                  ? 'bg-accent text-accent-foreground shadow-sm'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <Sparkles size={15} /> Smart Import (AI)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('manual');
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold transition-all ${
                activeTab === 'manual'
                  ? 'bg-accent text-accent-foreground shadow-sm'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <PenTool size={15} /> Input Manual
            </button>
          </div>

          {/* Main Tab Content */}
          {activeTab === 'smart' ? (
            extractedData ? (
              <div className="space-y-6">
                <div className="flex items-center justify-between bg-surface border border-border rounded-xl p-3 px-4">
                  <span className="text-xs text-muted">
                    Menampilkan hasil analisis AI. Silakan koreksi formulir di bawah ini.
                  </span>
                  <button
                    type="button"
                    onClick={handleResetExtraction}
                    className="flex items-center gap-1.5 text-xs text-accent hover:underline font-medium"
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
                />
              </div>
            ) : (
              <SmartImportTab onExtracted={handleExtracted} />
            )
          ) : (
            <CompetitionForm
              key="manual-form"
              onSubmit={handleSubmit}
              submitButtonText="Publikasikan Kompetisi"
            />
          )}
        </>
      )}
    </div>
  );
}

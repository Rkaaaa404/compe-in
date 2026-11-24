'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { CompetitionForm } from '@/components/competitions/CompetitionForm';
import type { CompetitionWithStages } from '@/types';
import type {
  CompetitionDraft,
  CompetitionWithStagesFormData,
} from '@/lib/validators/competition';
import { toDateTimeInput } from '@/lib/utils/dates';
import { apiFetch } from '@/lib/utils/api-fetch';

interface EditCompetitionClientProps {
  competition: CompetitionWithStages;
  canManageAudience?: boolean;
  isAdmin?: boolean;
}

export function EditCompetitionClient({
  competition,
  canManageAudience = false,
  isAdmin = false,
}: EditCompetitionClientProps) {
  const router = useRouter();

  const initialFormData: CompetitionDraft = {
    competition: {
      name: competition.name,
      description: competition.description || '',
      category: competition.category,
      level: competition.level || null,
      organizer: competition.organizer || '',
      website_url: competition.website_url || '',
      guidebook_url: competition.guidebook_url || '',
      source_url: competition.source_url || '',
      instagram_url: competition.instagram_url || '',
      linkedin_url: competition.linkedin_url || '',
      contact_url: competition.contact_url || '',
      image_path: competition.image_path || '',
      prize_pool_idr: competition.prize_pool_idr,
      prize_details: competition.prize_details || '',
      team_size_min: competition.team_size_min,
      team_size_max: competition.team_size_max,
      visibility: competition.visibility,
      audience_workspace_ids: competition.audience_workspace_ids || [],
    },
    stages: competition.stages.map((s, idx) => ({
      id: s.id,
      name: s.name,
      type: s.type,
      is_attendance_required: s.is_attendance_required,
      start_date: toDateTimeInput(s.start_date),
      end_date: toDateTimeInput(s.end_date),
      is_free: s.is_free,
      price_idr: s.price_idr || 0,
      price_note: s.price_note || '',
      sort_order: s.sort_order ?? idx,
    })),
  };

  const handleUpdate = async (data: CompetitionWithStagesFormData) => {
    const res = await apiFetch(`/api/competitions/${competition.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });

    const result = await res.json();
    if (!result.success) {
      throw new Error(result.error || 'Gagal memperbarui kompetisi');
    }

    router.push(`/competitions/${competition.slug}`);
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Top back navigation */}
      <div className="flex items-center justify-between">
        <Link
          href={`/competitions/${competition.slug}`}
          className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-muted hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft size={15} /> Batal & Kembali ke Detail
        </Link>
      </div>

      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
          Edit Kompetisi
        </h1>
        <p className="text-sm text-muted mt-1">
          Perbarui informasi jadwal, biaya, atau ketentuan kompetisi &quot;{competition.name}&quot;.
        </p>
      </div>

      <CompetitionForm
        initialData={initialFormData}
        onSubmit={handleUpdate}
        submitButtonText="Simpan Perubahan"
        canManageAudience={canManageAudience}
        isAdmin={isAdmin}
      />
    </div>
  );
}

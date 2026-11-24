import { z } from 'zod/v4';
import { fromDateTimeInput } from '@/lib/utils/dates';
import { isPosterObjectKey } from '@/lib/utils/posters';
import { FOLLOW_STATUSES } from '@/types';

// ---------------------------------------------------------------------------
// 1. Stage Types Enum
// ---------------------------------------------------------------------------

export const stageTypeEnum = z.enum([
  'registration',
  'submission',
  'evaluation',
  'event',
  'announcement',
  'workshop',
  'mentoring',
  'networking',
]);

// ---------------------------------------------------------------------------
// 2. Competition Form Validation Schema
// ---------------------------------------------------------------------------

export const competitionSchema = z.object({
  name: z
    .string()
    .min(3, 'Nama kompetisi minimal 3 karakter')
    .max(200, 'Nama kompetisi maksimal 200 karakter'),
  description: z.string().optional().nullable(),
  category: z.enum([
    'hackathon',
    'ctf',
    'business_case',
    'ui_ux',
    'data_science',
    'bootcamp',
    'other',
  ]),
  level: z.enum(['national', 'international']).optional().nullable(),
  organizer: z.string().max(200).optional().nullable(),
  website_url: z.string().url('URL website tidak valid').optional().nullable().or(z.literal('')),
  guidebook_url: z.string().url('URL guidebook tidak valid').optional().nullable().or(z.literal('')),
  source_url: z.string().url('URL sumber tidak valid').optional().nullable().or(z.literal('')),
  instagram_url: z.string().url('URL Instagram tidak valid').optional().nullable().or(z.literal('')),
  linkedin_url: z.string().url('URL LinkedIn tidak valid').optional().nullable().or(z.literal('')),
  contact_url: z.string().max(500).optional().nullable(),
  prize_pool_idr: z.number()
    .int('Total hadiah harus berupa bilangan bulat IDR')
    .min(0, 'Total hadiah tidak boleh negatif')
    .max(999999999999999, 'Total hadiah melebihi batas 999999999999999 IDR')
    .nullable().optional(),
  prize_details: z.string().trim().max(5000, 'Rincian hadiah maksimal 5000 karakter')
    .transform((value) => value || null).nullable().optional(),
  team_size_min: z.number()
    .int('Minimal anggota harus berupa bilangan bulat')
    .min(1, 'Minimal anggota harus setidaknya 1')
    .max(2147483647, 'Minimal anggota melebihi batas')
    .nullable().optional(),
  team_size_max: z.number()
    .int('Maksimal anggota harus berupa bilangan bulat')
    .min(1, 'Maksimal anggota harus setidaknya 1')
    .max(2147483647, 'Maksimal anggota melebihi batas')
    .nullable().optional(),
  visibility: z.enum(['public', 'teams']).optional(),
  audience_workspace_ids: z.array(z.string().uuid('ID tim tidak valid')).optional(),
  image_path: z
    .string()
    .optional()
    .nullable()
    .refine(
      (val) => {
        if (!val || val.trim() === '') return true;
        if (isPosterObjectKey(val)) return true;
        if (val.startsWith('data:')) return false;
        if (val.toLowerCase().endsWith('.svg') || val.toLowerCase().includes('.svg?')) return false;
        try {
          const parsed = new URL(val);
          return parsed.protocol === 'https:';
        } catch {
          return false;
        }
      },
      { message: 'Poster harus berupa unggahan gambar atau URL HTTPS yang valid (bukan data URL atau SVG)' }
    )
    .or(z.literal('')),
}).superRefine((data, ctx) => {
  if (data.team_size_min != null && data.team_size_max != null && data.team_size_min > data.team_size_max) {
    ctx.addIssue({ code: 'custom', path: ['team_size_max'], message: 'Maksimal anggota harus sama atau lebih besar dari minimal anggota' });
  }
  if ((data.visibility === undefined) !== (data.audience_workspace_ids === undefined)) {
    ctx.addIssue({ code: 'custom', path: ['visibility'], message: 'Visibilitas dan daftar tim harus diberikan bersama' });
  }
  const audiences = data.audience_workspace_ids ?? [];
  if (new Set(audiences).size !== audiences.length) {
    ctx.addIssue({ code: 'custom', path: ['audience_workspace_ids'], message: 'Tim tidak boleh dipilih lebih dari sekali' });
  }
  if (data.visibility === 'public' && audiences.length > 0) {
    ctx.addIssue({ code: 'custom', path: ['audience_workspace_ids'], message: 'Kompetisi publik tidak memiliki audiens tim' });
  }
  if (data.visibility === 'teams' && audiences.length === 0) {
    ctx.addIssue({ code: 'custom', path: ['audience_workspace_ids'], message: 'Pilih minimal satu tim untuk kompetisi khusus tim' });
  }
  if (data.visibility === 'teams' && data.image_path && !isPosterObjectKey(data.image_path)) {
    ctx.addIssue({ code: 'custom', path: ['image_path'], message: 'Unggah poster untuk kompetisi khusus tim atau hapus URL poster publik' });
  }
});

export type CompetitionFormData = z.infer<typeof competitionSchema>;

// ---------------------------------------------------------------------------
// 3. Stage API Validation Schema (Offset-aware ISO timestamps)
// ---------------------------------------------------------------------------

export const stageSchema = z
  .object({
    id: z.string().uuid().optional(),
    name: z
      .string()
      .min(1, 'Nama tahap wajib diisi')
      .max(100, 'Nama tahap maksimal 100 karakter'),
    type: stageTypeEnum,
    is_attendance_required: z.boolean(),
    start_date: z
      .string()
      .datetime({ offset: true, message: 'Waktu mulai harus berformat ISO timestamp dengan offset' }),
    end_date: z
      .string()
      .datetime({ offset: true, message: 'Batas waktu harus berformat ISO timestamp dengan offset' }),
    is_free: z.boolean(),
    price_idr: z.number().int().min(0).max(2147483647).nullable().optional(),
    price_note: z.string().max(255).optional().nullable(),
    sort_order: z.number().int().min(0).default(0),
  })
  .refine(
    (data) => new Date(data.end_date).getTime() >= new Date(data.start_date).getTime(),
    { message: 'Batas waktu harus setelah waktu mulai', path: ['end_date'] }
  )
  .transform((data) => ({
    ...data,
    price_idr: data.is_free ? 0 : data.price_idr,
  }))
  .refine(
    (data) => (data.is_free ? true : typeof data.price_idr === 'number' && data.price_idr > 0),
    { message: 'Tahap berbayar harus memiliki nominal lebih dari 0', path: ['price_idr'] }
  );

export type StageFormData = z.infer<typeof stageSchema>;

// ---------------------------------------------------------------------------
// 4. Stage Draft Schema (UI datetime-local form state)
// ---------------------------------------------------------------------------

export const stageDraftSchema = z
  .object({
    id: z.string().uuid().optional(),
    name: z
      .string()
      .min(1, 'Nama tahap wajib diisi')
      .max(100, 'Nama tahap maksimal 100 karakter'),
    type: stageTypeEnum,
    is_attendance_required: z.boolean(),
    start_date: z.string().min(1, 'Waktu mulai wajib diisi'),
    end_date: z.string().min(1, 'Batas waktu wajib diisi'),
    is_free: z.boolean().nullable(),
    price_idr: z.number().int().min(0).max(2147483647).nullable().optional(),
    price_note: z.string().max(255).optional().or(z.literal('')),
    sort_order: z.number().int().min(0).default(0),
  })
  .refine(
    (data) => {
      if (!data.start_date || !data.end_date) return true;
      try {
        const startIso = fromDateTimeInput(data.start_date);
        const endIso = fromDateTimeInput(data.end_date);
        return new Date(endIso).getTime() >= new Date(startIso).getTime();
      } catch {
        return false;
      }
    },
    { message: 'Batas waktu harus setelah waktu mulai', path: ['end_date'] }
  )
  .refine(
    (data) => {
      if (data.is_free === false) {
        return typeof data.price_idr === 'number' && data.price_idr > 0;
      }
      return true;
    },
    { message: 'Tahap berbayar harus memiliki nominal lebih dari 0', path: ['price_idr'] }
  )
  .refine(
    (data) => data.is_free !== null,
    { message: 'Pilih jenis biaya (Gratis atau Berbayar)', path: ['is_free'] }
  );

export type StageDraft = z.infer<typeof stageDraftSchema>;

export type CompetitionDraft = {
  competition: CompetitionFormData;
  stages: StageDraft[];
};

/**
 * Converts a UI draft (with datetime-local and local inputs) to the API schema payload.
 */
export function draftToApiPayload(draft: CompetitionDraft): CompetitionWithStagesFormData {
  return {
    competition: draft.competition,
    stages: draft.stages.map((s, idx) => ({
      id: s.id,
      name: s.name,
      type: s.type,
      is_attendance_required: s.is_attendance_required,
      start_date: fromDateTimeInput(s.start_date),
      end_date: fromDateTimeInput(s.end_date),
      is_free: Boolean(s.is_free),
      price_idr: s.is_free ? 0 : (s.price_idr ?? 0),
      price_note: s.price_note || null,
      sort_order: s.sort_order ?? idx,
    })),
  };
}

// ---------------------------------------------------------------------------
// 5. Full Competition + Stages Schema (API creation & updates)
// ---------------------------------------------------------------------------

export const competitionWithStagesSchema = z.object({
  competition: competitionSchema,
  stages: z.array(stageSchema),
});

export type CompetitionWithStagesFormData = z.infer<
  typeof competitionWithStagesSchema
>;

// ---------------------------------------------------------------------------
// 6. Join Competition Schema (matches wire contracts)
// ---------------------------------------------------------------------------

export const joinCompetitionSchema = z.object({
  competitionId: z.string().uuid('ID kompetisi tidak valid'),
  registeredStageId: z.string().uuid('ID tahap registrasi tidak valid').nullable().optional(),
  currentStageId: z.string().uuid('ID tahap saat ini tidak valid').nullable().optional(),
  feePaidIdr: z.number().int().min(0, 'Biaya tidak boleh negatif').max(2147483647, 'Biaya melebihi batas').nullable().optional(),
  notes: z.string().max(5000, 'Catatan maksimal 5000 karakter').nullable().optional(),
  progressStatus: z.enum(FOLLOW_STATUSES, 'Status keikutsertaan tidak valid').optional(),
});

export type JoinCompetitionFormData = z.infer<typeof joinCompetitionSchema>;

export const unjoinCompetitionSchema = z.object({
  competitionId: z.string().uuid('ID kompetisi tidak valid'),
});

export const conflictCheckSchema = z.object({
  newCompetitionId: z.string().uuid('ID kompetisi baru tidak valid').optional(),
});

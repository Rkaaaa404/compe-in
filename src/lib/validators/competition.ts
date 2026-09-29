import { z } from 'zod/v4';

// ---------------------------------------------------------------------------
// Competition form validation schema
// ---------------------------------------------------------------------------

export const competitionSchema = z.object({
  name: z
    .string()
    .min(3, 'Nama kompetisi minimal 3 karakter')
    .max(200, 'Nama kompetisi maksimal 200 karakter'),
  description: z.string().optional(),
  category: z.enum([
    'hackathon',
    'ctf',
    'business_case',
    'ui_ux',
    'data_science',
    'other',
  ]),
  level: z.enum(['national', 'international']).optional(),
  organizer: z.string().optional(),
  website_url: z.url('URL tidak valid').optional().or(z.literal('')),
  guidebook_url: z.url('URL tidak valid').optional().or(z.literal('')),
  source_url: z.url('URL tidak valid').optional().or(z.literal('')),
  instagram_url: z.url('URL tidak valid').optional().or(z.literal('')),
  linkedin_url: z.url('URL tidak valid').optional().or(z.literal('')),
  contact_url: z.string().optional(),
  image_path: z.string().optional().or(z.literal('')),
});

export type CompetitionFormData = z.infer<typeof competitionSchema>;

// ---------------------------------------------------------------------------
// Stage form validation schema
// ---------------------------------------------------------------------------

export const stageSchema = z
  .object({
    name: z
      .string()
      .min(1, 'Nama tahap wajib diisi')
      .max(100, 'Nama tahap maksimal 100 karakter'),
    type: z.enum([
      'registration',
      'submission',
      'evaluation',
      'event',
      'announcement',
      'workshop',
      'mentoring',
      'networking',
    ]),
    is_attendance_required: z.boolean(),
    start_date: z.string().min(1, 'Tanggal mulai wajib diisi'),
    end_date: z.string().min(1, 'Tanggal selesai wajib diisi'),
    is_free: z.boolean(),
    price_idr: z.number().int().min(0).nullable(),
    price_note: z.string().optional(),
    sort_order: z.number().int().min(0),
  })
  .refine(
    (data) => new Date(data.end_date) >= new Date(data.start_date),
    { message: 'Tanggal selesai harus setelah tanggal mulai' }
  );

export type StageFormData = z.infer<typeof stageSchema>;

// ---------------------------------------------------------------------------
// Full competition + stages form (used for create/edit)
// ---------------------------------------------------------------------------

export const competitionWithStagesSchema = z.object({
  competition: competitionSchema,
  stages: z.array(stageSchema).min(1, 'Minimal satu tahap harus ditambahkan'),
});

export type CompetitionWithStagesFormData = z.infer<
  typeof competitionWithStagesSchema
>;

// ---------------------------------------------------------------------------
// Join competition schema
// ---------------------------------------------------------------------------

export const joinCompetitionSchema = z.object({
  competition_id: z.string().uuid(),
  registered_stage_id: z.string().uuid().optional(),
  fee_paid_idr: z.number().int().min(0).optional(),
  notes: z.string().optional(),
});

export type JoinCompetitionFormData = z.infer<typeof joinCompetitionSchema>;

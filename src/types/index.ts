// =============================================================================
// Compe-In — Core Type Definitions
// Mirrors the Supabase Postgres schema.
// =============================================================================

// ---------------------------------------------------------------------------
// Enums (stored as text in Postgres, typed here for safety)
// ---------------------------------------------------------------------------

export type CompetitionCategory =
  | 'hackathon'
  | 'ctf'
  | 'business_case'
  | 'ui_ux'
  | 'data_science'
  | 'other';

export type CompetitionLevel = 'national' | 'international';

export type CompetitionStatus = 'open' | 'closing_soon' | 'ongoing' | 'ended';

export type StageType =
  | 'registration'
  | 'submission'
  | 'evaluation'
  | 'event'
  | 'announcement'
  | 'workshop'
  | 'mentoring'
  | 'networking';

export type UserRole = 'user' | 'admin';

// ---------------------------------------------------------------------------
// Stage types that default to is_attendance_required = true
// (event, evaluation, workshop, networking — you physically need to be there)
// ---------------------------------------------------------------------------

export const ATTENDANCE_REQUIRED_TYPES: StageType[] = [
  'event',
  'evaluation',
  'workshop',
  'networking',
];

// ---------------------------------------------------------------------------
// Database Row Types
// ---------------------------------------------------------------------------

export interface User {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  role: UserRole;
  created_at: string;
}

export interface Competition {
  id: string;
  created_by: string;
  name: string;
  slug: string;
  description: string | null;
  category: CompetitionCategory;
  level: CompetitionLevel | null;
  organizer: string | null;
  website_url: string | null;
  guidebook_url: string | null;
  source_url: string | null;
  instagram_url: string | null;
  linkedin_url: string | null;
  contact_url: string | null;
  image_path: string | null;
  status: CompetitionStatus;
  created_at: string;
  updated_at: string;
  last_verified_at: string | null;
}

export interface Stage {
  id: string;
  competition_id: string;
  name: string;
  type: StageType;
  is_attendance_required: boolean;
  start_date: string;
  end_date: string;
  is_free: boolean;
  price_idr: number | null;
  price_note: string | null;
  sort_order: number;
  created_at: string;
}

export interface UserCompetition {
  id: string;
  user_id: string;
  competition_id: string;
  registered_stage_id: string | null;
  fee_paid_idr: number | null;
  notes: string | null;
  joined_at: string;
}

// ---------------------------------------------------------------------------
// Composite / View Types (used by UI and service functions)
// ---------------------------------------------------------------------------

/** Competition with its stages pre-loaded */
export interface CompetitionWithStages extends Competition {
  stages: Stage[];
}

/** Competition card data for the dashboard */
export interface CompetitionCard extends Competition {
  nearest_deadline: string | null;
  nearest_stage_name?: string | null;
  days_remaining: number | null;
  is_joined: boolean;
  is_free?: boolean;
  min_price_idr?: number | null;
  stages_count?: number;
}

/** User's joined competition with stage info */
export interface JoinedCompetition {
  user_competition: UserCompetition;
  competition: Competition;
  stages: Stage[];
  registered_stage: Stage | null;
}

/** Time conflict between two attendance-required stages */
export interface TimeConflict {
  competition_a: { id: string; name: string; slug: string };
  competition_b: { id: string; name: string; slug: string };
  stage_a: { id: string; name: string; type: StageType; start_date: string; end_date: string };
  stage_b: { id: string; name: string; type: StageType; start_date: string; end_date: string };
  overlap_start: string;
  overlap_end: string;
}

export interface ConflictCheckResult {
  has_conflicts: boolean;
  conflicts: TimeConflict[];
}

// ---------------------------------------------------------------------------
// Category & Stage Type Display Metadata
// ---------------------------------------------------------------------------

export const CATEGORY_LABELS: Record<CompetitionCategory, string> = {
  hackathon: 'Hackathon',
  ctf: 'CTF',
  business_case: 'Business Case',
  ui_ux: 'UI/UX',
  data_science: 'Data Science',
  other: 'Lainnya',
};

export const STAGE_TYPE_LABELS: Record<StageType, string> = {
  registration: 'Registrasi',
  submission: 'Pengumpulan',
  evaluation: 'Penilaian',
  event: 'Acara',
  announcement: 'Pengumuman',
  workshop: 'Workshop',
  mentoring: 'Mentoring',
  networking: 'Networking',
};

export const STATUS_LABELS: Record<CompetitionStatus, string> = {
  open: 'Dibuka',
  closing_soon: 'Segera Ditutup',
  ongoing: 'Berlangsung',
  ended: 'Selesai',
};

export const LEVEL_LABELS: Record<CompetitionLevel, string> = {
  national: 'Nasional',
  international: 'Internasional',
};

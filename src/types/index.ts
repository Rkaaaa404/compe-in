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

export type CompetitionStatus =
  | 'upcoming'
  | 'open'
  | 'closing_soon'
  | 'ongoing'
  | 'ended'
  | 'unscheduled';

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

/** Personal progress for a followed competition (user_competitions.progress_status). */
export const FOLLOW_STATUSES = [
  'interested',
  'registered',
  'preparing_submission',
  'submitted',
  'waiting_announcement',
  'advanced',
  'won',
  'not_selected',
  'withdrawn',
] as const;

export type FollowStatus = (typeof FOLLOW_STATUSES)[number];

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
  prize_pool_idr: number | null;
  prize_details: string | null;
  team_size_min: number | null;
  team_size_max: number | null;
  visibility: 'public' | 'teams';
  audience_workspace_ids: string[];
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
  progress_status: FollowStatus;
  status_updated_at: string | null;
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
  is_free?: boolean | null;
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
  upcoming: 'Belum Dibuka',
  open: 'Dibuka',
  closing_soon: 'Segera Ditutup',
  ongoing: 'Berlangsung',
  ended: 'Selesai',
  unscheduled: 'Jadwal Belum Lengkap',
};

export const FOLLOW_STATUS_LABELS: Record<FollowStatus, string> = {
  interested: 'Tertarik',
  registered: 'Sudah Mendaftar',
  preparing_submission: 'Menyiapkan Submisi',
  submitted: 'Sudah Submit',
  waiting_announcement: 'Menunggu Pengumuman',
  advanced: 'Lolos Babak Berikutnya',
  won: 'Juara',
  not_selected: 'Belum Lolos',
  withdrawn: 'Mundur',
};

/** Groups used to filter /my: active work, waiting on organizers, finished. */
export const FOLLOW_STATUS_GROUPS: Record<'active' | 'waiting' | 'done', FollowStatus[]> = {
  active: ['interested', 'registered', 'preparing_submission', 'advanced'],
  waiting: ['submitted', 'waiting_announcement'],
  done: ['won', 'not_selected', 'withdrawn'],
};

export const FOLLOW_STATUS_COLORS: Record<FollowStatus, string> = {
  interested: 'bg-slate-500/10 text-slate-600 border-slate-500/20 dark:text-slate-300',
  registered: 'bg-blue-500/10 text-blue-600 border-blue-500/20 dark:text-blue-300',
  preparing_submission: 'bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-300',
  submitted: 'bg-teal-500/10 text-teal-700 border-teal-500/20 dark:text-teal-300',
  waiting_announcement: 'bg-violet-500/10 text-violet-700 border-violet-500/20 dark:text-violet-300',
  advanced: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-300',
  won: 'bg-yellow-500/15 text-yellow-700 border-yellow-500/30 dark:text-yellow-300',
  not_selected: 'bg-rose-500/10 text-rose-700 border-rose-500/20 dark:text-rose-300',
  withdrawn: 'bg-zinc-500/10 text-zinc-600 border-zinc-500/20 dark:text-zinc-400',
};

export const LEVEL_LABELS: Record<CompetitionLevel, string> = {
  national: 'Nasional',
  international: 'Internasional',
};

// ---------------------------------------------------------------------------
// Calendar Event Representation
// ---------------------------------------------------------------------------

export interface CalendarEvent {
  id: string; // stage id
  competitionId: string;
  competitionName: string;
  competitionSlug: string;
  competitionCategory: CompetitionCategory;
  competitionLevel: CompetitionLevel | null;
  organizer: string | null;
  imagePath: string | null;
  guidebookUrl?: string | null;
  stageName: string;
  stageType: StageType;
  isAttendanceRequired: boolean;
  startDate: string;
  endDate: string;
  isFree: boolean;
  priceIdr: number | null;
  priceNote: string | null;
  isJoined?: boolean;
}

export const STAGE_TYPE_COLORS: Record<
  StageType,
  { bg: string; text: string; border: string; dot: string; pill: string }
> = {
  registration: {
    bg: 'bg-blue-500/10 dark:bg-blue-500/20',
    text: 'text-blue-700 dark:text-blue-300',
    border: 'border-blue-500/30',
    dot: 'bg-blue-500',
    pill: 'bg-blue-500 text-white',
  },
  submission: {
    bg: 'bg-amber-500/10 dark:bg-amber-500/20',
    text: 'text-amber-700 dark:text-amber-300',
    border: 'border-amber-500/30',
    dot: 'bg-amber-500',
    pill: 'bg-amber-500 text-white',
  },
  evaluation: {
    bg: 'bg-purple-500/10 dark:bg-purple-500/20',
    text: 'text-purple-700 dark:text-purple-300',
    border: 'border-purple-500/30',
    dot: 'bg-purple-500',
    pill: 'bg-purple-500 text-white',
  },
  event: {
    bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
    text: 'text-emerald-700 dark:text-emerald-300',
    border: 'border-emerald-500/30',
    dot: 'bg-emerald-500',
    pill: 'bg-emerald-500 text-white',
  },
  announcement: {
    bg: 'bg-rose-500/10 dark:bg-rose-500/20',
    text: 'text-rose-700 dark:text-rose-300',
    border: 'border-rose-500/30',
    dot: 'bg-rose-500',
    pill: 'bg-rose-500 text-white',
  },
  workshop: {
    bg: 'bg-teal-500/10 dark:bg-teal-500/20',
    text: 'text-teal-700 dark:text-teal-300',
    border: 'border-teal-500/30',
    dot: 'bg-teal-500',
    pill: 'bg-teal-500 text-white',
  },
  mentoring: {
    bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
    text: 'text-indigo-700 dark:text-indigo-300',
    border: 'border-indigo-500/30',
    dot: 'bg-indigo-500',
    pill: 'bg-indigo-500 text-white',
  },
  networking: {
    bg: 'bg-pink-500/10 dark:bg-pink-500/20',
    text: 'text-pink-700 dark:text-pink-300',
    border: 'border-pink-500/30',
    dot: 'bg-pink-500',
    pill: 'bg-pink-500 text-white',
  },
};

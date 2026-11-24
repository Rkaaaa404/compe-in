# Compe-In — Architecture & Technical Specification

## 1. System Overview

Compe-In is a centralized competition discovery, tracking, and schedule management platform designed for tech competitions in Indonesia (hackathons, CTFs, business cases, UI/UX, data science).

```mermaid
graph TB
    subgraph "Frontend & Serverless Engine (Next.js 16 App Router on Vercel)"
        A["Server Components (RSC) — force-dynamic"]
        B["Client Components (Forms, Calendar, Link Hub, Chatbot)"]
        P["Proxy (src/proxy.ts) — Session Refresh"]
        R["Route Handlers (src/app/api/*)"]
        CS["Domain Services (src/lib/services/*)"]
    end

    subgraph "Cloud Database & Storage (Supabase Free Singapore)"
        DB[("PostgreSQL Database\nRLS + Atomic RPCs")]
        AUTH["Supabase Auth\n(Google OAuth)"]
        STOR["Supabase Storage\n(competition-posters bucket)"]
    end

    subgraph "Language Model Provider"
        AI["Google AI Studio (Gemini)\nUser Prepaid Account"]
    end

    B -- "Direct File Upload (5MB)" --> STOR
    B -- "Google OAuth Handshake" --> AUTH
    P -- "Session Token Refresh" --> AUTH
    A -- "Read Operations (RSC)" --> DB
    R -- "Mutations & Scoped Queries" --> CS
    CS -- "Atomic RPCs & SQL" --> DB
    R -- "Extraction & Chat Streaming" --> AI
```

---

## 2. Technology Stack & Design Decisions

| Layer | Technology | Decision Rationale & Boundaries |
|---|---|---|
| **Framework** | Next.js 16.3.7 (App Router), React 19.2.8 | RSC for fast catalog and detail pages, Node.js route handlers for APIs. Migrated from deprecated `middleware.ts` to `src/proxy.ts` exporting `proxy`. |
| **Database** | PostgreSQL 15+ (Supabase) | Hardened Row Level Security (RLS), atomic transactional RPCs, composite stage foreign keys. DB-role based administration (`public.is_admin()`). |
| **Authentication** | Supabase Auth (Google OAuth) | Google sign-in only. All return URLs validated via `safeReturnPath` to eliminate open redirects. Authenticated session mandatory for AI features and mutations. |
| **Object Storage** | Supabase Storage (`competition-posters`) | Private bucket, 5 MB JPEG/PNG/WebP/GIF limit. Browser-direct uploads use caller-owned UUID paths; authenticated `/api/posters/[...path]` downloads enforce Storage RLS with private/no-store responses. |
| **Styling & UI** | Tailwind CSS 4 | Custom CSS Grid & Flexbox, native `<dialog>` modals with focus containment and Escape handling. Shared CSS variables for responsive layouts (`--gantt-label-w`). |
| **Timezone System** | `date-fns` & `date-fns-tz` | All timestamps persisted in UTC (`timestamptz`). All display, forms, calendar grids, Gantt bars, and AI context operate strictly in `Asia/Jakarta` (WIB, UTC+7). |
| **AI Integration** | Vercel AI SDK 7 (`ai`), `@ai-sdk/google` | Provider-consolidated in `src/lib/ai/provider.ts` with Gemini models. Bounded JSON payloads (128 KiB), SSRF defense (`ipaddr.js`), and non-empty streaming transforms. |

---

## 3. Database Schema & Migration Architecture

### Migration History
1. `001_initial_schema.sql`: Initial DDL defining `users`, `competitions`, `stages`, and `user_competitions`.
2. `002_security_integrity.sql`: Forward security migration establishing `public.is_admin()` (`SECURITY DEFINER`, fixed search path), revoking insecure table mutations, restricting user profile queries to self/admin, and installing verification invalidation triggers.
3. `003_competition_transactions.sql`: Atomic multi-stage persistence RPCs (`create_competition_with_stages`, `update_competition_with_stages`), composite stage foreign key with `ON DELETE SET NULL (registered_stage_id)`, join consistency triggers with `FOR SHARE` locking, and `upsert_user_competition`.
4. `004_poster_storage.sql`: Provisions public bucket `competition-posters` (5 MB cap, JPEG/PNG/WebP/GIF only) with path-segment owner RLS.
5. `005_fix_competitions_data.sql`: Catalog data corrections (intentionally skipped in production to protect existing stage references).
6. `006_workspaces.sql`: Personal/team workspaces, memberships, project roots/tasks, and enrollment snapshots.
7. `007_project_planning.sql`: Transactional planning, dependency scheduling, preview/apply revisions, and overview RPCs (`atomic_schedule_commit`, `get_workspace_overview`).
8. `008_workspace_collaboration.sql`: Invitations, member administration, ownership transfer, and explicit project moves (`accept_workspace_invite`, `transfer_workspace_ownership`).
9. `009_competition_audiences.sql`: Prize/team-size metadata, multi-team audiences, checked definer competition RPCs, collaborative content editing, and enrollment visibility guards.
10. `010_competition_project_visibility.sql`: Durable private-snapshot provenance and SQL authorization/filtering for overview, planning, dependencies, and moves.
11. `011_private_competition_posters.sql`: Private bucket cutover, existing-object URL migration, permanent poster bindings, attachment locking, and Storage RLS.
12. `012_optional_competition_stages.sql`: Support for competitions with 0 stages (`unscheduled` status), updating `write_competition_stages` to accept empty stage arrays without failing.
13. `013_restricted_competition_access.sql`: Restricted catalog access profiles/grants and closure of anonymous catalog reads.
14. `014_remove_project_management.sql`: Removes the project-management module (`work_items`, `work_dependencies`, planning/overview/move RPCs, enrollment project roots). `manage_workspace` no longer clears task assignments; `list_my_workspaces` replaces the workspace half of `get_project_overview`.
15. `015_follow_status_and_telegram.sql`: `user_competitions.progress_status` lifecycle, Telegram account linking (`telegram_links`, hashed one-time `telegram_link_tokens`), reminder selection (`due_telegram_reminders`), dedup log, and the daily `pg_cron` job `telegram-reminders`.
16. `016_competition_link_hubs.sql`: `link_hubs` (one per workspace + competition) and `link_hub_items`, with member-read / editor-write RLS gated by `can_view_competition`.
17. `017_admin_user_management.sql`: Admin-only definer RPCs (`admin_list_users`, `admin_set_user_role`, `admin_list_teams`, `admin_create_team`, `admin_set_team_member`, `admin_remove_team_member`). Each re-checks `is_admin()`; self-demotion and last-admin demotion are refused; team owners cannot be changed or removed here.
18. `018_telegram_announcement_reminders.sql`: Extends Telegram reminders to send H-0 alerts on `announcement` start dates (`Asia/Jakarta`) for non-finished competitions.
19. `019_telegram_daily_countdown_reminders.sql`: Introduces `telegram_daily_reminder_log` (keyed by `(user_id, stage_id, kind, sent_on)`) for daily H-3..H-0 countdowns on `submission`/`registration` until `progress_status` advances.
20. `020_refine_follow_statuses.sql`: Consolidates `user_competitions.progress_status` from 9 values to 7 distinct lifecycle stages (`interested`, `registered`, `submitted`, `advanced`, `won`, `not_selected`, `withdrawn`) and updates `upsert_user_competition` + `due_telegram_reminders`.
21. `021_user_competition_current_stage.sql`: Adds `user_competitions.current_stage_id` (`FK -> stages.id`) for multi-round progress tracking, validates it in `check_user_competition_stage()`, supports it in `upsert_user_competition`, and skips earlier stages in `due_telegram_reminders`.
22. `022_fix_check_user_competition_stage_security.sql`: Marks `check_user_competition_stage()` `SECURITY DEFINER` (`set search_path = ''`) so `SELECT ... FOR SHARE` on `public.stages` succeeds without table-level `UPDATE` grants on `authenticated`.
```mermaid
    users {
        uuid id PK "references auth.users(id)"
        text email "never exposed to anon"
        text full_name
        text avatar_url
        text role "user | admin (only editable via DB)"
        timestamptz created_at
    }

    competitions {
        uuid id PK
        uuid created_by FK "→ users.id"
        text name
        text slug UK "URL-friendly slug"
        text description
        text category "hackathon | ctf | business_case | ui_ux | data_science | other"
        text level "national | international | null"
        text organizer
        text website_url
        text guidebook_url
        text source_url
        text instagram_url
        text linkedin_url
        text contact_url
        text image_path "uploaded object key or public HTTPS URL"
        numeric prize_pool_idr "nullable whole IDR, numeric(15,0)"
        text prize_details "nullable, trimmed, max 5000 characters"
        integer team_size_min "nullable, >= 1"
        integer team_size_max "nullable, >= min"
        text visibility "public | teams"
        timestamptz created_at
        timestamptz updated_at
        timestamptz last_verified_at "null = Belum diverifikasi"
    }

    stages {
        uuid id PK
        uuid competition_id FK "→ competitions.id"
        text name
        text type "registration | submission | evaluation | event | announcement | workshop | mentoring | networking"
        boolean is_attendance_required "triggers conflict scanner"
        timestamptz start_date "UTC"
        timestamptz end_date "UTC (>= start_date)"
        boolean is_free
        integer price_idr "0 if free, >0 if paid"
        text price_note
        integer sort_order
        timestamptz created_at
    }

    user_competitions {
        uuid id PK
        uuid user_id FK "→ users.id"
        uuid competition_id FK "→ competitions.id"
        uuid registered_stage_id FK "→ stages(id, competition_id)"
        uuid current_stage_id FK "→ stages.id"
        integer fee_paid_idr "nullable (actual paid)"
        text notes "max 5000 chars"
        text progress_status "interested | registered | submitted | advanced | won | not_selected | withdrawn"
        timestamptz status_updated_at
        timestamptz joined_at
    }

    workspaces {
        uuid id PK
        text name
        text kind "personal | team"
        uuid owner_id FK "→ users.id"
        bigint revision "optimistic concurrency counter"
        timestamptz created_at
    }

    workspace_members {
        uuid workspace_id PK,FK "→ workspaces.id"
        uuid user_id PK,FK "→ users.id"
        text role "editor | viewer"
        timestamptz joined_at
    }

    competition_audiences {
        uuid competition_id PK,FK "→ competitions.id"
        uuid workspace_id PK,FK "→ workspaces.id"
    }

    link_hubs {
        uuid id PK
        uuid workspace_id FK "→ workspaces.id (cascade)"
        uuid competition_id FK "→ competitions.id (cascade)"
        uuid created_by FK "→ users.id"
        timestamptz created_at
    }

    link_hub_items {
        uuid id PK
        uuid hub_id FK "→ link_hubs.id (cascade)"
        text label "1-80 chars"
        text url "http(s), max 2048"
        text category "drive | repo | design | doc | submission | communication | other"
        integer sort_order
        timestamptz updated_at
    }

    telegram_links {
        uuid user_id PK,FK "→ users.id"
        bigint chat_id "unique"
        boolean reminders_enabled
        timestamptz linked_at
    }

    telegram_link_tokens {
        text token_hash PK "sha256 hex, no client access"
        uuid user_id FK "→ users.id"
        timestamptz expires_at "15 minutes"
        timestamptz used_at
    }

    telegram_daily_reminder_log {
        uuid user_id PK,FK "→ users.id"
        uuid stage_id PK,FK "→ stages.id"
        text kind PK "submission | registration | announcement"
        date sent_on PK "WIB date"
        timestamptz sent_at
    }

    competition_poster_bindings {
        text object_path PK "storage path"
        uuid competition_id PK,FK "→ competitions.id"
    }

    users ||--o{ competitions : "creates"
    users ||--o{ user_competitions : "tracks"
    competitions ||--o{ stages : "has"
    competitions ||--o{ user_competitions : "enrolled"
    stages ||--o| user_competitions : "registered_stage (FK composite)"
    workspaces ||--|{ workspace_members : "members"
    workspaces ||--o{ competition_audiences : "audiences"
    competitions ||--o{ competition_audiences : "targeted_to"
    workspaces ||--o{ link_hubs : "has"
    competitions ||--o{ link_hubs : "collected_in"
    link_hubs ||--o{ link_hub_items : "contains"
    users ||--o| telegram_links : "linked_chat"
    stages ||--o{ telegram_daily_reminder_log : "reminded"
    competitions ||--o{ competition_poster_bindings : "binds_posters"
```

---

## 4. Status, Timezone, and Search Rules

### Canonical Timezone
- **Storage**: ISO 8601 UTC string (`YYYY-MM-DDTHH:mm:ss.sssZ`).
- **Input & Display**: Formatted in `Asia/Jakarta` (WIB, UTC+7).
- **Date Conversion**: `toDateTimeInput` converts UTC to local input format `yyyy-MM-ddTHH:mm`; `fromDateTimeInput` strictly verifies that calendar dates exist (rejecting February 30 without rollover) before computing UTC ISO.

### Status Precedence (`computeStatus`)
Computed on the fly from the competition's stages:
1. **Active Registration** (`start <= now < end`):
   - `closing_soon` if nearest active end date is $\le 7 \times 24$ hours.
   - `open` otherwise.
2. **Active Non-Registration** (`start <= now < end` or zero-duration instant `start == end == now`):
   - `ongoing`.
3. **Future Registration** (`start > now` with no currently active stage):
   - `upcoming` (Label: **Belum Dibuka**).
4. **Future Non-Registration**:
   - `upcoming` if no stage has started yet.
   - `ongoing` if at least one stage has started (transition between phases).
5. **No stages present** (empty stages array):
   - `unscheduled` (Label: **Belum Terjadwal**).
6. **All stages in the past**:
   - `ended` (Label: **Selesai**).
### Catalog Completeness
- `getAllCompetitionCards()` reads 1000-row pages from Supabase until exhausted, preventing silent truncation.
- Search queries filter this full catalog in memory before applying pagination offset/limit, ensuring stable page sizes.
- `is_free` is `true` if any registration stage is free (or none exist); paid is its exact inverse.
- `min_price_idr` computes the minimum fee strictly from registration stages (ignoring paid workshops).

---

## 5. Security & SSRF Defense Architecture

### Competition audiences and collaborative mutation
- App catalog/detail/calendar/API routes remain login-gated. `public` means all signed-in app users; anonymous direct DB reads remain limited to public parents.
- `competition_audiences(competition_id, workspace_id)` reuses existing team memberships. Access requires public visibility, current membership in any selected team, or catalog administrator status. Historical authorship/enrollment is not a visibility exemption.
- Visible posts permit collaborative content/stage edits. Original author and slug remain immutable. Only author/admin may actually change audience or delete; ordinary authors may add only their current teams. Existing selected IDs may be retained or removed after membership loss.
- Create/update content and stages go through the two fixed-signature checked `SECURITY DEFINER` RPCs, with empty search paths and restricted execute grants. Direct authenticated content/stage writes are revoked; admin verification retains column-only UPDATE authorization.
- Audience omission preserves privacy. A supplied pair is validated atomically; invalid metadata, stage IDs, or audiences roll back the entire transaction. Deleting the final audience team leaves `teams` with no audience and fails closed.
- Prize pool is nullable whole IDR, 0–999999999999999; free-text prize details retain noncash/foreign-currency awards without conversion. Team bounds are eligibility requirements, not workspace roster limits. PostgreSQL `numeric(15,0)` coerces privileged raw fractional literals before constraints; RPC JSON integrality is checked before casting. Maintenance SQL must likewise validate original input before assigning this typmod.

### Link hubs
- One hub per `(workspace_id, competition_id)`. Read requires workspace membership **and** `can_view_competition`; create/edit/delete/reorder requires owner/editor role **and** `can_view_competition`. Losing team membership or competition audience access hides the hub immediately. Catalog admins get no workspace bypass.
- Item URLs are http(s) only: enforced by a table check and by `linkUrlSchema` (normalized through `safeLinkHref`; credentials, relative and protocol-relative URLs rejected). `hub_id`/`created_by` are immutable via trigger; `reorder_link_hub_items` requires the exact set of hub item IDs.

### Telegram reminders
- Linking: `create_telegram_link_token()` returns a 48-hex token (stored as SHA-256, 15-minute expiry, one live token per user). The web app opens `t.me/<bot>?start=<token>`; the `telegram-webhook` Edge Function (Telegram `secret_token` header) calls service-role-only `consume_telegram_link_token`. Only private chats can link.
- Dispatch: `pg_cron` runs `invoke_telegram_reminders()` at 17:00 UTC (00:00 WIB). It reads the function URL and shared secret from Vault and `net.http_post`s the `telegram-reminders` Edge Function, which calls `due_telegram_reminders(<WIB date>)`: daily H-3..H-0 countdowns for `submission` (until status leaves `interested`/`registered`/`advanced`) and `registration` (while `interested`), plus H-0 alerts on `announcement` start dates (for non-finished competitions), skipping stages earlier than `current_stage_id` and filtered by `can_user_view_competition`. A `telegram_daily_reminder_log` row is written per `(user_id, stage_id, kind, sent_on)` only after Telegram confirms delivery; HTTP 403 (bot blocked) disables reminders for that chat.
- Weekly digest: every Monday 00:00 WIB (`0 17 * * 0`), `invoke_telegram_weekly_digest()` posts `{"kind":"weekly"}` to the same function, which calls `weekly_digest_items(<WIB date>)` (deadlines and stage starts for the next 7 WIB days, same visibility and status filters) and sends one agenda per user, logged in `telegram_weekly_digest_log(user_id, week_start)`. A body with `only_user_id` sends a test digest to one user without logging.
- No `service_role` key reaches Vercel: Next.js uses only session-scoped RPCs (`create_telegram_link_token`, `set_telegram_reminders`, `unlink_telegram`) and an RLS-protected self read of `telegram_links`.
- `can_user_view_competition(user_id, competition_id)` mirrors `can_view_competition` for sessionless jobs; keep the two in sync.

### Posters
- Uploaded image keys are `<uploader UUID>/<random UUID>.<jpg|jpeg|png|webp|gif>`. External HTTPS posters are public-only; website/guidebook/source links remain external resources.
- `competition_poster_bindings` deliberately retains all historical bindings after image replacement/post deletion. Only never-bound owned drafts regain uploader access; current references require a visible competition. New attachments require caller ownership, existence, and no other-post binding, serialized by a Storage object row lock. Legacy shared-public images cannot become restricted without replacement/removal.
- The poster route uses only the session's Supabase client, not a service role or signed URLs. Delivery has `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`; private images remain unoptimized. Already downloaded/publicly cached copies cannot be revoked retroactively.

### AI Endpoint Guards
All three AI endpoints (`/api/extract`, `/api/refine-description`, `/api/chat`):
1. Execute `requireUser()` prior to parsing request bodies or contacting external networks. Unauthenticated requests receive HTTP 401.
2. Use `parseBoundedJson(request, 131072)` to enforce a hard 128 KiB body size limit.
3. Validate inputs with strict Zod schemas rejecting unrecognized keys and system/tool roles.

### Safe Source Fetcher (`fetchSourceText`)
1. Only HTTP and HTTPS protocols permitted; ports restricted to 80 and 443.
2. Embedded URL credentials (`user:pass@host`) strictly rejected.
3. Hostnames checked for internal TLDs (`.local`, `.internal`, `.lan`, `.arpa`).
4. DNS addresses fully resolved via `dns.promises.lookup`; `ipaddr.js` validates that **all** returned addresses are public unicast.
5. Pinned socket connection: the validated IP is passed to the socket lookup callback, eliminating DNS rebinding gaps.
6. Max 3 redirects followed with complete re-validation and pinning at each hop.
7. 10-second total deadline and 1 MiB byte stream cap.

---

## 6. Route Map

### Application Routes (RSC + Client)
- `/`: Landing page & platform introduction.
- `/dashboard`: Search & filter dashboard with competition cards, status filters, and upcoming deadlines.
- `/calendar`: Interactive schedule (Month, Week, Agenda views) with WIB date bounds. `CalendarMonthGrid` expands `computeWeekTracks` assignments via `getDayEventOverflow` into fixed 192px daily cells: up to three stages, or two plus an overflow trigger. A non-modal, cell-bounded region lists only hidden stages with internal scrolling; date/filter/view changes dismiss it. Stage IDs retain identity, including multiple stages from one competition. Week retains spanning bars; mobile defaults to Agenda. Event details use the existing native dialog and restore the opening control's focus on close.
- `/my`: Followed competitions with follow status + filters, stage timeline, conflict overview, and Telegram reminder settings.
- `/workspaces`: Personal and team workspaces; create a team.
- `/workspaces/[id]`: Team members, settings (rename, roles, invitations, transfer, leave/delete), and the team's link hubs.
- `/workspaces/[id]/competitions/[competitionId]`: Link hub for one competition (editors create it on first visit).
- `/invite`: Accept a team invitation token.
- `/competitions/new`: Competition creator with Smart Import (AI) and Manual tabs. Requires sign-in.
- `/competitions/[slug]`: Competition detail, stage timeline, links, and join modal.
- `/competitions/[slug]/edit`: Collaborative metadata/stage editing for any signed-in viewer; audience controls are author/admin-only.
- `/admin`: Curate competitions, verify validity, and manage data staleness (admin role required).
- `/login`: Google OAuth entry point supporting safe `next` redirection.
- `/auth/callback`: Supabase OAuth code exchange with `safeReturnPath` redirect.

### API Routes
- `GET /api/competitions`: Validated competition search (`q`, `category`, `level`, `status`, `is_free`, `limit`, `offset`).
- `POST /api/competitions`: Atomic competition and stages creation (`create_competition_with_stages` RPC).
- `GET /api/competitions/[id]`: Retrieve single competition by UUID or slug.
- `PUT /api/competitions/[id]`: Atomic competition and stages update (`update_competition_with_stages` RPC).
- `GET /api/posters/[...path]`: Authenticated RLS-checked image bytes; malformed/missing/denied objects return 404, missing session 401, backend failure an error without redirect.
- `DELETE /api/competitions/[id]`: Delete competition (creator or admin).
- `POST /api/competitions/[id]/verify`: Admin curation verification endpoint.
- `GET /api/my/competitions`: List user's joined competitions.
- `POST /api/my/competitions`: Join competition or update metadata/`progressStatus`/`currentStageId` via `upsert_user_competition` RPC.
- `DELETE /api/my/competitions`: Leave competition.
- `GET /api/my/conflicts`: Conflict detection scanner (active/waiting competitions only, excluding past overlaps) with optional prospective competition check.
- `POST /api/extract`: Safe AI extraction from URL or raw text.
- `POST /api/refine-description`: AI social media caption cleaner.
- `POST /api/chat`: Multi-turn streaming assistant with user-scoped read-only database tools.
- `GET|POST /api/workspaces`, `POST /api/workspaces/[id]/manage`, `GET|POST /api/workspaces/[id]/invitations`, `DELETE /api/workspaces/[id]/invitations/[invitationId]`, `POST /api/invitations/{inspect,accept}`: Team administration.
- `GET|POST /api/workspaces/[id]/link-hubs`: List hubs / create (idempotent) a hub for a competition.
- `DELETE /api/link-hubs/[hubId]`, `POST /api/link-hubs/[hubId]/items`, `PATCH|DELETE /api/link-hubs/[hubId]/items/[itemId]`, `PUT /api/link-hubs/[hubId]/reorder`: Link hub management.
- `GET|POST|PATCH|DELETE /api/telegram/link`: Check link status, issue a deep link, toggle reminders, or disconnect Telegram.
- `GET /api/admin/users`, `PATCH /api/admin/users/[userId]`, `GET|POST /api/admin/teams`, `PUT|DELETE /api/admin/teams/[workspaceId]/members/[userId]`: Admin user/team management (403 for non-admins, enforced in SQL).

### Edge Functions (Supabase, Deno)
- `telegram-webhook` (`verify_jwt = false`, Telegram secret header): `/start <token>`, `/status`, `/stop`, `/resume`.
- `telegram-reminders` (`verify_jwt = false`, `x-cron-secret`): daily H-3..H-0 countdown and H-0 announcement dispatch.

---

## Appendix: Historical / Future Unimplemented Concepts

The following features were outlined in early discovery documents as future concepts, preserved here for reference:
- **iCal / Google Calendar Sync**: Exporting personalized `.ics` feeds per competition or joined user schedule.
- **Automated Deadline Notifications**: Email/WhatsApp channels (Telegram H-3 reminders are implemented).
- **Fuzzy Duplicate Detection**: Name similarity checking (Trigram/Levenshtein) during competition creation.
- **Public User Portfolio**: Public sharing of completed competitions and awards.
- **PWA & Offline Mode**: Caching schedules and offline push notifications.

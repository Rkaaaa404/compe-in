# Compe-In — Architecture & Technical Specification

## 1. System Overview

Compe-In is a centralized competition discovery, tracking, and schedule management platform designed for tech competitions in Indonesia (hackathons, CTFs, business cases, UI/UX, data science).

```mermaid
graph TB
    subgraph "Frontend & Serverless Engine (Next.js 16 App Router on Vercel)"
        A["Server Components (RSC) — force-dynamic"]
        B["Client Components (Forms, Calendar, Gantt, Chatbot)"]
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
| **Object Storage** | Supabase Storage (`competition-posters`) | Public CDN bucket with 5 MB limit. Direct browser upload with path-segment ownership RLS (`auth.uid()/*`) to bypass Vercel's 4.5 MB serverless body cap. |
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

```mermaid
erDiagram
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
        text image_path "Supabase Storage HTTPS URL"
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
        integer fee_paid_idr "nullable (actual paid)"
        text notes "max 5000 chars"
        timestamptz joined_at
    }

    users ||--o{ competitions : "creates"
    users ||--o{ user_competitions : "tracks"
    competitions ||--|{ stages : "has"
    competitions ||--o{ user_competitions : "enrolled"
    stages ||--o| user_competitions : "registered_stage (FK composite)"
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
5. **No remaining stages** (or empty):
   - `ended`.

### Catalog Completeness
- `getAllCompetitionCards()` reads 1000-row pages from Supabase until exhausted, preventing silent truncation.
- Search queries filter this full catalog in memory before applying pagination offset/limit, ensuring stable page sizes.
- `is_free` is `true` if any registration stage is free (or none exist); paid is its exact inverse.
- `min_price_idr` computes the minimum fee strictly from registration stages (ignoring paid workshops).

---

## 5. Security & SSRF Defense Architecture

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
- `/calendar`: Interactive schedule (Month, Week, Agenda views) with WIB date bounds.
- `/my`: User competition tracking, personal Gantt timeline, and conflict overview.
- `/competitions/new`: Competition creator with Smart Import (AI) and Manual tabs. Requires sign-in.
- `/competitions/[slug]`: Competition detail, stage timeline, links, and join modal.
- `/competitions/[slug]/edit`: Edit competition metadata and stages (creator or admin).
- `/admin`: Curate competitions, verify validity, and manage data staleness (admin role required).
- `/login`: Google OAuth entry point supporting safe `next` redirection.
- `/auth/callback`: Supabase OAuth code exchange with `safeReturnPath` redirect.

### API Routes
- `GET /api/competitions`: Validated competition search (`q`, `category`, `level`, `status`, `is_free`, `limit`, `offset`).
- `POST /api/competitions`: Atomic competition and stages creation (`create_competition_with_stages` RPC).
- `GET /api/competitions/[id]`: Retrieve single competition by UUID or slug.
- `PUT /api/competitions/[id]`: Atomic competition and stages update (`update_competition_with_stages` RPC).
- `DELETE /api/competitions/[id]`: Delete competition (creator or admin).
- `POST /api/competitions/[id]/verify`: Admin curation verification endpoint.
- `GET /api/my/competitions`: List user's joined competitions.
- `POST /api/my/competitions`: Join competition or update metadata via `upsert_user_competition` RPC.
- `DELETE /api/my/competitions`: Leave competition.
- `GET /api/my/conflicts`: Conflict detection scanner with optional prospective competition check.
- `POST /api/extract`: Safe AI extraction from URL or raw text.
- `POST /api/refine-description`: AI social media caption cleaner.
- `POST /api/chat`: Multi-turn streaming assistant with user-scoped read-only database tools.

---

## Appendix: Historical / Future Unimplemented Concepts

The following features were outlined in early discovery documents as future concepts, preserved here for reference:
- **iCal / Google Calendar Sync**: Exporting personalized `.ics` feeds per competition or joined user schedule.
- **Automated Deadline Notifications**: Email/WhatsApp reminders triggered by scheduled cron workers.
- **Fuzzy Duplicate Detection**: Name similarity checking (Trigram/Levenshtein) during competition creation.
- **Team Collaboration**: Tracking team members, submissions, and roles per competition.
- **Public User Portfolio**: Public sharing of completed competitions and awards.
- **PWA & Offline Mode**: Caching schedules and offline push notifications.

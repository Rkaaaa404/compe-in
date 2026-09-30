# Compe-In — Implementation Plan (v2)

> [!IMPORTANT]
> **v2 changes**: LLM auto-extraction promoted to core feature (before chatbot). Chatbot redesigned as thin layer over shared backend service functions. Data staleness tracking added to schema. Stage types expanded. Build order revised.

## 1. Architecture Overview

```mermaid
graph TB
    subgraph "Frontend — Next.js 16 (App Router)"
        A["Pages & Layouts (RSC)"]
        B["Client Components (Calendar, Chatbot, Forms)"]
    end
    subgraph "Backend — Next.js API Routes"
        C["REST API Routes (/api/*)"]
        CS["Shared Service Functions (lib/services/)"]
        D["Chatbot Route (/api/chat)"]
        E["Chatbot Tools (thin wrappers on services)"]
        EX["Auto-Extract Route (/api/extract)"]
    end
    subgraph "External Services"
        F["Supabase (Postgres + Auth + Storage)"]
        G["Google AI Studio (Gemini)"]
    end

    A --> C
    B --> C
    B --> D
    B --> EX
    C --> CS
    D --> E
    E --> CS
    EX --> G
    CS --> F
    D --> G
    A --> F
```

### Stack Decisions

| Layer | Choice | Rationale |
|---|---|---|
| Framework | **Next.js 16 (App Router)** + TypeScript | RSC for data-heavy pages, API routes colocated |
| Database | **Supabase Postgres** + RLS | Managed Postgres, built-in auth, generous free tier |
| Auth | **Supabase Auth — Google OAuth** | Single click login, JWT-based, RLS integration |
| Image Storage | **Supabase Storage** | Free tier (1 GB), integrated with auth, no extra vendor |
| Styling | **Tailwind CSS 4** | Your workspace already has the Tailwind skill defined; fast, mobile-first |
| Calendar (month view) | **FullCalendar React** (`@fullcalendar/react`) | Best-in-class for month/week/day views, MIT license, handles event rendering natively. For < 50 competitions, performance is not a concern |
| Timeline (Gantt) | **Custom component** using CSS Grid + `date-fns` | No heavyweight Gantt library needed for < 50 items. A custom horizontal timeline gives full styling control and keeps the bundle light. Considered `frappe-gantt` but it's poorly maintained and hard to style |
| LLM (extraction + chat) | **Vercel AI SDK** (`ai` package) with `@ai-sdk/google` | Provider-agnostic `generateText`/`streamText` with tool calling. Swap to `@ai-sdk/amazon-bedrock` by changing one import + env var. Used for both auto-extraction and chatbot |
| Deployment | **Vercel** | Zero-config Next.js deployment, edge functions for API |

### Concerns & Mitigations

| Concern | Mitigation |
|---|---|
| Supabase free tier limits (500 MB DB, 1 GB storage) | < 50 competitions + images ≈ < 100 MB total. Plenty of headroom |
| FullCalendar bundle size (~80 KB gzipped) | Load via `next/dynamic` with `ssr: false` so it only ships on the calendar page |
| LLM token cost (extraction + chat) | Gemini 2.0 Flash is cheap. Set `maxTokens` cap. Extraction is one-shot per competition (not recurring). Cache frequent chatbot tool results server-side |
| Data entry friction kills adoption | LLM auto-extraction from URL/pasted text is a **core feature**, not a nice-to-have. Reduces a 10-minute form fill to a 30-second review |
| Data staleness | Show `last_updated` + `source_url` on every competition. Users can see how fresh the data is |
| Single developer velocity | Aggressive MVP scoping (see §8). Build vertical slices, not horizontal layers |

---

## 2. Database Schema / ERD

```mermaid
erDiagram
    users {
        uuid id PK "Supabase auth.users"
        text email
        text full_name
        text avatar_url
        text role "user | admin"
        timestamptz created_at
    }

    competitions {
        uuid id PK
        uuid created_by FK "→ users.id"
        text name
        text slug UK "URL-friendly, unique"
        text description "Rich text / markdown"
        text category "hackathon | ctf | business_case | ui_ux | data_science | other"
        text level "national | international"
        text organizer
        text website_url
        text guidebook_url
        text source_url "Original URL/source used for data entry"
        text instagram_url
        text linkedin_url
        text contact_url "WhatsApp / Discord / Telegram link"
        text image_path "Supabase Storage path"
        text status "computed or manual: open | closing_soon | ongoing | ended"
        timestamptz created_at
        timestamptz updated_at
        timestamptz last_verified_at "When data was last human-checked"
    }

    stages {
        uuid id PK
        uuid competition_id FK "→ competitions.id"
        text name "e.g. Early Bird, Batch 1, Preliminary, Final"
        text type "registration | submission | evaluation | event | announcement | workshop | mentoring | networking"
        boolean is_attendance_required "true = counts for conflict detection (default true for: event, evaluation, workshop, networking)"
        timestamptz start_date
        timestamptz end_date
        boolean is_free
        integer price_idr "null if free, in IDR"
        text price_note "optional: 'per team', 'per person', etc."
        integer sort_order "display ordering within competition"
        timestamptz created_at
    }

    user_competitions {
        uuid id PK
        uuid user_id FK "→ users.id"
        uuid competition_id FK "→ competitions.id"
        uuid registered_stage_id FK "→ stages.id (nullable)"
        integer fee_paid_idr "nullable — what the user actually paid"
        text notes "personal notes"
        timestamptz joined_at
    }

    users ||--o{ competitions : "created_by"
    users ||--o{ user_competitions : "joins"
    competitions ||--o{ stages : "has"
    competitions ||--o{ user_competitions : "joined_by"
    stages ||--o| user_competitions : "registered_under"
```

### Key Design Decisions

1. **`stages` is fully flexible** — no hardcoded enum for stage names. The `type` field provides semantic grouping (registration, submission, evaluation, event, announcement, workshop, mentoring, networking) while `name` is free text.

2. **`is_attendance_required`** on `stages` — this drives conflict detection. Only stages where this is `true` are checked for time overlaps.
   - **Defaults to `true`** for: `event`, `evaluation`, `workshop`, `networking` (you physically need to be there).
   - **Defaults to `false`** for: `registration`, `submission`, `announcement`, `mentoring` (async / non-blocking).
   - The user can always override the default per-stage when editing.
   - This directly addresses the concern: two overlapping registration windows ≠ conflict, but a semifinal overlapping another final = conflict.

3. **`user_competitions.registered_stage_id`** — records which batch the user registered under (e.g., "Early Bird" or "Batch 2"). Nullable for cases where the competition has no registration batches.

4. **`competitions.status`** — computed via a Postgres function or on-read:
   - `open`: has a future registration stage with `end_date > now()`
   - `closing_soon`: nearest registration `end_date` is within 7 days
   - `ongoing`: has active non-registration stages
   - `ended`: all stages `end_date < now()`

5. **`slug`** for URL-friendly competition detail pages (`/competitions/gemastik-2026`).

6. **`source_url` + `last_verified_at`** — data freshness tracking. Every competition shows when its data was last human-checked and where the data came from. This combats staleness: if `last_verified_at` is > 30 days old, the UI shows a subtle ⚠️ "Data may be outdated" badge.

7. **Indexes**: `competitions(category, level, status)`, `stages(competition_id, start_date)`, `user_competitions(user_id)`.

8. **RLS Policies**:
   - Anyone can `SELECT` competitions and stages (public read).
   - Authenticated users can `INSERT` competitions + stages.
   - Only `admin` role or `created_by` user can `UPDATE/DELETE` competitions + stages.
   - Users can only `INSERT/UPDATE/DELETE` their own `user_competitions` rows.

---

## 3. LLM-Powered Auto-Extraction (Core Feature)

> [!IMPORTANT]
> This is the **highest-value LLM feature** — more important than the chatbot. If adding a competition is painful, the app dies. Auto-extraction makes data entry a 30-second review instead of a 10-minute form fill.

### Flow

```mermaid
sequenceDiagram
    actor User
    participant Form as "Add Competition Page"
    participant API as "/api/extract"
    participant LLM as "Gemini (structured output)"
    participant DB as "Supabase"

    User->>Form: Pastes URL or guidebook text
    Form->>API: POST { url?, rawText? }
    API->>API: If URL: fetch page content, convert to text
    API->>LLM: "Extract competition data from this text" (structured output schema)
    LLM-->>API: { name, organizer, category, level, stages[], fees[], links[] }
    API-->>Form: Pre-filled form data
    Form->>User: Shows pre-filled form with ⚠️ "Review dates carefully"
    User->>Form: Reviews, corrects, confirms
    Form->>DB: Save competition + stages
```

### Extraction Schema (Zod → Vercel AI SDK structured output)

```typescript
const extractionSchema = z.object({
  name: z.string(),
  organizer: z.string().optional(),
  description: z.string().optional(),
  category: z.enum(['hackathon', 'ctf', 'business_case', 'ui_ux', 'data_science', 'other']),
  level: z.enum(['national', 'international']).optional(),
  website_url: z.string().url().optional(),
  guidebook_url: z.string().url().optional(),
  instagram_url: z.string().url().optional(),
  linkedin_url: z.string().url().optional(),
  contact_url: z.string().url().optional(),
  stages: z.array(z.object({
    name: z.string(),
    type: z.enum(['registration', 'submission', 'evaluation', 'event',
                   'announcement', 'workshop', 'mentoring', 'networking']),
    start_date: z.string().describe('ISO 8601 date'),
    end_date: z.string().describe('ISO 8601 date'),
    is_free: z.boolean(),
    price_idr: z.number().nullable(),
    price_note: z.string().optional(),
  })),
});
```

### Extraction Prompt

> Extract structured competition data from the following text. Identify all stages (registration batches, submission deadlines, evaluation phases, events, announcements). For each stage, extract start/end dates, fees, and type. If a date has no year, assume the nearest future occurrence. If fee info is missing, assume free. Output ONLY facts present in the text — do not invent.

### Safety Rails

- **Dates always shown with ⚠️ warning**: "Tanggal di-extract otomatis. Periksa kembali sebelum menyimpan."
- **Confidence indicators**: Fields the LLM was uncertain about are highlighted in amber.
- **Fallback**: If extraction fails or URL is unreachable, fall back to the empty manual form.
- **`source_url`** auto-populated from the pasted URL, so the data source is always traceable.

---

## 4. Shared Backend Services (Used by Both UI and Chatbot)

> [!NOTE]
> The chatbot is a **thin LLM layer** on top of the same service functions that power the UI. This means:
> - "What closes soonest?" works as both a dashboard sort and a chatbot query.
> - Conflict detection is a backend function called by the timeline UI *and* the chatbot.
> - The chatbot's unique value is **fuzzy natural-language queries** ("something free, beginner-friendly, AI-related, for a team of 3").

### Service Function Registry (`src/lib/services/`)

| Service Function | Used By | Parameters | Returns |
|---|---|---|---|
| `searchCompetitions()` | Dashboard filters, Chatbot tool | `{ query?, category?, level?, status?, isFree?, tags? }` | Paginated competition list with nearest deadline |
| `getCompetitionDetail()` | Detail page, Chatbot tool | `{ competitionId \| slug }` | Full competition + stages |
| `getUserCompetitions()` | My Competitions page, Chatbot tool | `{ userId }` | Joined competitions + registered stages |
| `checkTimeConflicts()` | Timeline UI (conflict badges), Chatbot tool | `{ userId, newCompetitionId? }` | `{ hasConflicts, conflicts[] }` |
| `getUpcomingDeadlines()` | Dashboard "closing soon" section, Chatbot tool | `{ limit?, userId? }` | Competitions sorted by nearest registration deadline |
| `computeStatus()` | Called on read, status filter | `{ competitionId }` | `open \| closing_soon \| ongoing \| ended` |
| `extractCompetitionData()` | Add Competition form, (not chatbot) | `{ url?, rawText? }` | Pre-filled competition + stages data |

### Conflict Detection Logic (in `checkTimeConflicts`)

```
FOR each pair of competitions (A, B) that the user has joined:
  FOR each stage S_a in A WHERE is_attendance_required = true:
    FOR each stage S_b in B WHERE is_attendance_required = true:
      IF S_a.start_date < S_b.end_date AND S_b.start_date < S_a.end_date:
        → CONFLICT(S_a, S_b)
```

- **The LLM never computes this** — it calls `checkTimeConflicts` and receives structured conflict data, then explains it in natural language.
- When `newCompetitionId` is provided, it only checks that specific competition's attendance-required stages against the user's existing joined competitions (useful for "should I join this?" questions).
- The **Timeline UI** also calls `checkTimeConflicts` directly to show ⚠️ conflict badges on overlapping bars — no chatbot needed for this.

---

## 5. Chatbot Design (Thin Layer)

### System Prompt (Bahasa Indonesia)

> Kamu adalah **Compe-In Assistant**, asisten cerdas yang membantu pengguna menemukan dan melacak kompetisi. Jawab dalam **Bahasa Indonesia** yang ramah dan informatif. Gunakan tools yang tersedia untuk mengambil data kompetisi dari database — **jangan pernah mengarang data**. Setiap kali menyebut kompetisi, sertakan link ke halaman detailnya. Jika ditanya di luar topik kompetisi, tolak dengan sopan.

### Tool Definitions (Thin wrappers on service functions)

| Tool Name | Wraps Service | Extra LLM Value |
|---|---|---|
| `searchCompetitions` | `searchCompetitions()` | Fuzzy intent parsing: "something free and AI-related" → `{ isFree: true, query: 'AI' }` |
| `getCompetitionDetail` | `getCompetitionDetail()` | Summarize/compare stages in natural language |
| `getMyCompetitions` | `getUserCompetitions()` | Narrative overview of user's competition load |
| `checkTimeConflicts` | `checkTimeConflicts()` | Explain conflicts in plain language with recommendations |
| `getUpcomingDeadlines` | `getUpcomingDeadlines()` | Priority ranking with urgency framing |
| `recommendCompetitions` | `searchCompetitions()` + LLM reasoning | True chatbot-only value: match user interests described in natural language to competition metadata |

### When the Chatbot Adds Real Value (vs. UI)

| Query Type | Better As | Why |
|---|---|---|
| "What closes soonest?" | **UI** (dashboard sort) | Deterministic, one-click |
| "Do I have conflicts?" | **UI** (timeline badges) | Visual, always visible |
| "Free AI hackathon for beginners, team of 3" | **Chatbot** | Fuzzy multi-criteria matching |
| "Compare Gemastik vs COMPFEST deadlines" | **Chatbot** | Cross-competition reasoning |
| "Should I join this given my schedule?" | **Chatbot** | Combines conflict check + recommendation |

### Chatbot Rules

1. **Data grounding**: Every fact must come from a tool call. If a tool returns no results, say so honestly.
2. **Linking**: When mentioning a competition, always include `[Nama Kompetisi](/competitions/{slug})`.
3. **Conflict explanation**: Present conflicts as a clear table with dates and competition names.
4. **Provider switching**: Use Vercel AI SDK's `generateText` / `streamText` with provider-specific model constructors. Switching from Gemini to Bedrock requires only changing the import and `model` parameter.

---

## 6. Page / Route Map

```
src/app/
├── layout.tsx                    # Root layout: navbar, auth provider, theme, floating chatbot
├── page.tsx                      # Landing → redirects to /dashboard
├── (auth)/
│   ├── login/page.tsx            # Google OAuth login
│   └── callback/page.tsx         # Supabase auth callback
├── dashboard/
│   └── page.tsx                  # 🔍 Search dashboard with filters
├── competitions/
│   ├── page.tsx                  # Browse all (alt entry to dashboard)
│   ├── new/page.tsx              # ➕ Add competition form + LLM auto-extract (auth required)
│   ├── [slug]/
│   │   ├── page.tsx              # 📋 Competition detail + stages + join button
│   │   └── edit/page.tsx         # ✏️ Edit competition (admin or creator)
├── calendar/
│   └── page.tsx                  # 📅 FullCalendar month view (all competitions)
├── my/
│   ├── page.tsx                  # 📊 Personal Gantt timeline + conflict badges
│   └── competitions/page.tsx     # 📋 List of my joined competitions
├── admin/
│   └── page.tsx                  # 🔧 Admin panel: manage all competitions + users
├── api/
│   ├── competitions/
│   │   ├── route.ts              # GET (list+filter), POST (create)
│   │   └── [id]/
│   │       ├── route.ts          # GET, PUT, DELETE
│   │       └── stages/route.ts   # GET, POST stages for competition
│   ├── stages/[id]/route.ts      # PUT, DELETE individual stage
│   ├── my/
│   │   ├── competitions/route.ts # GET my joined, POST join, DELETE unjoin
│   │   └── conflicts/route.ts    # GET time conflicts
│   ├── extract/route.ts          # POST — LLM auto-extraction from URL/text
│   ├── chat/route.ts             # POST — streaming chatbot (floating widget)
│   └── upload/route.ts           # POST — image upload to Supabase Storage
```

### Key UI Descriptions

#### Dashboard (`/dashboard`)
- **Search bar** (prominent, top-center) with instant filtering.
- **Filter chips/pills**: Category, Level, Status, Free/Paid, Deadline range.
- **Competition cards** in a responsive grid (2 cols on mobile, 3-4 on desktop):
  - Banner image (top), category badge, competition name, organizer.
  - Status pill (green = open, amber = closing soon, gray = ended).
  - Nearest deadline countdown ("Closes in 3 days").
  - "Join" button (or "Joined ✓" if already joined).
  - Data freshness badge: subtle ⚠️ if `last_verified_at` > 30 days, with `source_url` link.

#### Competition Detail (`/competitions/[slug]`)
- Hero banner image.
- Metadata sidebar: organizer, level, category, links (website, guidebook, Instagram, LinkedIn, contact).
- **Data source**: "Last verified {date} · [Source]({source_url})" — always visible.
- **Stages timeline**: vertical stepper or horizontal timeline showing all stages with dates, type badges, fee info, and `is_attendance_required` indicator.
- Fee comparison table per registration batch.
- "Join" button with batch selection dropdown.

#### Add Competition (`/competitions/new`) — Smart Import Flow
- **Two entry modes** (tabs at top):
  1. **🔗 Smart Import**: Paste a URL or guidebook text → LLM extracts → pre-filled form with amber highlights on uncertain fields → human review → save.
  2. **📝 Manual**: Traditional empty form with dynamic stage sub-forms (add/remove stages).
- Smart Import shows a clear ⚠️ banner: "Tanggal di-extract otomatis. Periksa kembali sebelum menyimpan."
- `source_url` auto-populated from pasted URL.
- `last_verified_at` set to `now()` on save.

#### Calendar (`/calendar`)
- FullCalendar month view with competition stages as colored events.
- Color-coded by category or by type (registration = blue, event = purple, deadline = red).
- Click event → popover with competition name + link to detail page.
- Toggle: "All competitions" vs "My competitions only".

#### Personal Timeline (`/my`)
- Horizontal Gantt-style chart (custom CSS Grid component).
- Each row = one joined competition.
- Nested bars per stage, color-coded by type. Stages with `is_attendance_required = true` get a solid fill; others get a lighter/hatched fill.
- Deadline markers (vertical red lines) for submission/registration deadlines.
- **Conflict detection built into the UI** — calls `checkTimeConflicts()` on load. Overlapping attendance-required stages get a ⚠️ warning stripe + tooltip explaining the conflict. No need to ask the chatbot.
- Time axis: scrollable, zoomable (week/month granularity).

#### Chatbot (Floating Widget — all pages)
- **Floating action button** (bottom-right) → expands to chat panel overlay.
- Collapsed state: small 💬 icon with pulse animation if there are unread suggestions.
- Expanded state: chat panel (~400px wide on desktop, full-screen on mobile).
- Message bubbles with markdown rendering.
- Competition mini-cards rendered inline when the bot mentions a competition (clickable → detail page).
- Suggested quick actions (chips): "Rekomendasikan kompetisi AI", "Bandingkan deadline", "Ada yang cocok untuk tim 3 orang?".
- Persists across page navigation (state in layout context).

---

## 7. Cross-Cutting Concerns

### Timezone Handling
- **Store**: All dates in UTC (`timestamptz` in Postgres).
- **Display**: Convert to browser's local timezone using `date-fns-tz` or `Intl.DateTimeFormat`.
- **Input**: Date pickers should accept local time and convert to UTC before saving.
- **Chatbot**: Tool results include UTC dates; the LLM is instructed to present dates in the user's local time (passed as context).

### Authentication Flow
1. User clicks "Login with Google" → Supabase `signInWithOAuth({ provider: 'google' })`.
2. Redirect to Google → back to `/auth/callback` → Supabase sets session cookie.
3. Middleware checks auth on protected routes (`/my/*`, `/competitions/new`, `/admin/*`).
4. Admin role: set via `users.role` column. First user (you) is hardcoded as admin via DB seed or env var.

### Mobile Responsiveness
- Mobile-first Tailwind design (skill guideline: 360px baseline).
- Dashboard: single-column card stack on mobile.
- Calendar: FullCalendar has a `listWeek` mobile-friendly view.
- Timeline: horizontal scroll with pinch-to-zoom on mobile.
- Chatbot: full-screen on mobile, slide-out panel on desktop.

### Error Handling
- Supabase errors → user-friendly toast messages.
- Chatbot LLM failures → graceful degradation message ("Maaf, asisten sedang tidak tersedia. Silakan gunakan fitur pencarian.").
- Form validation → Zod schemas shared between client and API routes.

---

## 8. MVP Scope vs Later Phases

### Phase 1 — MVP (Target: 4–5 weeks)

| Milestone | Deliverables | Priority |
|---|---|---|
| **M1: Foundation** (Week 1) | Next.js project setup, Supabase project + schema migration, Auth (Google OAuth), basic layout + navbar, Tailwind design system, shared service function stubs | 🔴 Critical |
| **M2: Competition CRUD + Smart Import** (Week 1–2) | Add competition form with **two modes** (Smart Import via LLM + Manual), edit/view competition, stages sub-form (dynamic add/remove), image upload, detail page, slug generation, `source_url` + `last_verified_at` tracking | 🔴 Critical |
| **M3: Dashboard & Search** (Week 2–3) | Search + filter dashboard using `searchCompetitions()` service, competition cards with status + freshness badges, status computation, responsive grid | 🔴 Critical |
| **M4: Calendar** (Week 3) | FullCalendar month view, event rendering with stage data, click-to-detail, "my competitions" toggle | 🔴 Critical |
| **M5: Join & Personal Timeline** (Week 3–4) | Join/unjoin flow with batch selection, "my competitions" list, custom Gantt timeline component, `checkTimeConflicts()` powering conflict badges in UI | 🔴 Critical |
| **M6: Chatbot** (Week 4–5) | Floating widget UI, Vercel AI SDK integration, 6 tool wrappers on existing services, streaming chat, Bahasa Indonesia system prompt | 🟡 High |
| **M7: Admin & Polish** (Week 5) | Admin panel (manage all competitions), RLS policies, mobile polish, error handling, deploy to Vercel | 🟡 High |

### Phase 2 — Enhancements (Post-MVP)

| Feature | Notes |
|---|---|
| Export to Google Calendar / iCal | Generate `.ics` files per competition or personal schedule |
| Deadline reminders (email) | Supabase Edge Functions + cron → email via Resend |
| Duplicate competition detection | Fuzzy name matching on create (Levenshtein / trigram) |
| Competition tags/labels | User-defined tags beyond category |
| Team tracking | Record team name, members for each joined competition |
| Bulk re-verify | Button to re-extract from source URL and diff against current data (combat staleness) |
| Public profile | Share your competition portfolio |
| PWA / push notifications | Offline support + push reminders |
| Analytics dashboard | How many competitions joined, win rate, money spent on fees |

---

## 9. Build Order (Dependency Graph)

```mermaid
graph LR
    M1["M1: Foundation\n(project + auth + DB + services)"]
    M2["M2: CRUD + Smart Import\n(forms + LLM extract + detail)"]
    M3["M3: Dashboard & Search\n(cards + filters)"]
    M4["M4: Calendar\n(FullCalendar)"]
    M5["M5: Join & Timeline\n(Gantt + conflict UI)"]
    M6["M6: Chatbot\n(thin layer on services)"]
    M7["M7: Admin & Polish\n(RLS + deploy)"]

    M1 --> M2
    M2 --> M3
    M2 --> M4
    M2 --> M5
    M3 --> M6
    M5 --> M6
    M4 --> M7
    M5 --> M7
    M6 --> M7
```

Build order rationale:
- Everything depends on **M1** (foundation + service stubs).
- **M2** is the most critical milestone: if adding competitions is painful, nothing else matters. Smart Import is built here.
- **M3** is the primary daily-use surface.
- **M4/M5** build on the same data. Timeline (M5) includes conflict detection in the UI itself — no chatbot needed.
- **M6** (chatbot) comes last among features because the service functions it calls already exist from M2–M5. The chatbot is just an LLM wrapper.
- **M7** is the final integration pass.

---

## 10. Risks & Open Questions

### Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Data entry friction** | High | Critical | **Mitigated by Smart Import (M2)**. This is the #1 risk — if it's painful to add competitions, the app is dead. Auto-extraction reduces effort by ~80% |
| **Data staleness** | High | High | `last_verified_at` + `source_url` tracking. Freshness badges in UI. Phase 2: bulk re-verify from source URL |
| **LLM extraction accuracy** (wrong dates, missed stages) | Medium | High | Dates always human-reviewed. Amber highlights on uncertain fields. Extraction is a *suggestion*, never auto-saved |
| FullCalendar styling doesn't match Tailwind design system | Medium | Low | FullCalendar supports CSS variable theming; worst case, override with custom CSS |
| Custom Gantt timeline is complex to build | Medium | Medium | Start with a simple horizontal bar chart, iterate on interactivity. Can adopt a library later if needed |
| Supabase Storage CORS issues on Vercel | Low | Medium | Configure Supabase Storage CORS policy for Vercel domain |
| Chatbot hallucination (making up competitions) | Medium | High | Strict tool-grounding rules in system prompt + validation that tool results are non-empty before citing |
| Gemini API rate limits | Low | Low | High rate limits per your setup. Add exponential backoff + user-facing rate limit message |

### Resolved Questions (from your feedback)

| Question | Decision |
|---|---|
| Competition categories | `hackathon`, `ctf`, `business_case`, `ui_ux`, `data_science`, `other` ✅ |
| Stage types | `registration`, `submission`, `evaluation`, `event`, `announcement`, `workshop`, `mentoring`, `networking` ✅ |
| Admin assignment | Hardcoded via `ADMIN_EMAIL` env var ✅ |
| Chatbot UI | Floating widget (bottom-right), all pages ✅ |
| Fee currency | IDR only for MVP ✅ |
| `is_attendance_required` defaults | `true` for event/evaluation/workshop/networking; `false` for registration/submission/announcement/mentoring ✅ |
| Data entry | LLM auto-extraction is a **core feature** (M2), not post-MVP ✅ |
| Data freshness | `source_url` + `last_verified_at` on every competition ✅ |

---

## 11. File & Directory Structure (Planned)

```
compe-in/
├── .env.local                       # Supabase URL/keys, Google AI key
├── next.config.ts
├── tailwind.config.ts
├── package.json
├── supabase/
│   └── migrations/
│       └── 001_initial_schema.sql   # Full schema + RLS policies + indexes
├── src/
│   ├── app/                         # (route map from §4)
│   ├── components/
│   │   ├── ui/                      # Reusable primitives (Button, Badge, Card, Input, Modal)
│   │   ├── competition/             # CompetitionCard, StageTimeline, FeeTable
│   │   ├── calendar/                # CalendarView (FullCalendar wrapper)
│   │   ├── timeline/                # GanttTimeline, GanttRow, GanttBar
│   │   ├── chat/                    # ChatPanel, ChatMessage, CompetitionMention
│   │   └── layout/                  # Navbar, Sidebar, Footer, AuthGuard
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts            # Browser Supabase client
│   │   │   ├── server.ts            # Server-side Supabase client
│   │   │   └── middleware.ts        # Auth middleware
│   │   ├── services/
│   │   │   ├── competitions.ts      # searchCompetitions, getDetail, computeStatus
│   │   │   ├── stages.ts            # CRUD for stages
│   │   │   ├── user-competitions.ts # join, unjoin, getUserCompetitions
│   │   │   ├── conflicts.ts         # checkTimeConflicts
│   │   │   └── extract.ts           # extractCompetitionData (LLM auto-import)
│   │   ├── ai/
│   │   │   ├── provider.ts          # LLM provider config (swap here)
│   │   │   ├── tools.ts             # Chatbot tool defs (thin wrappers on services)
│   │   │   └── system-prompt.ts     # Bahasa Indonesia system prompt
│   │   ├── utils/
│   │   │   ├── dates.ts             # Timezone conversion helpers
│   │   │   ├── slug.ts              # Slug generation
│   │   │   └── status.ts            # Competition status computation
│   │   └── validators/
│   │       ├── competition.ts       # Zod schemas for competition forms
│   │       └── stage.ts             # Zod schemas for stage forms
│   ├── hooks/
│   │   ├── use-competitions.ts      # Data fetching hooks
│   │   └── use-auth.ts              # Auth state hook
│   └── types/
│       └── index.ts                 # TypeScript interfaces for DB models
```

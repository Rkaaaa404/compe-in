# Compe-In — Deployment & Operational Runbook

This document defines the deployment procedure, architecture boundaries, environment configuration, and verification protocols for Compe-In.

> [!WARNING]
> This runbook is actionable only when authorized. Do not execute cloud mutations, database resets, or automated promotions against production systems without explicit authorization and external database backups.

---

## 1. Hosting Architecture & Tier Boundaries

| Resource | Service | Plan & Limits | Configuration Notes |
|---|---|---|---|
| **App & API Server** | Vercel | **Hobby (Free)**<br>• 1M function invocations<br>• 100 GB transfer<br>• 4.5 MB function payload limit | Next.js 16 App Router on Node.js 22.x. Free `vercel.app` domain. Region aligned with Supabase (e.g., `sin1`). Non-commercial personal learning use. |
| **Database & Auth** | Supabase | **Free Tier**<br>• 500 MB Postgres database<br>• 50,000 monthly active users<br>• 2 active free projects | Primary region: Singapore (`ap-southeast-1`). Inactive projects pause after 7 days; no synthetic keep-alives. Direct backups required. |
| **Object Storage** | Supabase Storage | **Free Tier (1 GB)**<br>• 5 MB per file max<br>• 5 GB monthly egress | Dedicated bucket `competition-posters`. Browser-direct uploads bypass Vercel 4.5 MB limit. |
| **AI Services** | Google AI Studio | **User Prepaid Account** (~$10 USD budget) | Model: `gemini-2.5-flash` for chat, `gemini-3.8-flash` for extraction. Uses existing API key. Authentication mandatory on all AI routes. |

---

## 2. Environment Variables

### Application Variables (Vercel Project Settings)
| Variable Name | Environment | Exposure | Description |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Preview, Production | Public (Browser) | Supabase project URL (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Preview, Production | Public (Browser) | Supabase anon / publishable key |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Preview, Production | Secret (Server only) | Google Gemini API key from AI Studio |
| `GEMINI_API_KEY` | (Optional Fallback) | Secret (Server only) | Legacy variable name fallback |

> [!CAUTION]
> **Removed Variables**: `ADMIN_EMAIL` and `NEXT_PUBLIC_ADMIN_EMAIL` have been removed from the platform. Administration is enforced solely via database roles (`public.users.role = 'admin'`).
> **Forbidden Variables**: Never put Supabase `service_role` keys, database passwords, or Google OAuth client secrets into Vercel environment variables.

---

## 3. Ordered Cloud Setup Procedure

### Step 1: Google OAuth Platform Configuration
1. Open [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services** → **Credentials**.
2. Create an **OAuth 2.0 Client ID** (Type: *Web Application*).
3. Set Authorized JavaScript Origins:
   - Development: `http://localhost:3000`
   - Production: `https://<your-project>.vercel.app`
4. Set Authorized Redirect URIs:
   - `https://<supabase-ref>.supabase.co/auth/v1/callback`
5. In **OAuth Consent Screen**, configure User Support Email and add required scopes:
   - `openid`, `email`, `profile`
6. Publish consent screen or add test user Google accounts to the test list.

### Step 2: Supabase Project & Auth Configuration
1. Create a Supabase project in `Singapore (ap-southeast-1)`.
2. Navigate to **Authentication** → **Providers** → **Google**:
   - Enable Google provider.
   - Enter Google Client ID and Google Client Secret.
3. In **Authentication** → **URL Configuration**:
   - **Site URL**: `https://<your-project>.vercel.app`
   - **Redirect URLs**:
     - `http://localhost:3000/auth/callback`
     - `https://<your-project>.vercel.app/auth/callback`
     - `https://<preview-deployment-pattern>.vercel.app/auth/callback`

### Step 3: Database Migrations
Deploy reviewed forward migrations before promoting application code that depends on them. Git/Vercel deployment does not apply Supabase migrations. The current CLI defaults to the **local** database; every cloud command must explicitly select `--remote`.

```bash
# 1. Login & link to target project
npx supabase login
npx supabase link --project-ref <your-supabase-project-ref>

# 2. Check pending migrations
npx supabase migration list --remote

# 3. Dry-run push
npx supabase db push --remote --dry-run

# 4. Apply migrations
npx supabase db push --remote
```

#### Migration Inventory:
- `001_initial_schema.sql`: Core tables (`users`, `competitions`, `stages`, `user_competitions`).
- `002_security_integrity.sql`: Database-enforced RLS policies, `public.is_admin()` function, user role protections, and verification invalidation triggers.
- `003_competition_transactions.sql`: Atomic RPC functions (`create_competition_with_stages`, `update_competition_with_stages`, `upsert_user_competition`), composite stage foreign key with `ON DELETE SET NULL`, and join consistency triggers.
- `004_poster_storage.sql`: Bucket provisioning for `competition-posters` with 5 MB cap and path-segment owner RLS.
- `005_fix_competitions_data.sql`: Catalog corrections.
- `006_workspaces.sql`, `007_project_planning.sql`, `008_workspace_collaboration.sql`: Team/personal workspaces, planning, invitations, membership administration, and project moves.
- `009_competition_audiences.sql`: Competition metadata, team audiences, collaborative content RPCs, and enrollment guards.
- `010_competition_project_visibility.sql`: Private snapshot provenance and graph/overview/move authorization.
- `011_private_competition_posters.sql`: Private poster bucket, existing-key migration, permanent attachment bindings, and Storage RLS.
- `012_optional_competition_stages.sql`: Support for empty stage arrays and unscheduled competition status.
Treat migrations 009–011 and their matching app code as one coordinated cutover.
Pause private authoring until database, project reads, and authenticated poster
delivery are all ready. Do not make the bucket public to recover an old client.
Existing uploaded objects are reused; only matching URLs with actual objects are
rewritten. Previously public/downloaded copies cannot be revoked retroactively.

For the existing production database, migration 005 remains intentionally unapplied:
it deletes/recreates catalog stages and can clear stored registration-stage links.
Migrations 006–011 were applied without that data rewrite; do not use `--include-all`
or mark 005 as applied merely to hide the gap. Review any future attempt to run it
against current competition edits and enrollment references.

When batching the workspace backfill and later ALTER TABLE statements into one
transaction, retain deferred owner-membership checks during migration 006, then
flush them with `SET CONSTRAINTS ALL IMMEDIATE` before proceeding. Keep subsequent
constraint checks immediate across the poster URL rewrite and its table alteration.
Record only migrations that actually executed, using their canonical versions.

Production React error 441 is a masked Server Component failure, not its root cause.
Check runtime logs for the original database error. In particular, a missing
`competitions` → `competition_audiences` relationship requires deploying the missing
schema and reloading PostgREST's schema cache—not returning an empty catalog,
disabling RLS, or reopening the poster bucket.

### Step 4: Admin Role Bootstrapping
Initial admin privileges cannot be self-assigned via the web UI. Once the intended administrator has logged in for the first time via Google:
1. Open Supabase Dashboard → **SQL Editor**.
2. Run privileged bootstrap query:
```sql
update public.users
set role = 'admin'
where email = 'your-verified-admin@email.com'
returning id, email, role;
```

### Step 5: Vercel Project Setup & Deployment
1. Link project with Vercel CLI:
```bash
npx vercel login
npx vercel link
```
2. Configure environment variables for preview and production:
```bash
npx vercel env add NEXT_PUBLIC_SUPABASE_URL production
npx vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production
npx vercel env add GOOGLE_GENERATIVE_AI_API_KEY production
```
3. Deploy to preview first:
```bash
npx vercel deploy
```
4. Verify smoke checklist on preview deployment.
5. Deploy to production with explicit approval:
```bash
npx vercel deploy --prod --skip-domain
```

---

## 4. Pre-Promotion Verification & Smoke Checklist

Before promoting a preview build or pointing live traffic:
1. **Authenticated Catalog**: `/dashboard`, `/calendar`, and competition pages require sign-in. Anonymous direct database reads expose only public competition/stage rows.
2. **AI Protection**: Attempting `POST /api/extract`, `POST /api/refine-description`, or `POST /api/chat` without auth headers returns `401 Unauthorized`.
3. **SSRF Guard**: Verify `/api/extract` rejects loopback (`127.0.0.1`), metadata IP (`169.254.169.254`), and private networks (`192.168.x.x`).
4. **OAuth Return**: Sign in through Google from `/competitions/new` and confirm redirection back to `/competitions/new`.
5. **Atomic Competition Creation**: Submit competition with 2 stages. Verify both competition and stages persist in database.
6. **Registration Retention on Edit**: Track a registration stage, rename the stage, and save. Verify `user_competitions.registered_stage_id` remains intact.
7. **Protected Posters**: Upload a PNG under `<user_id>/<uuid>.png`; the bucket must be private. Authorized `/api/posters/...` returns image bytes with private/no-store and nosniff headers; outsiders and revoked members receive 404 with no signed-image grace period.
8. **Admin Panel Access**: Non-admins cannot access curation; administrators can moderate the catalog but cannot inspect unrelated project workspaces.
9. **Audiences & Collaboration**: Share with two teams, edit content as a member, deny non-author audience/delete changes, then revoke the final membership and check catalog, stages, enrollment, overview, and poster access. A copied URL grants no access.
10. **Deletion Provenance**: Deleted private competitions retain hidden project roots/tasks; deleted public competitions keep the established detached-project behavior.

Run database fixtures only against a local Supabase stack with all three explicit
`TEST_SUPABASE_*` variables. The helpers reject non-loopback URLs. Never use
production fallback credentials or reset a linked database. Check unit tests,
the integrated authorization/project scenarios, one authenticated browser flow
(including 390px layout), and one production build. Live Gemini extraction is a
separate observed check; lack of provider access is not a mocked success.

---

## 5. Rollback & Disaster Recovery Runbook

### Application Rollback
- If a frontend or API defect is detected post-deployment, immediately roll back to the previously pinned deployment in the Vercel dashboard:
  - Go to **Vercel Dashboard** → **Deployments** → Select prior healthy deployment → **Instant Rollback**.
- Migrations 009–011 intentionally change content grants and poster delivery. An older application may read object keys as URLs or rely on revoked writes; do not assume backward compatibility or restore the public bucket. Roll forward with the coordinated app/database implementation, or use a separately reviewed recovery procedure that preserves private data.

### Database Recovery
- If database data repair is necessary, perform a forward-repair migration script. Never run `db reset` against production.
- Backup procedure:
  ```bash
  # Dump data and schema
  npx supabase db dump -f backup_$(date +%Y%m%d).sql
  ```

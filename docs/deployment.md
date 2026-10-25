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
Deploy forward migrations in exact sequence using the Supabase CLI:

```bash
# 1. Login & link to target project
npx supabase login
npx supabase link --project-ref <your-supabase-project-ref>

# 2. Check pending migrations
npx supabase migration list

# 3. Dry-run push
npx supabase db push --dry-run

# 4. Apply migrations
npx supabase db push
```

#### Applied Migrations:
- `001_initial_schema.sql`: Core tables (`users`, `competitions`, `stages`, `user_competitions`).
- `002_security_integrity.sql`: Database-enforced RLS policies, `public.is_admin()` function, user role protections, and verification invalidation triggers.
- `003_competition_transactions.sql`: Atomic RPC functions (`create_competition_with_stages`, `update_competition_with_stages`, `upsert_user_competition`), composite stage foreign key with `ON DELETE SET NULL`, and join consistency triggers.
- `004_poster_storage.sql`: Bucket provisioning for `competition-posters` with 5 MB cap and path-segment owner RLS.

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
1. **Public Browsing**: Unauthenticated users can view `/dashboard`, `/calendar`, and `/competitions/[slug]`.
2. **AI Protection**: Attempting `POST /api/extract`, `POST /api/refine-description`, or `POST /api/chat` without auth headers returns `401 Unauthorized`.
3. **SSRF Guard**: Verify `/api/extract` rejects loopback (`127.0.0.1`), metadata IP (`169.254.169.254`), and private networks (`192.168.x.x`).
4. **OAuth Return**: Sign in through Google from `/competitions/new` and confirm redirection back to `/competitions/new`.
5. **Atomic Competition Creation**: Submit competition with 2 stages. Verify both competition and stages persist in database.
6. **Registration Retention on Edit**: Track a registration stage, rename the stage, and save. Verify `user_competitions.registered_stage_id` remains intact.
7. **Direct Storage Upload**: Upload a 4 MB PNG file on the competition form; verify file arrives in `competition-posters` under `<user_id>/<uuid>.png` without calling `/api/upload`.
8. **Admin Panel Access**: Non-admin users visiting `/admin` receive `403 Forbidden`; admin users see curation panel and verify button.

---

## 5. Rollback & Disaster Recovery Runbook

### Application Rollback
- If a frontend or API defect is detected post-deployment, immediately roll back to the previously pinned deployment in the Vercel dashboard:
  - Go to **Vercel Dashboard** → **Deployments** → Select prior healthy deployment → **Instant Rollback**.
- Hardened database schemas (`002`, `003`, `004`) are backward-compatible with read queries and RPC callers.

### Database Recovery
- If database data repair is necessary, perform a forward-repair migration script. Never run `db reset` against production.
- Backup procedure:
  ```bash
  # Dump data and schema
  npx supabase db dump -f backup_$(date +%Y%m%d).sql
  ```

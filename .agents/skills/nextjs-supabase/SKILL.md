---
name: nextjs-supabase
description: Next.js App Router, React Server Components, and session-scoped Supabase development for Compe-In.
---

# Next.js and Supabase

Follow [engineering discipline](../../rules/engineering-discipline.md).

- Read the relevant installed guides in node_modules/next/dist/docs before changing framework code. Route params and cookies are asynchronous in this application.
- Default to Server Components. Add client boundaries only for browser state, events, or navigation; use appropriate Suspense boundaries, including useSearchParams consumers.
- Use existing cookie-scoped Supabase clients, requireUser for APIs and requirePageUser for pages. Never replace request-scoped authorization with a singleton or service-role client.
- Validate inputs with existing Zod validators and reuse services. Preserve ServiceError status semantics and private/no-store responses for personalized data.
- Evolve the database with forward migrations in supabase/migrations. RLS and transactional RPC authorization are the source of truth; UI checks are not security. Check all definer reads/writes, fixed writable columns, empty search_path, grants, and access revocation.
- Use existing UTC/WIB date helpers. Preserve stored UTC timestamps and explicit WIB form conversion.

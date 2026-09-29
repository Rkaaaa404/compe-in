---
name: nextjs16-fullstack-webdev
description: "Full-stack web engineering standards with Next.js 16 (App Router), React 19, and embedded SQLite/LibSQL. Covers Server vs Client Components, API route handlers, data fetching, database access, and Turbopack optimization."
---

# Next.js 16 & Full-Stack Web Development Guidelines

Engineering practices for modern full-stack web applications on Next.js 16 and React 19.

---

## 1. Component Boundaries: Server vs Client Components

1. **Server Components by Default**:
   - Keep page routes (`src/app/**/page.tsx`) and data-reading components as React Server Components (RSC).
   - RSCs execute exclusively on the server, avoiding unnecessary client JavaScript bundle bloat.
2. **Explicit Client Boundary (`"use client"`)**:
   - Only add `"use client"` when components require:
     - DOM event listeners (`onClick`, `onChange`, `onSubmit`, `onKeyDown`).
     - React state and lifecycle hooks (`useState`, `useEffect`, `useCallback`, `useRef`).
     - Client-side navigation hooks (`useRouter`, `useSearchParams`, `usePathname`).
3. **Suspense Wrapping for Search Params**:
   - Wrap client components that consume `useSearchParams()` inside a `<Suspense>` boundary to maintain static pre-rendering of surrounding layouts.

---

## 2. API Routes & Database Architecture

1. **Route Handlers**:
   - Structure API endpoints under `src/app/api/*/route.ts` using native Web Request and `NextResponse.json()`.
   - Validate incoming query parameters and JSON payloads before executing queries.
2. **Database Integration (`@libsql/client` / SQLite)**:
   - Centralize client initialization in `src/lib/db.ts` to ensure singleton client reuse across server requests.
   - Maintain the database schema in `src/lib/schema.sql` as the single source of truth.
   - Always use parameterized SQL statements (`?` placeholders) to prevent SQL injection vulnerabilities.
   - Maintain indexes on frequently filtered columns (`status`, `deadline`, `jenjang`, `location`).

---

## 3. Build & Dependency Optimization

1. **Next.js 16 Server External Packages**:
   - Native or Node-specific modules (such as `@libsql/client`) must be listed in `serverExternalPackages` inside `next.config.ts`.
2. **Turbopack Build Efficiency**:
   - Use Turbopack for rapid development cycles (`next dev`).
   - Clean up stale build caches in `.next` if major directory migrations take place.

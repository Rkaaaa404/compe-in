# Compe-In — Branding & Visual Identity Guideline

Compe-In adopts a **Pastel Celestial (Genshin-Inspired)** aesthetic: a sunlit parchment & pastel watercolor Light Mode paired with a serene celestial twilight Dark Mode, accented by restrained champagne-gold hairlines, calm response animations, warm shimmer skeletons, and crisp WCAG AA readability.

For the full AI-agent design specification and verified visual references, see [pastel-genshin-style-guide.md](./pastel-genshin-style-guide.md).

---

## 1. Logo & Pastel Emblem

- **Emblem (`src/components/layout/BrandLogo.tsx`, `src/app/icon.svg`):**
  - A soft-squircle (`rx="10"`) **pastel watercolor emblem** (`#8a7de0` periwinkle → `#cf92b8` muted sakura → `#7dc4b2` sage mint).
  - Framed by a fine warm ivory inner hairline (`rx="7.75"`).
  - Clean geometric ascending crest / minimalist trophy-ribbon silhouette in crisp ivory.
- **Wordmark:** `Compe-In` set in **Outfit** (`font-display`, bold, tight tracking), pairing `text-primary` on `Compe` and `text-foreground` on `-In`.

---

## 2. Color Palette

### Light Mode — Daylight Parchment & Pastel Watercolor (Default)

| Token | Value | Role |
| :--- | :--- | :--- |
| `--background` | `#faf6ee` | Warm parchment-ivory canvas |
| `--surface` | `rgba(255, 255, 255, 0.86)` | Frosted pearl cards (`backdrop-filter: blur(12px)`) |
| `--parchment` | `#f4ede0` | Tactile warm ivory pills, inputs, and skeleton base |
| `--popover` | `#fffdf9` | Opaque tooltips, hover cards, modals, and drawers |
| `--foreground` | `#2e3346` | Primary charcoal-slate ink (WCAG AA/AAA) |
| `--muted` | `#585d73` | Secondary slate metadata |
| `--primary` | `#5b5594` | Celestial periwinkle-violet brand accent |
| `--accent` | `#2c7a62` | Sage-mint interactive accent |
| `--gold` / `--gold-soft` | `#9a7635` / `#d6c08a` | Champagne-gold accents & hairline borders |
| `--cta-bg` / `--cta-fg` | `#3e455b` / `#f7f4ec` | Twilight slate pill CTA |
| Watercolor Washes | Lavender, Sakura, Mint, Sky | Fixed 4-bloom atmospheric radial gradient on `body` |

### Dark Mode — Celestial Twilight Indigo-Plum

| Token | Value | Role |
| :--- | :--- | :--- |
| `--background` | `#1c1a29` | Deep twilight indigo-plum canvas |
| `--surface` | `rgba(42, 37, 61, 0.82)` | Frosted plum-slate cards |
| `--parchment` | `#2a253d` | Elevated twilight panel surface |
| `--popover` | `#262238` | Opaque twilight tooltips & modals |
| `--foreground` | `#f7f4ec` | Warm ivory primary text |
| `--muted` | `#b8b2cc` | Soft lavender-gray metadata |
| `--primary` | `#b1a8ed` | Soft celestial periwinkle |
| `--accent` | `#97d8c4` | Soft anemo-mint |
| `--gold` / `--gold-soft` | `#e6d4a7` / `rgba(230,212,167,0.45)` | Luminous champagne gold |
| `--cta-bg` / `--cta-fg` | `#ece5d8` / `#2e3346` | Warm parchment CTA |

---

## 3. Typography

- **Display / Headings (`--font-display`):** `Outfit` (500/600/700) for hero headings, brand wordmark, and section/modal titles — clean, rounded-geometric, and cohesive with the modern UI.
- **UI & Body (`--font-sans`):** `Plus Jakarta Sans` (400/500/600/700) for navigation, cards, forms, and tables, with `tabular-nums` for dates, counters, and currency values.
- **Monospace (`--font-mono`):** `Geist Mono` for slugs, IDs, and technical metadata.

---

## 4. Motion, Skeletons & Signature Motifs

- **Response Animations:** `.interactive-press` (`active:scale-[0.98]`), `.animate-fade-up` (`280ms` gentle section entrance), and `.animate-scale-in` (`220ms` modal & popover entrance) — all disabled when `prefers-reduced-motion: reduce` is active.
- **Shimmer Skeletons:** `.skeleton-shimmer` + `<Skeleton />` (`src/components/ui/Skeleton.tsx`) sweep a warm parchment/champagne sheen across layout-matched `loading.tsx` frames on `/dashboard`, `/my`, `/calendar`, `/admin`, `/competitions/[slug]`, `/workspaces`, and `/workspaces/[id]`.
- **Signature Geometry:** `.celestial-card-ornate` (double-hairline inset frame), `rounded-br-[28px]` curved bottom-right poster cutout on `CompetitionCard`, `.celestial-tab-active` (luminous bottom-up champagne-gold active tab), and `.genshin-close-btn` (circular double-ring modal close button).

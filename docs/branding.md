# Compe-In — Branding & Visual Identity Guideline

Compe-In adopts a **Pastel Celestial (Genshin-Inspired)** aesthetic: a sunlit parchment & pastel watercolor Light Mode paired with a serene celestial twilight Dark Mode, accented by restrained champagne-gold ornamentation and crisp WCAG AA readability.

For the full AI-agent design specification and verified visual references, see [pastel-genshin-style-guide.md](./pastel-genshin-style-guide.md).

---

## 1. Logo & Celestial Crest

- **Emblem (`src/components/layout/BrandLogo.tsx`, `src/app/icon.svg`):**
  - A circular **pastel watercolor medallion** (`#9f90e8` lavender → `#e8a7c4` sakura blush → `#82c9b4` sage mint).
  - Framed by a delicate **champagne-gold outer ring** (`#efe0b6` → `#d6bc7c` → `#b8944f`) and a fine ivory inner hairline ring.
  - Centered minimalist ivory trophy chalice crowned by a **4-point celestial star (`✦`)**.
- **Wordmark:** `Compe-In✦` set in **Cormorant Garamond** (`font-display`), pairing `text-primary` on `Compe`, `text-foreground` on `-In`, and a champagne-gold `✦` flourish.

---

## 2. Color Palette

### Light Mode — Daylight Parchment & Pastel Watercolor (Default)

| Token | Value | Role |
| :--- | :--- | :--- |
| `--background` | `#faf6ee` | Warm parchment-ivory canvas |
| `--surface` | `rgba(255, 255, 255, 0.86)` | Frosted pearl cards (`backdrop-filter: blur(12px)`) |
| `--parchment` | `#f4ede0` | Tactile warm ivory pills, inputs, and panel headers |
| `--popover` | `#fffdf9` | Opaque tooltips, hover cards, modals, and drawers |
| `--foreground` | `#2e3346` | Primary charcoal-slate ink (WCAG AA/AAA) |
| `--muted` | `#585d73` | Secondary slate metadata |
| `--primary` | `#5b5594` | Celestial periwinkle-violet brand accent |
| `--accent` | `#2c7a62` | Sage-mint interactive accent |
| `--gold` / `--gold-soft` | `#9a7635` / `#d6c08a` | Champagne-gold star ornaments & hairline borders |
| `--cta-bg` / `--cta-fg` | `#3e455b` / `#f7f4ec` | Genshin-style twilight slate pill CTA |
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
| `--cta-bg` / `--cta-fg` | `#ece5d8` / `#2e3346` | Authentic Genshin warm parchment CTA |

---

## 3. Typography

- **Display / Headings (`--font-display`):** `Cormorant Garamond` (500/600/700 + italic) for hero headings, brand wordmark, and modal/section titles.
- **UI & Body (`--font-sans`):** `Plus Jakarta Sans` (400/500/600/700) for navigation, cards, forms, and tables, with `tabular-nums` for dates, counters, and currency values.
- **Monospace (`--font-mono`):** `Geist Mono` for slugs, IDs, and technical metadata.

---

## 4. Signature UI Motifs

- **Ornate Double-Hairline Cards (`.celestial-card-ornate`):** Frosted glass card with a subtle `5px` inset champagne-gold hairline frame (used on KPIs, Upcoming Deadlines, Login, and Modals).
- **Four-Point Star Dividers (`.celestial-divider`):** Hairline gradient split by a centered `✦` ornament.
- **Curved Bottom-Right Media Cutout:** `rounded-br-[28px]` on `CompetitionCard` poster banners transitioning into the warm frosted card body.
- **Luminous Active Navigation Tabs (`.celestial-tab-active`):** Bottom-up champagne-gold glow + `✦` indicator in the sticky navbar.
- **Circular Double-Ring Close Buttons (`.genshin-close-btn`):** Parchment circle framed by a champagne-gold double-ring border for modal dismissal.

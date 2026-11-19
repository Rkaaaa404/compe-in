# Pastel Celestial (Genshin-Inspired) Web UI Style Guide — AI Agent Specification

> **Purpose:** This document is a self-contained visual & technical specification written for AI coding agents. Feed this file into an agent's context whenever you want it to design, restyle, or build web interfaces in an **airy pastel + Genshin Impact / HoYoverse fantasy-clean** aesthetic, supporting both **Light Mode (Daylight Parchment & Pastel Watercolor)** and **Dark Mode (Celestial Twilight)**.

---

## 1. TL;DR Aesthetic Formula (For AI Agents)

Build interfaces that feel like a **sunlit storybook / celestial archive** rather than a generic SaaS dashboard or a noisy game HUD:

- **Light Mode (Primary Pastel Aesthetic):** Warm ivory-parchment and soft lavender-mist canvases washed with subtle pastel watercolor blooms (sky blue, sakura blush, sage mint), crisp pearl/frosted-glass cards, deep charcoal-slate ink (never pure black), and restrained **champagne-gold hairlines**.
- **Dark Mode (Genshin Celestial Twilight):** Desaturated twilight navy-indigo and muted plum-slate surfaces (inspired by Genshin Impact menus, Project Amber, and Enka.Network), warm ivory/parchment contrast accents, soft champagne-gold glows, and high-legibility off-white text.
- **Ornamental Restraint:** Borrow HoYoverse's signature geometry—**thin double-hairline frames, 4-point star (`✦`) dividers, hollow diamond (`◇`) bullets, pill buttons with inset rings, and circular double-ring close buttons**—while keeping layouts clean, airy, accessible (WCAG AA), and web-native.

---

## 2. Verified Visual References

All patterns in this guide are synthesized from direct visual and CSS inspection of the following live references:

| Reference | URL | Key Style Contributions |
| :--- | :--- | :--- |
| **Genshin Impact In-Game UI** *(via Interface In Game)* | [interfaceingame.com/games/genshin-impact-mobile](https://interfaceingame.com/games/genshin-impact-mobile/) | Warm parchment (`#F7F3E8`–`#ECE5D8`) vs. translucent twilight slate (`#3E455B`), champagne-gold double-hairline frames (`#D6C08A`), 4-point star (`✦`) active tab notches, curved bottom-right card cutouts, circular double-ring close buttons, pill buttons with `◉` leading rings. |
| **WaifuGarden (Behance)** | [behance.net/gallery/257733065/WaifuGarden-Cozy-Anime-and-Cosplay-Community](https://www.behance.net/gallery/257733065/WaifuGarden-Cozy-Anime-and-Cosplay-Community) | Daylight pastel section alternation (lavender `#EAE4F7`, blush-ivory `#FDF9F6`, mint-sage `#D3EEDF`), editorial serif + clean sans typography pairing, uppercase micro-kicker pills, centered icon hairlines, airy white cards with diffused tinted shadows, soft watercolor edge washes. |
| **Enka.Network** | [enka.network](https://enka.network/) | Celestial twilight atmosphere, luminous bottom-up champagne-gold active tab glow (`rgba(255, 244, 202, 0.7)`), soft sky-blue glowing pill inputs (`0 0 30px #add8e6`), airy display typography (`ShinShin` aesthetic), hollow diamond (`◇`) list bullets, smooth `0.2s–0.6s ease` glow transitions. |
| **Project Amber** | [gi.yatta.moe/en/archive/avatar](https://gi.yatta.moe/en/archive/avatar) | Translating Genshin UI into a clean web dashboard: twilight indigo-plum canvas (`#2A253D`), muted lavender-slate borders (`rgba(71, 62, 103, 0.6)`), warm parchment action buttons & card nameplates (`#ECE5D8` with `#3B4255` ink), curved portrait cutouts on web cards. |
| **Paimon.moe** | [paimon.moe](https://paimon.moe/) | Deep celestial indigo surfaces (`#202442` / `#25294A`), periwinkle-sky active nav pills, 4-point star & emblem navigation icons, generous `12px–14px` card/pill radii, crisp hierarchy for data-dense dashboards. |

---

## 3. Core Design Principles & Guardrails

### DO
- **Use warm ivory/parchment and soft pastel washes** in Light Mode instead of sterile `#FFFFFF` + `#F1F5F9` corporate gray.
- **Anchor dark surfaces in twilight slate/indigo-plum** (`#1D1B2B`–`#2A253D`) instead of harsh `#000000` or `#09090B`.
- **Maintain strict WCAG AA contrast (`>= 4.5:1`)** for body text and UI labels. Pastel belongs on **backgrounds, blooms, borders, and pill fills**—never as pale text on a light background.
- **Apply Genshin ornaments sparingly** (1–2 signature touches per view: e.g., a `─── ✦ ───` section divider, double-hairline card frame on hero/featured items, or `✦` active nav indicator).
- **Keep tooltips, dropdowns, and popovers opaque** (`96%–100%` opacity) with a crisp champagne-gold or lavender hairline border so text never collides with underlying elements.

### DO NOT
- **Do NOT use neon/cyberpunk colors** (electric cyan `#00FFFF`, acid lime, harsh `#3B82F6` Tailwind default blue) or loud `animate-pulse` on static badges and cards.
- **Do NOT use pure black (`#000000`)** for text or drop shadows; use deep charcoal-slate (`#2E3346`) for ink and tinted periwinkle/gold/plum shadows.
- **Do NOT use pale pastel text** (like `text-amber-300`, `text-emerald-400`, `text-purple-300`) on light surfaces—darken text tokens (`-700`/`-800` equivalents) in Light Mode.
- **Do NOT over-decorate dense data tables or forms** with heavy RPG frames; reserve ornate borders for heroes, modals, featured cards, and empty states.

---

## 4. Color System (CSS Design Tokens)

Use semantic CSS custom properties so components adapt automatically between Light Mode (Daylight Pastel Parchment) and Dark Mode (Celestial Twilight).

```css
:root {
  /* === Light Mode: Daylight Parchment & Pastel Watercolor === */

  /* Base & Surfaces */
  --bg-canvas: #faf6ee;              /* Warm Genshin parchment-ivory base */
  --bg-canvas-alt: #f3effa;          /* Soft lavender-mist alternate section */
  --surface-card: rgba(255, 255, 255, 0.86); /* Crisp pearl frosted card */
  --surface-parchment: #f4ede0;      /* Tactile Genshin ivory panel / pill */
  --surface-popover: #fffdf9;        /* Opaque tooltip / dropdown surface */
  --surface-elevated: #ffffff;

  /* Watercolor Atmospheric Washes (used in radial gradients on body) */
  --wash-lavender: rgba(199, 184, 240, 0.34);
  --wash-sakura: rgba(244, 194, 215, 0.30);
  --wash-mint: rgba(168, 222, 192, 0.28);
  --wash-sky: rgba(186, 216, 245, 0.30);

  /* Ink / Typography (WCAG AA verified on #FAF6EE and #FFFFFF) */
  --text-primary: #2e3346;           /* Deep charcoal-slate */
  --text-secondary: #585d73;         /* Muted twilight-slate */
  --text-muted: #767b91;             /* Subtle metadata ink */
  --text-on-dark: #f7f4ec;           /* Crisp ivory on dark buttons/scrims */

  /* Brand & Ornamental Accents */
  --accent-gold: #b8944f;            /* Antique champagne gold (readable on light) */
  --accent-gold-soft: #d6c08a;       /* Hairline borders, star motifs, rings */
  --accent-primary: #5b5594;         /* Refined celestial periwinkle-violet (CTAs/links) */
  --accent-primary-soft: #ebe7f8;    /* Pastel periwinkle pill fill */
  --accent-sakura: #b5547a;          /* Readable rose-sakura text/icon */
  --accent-sakura-soft: #fae4ed;     /* Pastel sakura pill fill */
  --accent-mint: #2c7a62;            /* Readable sage-teal text/icon */
  --accent-mint-soft: #dff4ea;       /* Pastel mint pill fill */

  /* Dark Anchor CTA (Genshin-style slate pill button in Light Mode) */
  --cta-slate: #3e455b;
  --cta-slate-hover: #4d5670;

  /* Borders & Dividers */
  --border-subtle: rgba(184, 148, 79, 0.24);   /* Soft champagne hairline */
  --border-strong: rgba(184, 148, 79, 0.48);   /* Focused / ornate inner frame */
  --border-cool: rgba(123, 134, 176, 0.22);    /* Neutral periwinkle divider */

  /* Tinted Shadows & Glows */
  --shadow-card: 0 8px 28px -8px rgba(91, 85, 148, 0.12), 0 2px 8px -2px rgba(184, 148, 79, 0.08);
  --shadow-popover: 0 14px 36px -8px rgba(46, 51, 70, 0.18), 0 0 0 1px rgba(184, 148, 79, 0.28);
  --glow-gold: 0 0 22px rgba(214, 192, 138, 0.35);

  /* Semantic Status (Pastel Fill + High-Contrast Ink) */
  --status-info-bg: #e5effc;         --status-info-fg: #2f5b8f;
  --status-success-bg: #dff4ea;      --status-success-fg: #246b55;
  --status-warning-bg: #fbf0d9;      --status-warning-fg: #8c5c19;
  --status-danger-bg: #fce6ea;       --status-danger-fg: #a3364b;
}

[data-theme="dark"] {
  /* === Dark Mode: Celestial Twilight (Genshin / Project Amber / Enka) === */

  /* Base & Surfaces */
  --bg-canvas: #1c1a29;              /* Deep twilight indigo-plum */
  --bg-canvas-alt: #242136;          /* Slightly lifted twilight section */
  --surface-card: rgba(42, 37, 61, 0.78); /* Frosted Project Amber slate-plum */
  --surface-parchment: #ece5d8;      /* Authentic Genshin warm ivory contrast button/tag */
  --surface-popover: #262238;        /* Opaque twilight popover */
  --surface-elevated: #2e2944;

  /* Celestial Atmospheric Washes */
  --wash-lavender: rgba(139, 126, 200, 0.16);
  --wash-sakura: rgba(212, 140, 176, 0.10);
  --wash-mint: rgba(116, 184, 168, 0.12);
  --wash-sky: rgba(130, 174, 224, 0.14);

  /* Ink / Typography */
  --text-primary: #f7f4ec;           /* Crisp warm ivory */
  --text-secondary: #c5bfd6;         /* Soft lavender-gray */
  --text-muted: #938ca8;             /* Muted twilight label */
  --text-on-parchment: #3b4255;      /* Deep slate text on #ECE5D8 ivory buttons */

  /* Brand & Ornamental Accents */
  --accent-gold: #e6d4a7;            /* Luminous champagne gold */
  --accent-gold-soft: rgba(230, 212, 167, 0.45);
  --accent-primary: #a9a2e8;         /* Soft celestial periwinkle */
  --accent-primary-soft: rgba(169, 162, 232, 0.16);
  --accent-sakura: #f0b6cd;          /* Pastel sakura */
  --accent-sakura-soft: rgba(240, 182, 205, 0.15);
  --accent-mint: #97d8c4;            /* Pastel anemo-mint */
  --accent-mint-soft: rgba(151, 216, 196, 0.15);

  /* Primary Pill CTA in Dark Mode (Warm Parchment Contrast) */
  --cta-slate: #ece5d8;
  --cta-slate-hover: #f7f3e8;

  /* Borders & Dividers */
  --border-subtle: rgba(230, 212, 167, 0.18);
  --border-strong: rgba(230, 212, 167, 0.42);
  --border-cool: rgba(110, 100, 152, 0.35);

  /* Tinted Shadows & Celestial Glows */
  --shadow-card: 0 12px 32px -10px rgba(8, 7, 16, 0.55);
  --shadow-popover: 0 16px 40px -8px rgba(6, 5, 14, 0.72), 0 0 0 1px rgba(230, 212, 167, 0.28);
  --glow-gold: 0 0 28px rgba(255, 244, 202, 0.28);

  /* Semantic Status */
  --status-info-bg: rgba(130, 174, 224, 0.16);    --status-info-fg: #a9ccf2;
  --status-success-bg: rgba(151, 216, 196, 0.16); --status-success-fg: #97d8c4;
  --status-warning-bg: rgba(230, 212, 167, 0.16); --status-warning-fg: #f0d799;
  --status-danger-bg: rgba(235, 140, 160, 0.16);  --status-danger-fg: #f5aab8;
}
```

### Atmospheric Pastel Watercolor Backdrop (CSS)

Apply a fixed, non-scrolling 4-bloom radial wash to `body` so frosted cards reveal gentle pastel tones underneath without hurting readability:

```css
body {
  background-color: var(--bg-canvas);
  color: var(--text-primary);
  background-image:
    radial-gradient(ellipse 55% 45% at 12% 8%, var(--wash-lavender), transparent 70%),
    radial-gradient(ellipse 50% 42% at 88% 12%, var(--wash-sakura), transparent 68%),
    radial-gradient(ellipse 52% 48% at 82% 88%, var(--wash-mint), transparent 70%),
    radial-gradient(ellipse 48% 44% at 15% 85%, var(--wash-sky), transparent 70%);
  background-attachment: fixed;
}
```

---

## 5. Typography & Hierarchy

Pair an **editorial/fantasy serif** (for elegance and Genshin/WaifuGarden warmth) with a **warm humanist sans-serif** (for crisp dashboard/UI legibility).

| Role | Recommended Fonts | Size / Line-Height | Weight & Tracking |
| :--- | :--- | :--- | :--- |
| **Display / Hero** | `Cormorant Garamond`, `Cinzel`, or `Playfair Display` | `2.25rem – 3.5rem` / `1.15` | `500–600`, tracking `0.01em–0.03em` |
| **Section Heading (`h2`)** | Same display serif (or rounded humanist sans for dense apps) | `1.5rem – 2rem` / `1.25` | `600`, tracking `0.01em` |
| **Card Title (`h3`)** | `Plus Jakarta Sans` or `Nunito Sans` | `1.05rem – 1.2rem` / `1.35` | `600`, tracking `-0.01em` |
| **Body Copy** | `Plus Jakarta Sans`, `Nunito Sans`, or `Inter` | `0.9375rem – 1rem` / `1.6` | `400`, normal tracking |
| **Micro-Kicker Pill** | UI Sans (Uppercase) | `0.6875rem` (`11px`) / `1` | `600`, tracking `0.14em`, `text-transform: uppercase` |
| **Stats / Dates / Currencies** | UI Sans with `font-variant-numeric: tabular-nums` | `0.875rem – 1.25rem` | `600` |

> **Italic Accent Rule:** Use *italic display serif* sparingly for poetic subtitles or hero taglines (inspired by WaifuGarden). Keep all interactive controls, tables, and form labels strictly upright sans-serif.

---

## 6. Signature Genshin / HoYoverse UI Motifs (Web-Ready Recipes)

### A. Double-Hairline Champagne-Gold Card Frame
Use on hero panels, featured cards, achievement/milestone cards, and modals.

```css
.celestial-card {
  position: relative;
  background: var(--surface-card);
  backdrop-filter: blur(12px);
  border: 1px solid var(--border-subtle);
  border-radius: 16px;
  box-shadow: var(--shadow-card);
}

/* Delicate inset hairline frame (Genshin panel signature) */
.celestial-card--ornate::before {
  content: "";
  position: absolute;
  inset: 5px;
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  pointer-events: none;
}
```

### B. Four-Point Star (`✦`) Section Divider
Replaces plain `<hr />` between major sections.

```html
<div class="flex items-center gap-3 my-6" role="separator">
  <span class="h-px flex-1 bg-[var(--border-subtle)]" />
  <span class="text-xs text-[var(--accent-gold)] select-none" aria-hidden="true">✦</span>
  <span class="h-px flex-1 bg-[var(--border-subtle)]" />
</div>
```

### C. Hollow Diamond (`◇`) List Markers
Inspired by Enka.Network and HoYoverse item descriptions:

```css
.celestial-list li::marker {
  content: "◇  ";
  color: var(--accent-gold);
}
```

### D. Genshin Pill CTA Button (With Inset Ring & Leading Icon)
In Light Mode: deep twilight slate (`#3E455B`) with warm ivory text, or warm parchment (`#F4EDE0`) with slate text. In Dark Mode: warm parchment (`#ECE5D8`) with slate text (`#3B4255`).

```css
.genshin-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.55rem 1.25rem 0.55rem 0.65rem;
  border-radius: 9999px;
  background: var(--cta-slate);
  color: var(--text-on-dark);
  font-weight: 600;
  font-size: 0.875rem;
  border: 1px solid var(--border-strong);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16), var(--shadow-card);
  transition: transform 180ms ease, box-shadow 220ms ease, background-color 180ms ease;
}

.genshin-pill-btn:hover {
  transform: translateY(-1px);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.3), var(--glow-gold);
}

/* Circular gold-ringed leading badge (◉) */
.genshin-pill-btn__orb {
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 9999px;
  border: 1.5px solid var(--accent-gold-soft);
  display: grid;
  place-items: center;
  font-size: 0.7rem;
  color: var(--accent-gold);
}
```

### E. Luminous Active Tab (Enka.Network + Genshin Sidebar)
Instead of a heavy solid blue box, illuminate active tabs with a soft bottom-up champagne-gold glow and a `✦` indicator:

```css
.celestial-tab[aria-selected="true"] {
  color: var(--text-primary);
  box-shadow:
    inset 0 -2px 0 var(--accent-gold),
    inset 0 -28px 24px -24px rgba(214, 192, 138, 0.35);
}
```

### F. Circular Double-Ring Close Button (`×`)
Directly mirrors Genshin Impact and Project Amber modals:

```css
.genshin-close-btn {
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 9999px;
  background: var(--surface-parchment);
  color: #3b4255;
  border: 1.5px solid var(--border-strong);
  box-shadow: 0 0 0 3px rgba(214, 192, 138, 0.18);
  display: grid;
  place-items: center;
  transition: transform 180ms ease, box-shadow 180ms ease;
}

.genshin-close-btn:hover {
  transform: scale(1.05);
  box-shadow: 0 0 0 4px rgba(214, 192, 138, 0.35);
}
```

### G. Curved Bottom-Right Media Cutout (Item / Card Grid)
Inspired by Genshin Inventory & Project Amber character cards—gives media tiles a distinctive silhouette while transitioning cleanly into a warm parchment nameplate:

```css
.genshin-tile {
  overflow: hidden;
  border-radius: 14px;
  background: var(--surface-parchment);
  border: 1px solid var(--border-subtle);
}

.genshin-tile__media {
  border-bottom-right-radius: 26px; /* Signature curved seam */
  overflow: hidden;
}
```

---

## 7. Spacing, Radii, & Motion

- **Border Radii:** Generous and soft—`14px–20px` for cards and modals, `10px–12px` for inputs and inner tiles, `9999px` (full pill) for primary CTAs, tags, and micro-kicker badges.
- **Breathing Room:** Keep card padding generous (`20px–28px`) and grid gaps airy (`16px–24px`) so the pastel watercolor backdrop remains visible between surfaces.
- **Motion Language:** Calm, buoyant, and celestial—never snappy-harsh or bouncy-cartoonish.
  - Hover/focus transitions: `180ms–240ms cubic-bezier(0.22, 1, 0.36, 1)`
  - Aura/glow shifts (inputs, active tabs): `350ms–500ms ease`
  - Hover lift: subtle `translateY(-1px)` to `translateY(-2px)` paired with `--glow-gold`
  - Respect `@media (prefers-reduced-motion: reduce)` by disabling transforms and backdrop animations.

---

## 8. AI Agent Implementation Checklist

Before finishing any UI build or refactor using this style guide, verify:

1. **Theme Parity:** Both Light Mode (warm parchment + pastel watercolor washes) and Dark Mode (twilight indigo-plum + warm ivory contrast) are styled via CSS variables—zero hardcoded `#000`, `#fff`, or Tailwind default `blue-500` classes.
2. **Contrast & Legibility:** Every text label, badge, and placeholder passes WCAG AA (`>= 4.5:1`) in both modes. No pale `-300`/`-400` text on light pastel cards.
3. **Opaque Overlays:** Tooltips, hover cards, dropdowns, and modals use `--surface-popover` (solid/96%+ opacity) and render above clipping containers (`position: fixed` or portal where needed).
4. **Ornamental Balance:** At least 2 signature motifs are present (e.g., `✦` divider, champagne-gold hairline borders, pill buttons with inset rings, or curved media tiles), without cluttering data tables or form controls.
5. **Watercolor Atmosphere:** The pastel atmospheric washes are subtly visible behind frosted cards (`backdrop-filter: blur(12px)`) and never obscure content.

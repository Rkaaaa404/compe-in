---
name: tailwind-ui-design
description: "Tailwind CSS 4 styling and design system standards. Covers design token consistency, eliminating unnecessary utility classes, class ordering conventions, and mobile-first responsive layout design."
---

# Tailwind CSS 4 & UI Design System Guidelines

Styling conventions and design system practices for high-quality, maintainable user interfaces.

---

## 1. Design Tokens & Color Palette

Maintain semantic consistency across all screens:
- **Primary / Brand Identity**: Deep Navy (`#1e3a5f` / `slate-900` / `blue-950`) representing academic credibility, stability, and structure.
- **Accent & Interaction**: Teal / Cyan (`#14b8a6` / `teal-600` / `teal-700`) for active tabs, interactive call-to-actions, and highlights.
- **Status Semantics**:
  - `emerald-600` / `emerald-700` (Green): Open status, Fully Funded scholarships.
  - `amber-500` / `amber-600` (Yellow/Amber): Partially Funded, deadlines closing soon.
  - `slate-400` / `slate-500` (Gray): Concluded/closed deadlines, archived programs.
  - `rose-600` / `rose-700` (Red): Urgent deadlines or error states.

---

## 2. Utility Class Hygiene & Shorthand

Minimize cognitive overhead by cutting redundant class names:
- Use dimensional shorthands: `py-4` instead of `pt-4 pb-4`; `px-4` instead of `pl-4 pr-4`.
- Omit defaults: `flex` already implies `flex-row`; avoid specifying default direction unless switching breakpoints.
- Opacity modifier syntax: Use `border-black/50` or `bg-white/80` instead of separate opacity utility classes.
- Extract repeated composite structures into dedicated React components rather than relying on `@apply` in stylesheets.

---

## 3. Mobile-First Responsive Design

1. **Mobile Viewport Baseline**:
   - Design layouts to render cleanly on standard mobile screens ($360\text{px} - 414\text{px}$) first.
   - Use responsive prefixes (`sm:`, `md:`, `lg:`) to progressively expand into multi-column layouts on larger viewports.
2. **Accessible Touch Targets**:
   - Interactive buttons, filter pills, and navigation links must meet a minimum hit target of $44 \times 44\text{px}$ on touch devices.
   - Avoid cramped interactive elements that cause accidental clicks.

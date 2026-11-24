---
name: tailwind-ui-design
description: Semantic Tailwind CSS 4 styling and accessible mobile-first interface conventions.
---

# Tailwind interface design

Follow [engineering discipline](../../rules/engineering-discipline.md).

- src/app/globals.css is authoritative for semantic design tokens. Reuse existing components and status semantics; do not substitute interchangeable hard-coded palettes.
- Design mobile-first for 360–414px widths, then expand with responsive breakpoints. Avoid horizontal overflow and retain readable labels and error text.
- Provide 44px touch targets, explicit form labels, visible keyboard focus, and sufficient contrast. Do not communicate status by color alone.
- Use concise nonredundant utilities and dimensional shorthands; extract genuinely repeated structures rather than unrelated one-off abstractions.
- For design critique, polish, audits and new surfaces, use [impeccable](../impeccable/SKILL.md). This app is an Operate surface, so precision and restraint apply. Its generic palette, font and motion advice yields to `globals.css`, `docs/branding.md` and `docs/pastel-genshin-style-guide.md`. There is no PRODUCT.md or DESIGN.md, so treat those docs as the design context.

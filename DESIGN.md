---
version: "1.0"
arms: 1
name: "Sigil"
design_system: "@misty-step/manaburn"
description: "Editorial printmaker press for collectible developer character cards: Manaburn warm archival paper and deep slate planes, Instrument Serif + IBM Plex typography, vermilion wax-seal accents, full-bleed stylized character plates, and System/Light/Dark parity."
theme:
  default: "system"
  supports: ["system", "light", "dark"]
  liveSystemUpdates: true
  fouc: false
---

# Sigil — Design System & Product Specification

## Persona & First-Glance Goal

- **Audience:** Developers, builders, and tech-X natives who want a witty, eerily accurate collectible character card forged from their real public GitHub repositories and X presence — ready to download as a crisp PNG or share on X.
- **Mental model:** Enter a GitHub username and/or X handle, pick one of four genre universes (*Sci-Fi Space Opera*, *Dark High Fantasy*, *Silver-Age Graphic Novel*, *Cyberpunk Noir*), watch the press forge a custom card, then download or share it.
- **First-glance goal (3 seconds):** Immediately see a real full-bleed collectible character card next to the single-focus Forge Press bar, with zero marketing filler, zero jargon, and zero horizontal overflow on 390px phones or 1280px desktops.

## Visual Register (Built on `@misty-step/manaburn`)

- **Tokens:** Inherit `@misty-step/manaburn/manaburn.css` (`editorial-ink` register):
  - Light: `#ECE7DB` archival paper canvas, `#F3EFE5` surface, `#1B1A16` ink, `#5E5A4F` muted ink, `#D23F1E` / `#BB381B` vermilion accent, `#1B1A16` ink-pill CTA.
  - Dark: `#0E1115` deep slate canvas, `#13171C` surface, `#ECE8DE` warm off-white ink, `#9AA2AB` muted ink, `#E85B3A` vermilion accent, `#ECE8DE` ink-pill CTA.
- **Typography:** Self-hosted `Instrument Serif` (display, titles, flavor quotes — max one italic vermilion accent word per display heading), `IBM Plex Sans` (controls, prose), `IBM Plex Mono` (`font-variant-numeric: tabular-nums` for stats, serial numbers, repo metrics).
- **Sigil Mark:** Monochrome faceted wax-seal compass diamond (`currentColor`), crisp at 16px favicon, 32px header, and footer.
- **Spacing Grammar:** Strict semantic scale (`2px` fact, `4px` label, `8px` siblings, `16px` groups & default card padding, `24px` sections, `40px` regions).
- **Concentric Radii:** Outer collectible card `20px` with `12px` inner plate inset -> `8px` inner frame; `9999px` pill actions and universe selectors.

## Collectible Card Craft

- **Proportion:** `5 : 7` collectible card aspect ratio with full-bleed stylized character portrait artwork occupying the upper visual field cleanly (never muddy overlays across the character's face).
- **Anatomy:** Quiet header strip (universe, tabular serial, handles), dramatic full-bleed portrait, editorial serif nameplate & class, 3 tabular flavor stats with hairline bars, Signature Relic tied to a real repo, Fatal Flaw, italic Flavor Quote, and quiet provenance line.
- **Tactile Motion:** Pointer-driven 3D micro-tilt (`<= 5.5deg`) with subtle specular sheen on fine pointers; disabled automatically under `prefers-reduced-motion: reduce` and touch devices; zero layout shift across state changes.
- **Anti-Slop Guardrails:** Zero eyebrow kickers, zero `<select>` or emoji theme pickers (uses Manaburn System/Light/Dark icon cycle button), zero decorative arrows (`→`, `↗`) on buttons/links, zero left-stripe cards, `>= 44px` mobile tap targets, custom Manaburn 404 (`This sigil burned off.`), and full keyboard navigation.

# Sigil (`sigil.mistystep.io`)

Sigil is a Cloudflare Workers web press that turns any public GitHub username and/or X handle into a dramatic collectible character card across four genre universes (*Sci-Fi Space Opera*, *Dark High Fantasy*, *Silver-Age Graphic Novel*, *Cyberpunk Noir*).

## Architecture

- **Frontend:** React + TypeScript + `@misty-step/manaburn` (self-hosted Instrument Serif, IBM Plex Sans, IBM Plex Mono, OS System/Light/Dark theme, interactive halftone field, tactile 3D card tilt, and HTML5 Canvas 1050×1470 PNG export).
- **Worker Backend (`src/worker/`):**
  - Live public GitHub dossier lookup (`api.github.com` profile, top repositories, languages, recent public commits).
  - Honest public X lookup + optional pasted-posts booster (`xLookup.ts`).
  - Live character synthesis via **`google/gemini-helium`** on OpenRouter (`synthesize.ts`).
  - Live per-user full-bleed portrait generation prioritizing **`google/gemini-nano-banana-3`** on OpenRouter with sanctioned Cloudflare Workers AI (`@cf/black-forest-labs/flux-2-klein-9b`) fallback (`portrait.ts`).
  - Cloudflare R2 (`PORTRAITS`) + KV (`CACHE`) deterministic caching and hashed per-IP hourly/daily rate limiting (`rateLimit.ts`).
  - Dynamic Open Graph / Twitter Card HTML meta injection on `/c/:slug` with raster `/api/og/:slug.png`.
  - Standalone plain-English `/privacy` and `/terms`, `/api/health`, and optional cookieless PostHog + Sentry hooks.

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
npm run deploy
```

## License

[MIT](LICENSE)

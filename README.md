# Sigil (`sigil.mistystep.io`)

Sigil is a Cloudflare Workers web press that turns any public GitHub username and/or X handle into a dramatic collectible character card across four genre universes (*Sci-Fi Space Opera*, *Dark High Fantasy*, *Silver-Age Graphic Novel*, *Cyberpunk Noir*).

## Architecture

- **Frontend:** React + TypeScript + `@misty-step/manaburn` (self-hosted Instrument Serif, IBM Plex Sans, IBM Plex Mono, OS System/Light/Dark theme, interactive halftone field, tactile 3D card tilt, and HTML5 Canvas 1050×1470 PNG export).
- **Worker Backend (`src/worker/`):**
  - Live public GitHub dossier lookup (`api.github.com` profile, top repositories, languages, recent public commits).
  - Honest public X lookup + optional pasted-posts booster (`xLookup.ts`).
  - Live character synthesis via **`google/gemini-helium`** on OpenRouter (`synthesize.ts`).
  - Live per-user full-bleed portrait generation prioritizing **`google/gemini-nano-banana-3`** on OpenRouter with sanctioned Cloudflare Workers AI (`@cf/black-forest-labs/flux-2-klein-9b`) fallback (`portrait.ts`).
  - Cloudflare R2 (`PORTRAITS`) and KV (`CACHE`) store portraits and cards by the same canonical slug. One SQLite Durable Object (`QUOTA`) per environment takes a five-minute lock on each fresh slug before starting paid work. Concurrent duplicates receive HTTP 409 with a retry interval. Failed requests normally refund the reservation. After a crash or a late AI result, the slug becomes available when the lock expires and the attempt still counts toward quota. The limits are 10 per IP per UTC hour, 30 per IP per UTC day and 300 per UTC day overall.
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

Use Node 24 for the test suite. Run `npm run dev:worker` and `npm run dev` in separate terminals after building. Local storage stays on disk and development has no remote Workers AI binding.

### Worker environments

- The default and `--env dev` target `sigil-forge-dev`. Only `npm run deploy` (`--env production`) targets the existing `sigil` Worker and its production storage. Production preview URLs are disabled.
- `npm run preview:deploy` targets a separate `sigil-forge-preview` Worker. Use separate preview secrets. Wrangler provisions KV and R2 per nonproduction Worker from the binding-only entries. Never copy production identifiers into these entries.
- The first deployment applies the SQLite class migration. The old KV counters are not imported, so deploy near the UTC day boundary to minimize the one-time quota reset.

## License

[MIT](LICENSE)

## Overmind

[Numbered promises](intent/sigil-character-portrait-v1.md) use stable
`filename/number` IDs. The [design contract](intent/design/contract.md) is
swappable. [Pack selection and Sigil orders](automations/) live alongside
[scheduled visitor walks](automations/simulacra/). Check committed IDs with
`hands inspect . /path/to/supercortex`. An assigned walk still needs an observed result.

For the deployed revision, repeat the [gallery release check](automations/card-roundtrip.toml)
with the pinned Supercortex `scripts/live-feel-probe.mjs` and Chrome. Use
`npm run build` then `npm run dev:worker` for local checks of the built site,
asset headers and seeded cards on port 8787.

With that local Worker running and Google Chrome installed, run
`npm run test:chrome -- /tmp/sigil-shots` to exercise the cached forge,
gallery, keyboard focus, scroll, history, clipboard and PNG export at both
sizes in both themes. Omit the output directory to skip saving screenshots.

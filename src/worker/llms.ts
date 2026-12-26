import { SHOWCASE_CARDS } from '../shared/showcase'
import { UNIVERSES, X_CONTEXT_LIMIT } from '../shared/types'
import { DAILY_IP_LIMIT, GLOBAL_DAILY_LIMIT, HOURLY_IP_LIMIT } from './rateLimit'

export function buildLlmsTxt(origin = 'https://sigil.mistystep.io', version = '1.0.0'): string {
  const base = origin.replace(/\/+$/, '') || 'https://sigil.mistystep.io'
  const universeLines = UNIVERSES.map(
    (u) => `- \`${u.id}\` — ${u.label} (${u.tagline})`,
  ).join('\n')
  const showcaseLines = SHOWCASE_CARDS.map(
    (c) => `- \`${c.slug}\` — ${c.characterName} (${c.universe})`,
  ).join('\n')

  return `# Sigil

> Headless-by-default JSON & media API for forging collectible developer character cards from public GitHub profiles and X handles.

Version: ${version}
Base URL: ${base}
OpenAPI 3.1 Spec: ${base}/openapi.json
Health & Capabilities: ${base}/api/health

## Authentication & Quotas

- All endpoints are public (\`security: []\`) — no cookies, API keys, or login required.
- Showcase lookups and cached card hits return immediately without consuming quota.
- Fresh AI forges reserve quota atomically: ${HOURLY_IP_LIMIT}/hour per IP, ${DAILY_IP_LIMIT}/day per IP, and ${GLOBAL_DAILY_LIMIT}/day globally.
- Request bodies on \`POST /api/forge\` must fit within 16 KiB; optional \`xContext\` is normalized and truncated to ${X_CONTEXT_LIMIT} characters.

## Supported Universes

Discover dynamically via \`GET /api/universes\`, or use one of these exact IDs:

${universeLines}

## End-to-End HTTP Workflow

1. Check service health and capabilities:
   \`\`\`bash
   curl -sS ${base}/api/health
   \`\`\`
   Verify \`ok: true\`, inspect \`links.openapi\` and \`links.llms\`, and check \`capabilities\` (\`kvBound\`, \`r2Bound\`, \`quotaBound\`, \`openRouterConfigured\`).

2. List supported genre universes:
   \`\`\`bash
   curl -sS ${base}/api/universes
   \`\`\`

3. Inspect the pre-seeded showcase and recently forged gallery cards:
   \`\`\`bash
   curl -sS ${base}/api/gallery
   \`\`\`
   Returns \`{ "cards": [...], "recent": [...] }\`. Pre-seeded showcase slugs:
${showcaseLines}

4. Fetch a specific card by slug:
   \`\`\`bash
   curl -sS ${base}/api/card/torvalds-dark-high-fantasy
   \`\`\`
   Returns \`{ "card": { ... } }\` (or HTTP 404 \`{ "error": "Character card not found." }\`).

5. Forge (or retrieve cached) character card:
   \`\`\`bash
   curl -sS -X POST ${base}/api/forge \\
     -H 'Content-Type: application/json' \\
     -d '{"github":"torvalds","universe":"dark-high-fantasy"}'
   \`\`\`
   - Provide \`github\` (username, \`@handle\`, or \`https://github.com/<user>\`), \`x\` (handle, \`@handle\`, or \`https://x.com/<handle>\`), or both, plus a valid \`universe\`.
   - When X blocks unauthenticated scrapes, pass optional \`xContext\` (up to ${X_CONTEXT_LIMIT} characters of bio or 1–3 recent posts) to sharpen the card's voice.
   - Returns HTTP 200 \`{ "card": CharacterCard, "rateLimit"?: { "remainingHourly": number, "limitHourly": number } }\`.
   - Fresh forges include \`X-RateLimit-Limit\` and \`X-RateLimit-Remaining\` headers.
   - Error responses return JSON \`{ "error": string }\`:
     - \`400\`: Invalid JSON, missing both handles, invalid handle format, or invalid universe.
     - \`404\`: Public GitHub profile not found.
     - \`409\`: Same card slug is already being forged concurrently; wait \`Retry-After\` seconds and retry.
     - \`413\`: Payload exceeds 16 KiB.
     - \`429\`: Hourly, daily, or global forge quota exceeded; honor \`Retry-After\`.
     - \`502\` / \`503\` / \`504\`: Upstream lookup/AI error, unbound storage, or 5-minute forge lock timeout.

6. Fetch portrait and 1200x630 Open Graph PNG assets from the returned card:
   - Raw character portrait: \`GET ${base}\${card.portraitUrl}\` (or \`GET ${base}/api/portrait/\${card.slug}\`)
   - 1200x630 share card PNG: \`GET ${base}/api/og/\${card.slug}.png\`
   - Shareable web page (with injected OG/Twitter meta tags): \`GET ${base}\${card.shareUrl}\`
`
}

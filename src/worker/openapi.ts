import { UNIVERSES, X_CONTEXT_LIMIT } from '../shared/types'
import { DAILY_IP_LIMIT, GLOBAL_DAILY_LIMIT, HOURLY_IP_LIMIT } from './rateLimit'

const UNIVERSE_IDS = UNIVERSES.map((u) => u.id)

export function buildOpenApiSpec(origin = 'https://sigil.mistystep.io', version = '1.0.0') {
  const normalizedOrigin = origin.replace(/\/+$/, '') || 'https://sigil.mistystep.io'
  const servers: Array<{ url: string; description: string }> = [
    {
      url: 'https://sigil.mistystep.io',
      description: 'Production Sigil Cloudflare Worker',
    },
  ]
  if (normalizedOrigin !== 'https://sigil.mistystep.io') {
    servers.unshift({
      url: normalizedOrigin,
      description: 'Current server origin',
    })
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'Sigil API',
      version,
      summary: 'Headless JSON & media API for forging collectible developer character cards.',
      description:
        'Sigil reads public GitHub profiles and X signals, synthesizes dramatic collectible character lore, and renders original 3:4 portraits and 1200x630 Open Graph cards. All endpoints are public (no account or API key required); fresh AI forges are protected by atomic per-IP and global daily quotas.',
      contact: {
        name: 'Misty Step',
        url: 'https://sigil.mistystep.io',
      },
      license: {
        name: 'MIT',
        url: 'https://github.com/misty-step/sigil/blob/master/LICENSE',
      },
    },
    servers,
    tags: [
      {
        name: 'Discovery',
        description: 'Service health, capabilities, runtime config, supported universes, and machine-readable specs.',
      },
      {
        name: 'Cards',
        description: 'Inspect showcase/recent gallery cards, fetch cards by slug, and forge new character cards.',
      },
      {
        name: 'Media',
        description: 'Fetch raw character portrait images and rendered 1200x630 Open Graph share PNGs.',
      },
    ],
    paths: {
      '/api/health': {
        get: {
          operationId: 'getHealth',
          tags: ['Discovery'],
          summary: 'Check service health and discovery links',
          description:
            'Returns operational status (`ok: true`), deployed version/release SHA, links to `/openapi.json` and `/llms.txt`, and live backend capability flags.',
          security: [],
          responses: {
            '200': {
              description: 'Service is healthy.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
                'X-Content-Type-Options': { $ref: '#/components/headers/XContentTypeOptions' },
                'Referrer-Policy': { $ref: '#/components/headers/ReferrerPolicy' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/HealthResponse' },
                },
              },
            },
            '405': { $ref: '#/components/responses/MethodNotAllowed' },
          },
        },
      },
      '/api/config': {
        get: {
          operationId: 'getPublicConfig',
          tags: ['Discovery'],
          summary: 'Fetch public client telemetry configuration',
          description: 'Returns public version and optional cookieless PostHog/Sentry client endpoints.',
          security: [],
          responses: {
            '200': {
              description: 'Public client configuration.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlPublic' },
                'X-Content-Type-Options': { $ref: '#/components/headers/XContentTypeOptions' },
                'Referrer-Policy': { $ref: '#/components/headers/ReferrerPolicy' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/PublicConfig' },
                },
              },
            },
            '405': { $ref: '#/components/responses/MethodNotAllowed' },
          },
        },
      },
      '/api/universes': {
        get: {
          operationId: 'listUniverses',
          tags: ['Discovery'],
          summary: 'List supported genre universes',
          description: 'Returns the four genre universes accepted by `POST /api/forge`.',
          security: [],
          responses: {
            '200': {
              description: 'Supported genre universes.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlPublic' },
                'X-Content-Type-Options': { $ref: '#/components/headers/XContentTypeOptions' },
                'Referrer-Policy': { $ref: '#/components/headers/ReferrerPolicy' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/UniversesResponse' },
                },
              },
            },
            '405': { $ref: '#/components/responses/MethodNotAllowed' },
          },
        },
      },
      '/api/gallery': {
        get: {
          operationId: 'getGallery',
          tags: ['Cards'],
          summary: 'List showcase and recently forged character cards',
          description:
            'Returns the six bundled showcase cards (`cards`) plus up to six recently forged cached cards (`recent`).',
          security: [],
          responses: {
            '200': {
              description: 'Gallery cards retrieved.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlPublic' },
                'X-Content-Type-Options': { $ref: '#/components/headers/XContentTypeOptions' },
                'Referrer-Policy': { $ref: '#/components/headers/ReferrerPolicy' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/GalleryResponse' },
                },
              },
            },
            '405': { $ref: '#/components/responses/MethodNotAllowed' },
          },
        },
      },
      '/api/card/{slug}': {
        get: {
          operationId: 'getCardBySlug',
          tags: ['Cards'],
          summary: 'Fetch a single character card by slug',
          description:
            'Looks up a showcase card or 30-day KV-cached forged character card by its canonical slug.',
          security: [],
          parameters: [
            {
              name: 'slug',
              in: 'path',
              required: true,
              description: 'Canonical card slug (2–96 lowercase alphanumeric, hyphen, or underscore characters).',
              schema: {
                type: 'string',
                pattern: '^[a-zA-Z0-9_-]{2,96}$',
              },
              example: 'torvalds-dark-high-fantasy',
            },
          ],
          responses: {
            '200': {
              description: 'Character card found.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlPublic' },
                'X-Content-Type-Options': { $ref: '#/components/headers/XContentTypeOptions' },
                'Referrer-Policy': { $ref: '#/components/headers/ReferrerPolicy' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/CardResponse' },
                },
              },
            },
            '400': {
              description: 'Malformed URL encoding in card slug.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '404': {
              description: 'Character card not found or expired from cache.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/forge': {
        post: {
          operationId: 'forgeCard',
          tags: ['Cards'],
          summary: 'Forge or retrieve a collectible character card',
          description:
            `Forges a collectible character card from a public GitHub username, X handle, or both in one of the four genre universes. Showcase cards and KV-cached cards return immediately without consuming quota. Fresh AI forges reserve quota atomically (${HOURLY_IP_LIMIT}/hr and ${DAILY_IP_LIMIT}/day per IP, ${GLOBAL_DAILY_LIMIT}/day global) and include \`rateLimit\` and \`X-RateLimit-*\` headers. Request bodies are capped at 16 KiB and optional \`xContext\` is normalized and capped at ${X_CONTEXT_LIMIT} characters.`,
          security: [],
          requestBody: {
            required: true,
            description: 'At least one of `github` or `x` must be non-empty alongside a valid `universe`.',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ForgeRequest' },
                examples: {
                  showcaseHit: {
                    summary: 'Instant showcase card lookup (no AI cost)',
                    value: {
                      github: 'torvalds',
                      universe: 'dark-high-fantasy',
                    },
                  },
                  dualHandleWithBooster: {
                    summary: 'GitHub + X handle with optional pasted X context',
                    value: {
                      github: 'gaearon',
                      x: '@dan_abramov2',
                      universe: 'silver-age-graphic-novel',
                      xContext: 'Thinking in React, mental models, and playful diagrams.',
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Character card forged or retrieved from cache/showcase.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
                'X-Content-Type-Options': { $ref: '#/components/headers/XContentTypeOptions' },
                'Referrer-Policy': { $ref: '#/components/headers/ReferrerPolicy' },
                'X-RateLimit-Limit': {
                  description: 'Hourly per-IP fresh forge quota limit (present on fresh AI forges).',
                  schema: { type: 'integer' },
                },
                'X-RateLimit-Remaining': {
                  description: 'Remaining hourly per-IP fresh forges (present on fresh AI forges).',
                  schema: { type: 'integer' },
                },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ForgeResponse' },
                },
              },
            },
            '400': {
              description: 'Missing/invalid JSON body, invalid handle syntax, missing both handles, or invalid universe.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '404': {
              description: 'Public GitHub profile was not found.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '409': {
              description: 'Another request is currently forging this exact card slug. Retry after the indicated delay.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
                'Retry-After': { $ref: '#/components/headers/RetryAfter' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '413': {
              description: 'Request payload exceeds the 16 KiB limit.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '429': {
              description: 'Per-IP hourly/daily or studio global daily forge limit reached.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
                'Retry-After': { $ref: '#/components/headers/RetryAfter' },
                'X-RateLimit-Limit': {
                  description: 'Hourly per-IP fresh forge quota limit.',
                  schema: { type: 'integer' },
                },
                'X-RateLimit-Remaining': {
                  description: 'Remaining hourly per-IP fresh forges (`0`).',
                  schema: { type: 'integer' },
                },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '502': {
              description: 'Upstream GitHub, synthesis model, or image generation provider failed.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '503': {
              description: 'Card cache, portrait bucket, quota ledger, or upstream GitHub fallback is temporarily unavailable.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '504': {
              description: 'Fresh forge exceeded its 5-minute lock window before completing.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/portrait/{slug}': {
        get: {
          operationId: 'getPortraitImage',
          tags: ['Media'],
          summary: 'Fetch full-bleed character portrait image bytes',
          description:
            'Returns the raw portrait image (`image/jpeg`, `image/png`, or `image/webp`) for a showcase or forged card. Accepts a bare slug or a slug with a `.jpg`, `.jpeg`, `.png`, or `.webp` extension.',
          security: [],
          parameters: [
            {
              name: 'slug',
              in: 'path',
              required: true,
              description: 'Card slug with optional image extension (`.jpg`, `.jpeg`, `.png`, `.webp`).',
              schema: {
                type: 'string',
                pattern: '^[a-zA-Z0-9_-]{2,96}(\\.(png|jpg|jpeg|webp))?$',
              },
              example: 'torvalds-dark-high-fantasy',
            },
            {
              name: 'If-None-Match',
              in: 'header',
              description: 'Revalidate a stored R2 portrait against a previous ETag.',
              schema: { type: 'string' },
            },
          ],
          responses: {
            '304': {
              description: 'The stored portrait still matches the supplied validator.',
              headers: {
                ETag: { schema: { type: 'string' } },
                'Cache-Control': { $ref: '#/components/headers/CacheControlPublic' },
              },
            },
            '200': {
              description: 'Portrait image bytes.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlPublic' },
                'X-Content-Type-Options': { $ref: '#/components/headers/XContentTypeOptions' },
                ETag: {
                  description: 'Entity tag when served from R2 portrait storage.',
                  schema: { type: 'string' },
                },
              },
              content: {
                'image/jpeg': {
                  schema: { type: 'string', contentMediaType: 'image/jpeg' },
                },
                'image/png': {
                  schema: { type: 'string', contentMediaType: 'image/png' },
                },
                'image/webp': {
                  schema: { type: 'string', contentMediaType: 'image/webp' },
                },
              },
            },
            '400': {
              description: 'Invalid portrait slug syntax.',
              content: {
                'text/plain': {
                  schema: { type: 'string', example: 'Invalid portrait slug' },
                },
              },
            },
            '404': {
              description: 'Portrait image not found.',
              content: {
                'text/plain': {
                  schema: { type: 'string', example: 'Portrait not found' },
                },
              },
            },
          },
        },
      },
      '/api/og/{slug}': {
        get: {
          operationId: 'getOgCardImage',
          tags: ['Media'],
          summary: 'Fetch rendered 1200x630 Open Graph collectible card image',
          description:
            'Returns a 1200x630 PNG social preview card for a showcase or forged character card (cached in R2 when bound; falls back to raw portrait bytes if the OG renderer fails). Accepts a bare slug or a slug with `.png`, `.jpg`, `.jpeg`, or `.webp` extension.',
          security: [],
          parameters: [
            {
              name: 'slug',
              in: 'path',
              required: true,
              description: 'Card slug with optional image extension (typically `.png`).',
              schema: {
                type: 'string',
                pattern: '^[a-zA-Z0-9_-]{2,96}(\\.(png|jpg|jpeg|webp))?$',
              },
              example: 'torvalds-dark-high-fantasy.png',
            },
          ],
          responses: {
            '200': {
              description: '1200x630 Open Graph PNG (or fallback portrait image).',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlPublic' },
                'X-Content-Type-Options': { $ref: '#/components/headers/XContentTypeOptions' },
                'Referrer-Policy': { $ref: '#/components/headers/ReferrerPolicy' },
                ETag: {
                  description: 'Entity tag when served from R2 cache.',
                  schema: { type: 'string' },
                },
              },
              content: {
                'image/png': {
                  schema: { type: 'string', contentMediaType: 'image/png' },
                },
                'image/jpeg': {
                  schema: { type: 'string', contentMediaType: 'image/jpeg' },
                },
                'image/webp': {
                  schema: { type: 'string', contentMediaType: 'image/webp' },
                },
              },
            },
            '400': {
              description: 'Invalid OG slug syntax.',
              content: {
                'text/plain': {
                  schema: { type: 'string', example: 'Invalid OG slug' },
                },
              },
            },
            '404': {
              description: 'Card or portrait image not found.',
              content: {
                'text/plain': {
                  schema: { type: 'string', example: 'OG image not found' },
                },
              },
            },
          },
        },
      },
      '/openapi.json': {
        get: {
          operationId: 'getOpenApiSpec',
          tags: ['Discovery'],
          summary: 'Fetch this OpenAPI 3.1.0 specification',
          description: 'Returns the machine-readable OpenAPI 3.1.0 JSON document describing all Sigil endpoints.',
          security: [],
          responses: {
            '200': {
              description: 'OpenAPI 3.1.0 document.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlPublic' },
                'X-Content-Type-Options': { $ref: '#/components/headers/XContentTypeOptions' },
                'Referrer-Policy': { $ref: '#/components/headers/ReferrerPolicy' },
              },
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['openapi', 'info', 'paths'],
                    properties: {
                      openapi: { type: 'string', const: '3.1.0' },
                      info: { type: 'object' },
                      paths: { type: 'object' },
                    },
                  },
                },
              },
            },
            '405': { $ref: '#/components/responses/MethodNotAllowed' },
          },
        },
      },
      '/llms.txt': {
        get: {
          operationId: 'getLlmsGuide',
          tags: ['Discovery'],
          summary: 'Fetch the plain-text agent integration guide',
          description:
            'Returns a concise `text/plain; charset=utf-8` workflow guide so autonomous agents can discover, query, and forge Sigil character cards over HTTP without scraping HTML.',
          security: [],
          responses: {
            '200': {
              description: 'Plain-text agent guide.',
              headers: {
                'Cache-Control': { $ref: '#/components/headers/CacheControlPublic' },
                'X-Content-Type-Options': { $ref: '#/components/headers/XContentTypeOptions' },
                'Referrer-Policy': { $ref: '#/components/headers/ReferrerPolicy' },
              },
              content: {
                'text/plain': {
                  schema: { type: 'string' },
                },
              },
            },
            '405': { $ref: '#/components/responses/MethodNotAllowed' },
          },
        },
      },
    },
    components: {
      responses: {
        MethodNotAllowed: {
          description: 'HTTP method not allowed for this endpoint.',
          headers: {
            Allow: {
              description: 'Comma-separated list of allowed HTTP methods.',
              schema: { type: 'string', example: 'GET, HEAD' },
            },
            'Cache-Control': { $ref: '#/components/headers/CacheControlNoStore' },
          },
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ErrorResponse' },
            },
          },
        },
      },
      headers: {
        CacheControlNoStore: {
          description: 'Caching directive preventing intermediary caching.',
          schema: { type: 'string', example: 'no-store' },
        },
        CacheControlPublic: {
          description: 'Public HTTP cache-control directive.',
          schema: { type: 'string', example: 'public, max-age=300' },
        },
        XContentTypeOptions: {
          description: 'Disables MIME type sniffing.',
          schema: { type: 'string', const: 'nosniff' },
        },
        ReferrerPolicy: {
          description: 'Referrer policy header.',
          schema: { type: 'string', const: 'strict-origin-when-cross-origin' },
        },
        RetryAfter: {
          description: 'Number of seconds to wait before retrying.',
          schema: { type: 'integer', minimum: 1 },
        },
      },
      schemas: {
        UniverseId: {
          type: 'string',
          enum: UNIVERSE_IDS,
          description: 'One of Sigil’s four collectible character genre universes.',
        },
        UniverseSummary: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'label', 'shortLabel', 'tagline', 'plateAccent'],
          properties: {
            id: { $ref: '#/components/schemas/UniverseId' },
            label: { type: 'string', example: 'Dark High Fantasy' },
            shortLabel: { type: 'string', example: 'High Fantasy' },
            tagline: { type: 'string', example: 'Candlelit grimoires, weathered iron, ancient oaths' },
            plateAccent: { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$', example: '#F07154' },
          },
        },
        UniversesResponse: {
          type: 'object',
          additionalProperties: false,
          required: ['universes'],
          properties: {
            universes: {
              type: 'array',
              minItems: 4,
              maxItems: 4,
              items: { $ref: '#/components/schemas/UniverseSummary' },
            },
          },
        },
        HealthLinks: {
          type: 'object',
          additionalProperties: false,
          required: ['openapi', 'llms'],
          properties: {
            openapi: { type: 'string', const: '/openapi.json' },
            llms: { type: 'string', const: '/llms.txt' },
          },
        },
        HealthCapabilities: {
          type: 'object',
          additionalProperties: false,
          required: [
            'github',
            'synthesisModel',
            'portraitPrimary',
            'portraitBinding',
            'openRouterConfigured',
            'openRouterImageKeyConfigured',
            'r2Bound',
            'quotaBound',
            'kvBound',
          ],
          properties: {
            github: { type: 'boolean', const: true },
            synthesisModel: { type: 'string', example: 'google/gemini-helium' },
            portraitPrimary: { type: 'string', example: 'google/gemini-nano-banana-3' },
            portraitBinding: {
              type: ['string', 'null'],
              example: '@cf/black-forest-labs/flux-2-klein-9b',
            },
            openRouterConfigured: { type: 'boolean' },
            openRouterImageKeyConfigured: { type: 'boolean' },
            r2Bound: { type: 'boolean' },
            quotaBound: { type: 'boolean' },
            kvBound: { type: 'boolean' },
          },
        },
        HealthResponse: {
          type: 'object',
          additionalProperties: false,
          required: ['ok', 'status', 'app', 'version', 'release', 'timestamp', 'links', 'capabilities'],
          properties: {
            ok: { type: 'boolean', const: true },
            status: { type: 'string', const: 'ok' },
            app: { type: 'string', const: 'sigil' },
            version: { type: 'string', example: '1.0.0' },
            release: { type: 'string', example: 'b4d5609' },
            timestamp: { type: 'string', format: 'date-time' },
            links: { $ref: '#/components/schemas/HealthLinks' },
            capabilities: { $ref: '#/components/schemas/HealthCapabilities' },
          },
        },
        PublicConfig: {
          type: 'object',
          additionalProperties: false,
          required: ['version', 'posthogKey', 'posthogHost', 'sentryDsn'],
          properties: {
            version: { type: 'string', example: '1.0.0' },
            posthogKey: { type: ['string', 'null'] },
            posthogHost: { type: 'string', format: 'uri', example: 'https://us.i.posthog.com' },
            sentryDsn: { type: ['string', 'null'] },
          },
        },
        CardStat: {
          type: 'object',
          additionalProperties: false,
          required: ['label', 'value'],
          properties: {
            label: { type: 'string', minLength: 1, example: 'Pure C Mastery' },
            value: { type: 'integer', minimum: 1, maximum: 99, example: 99 },
          },
        },
        SignatureRelic: {
          type: 'object',
          additionalProperties: false,
          required: ['name', 'lore'],
          properties: {
            name: { type: 'string', minLength: 1, example: 'The 1590A Fuzz Box' },
            lore: { type: 'string', minLength: 1 },
            repoRef: { type: 'string', example: 'AudioNoise' },
          },
        },
        RepoHighlight: {
          type: 'object',
          additionalProperties: false,
          required: ['name', 'description', 'language', 'stars'],
          properties: {
            name: { type: 'string', example: 'AudioNoise' },
            description: { type: 'string' },
            language: { type: 'string', example: 'C' },
            stars: { type: 'integer', minimum: 0, example: 4550 },
          },
        },
        XLookupStatus: {
          type: 'string',
          enum: ['none', 'fetched', 'boosted', 'fetched_and_boosted', 'blocked'],
        },
        CardProvenance: {
          type: 'object',
          additionalProperties: false,
          required: ['xStatus', 'languages', 'topRepos', 'synthesisModel', 'imageModel', 'cached'],
          properties: {
            github: { type: 'string', example: 'torvalds' },
            x: { type: 'string', example: 'dan_abramov2' },
            xStatus: { $ref: '#/components/schemas/XLookupStatus' },
            xNote: { type: 'string' },
            followers: { type: 'integer', minimum: 0 },
            publicRepos: { type: 'integer', minimum: 0 },
            languages: {
              type: 'array',
              items: { type: 'string' },
            },
            topRepos: {
              type: 'array',
              items: { $ref: '#/components/schemas/RepoHighlight' },
            },
            recentCommitCount: { type: 'integer', minimum: 0 },
            recentCommits: {
              type: 'array',
              items: { type: 'string' },
            },
            synthesisModel: { type: 'string', example: 'google/gemini-helium' },
            imageModel: { type: 'string', example: 'google/gemini-nano-banana-3' },
            cached: { type: 'boolean' },
            isShowcase: { type: 'boolean' },
          },
        },
        CharacterCard: {
          type: 'object',
          additionalProperties: false,
          required: [
            'slug',
            'serial',
            'universe',
            'characterName',
            'epithet',
            'characterClass',
            'signatureRelic',
            'stats',
            'fatalFlaw',
            'flavorQuote',
            'visualPrompt',
            'portraitUrl',
            'shareUrl',
            'createdAt',
            'provenance',
          ],
          properties: {
            slug: {
              type: 'string',
              pattern: '^[a-z0-9_-]{2,96}$',
              example: 'torvalds-dark-high-fantasy',
            },
            serial: {
              type: 'string',
              pattern: '^[0-9]{3}$',
              example: '001',
            },
            universe: { $ref: '#/components/schemas/UniverseId' },
            characterName: { type: 'string', minLength: 1, example: 'Linus Torvalds' },
            epithet: { type: 'string', minLength: 1, example: 'Sovereign of the Obsidian Kernel' },
            characterClass: { type: 'string', minLength: 1, example: 'Level 99 Bare-Metal Archon' },
            signatureRelic: { $ref: '#/components/schemas/SignatureRelic' },
            stats: {
              type: 'array',
              minItems: 3,
              maxItems: 3,
              items: { $ref: '#/components/schemas/CardStat' },
            },
            fatalFlaw: { type: 'string', minLength: 1 },
            flavorQuote: { type: 'string', minLength: 1 },
            visualPrompt: { type: 'string', minLength: 1 },
            portraitUrl: {
              type: 'string',
              pattern: '^/(showcase/|api/portrait/).+$',
              example: '/showcase/torvalds-dark-high-fantasy.jpg',
            },
            shareUrl: {
              type: 'string',
              pattern: '^/c/.+$',
              example: '/c/torvalds-dark-high-fantasy',
            },
            createdAt: { type: 'string', format: 'date-time' },
            provenance: { $ref: '#/components/schemas/CardProvenance' },
          },
        },
        GalleryResponse: {
          type: 'object',
          additionalProperties: false,
          required: ['cards', 'recent'],
          properties: {
            cards: {
              type: 'array',
              items: { $ref: '#/components/schemas/CharacterCard' },
            },
            recent: {
              type: 'array',
              items: { $ref: '#/components/schemas/CharacterCard' },
            },
          },
        },
        CardResponse: {
          type: 'object',
          additionalProperties: false,
          required: ['card'],
          properties: {
            card: { $ref: '#/components/schemas/CharacterCard' },
          },
        },
        ForgeRateLimit: {
          type: 'object',
          additionalProperties: false,
          required: ['remainingHourly', 'limitHourly'],
          properties: {
            remainingHourly: { type: 'integer', minimum: 0 },
            limitHourly: { type: 'integer', minimum: 1, example: HOURLY_IP_LIMIT },
          },
        },
        ForgeRequest: {
          type: 'object',
          required: ['universe'],
          properties: {
            github: {
              type: 'string',
              description:
                'Public GitHub username, `@handle`, or `https://github.com/<user>` URL (optional if `x` is provided; empty string allowed when `x` is non-empty). Normalizes to 1–39 letters, numbers, or single hyphens.',
              example: 'torvalds',
            },
            x: {
              type: 'string',
              description:
                'Public X handle, `@handle`, or `https://x.com/<handle>` URL (optional if `github` is provided; empty string allowed when `github` is non-empty). Normalizes to 1–15 letters, numbers, or underscores.',
              example: 'dan_abramov2',
            },
            universe: { $ref: '#/components/schemas/UniverseId' },
            xContext: {
              type: 'string',
              description: `Optional pasted X bio or 1–3 recent posts to sharpen lore when X blocks unauthenticated scraping. Normalized and truncated to ${X_CONTEXT_LIMIT} characters (entire JSON body must fit within 16 KiB).`,
            },
          },
          anyOf: [
            {
              required: ['github'],
              properties: {
                github: { type: 'string', minLength: 1 },
              },
            },
            {
              required: ['x'],
              properties: {
                x: { type: 'string', minLength: 1 },
              },
            },
          ],
        },
        ForgeResponse: {
          type: 'object',
          additionalProperties: false,
          required: ['card'],
          properties: {
            card: { $ref: '#/components/schemas/CharacterCard' },
            rateLimit: { $ref: '#/components/schemas/ForgeRateLimit' },
          },
        },
        ErrorResponse: {
          type: 'object',
          additionalProperties: false,
          required: ['error'],
          properties: {
            error: { type: 'string', minLength: 1 },
          },
        },
      },
    },
  }
}

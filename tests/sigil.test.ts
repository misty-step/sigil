import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDeterministicSlug,
  sanitizeHandle,
  validateForgeInput,
} from '../src/shared/types'
import { SHOWCASE_CARDS } from '../src/shared/showcase'
import {
  checkGenerationLimit,
  HOURLY_IP_LIMIT,
  recordGenerationSuccess,
} from '../src/worker/rateLimit'
import { fetchGitHubDossier } from '../src/worker/github'
import { lookupXProfile } from '../src/worker/xLookup'
import { cardToOgMeta, injectOgMeta } from '../src/worker/ogHtml'
import { generatePortrait } from '../src/worker/portrait'
import { wrapText } from '../src/client/lib/exportPng'
import worker, { type WorkerEnv } from '../src/worker/index'

function createMemoryKV(): KVNamespace & { store: Map<string, string> } {
  const store = new Map<string, string>()
  return {
    store,
    async get(key: string, type?: string) {
      const val = store.get(key)
      if (val === undefined) return null
      if (type === 'json') return JSON.parse(val)
      return val
    },
    async put(key: string, value: string) {
      store.set(key, String(value))
    },
    async delete(key: string) {
      store.delete(key)
    },
    async list() {
      return { keys: [...store.keys()].map((name) => ({ name })), list_complete: true, cacheStatus: null }
    },
    async getWithMetadata() {
      return { value: null, metadata: null, cacheStatus: null }
    },
  } as unknown as KVNamespace & { store: Map<string, string> }
}

function createMockAssets(html = '<!doctype html><html><head><!-- SIGIL_OG_META_START --><!-- SIGIL_OG_META_END --></head><body></body></html>'): Fetcher {
  return {
    async fetch(input: RequestInfo | URL) {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url.endsWith('.jpg')) {
        return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
          status: 200,
          headers: { 'content-type': 'image/jpeg' },
        })
      }
      return new Response(html, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })
    },
  } as unknown as Fetcher
}

function createExecCtx(): ExecutionContext {
  return {
    waitUntil() {},
    passThroughOnException() {},
    props: {},
  } as unknown as ExecutionContext
}

describe('Input sanitization and validation', () => {
  it('strips @ prefixes and full profile URLs', () => {
    assert.equal(sanitizeHandle('@torvalds'), 'torvalds')
    assert.equal(sanitizeHandle('https://github.com/mitchellh/ghostty'), 'mitchellh')
    assert.equal(sanitizeHandle('https://x.com/rauchg?s=20'), 'rauchg')
  })

  it('requires at least one handle and a valid universe', () => {
    const empty = validateForgeInput({ github: '', x: '', universe: 'dark-high-fantasy' })
    assert.equal(empty.ok, false)

    const badGh = validateForgeInput({ github: 'bad..name', universe: 'cyberpunk-noir' })
    assert.equal(badGh.ok, false)

    const okXOnly = validateForgeInput({ x: '@dan_abramov2', universe: 'silver-age-graphic-novel' })
    assert.equal(okXOnly.ok, true)
    if (okXOnly.ok) {
      assert.equal(okXOnly.value.x, 'dan_abramov2')
      assert.equal(okXOnly.value.github, '')
    }
  })

  it('builds deterministic slugs', () => {
    assert.equal(
      buildDeterministicSlug('torvalds', '', 'dark-high-fantasy'),
      'torvalds-dark-high-fantasy',
    )
    assert.equal(
      buildDeterministicSlug('gaearon', 'dan_abramov2', 'silver-age-graphic-novel'),
      'gaearon-dan_abramov2-silver-age-graphic-novel',
    )
  })
})

describe('Per-IP rate limiting', () => {
  it('enforces hourly per-IP quota on successful forges without storing raw IP addresses', async () => {
    const kv = createMemoryKV()
    const rawIp = '203.0.113.42'
    for (let i = 0; i < HOURLY_IP_LIMIT; i++) {
      const check = await checkGenerationLimit(kv, rawIp, 'test-salt', 1_700_000_000_000)
      assert.equal(check.allowed, true)
      await recordGenerationSuccess(kv, check)
    }
    const blocked = await checkGenerationLimit(kv, rawIp, 'test-salt', 1_700_000_000_000)
    assert.equal(blocked.allowed, false)
    assert.ok(blocked.retryAfterSeconds > 0)
    assert.match(blocked.reason || '', /Try again in about /i)

    // Verify raw IP is never stored as a key
    for (const key of kv.store.keys()) {
      assert.equal(key.includes(rawIp), false)
    }
  })

  it('does not burn quota when a forge fails before recording success', async () => {
    const kv = createMemoryKV()
    const rawIp = '198.51.100.7'
    for (let i = 0; i < HOURLY_IP_LIMIT + 3; i++) {
      const check = await checkGenerationLimit(kv, rawIp, 'test-salt', 1_700_000_000_000)
      assert.equal(check.allowed, true)
      assert.equal(check.remainingHourly, HOURLY_IP_LIMIT)
    }
  })
})

describe('GitHub dossier lookup resilience', () => {
  it('retries unauthenticated when an optional configured GITHUB_TOKEN returns 401', async () => {
    const calls: Array<{ url: string; auth: string | null }> = []
    const mockFetch = (async (url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers)
      calls.push({ url, auth: headers.get('authorization') })
      if (headers.get('authorization')) {
        return new Response(JSON.stringify({ message: 'Bad credentials' }), { status: 401 })
      }
      if (url.endsWith('/users/octocat')) {
        return Response.json({ login: 'octocat', name: 'The Octocat', followers: 100, public_repos: 8 })
      }
      if (url.includes('/repos')) {
        return Response.json([{ name: 'Hello-World', description: 'First repo', language: 'C', stargazers_count: 2500, fork: false }])
      }
      return Response.json([])
    }) as unknown as typeof fetch

    const dossier = await fetchGitHubDossier('octocat', 'ghs_expired_token', mockFetch)
    assert.equal(dossier.login, 'octocat')
    assert.equal(dossier.topRepos[0]?.name, 'Hello-World')
    assert.ok(calls.some((c) => c.auth === 'Bearer ghs_expired_token'))
    assert.ok(calls.some((c) => c.auth === null))
  })

  it('fetches real repo commit messages from Atom feed and falls back cleanly on GitHub 403 rate limit', async () => {
    const sampleAtom = `<?xml version="1.0"?><feed><entry><title>kentcdodds pushed kody</title><content type="html">&lt;blockquote&gt;feat: ship Remix testing workshop updates&lt;/blockquote&gt;&lt;blockquote&gt;fix: tighten hydration check&lt;/blockquote&gt;</content></entry></feed>`
    const sampleHtml = `<html><head><title>kentcdodds (Kent C. Dodds) · GitHub</title></head><body><div data-bio-text="Dev Educator"></div><span class="repo">kody</span><span itemprop="programmingLanguage">TypeScript</span></body></html>`
    const mockFetch = (async (url: string) => {
      if (url.endsWith('.atom')) {
        return new Response(sampleAtom, { status: 200, headers: { 'content-type': 'application/atom+xml' } })
      }
      if (url.includes('api.github.com')) {
        return new Response('rate limited', { status: 403 })
      }
      if (url === 'https://github.com/kentcdodds') {
        return new Response(sampleHtml, { status: 200, headers: { 'content-type': 'text/html' } })
      }
      return new Response('not found', { status: 404 })
    }) as unknown as typeof fetch

    const dossier = await fetchGitHubDossier('kentcdodds', undefined, mockFetch)
    assert.equal(dossier.name, 'Kent C. Dodds')
    assert.equal(dossier.topRepos[0]?.name, 'kody')
    assert.equal(dossier.recentCommits.length, 2)
    assert.equal(dossier.recentCommits[0], 'kody: feat: ship Remix testing workshop updates')
  })
})

describe('X lookup honesty', () => {
  it('reports blocked cleanly when unauthenticated endpoints fail and honors pasted booster', async () => {
    const failingFetch = (async () => new Response('blocked', { status: 403 })) as unknown as typeof fetch

    const blocked = await lookupXProfile('rauchg', '', failingFetch)
    assert.equal(blocked.status, 'blocked')
    assert.equal(blocked.handle, 'rauchg')
    assert.match(blocked.note, /blocked/i)

    const boosted = await lookupXProfile('rauchg', 'Shipping fast on the edge.', failingFetch)
    assert.equal(boosted.status, 'boosted')
    assert.equal(boosted.pastedContext, 'Shipping fast on the edge.')
  })
})

describe('Dynamic OG meta tag injection', () => {
  it('injects card title, description, twitter summary_large_image, and 1200x630 PNG OG URL', () => {
    const html = '<html><head><!-- SIGIL_OG_META_START --><title>Old</title><!-- SIGIL_OG_META_END --></head></html>'
    const meta = cardToOgMeta(SHOWCASE_CARDS[0], 'https://sigil.mistystep.io')
    const out = injectOgMeta(html, meta)
    assert.match(out, /Linus Torvalds/)
    assert.match(out, /twitter:card" content="summary_large_image"/)
    assert.match(out, /og:image:type" content="image\/png"/)
    assert.match(out, /og:image:width" content="1200"/)
    assert.match(out, /og:image:height" content="630"/)
    assert.match(out, /https:\/\/sigil\.mistystep\.io\/api\/og\/torvalds-dark-high-fantasy\.png/)
  })

  it('wraps long relic and flaw text cleanly without mid-sentence word drops', () => {
    const fakeCtx = {
      measureText(t: string) {
        return { width: t.length * 10 }
      },
    } as unknown as CanvasRenderingContext2D
    const sentence =
      'Forged from pure TypeScript inside testing-library, this obsidian prism strips every unnecessary mock away.'
    const lines = wrapText(fakeCtx, sentence, 420, 3)
    assert.equal(lines.join(' '), sentence)

    const capped = wrapText(fakeCtx, sentence, 320, 2)
    assert.equal(capped.length, 2)
    assert.ok(capped[1].endsWith('…'))
  })
})

describe('Worker HTTP endpoints', () => {
  const baseEnv = (): WorkerEnv => ({
    ASSETS: createMockAssets(),
    CACHE: createMemoryKV(),
    APP_VERSION: '1.0.0',
    RELEASE: 'testsha',
    PUBLIC_ORIGIN: 'https://sigil.mistystep.io',
  })

  it('serves /api/health with version and capability flags', async () => {
    const res = await worker.fetch(new Request('https://sigil.mistystep.io/api/health'), baseEnv(), createExecCtx())
    assert.equal(res.status, 200)
    const body = (await res.json()) as { status: string; version: string; app: string }
    assert.equal(body.status, 'ok')
    assert.equal(body.app, 'sigil')
    assert.equal(body.version, '1.0.0')
  })

  it('serves all 6 pre-seeded showcase cards on /api/gallery', async () => {
    const res = await worker.fetch(new Request('https://sigil.mistystep.io/api/gallery'), baseEnv(), createExecCtx())
    assert.equal(res.status, 200)
    const body = (await res.json()) as { cards: unknown[] }
    assert.equal(body.cards.length, 6)
  })

  it('serves showcase cache hits immediately on POST /api/forge', async () => {
    const res = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/forge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ github: 'torvalds', universe: 'dark-high-fantasy' }),
      }),
      baseEnv(),
      createExecCtx(),
    )
    assert.equal(res.status, 200)
    const body = (await res.json()) as { card: { slug: string; characterName: string } }
    assert.equal(body.card.slug, 'torvalds-dark-high-fantasy')
    assert.equal(body.card.characterName, 'Linus Torvalds')
  })

  it('injects dynamic OG meta tags on /c/:slug and serves /privacy and /terms', async () => {
    const env = baseEnv()
    const cardHtml = await worker.fetch(
      new Request('https://sigil.mistystep.io/c/gaearon-silver-age-graphic-novel'),
      env,
      createExecCtx(),
    )
    assert.equal(cardHtml.status, 200)
    const text = await cardHtml.text()
    assert.match(text, /Dan the Surreal/)
    assert.match(text, /og:image" content="https:\/\/sigil\.mistystep\.io\/api\/og\/gaearon-silver-age-graphic-novel\.png"/)

    const privacy = await worker.fetch(new Request('https://sigil.mistystep.io/privacy'), env, createExecCtx())
    assert.equal(privacy.status, 200)
    assert.match(await privacy.text(), /Privacy Policy — Sigil/)

    const terms = await worker.fetch(new Request('https://sigil.mistystep.io/terms'), env, createExecCtx())
    assert.equal(terms.status, 200)
    assert.match(await terms.text(), /Terms of Use — Sigil/)
  })

  it('returns 404 for unknown card slugs', async () => {
    const res = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/card/nonexistent-card-999'),
      baseEnv(),
      createExecCtx(),
    )
    assert.equal(res.status, 404)
  })
})

describe('Portrait backend routing', () => {
  it('prioritizes google/gemini-nano-banana-3 when OPENROUTER_IMAGE_API_KEY is bound', async () => {
    const pngBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64')
    let calledUrl = ''
    const mockFetch = (async (url: string) => {
      calledUrl = url
      return Response.json({
        choices: [{ message: { images: [{ image_url: { url: `data:image/png;base64,${pngBase64}` } }] } }],
      })
    }) as unknown as typeof fetch

    const result = await generatePortrait(
      { OPENROUTER_IMAGE_API_KEY: 'scoped-img-key' },
      'dark-high-fantasy',
      'Painted wizard portrait',
      mockFetch,
    )
    assert.equal(calledUrl, 'https://openrouter.ai/api/v1/chat/completions')
    assert.equal(result.imageModel, 'google/gemini-nano-banana-3')
    assert.equal(result.contentType, 'image/png')
  })

  it('uses Cloudflare Workers AI FLUX.2 Klein 9B when OPENROUTER_IMAGE_API_KEY is unset', async () => {
    const jpgBase64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64')
    let calledModel = ''
    const result = await generatePortrait(
      {
        OPENROUTER_API_KEY: 'text-only-key',
        AI: {
          async run(model: string) {
            calledModel = model
            return { image: jpgBase64 }
          },
        },
      },
      'cyberpunk-noir',
      'Rain-soaked detective',
    )
    assert.equal(calledModel, '@cf/black-forest-labs/flux-2-klein-9b')
    assert.equal(result.imageModel, '@cf/black-forest-labs/flux-2-klein-9b')
    assert.equal(result.contentType, 'image/jpeg')
  })
})

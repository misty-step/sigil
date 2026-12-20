import {
  buildDeterministicSlug,
  validateForgeInput,
  type CharacterCard,
  type ForgeRequest,
  type PublicConfig,
} from '../shared/types'
import { findShowcaseCard, SHOWCASE_BY_SLUG, SHOWCASE_CARDS } from '../shared/showcase'
import { fetchGitHubDossier, UpstreamLookupError } from './github'
import { lookupXProfile } from './xLookup'
import { synthesizeCharacter } from './synthesize'
import { generatePortrait, type PortraitEnv } from './portrait'
import { checkGenerationLimit, recordGenerationSuccess } from './rateLimit'
import { cardToOgMeta, defaultOgMeta, injectOgMeta } from './ogHtml'
import { renderOgCardPng } from './ogImage'
import { captureServerEvent, reportServerError, type TelemetryEnv } from './telemetry'

export interface WorkerEnv extends PortraitEnv, TelemetryEnv {
  ASSETS: Fetcher
  PORTRAITS?: R2Bucket
  CACHE?: KVNamespace
  GITHUB_TOKEN?: string
  RATE_LIMIT_SALT?: string
  PUBLIC_ORIGIN?: string
}

const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
}

function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return Response.json(data, {
    status,
    headers: {
      'cache-control': 'no-store',
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  })
}

async function shortHash(input: string): Promise<string> {
  if (!input) return ''
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 8)
}

function serialFromSlug(slug: string): string {
  let hash = 0
  for (let i = 0; i < slug.length; i++) {
    hash = (hash * 31 + slug.charCodeAt(i)) % 999
  }
  const num = (Math.abs(hash) % 990) + 10
  return String(num).padStart(3, '0')
}

async function loadCardBySlug(env: WorkerEnv, slug: string): Promise<CharacterCard | null> {
  const cleanSlug = slug.trim().toLowerCase()
  if (!cleanSlug || !/^[a-z0-9_-]{2,96}$/.test(cleanSlug)) return null

  const showcase = SHOWCASE_BY_SLUG[cleanSlug]
  if (showcase) return showcase

  if (env.CACHE) {
    const stored = await env.CACHE.get(`card:${cleanSlug}`, 'json')
    if (stored && typeof stored === 'object') {
      return stored as CharacterCard
    }
  }
  return null
}

async function handleHealth(env: WorkerEnv): Promise<Response> {
  return jsonResponse({
    status: 'ok',
    app: 'sigil',
    version: env.APP_VERSION || '1.0.0',
    release: env.RELEASE || 'dev',
    timestamp: new Date().toISOString(),
    capabilities: {
      github: true,
      synthesisModel: 'google/gemini-helium',
      portraitPrimary: 'google/gemini-nano-banana-3',
      portraitBinding: env.AI ? '@cf/black-forest-labs/flux-2-klein-9b' : null,
      openRouterConfigured: Boolean(env.OPENROUTER_API_KEY),
      openRouterImageKeyConfigured: Boolean(env.OPENROUTER_IMAGE_API_KEY),
      r2Bound: Boolean(env.PORTRAITS),
      kvBound: Boolean(env.CACHE),
    },
  })
}

function handleConfig(env: WorkerEnv): Response {
  const config: PublicConfig = {
    version: env.APP_VERSION || '1.0.0',
    posthogKey: env.POSTHOG_KEY || null,
    posthogHost: env.POSTHOG_HOST || 'https://us.i.posthog.com',
    sentryDsn: env.SENTRY_DSN || null,
  }
  return jsonResponse(config, 200, { 'cache-control': 'public, max-age=300' })
}

async function handleGallery(env: WorkerEnv): Promise<Response> {
  const cards: CharacterCard[] = [...SHOWCASE_CARDS]
  const seen = new Set(cards.map((c) => c.slug))
  const recent: CharacterCard[] = []

  if (env.CACHE) {
    const recentSlugs = (await env.CACHE.get('gallery:recent', 'json').catch(() => null)) as
      | string[]
      | null
    if (Array.isArray(recentSlugs)) {
      const fetched = await Promise.all(
        recentSlugs
          .filter((s) => typeof s === 'string' && !seen.has(s))
          .slice(0, 6)
          .map((slug) => env.CACHE!.get(`card:${slug}`, 'json').catch(() => null)),
      )
      for (const item of fetched) {
        if (item && typeof item === 'object' && 'slug' in item) {
          const card = item as CharacterCard
          if (!seen.has(card.slug)) {
            seen.add(card.slug)
            recent.push(card)
          }
        }
      }
    }
  }

  return jsonResponse({ cards, recent }, 200, { 'cache-control': 'public, max-age=30' })
}

async function handleForge(
  request: Request,
  env: WorkerEnv,
  ctx: ExecutionContext,
): Promise<Response> {
  let body: Partial<ForgeRequest>
  try {
    body = (await request.json()) as Partial<ForgeRequest>
  } catch {
    return jsonResponse({ error: 'Send a JSON body with github, x, and universe.' }, 400)
  }

  const validated = validateForgeInput(body)
  if (!validated.ok) {
    return jsonResponse({ error: validated.error }, 400)
  }

  const { github, x, universe, xContext } = validated.value
  const contextHash = xContext ? await shortHash(xContext) : ''
  const cacheKey = `forge:v1:${github}:${x}:${universe}:${contextHash}`

  // 1. Instant hit for pre-seeded showcase cards (when no custom pasted X booster overrides it)
  if (!contextHash) {
    const showcaseHit = findShowcaseCard(github, x, universe)
    if (showcaseHit) {
      ctx.waitUntil(
        captureServerEvent(env, 'card_cache_hit', showcaseHit.slug, {
          universe,
          showcase: true,
        }),
      )
      return jsonResponse({ card: showcaseHit })
    }
  }

  // 2. Check KV cache by deterministic (github, x, universe, contextHash)
  if (env.CACHE) {
    const cachedSlug = await env.CACHE.get(cacheKey)
    if (cachedSlug) {
      const cachedCard = await env.CACHE.get(`card:${cachedSlug}`, 'json')
      if (cachedCard && typeof cachedCard === 'object') {
        const card = {
          ...(cachedCard as CharacterCard),
          provenance: { ...(cachedCard as CharacterCard).provenance, cached: true },
        }
        ctx.waitUntil(
          captureServerEvent(env, 'card_cache_hit', card.slug, {
            universe,
            showcase: false,
          }),
        )
        return jsonResponse({ card })
      }
    }
  }

  // 3. Enforce strict per-IP and global daily rate limits BEFORE any paid AI calls
  //    (read-only pre-check; quota is only consumed once a fresh forge succeeds)
  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'local'
  const rl = await checkGenerationLimit(
    env.CACHE,
    clientIp,
    env.RATE_LIMIT_SALT || 'sigil-rl-v3',
  )
  if (!rl.allowed) {
    ctx.waitUntil(captureServerEvent(env, 'forge_rate_limited', 'anon', { universe }))
    return jsonResponse(
      { error: rl.reason || 'Rate limit reached. Try again later.' },
      429,
      {
        'retry-after': String(rl.retryAfterSeconds),
        'x-ratelimit-limit': String(rl.limitHourly),
        'x-ratelimit-remaining': '0',
      },
    )
  }

  // 4. Fetch live public GitHub dossier (with 30m KV cache) and X signals in parallel
  let ghDossier = null
  let effectiveX = x
  try {
    const loadGitHub = async () => {
      if (!github) return null
      const ghKey = `gh:v1:${github}`
      if (env.CACHE) {
        const cachedGh = await env.CACHE.get(ghKey, 'json').catch(() => null)
        if (cachedGh && typeof cachedGh === 'object' && 'login' in cachedGh) {
          return cachedGh as Awaited<ReturnType<typeof fetchGitHubDossier>>
        }
      }
      const fresh = await fetchGitHubDossier(github, env.GITHUB_TOKEN)
      if (env.CACHE) {
        ctx.waitUntil(env.CACHE.put(ghKey, JSON.stringify(fresh), { expirationTtl: 1800 }))
      }
      return fresh
    }

    const [ghResult, xInitial] = await Promise.all([
      loadGitHub(),
      x || xContext ? lookupXProfile(x, xContext) : Promise.resolve(null),
    ])
    ghDossier = ghResult

    // If user only provided GitHub and GitHub lists a public twitter_username, note it cleanly
    let xDossier =
      xInitial ??
      (ghDossier?.twitterUsername
        ? await lookupXProfile(ghDossier.twitterUsername, '')
        : {
            handle: '',
            displayName: '',
            bio: '',
            posts: [],
            pastedContext: '',
            status: 'none' as const,
            note: '',
          })
    effectiveX = x || xDossier.handle

    // 5. Synthesize real character persona via google/gemini-helium
    const persona = await synthesizeCharacter(
      env.OPENROUTER_API_KEY || '',
      universe,
      ghDossier,
      xDossier,
    )

    // 6. Generate real full-bleed per-user portrait (Nano Banana 3 primary -> Workers AI FLUX binding)
    const portrait = await generatePortrait(env, universe, persona.visualPrompt)

    const slug = buildDeterministicSlug(github, effectiveX, universe, contextHash)
    const portraitKey = `portraits/${slug}`

    if (env.PORTRAITS) {
      await env.PORTRAITS.put(portraitKey, portrait.bytes, {
        httpMetadata: {
          contentType: portrait.contentType,
          cacheControl: 'public, max-age=31536000, immutable',
        },
        customMetadata: {
          slug,
          universe,
          imageModel: portrait.imageModel,
        },
      })
    }

    const card: CharacterCard = {
      slug,
      serial: serialFromSlug(slug),
      universe,
      characterName: persona.characterName,
      epithet: persona.epithet,
      characterClass: persona.characterClass,
      signatureRelic: persona.signatureRelic,
      stats: persona.stats,
      fatalFlaw: persona.fatalFlaw,
      flavorQuote: persona.flavorQuote,
      visualPrompt: persona.visualPrompt,
      portraitUrl: `/api/portrait/${encodeURIComponent(slug)}`,
      shareUrl: `/c/${encodeURIComponent(slug)}`,
      createdAt: new Date().toISOString(),
      provenance: {
        github: ghDossier?.login || (github || undefined),
        x: effectiveX || undefined,
        xStatus: xDossier.status,
        xNote: xDossier.note || undefined,
        followers: ghDossier?.followers,
        publicRepos: ghDossier?.publicRepos,
        languages: ghDossier?.languages ?? [],
        topRepos: ghDossier?.topRepos.slice(0, 3) ?? [],
        recentCommitCount: ghDossier?.recentCommits.length ?? 0,
        recentCommits: ghDossier?.recentCommits.slice(0, 4) ?? [],
        synthesisModel: persona.synthesisModel,
        imageModel: portrait.imageModel,
        cached: false,
      },
    }

    if (env.CACHE) {
      await Promise.all([
        env.CACHE.put(`card:${slug}`, JSON.stringify(card), { expirationTtl: 60 * 60 * 24 * 30 }),
        env.CACHE.put(cacheKey, slug, { expirationTtl: 60 * 60 * 24 * 30 }),
      ])
      // Maintain recent forged slugs list (best-effort)
      const prev = ((await env.CACHE.get('gallery:recent', 'json').catch(() => [])) || []) as string[]
      const next = [slug, ...prev.filter((s) => s !== slug)].slice(0, 12)
      ctx.waitUntil(env.CACHE.put('gallery:recent', JSON.stringify(next)))
    }

    const remainingHourly = await recordGenerationSuccess(env.CACHE, rl)

    ctx.waitUntil(
      captureServerEvent(env, 'card_forged', slug, {
        universe,
        hasGithub: Boolean(github),
        hasX: Boolean(effectiveX),
        xStatus: xDossier.status,
        synthesisModel: persona.synthesisModel,
        imageModel: portrait.imageModel,
      }),
    )

    return jsonResponse(
      {
        card,
        rateLimit: {
          remainingHourly,
          limitHourly: rl.limitHourly,
        },
      },
      200,
      {
        'x-ratelimit-limit': String(rl.limitHourly),
        'x-ratelimit-remaining': String(remainingHourly),
      },
    )
  } catch (err) {
    if (err instanceof UpstreamLookupError) {
      return jsonResponse({ error: err.message }, err.status)
    }
    ctx.waitUntil(reportServerError(env, err, { route: '/api/forge', universe }))
    const message =
      err instanceof Error ? err.message : 'Something went wrong while forging this character.'
    return jsonResponse({ error: message }, 502)
  }
}

async function loadPortraitBytes(
  request: Request,
  env: WorkerEnv,
  slug: string,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const showcase = SHOWCASE_BY_SLUG[slug]
  if (showcase) {
    const assetUrl = new URL(showcase.portraitUrl, request.url)
    const assetRes = await env.ASSETS.fetch(new Request(assetUrl.toString()))
    if (assetRes.ok) {
      return {
        bytes: new Uint8Array(await assetRes.arrayBuffer()),
        contentType: assetRes.headers.get('content-type') || 'image/jpeg',
      }
    }
  }

  if (env.PORTRAITS) {
    const obj = await env.PORTRAITS.get(`portraits/${slug}`)
    if (obj) {
      return {
        bytes: new Uint8Array(await obj.arrayBuffer()),
        contentType: obj.httpMetadata?.contentType || 'image/jpeg',
      }
    }
  }
  return null
}

async function handleOgImage(
  request: Request,
  env: WorkerEnv,
  ctx: ExecutionContext,
  rawSlug: string,
): Promise<Response> {
  const slug = decodeURIComponent(rawSlug).replace(/\.(png|jpg|jpeg|webp)$/i, '').toLowerCase()
  if (!/^[a-z0-9_-]{2,96}$/.test(slug)) {
    return new Response('Invalid OG slug', { status: 400 })
  }

  const ogKey = `og/v1/${slug}.png`
  if (env.PORTRAITS) {
    const cached = await env.PORTRAITS.get(ogKey)
    if (cached) {
      const headers = new Headers({
        'content-type': 'image/png',
        'cache-control': 'public, max-age=86400',
        etag: cached.httpEtag,
        ...SECURITY_HEADERS,
      })
      return new Response(request.method === 'HEAD' ? null : cached.body, { status: 200, headers })
    }
  }

  const card = await loadCardBySlug(env, slug)
  const portrait = await loadPortraitBytes(request, env, slug)
  if (!card || !portrait) {
    return new Response('OG image not found', { status: 404 })
  }

  try {
    const pngBytes = await renderOgCardPng(card, portrait.bytes, portrait.contentType)
    if (env.PORTRAITS) {
      ctx.waitUntil(
        env.PORTRAITS.put(ogKey, pngBytes, {
          httpMetadata: {
            contentType: 'image/png',
            cacheControl: 'public, max-age=86400',
          },
        }),
      )
    }
    return new Response(request.method === 'HEAD' ? null : (pngBytes as Uint8Array<ArrayBuffer>), {
      status: 200,
      headers: {
        'content-type': 'image/png',
        'cache-control': 'public, max-age=86400',
        ...SECURITY_HEADERS,
      },
    })
  } catch (err) {
    ctx.waitUntil(reportServerError(env, err, { route: '/api/og', slug }))
    return new Response(
      request.method === 'HEAD' ? null : (portrait.bytes as Uint8Array<ArrayBuffer>),
      {
        status: 200,
        headers: {
          'content-type': portrait.contentType,
          'cache-control': 'public, max-age=3600',
          ...SECURITY_HEADERS,
        },
      },
    )
  }
}

async function handlePortrait(
  request: Request,
  env: WorkerEnv,
  rawSlug: string,
): Promise<Response> {
  const slug = decodeURIComponent(rawSlug).replace(/\.(png|jpg|jpeg|webp)$/i, '').toLowerCase()
  if (!/^[a-z0-9_-]{2,96}$/.test(slug)) {
    return new Response('Invalid portrait slug', { status: 400 })
  }

  // Showcase portraits are served directly from bundled static assets for zero-latency delivery
  const showcase = SHOWCASE_BY_SLUG[slug]
  if (showcase) {
    const assetUrl = new URL(showcase.portraitUrl, request.url)
    const assetRes = await env.ASSETS.fetch(new Request(assetUrl.toString()))
    if (assetRes.ok) {
      const headers = new Headers(assetRes.headers)
      headers.set('cache-control', 'public, max-age=86400')
      headers.set('x-content-type-options', 'nosniff')
      return new Response(assetRes.body, { status: 200, headers })
    }
  }

  if (env.PORTRAITS) {
    const obj = await env.PORTRAITS.get(`portraits/${slug}`)
    if (obj) {
      const headers = new Headers()
      headers.set('content-type', obj.httpMetadata?.contentType || 'image/jpeg')
      headers.set('cache-control', 'public, max-age=31536000, immutable')
      headers.set('etag', obj.httpEtag)
      headers.set('x-content-type-options', 'nosniff')
      return new Response(obj.body, { status: 200, headers })
    }
  }

  return new Response('Portrait not found', { status: 404 })
}

async function serveAppHtmlWithMeta(
  request: Request,
  env: WorkerEnv,
  cardSlug?: string,
  pageTitle?: string,
  pageDesc?: string,
): Promise<Response> {
  const origin = new URL(request.url).origin
  const indexUrl = new URL('/index.html', request.url)
  const assetRes = await env.ASSETS.fetch(new Request(indexUrl.toString()))
  const html = await assetRes.text()

  let meta = defaultOgMeta(origin)
  let status = 200

  if (cardSlug) {
    const card = await loadCardBySlug(env, cardSlug)
    if (card) {
      meta = cardToOgMeta(card, origin)
    } else {
      status = 404
      meta = {
        title: 'This sigil burned off — Sigil',
        description: 'We could not find that character card. Forge a fresh one from any GitHub or X handle.',
        imageUrl: `${origin}/api/og/torvalds-dark-high-fantasy.png`,
        canonicalUrl: `${origin}/c/${encodeURIComponent(cardSlug)}`,
      }
    }
  } else if (pageTitle) {
    meta = {
      ...meta,
      title: pageTitle,
      description: pageDesc || meta.description,
      canonicalUrl: new URL(request.url).pathname === '/' ? `${origin}/` : `${origin}${new URL(request.url).pathname}`,
    }
  }

  const rendered = injectOgMeta(html, meta)
  return new Response(rendered, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': cardSlug ? 'public, max-age=60' : 'public, max-age=300',
      ...SECURITY_HEADERS,
    },
  })
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    const { pathname } = url
    const isRead = request.method === 'GET' || request.method === 'HEAD'

    // API routes
    if (pathname === '/api/health' && isRead) {
      return handleHealth(env)
    }

    if (pathname === '/api/config' && isRead) {
      return handleConfig(env)
    }

    if (pathname === '/api/gallery' && isRead) {
      return handleGallery(env)
    }

    if (pathname === '/api/forge' && request.method === 'POST') {
      return handleForge(request, env, ctx)
    }

    if (pathname.startsWith('/api/card/') && isRead) {
      const slug = decodeURIComponent(pathname.slice('/api/card/'.length)).replace(/\/+$/, '')
      const card = await loadCardBySlug(env, slug)
      if (!card) {
        return jsonResponse({ error: 'Character card not found.' }, 404)
      }
      return jsonResponse({ card }, 200, { 'cache-control': 'public, max-age=60' })
    }

    if (pathname.startsWith('/api/portrait/') && isRead) {
      const rawSlug = pathname.slice('/api/portrait/'.length)
      return handlePortrait(request, env, rawSlug)
    }

    if (pathname.startsWith('/api/og/') && isRead) {
      const rawSlug = pathname.slice('/api/og/'.length)
      return handleOgImage(request, env, ctx, rawSlug)
    }

    // Dynamic OG-injected HTML routes
    if (pathname.startsWith('/c/') && isRead) {
      const slug = decodeURIComponent(pathname.slice('/c/'.length)).replace(/\/+$/, '')
      return serveAppHtmlWithMeta(request, env, slug)
    }

    if (pathname === '/' && isRead) {
      return serveAppHtmlWithMeta(request, env)
    }

    if ((pathname === '/privacy' || pathname === '/privacy/') && isRead) {
      return serveAppHtmlWithMeta(
        request,
        env,
        undefined,
        'Privacy Policy — Sigil',
        'Plain-English privacy policy for Sigil: what public GitHub and X data is read, how portraits are cached, and how IP rate limiting works.',
      )
    }

    if ((pathname === '/terms' || pathname === '/terms/') && isRead) {
      return serveAppHtmlWithMeta(
        request,
        env,
        undefined,
        'Terms of Use — Sigil',
        'Plain-English terms of use for Sigil, the Misty Step character portrait press.',
      )
    }

    // Static assets + SPA fallback
    return env.ASSETS.fetch(request)
  },
}

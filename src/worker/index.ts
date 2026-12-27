import {
  buildDeterministicSlug,
  canonicalXHandle,
  UNIVERSES,
  validateForgeInput,
  type CharacterCard,
  type ForgeRequest,
  type PublicConfig,
} from '../shared/types'
import { PAGE_TITLES } from '../shared/titles'
import { findShowcaseCard, SHOWCASE_BY_SLUG, SHOWCASE_CARDS } from '../shared/showcase'
import { fetchGitHubDossier, UpstreamLookupError, type GitHubDossier } from './github'
import { lookupXProfile } from './xLookup'
import { synthesizeCharacter } from './synthesize'
import { generatePortrait, type PortraitEnv } from './portrait'
import type { ForgeQuota } from './entry'
import { HOURLY_IP_LIMIT, ipFingerprint } from './rateLimit'
import { cardToOgMeta, defaultOgMeta, injectOgMeta } from './ogHtml'
import { renderOgCardPng } from './ogImage'
import { captureServerEvent, reportServerError, type TelemetryEnv } from './telemetry'
import { buildOpenApiSpec } from './openapi'
import { buildLlmsTxt } from './llms'

export interface WorkerEnv extends PortraitEnv, TelemetryEnv {
  ASSETS: Fetcher
  PORTRAITS?: R2Bucket
  CACHE?: KVNamespace
  QUOTA?: DurableObjectNamespace<ForgeQuota>
  GITHUB_TOKEN?: string
  RATE_LIMIT_SALT?: string
  PUBLIC_ORIGIN?: string
}

const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
}

function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
  headOnly = false,
): Response {
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...SECURITY_HEADERS,
    ...extraHeaders,
  }
  if (headOnly) {
    return new Response(null, { status, headers })
  }
  return new Response(JSON.stringify(data), { status, headers })
}

function methodNotAllowed(allow: string, message = 'Method not allowed.'): Response {
  return jsonResponse({ error: message }, 405, { allow })
}

function safeDecodeSegment(raw: string): string | null {
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}

async function shortHash(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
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

async function handleHealth(env: WorkerEnv, headOnly = false): Promise<Response> {
  return jsonResponse(
    {
      ok: true,
      status: 'ok',
      app: 'sigil',
      version: env.APP_VERSION || '1.0.0',
      release: env.RELEASE || 'dev',
      timestamp: new Date().toISOString(),
      links: {
        openapi: '/openapi.json',
        llms: '/llms.txt',
      },
      capabilities: {
        github: true,
        synthesisModel: 'google/gemini-helium',
        portraitPrimary: 'google/gemini-nano-banana-3',
        portraitBinding: env.AI ? '@cf/black-forest-labs/flux-2-klein-9b' : null,
        openRouterConfigured: Boolean(env.OPENROUTER_API_KEY),
        openRouterImageKeyConfigured: Boolean(env.OPENROUTER_IMAGE_API_KEY),
        r2Bound: Boolean(env.PORTRAITS),
        quotaBound: Boolean(env.QUOTA),
        kvBound: Boolean(env.CACHE),
      },
    },
    200,
    {},
    headOnly,
  )
}

function handleConfig(env: WorkerEnv, headOnly = false): Response {
  const config: PublicConfig = {
    version: env.APP_VERSION || '1.0.0',
    posthogKey: env.POSTHOG_KEY || null,
    posthogHost: env.POSTHOG_HOST || 'https://us.i.posthog.com',
    sentryDsn: env.SENTRY_DSN || null,
  }
  return jsonResponse(config, 200, { 'cache-control': 'public, max-age=300' }, headOnly)
}

function handleUniverses(headOnly = false): Response {
  const universes = UNIVERSES.map(({ id, label, shortLabel, tagline, plateAccent }) => ({
    id,
    label,
    shortLabel,
    tagline,
    plateAccent,
  }))
  return jsonResponse({ universes }, 200, { 'cache-control': 'public, max-age=3600' }, headOnly)
}

async function handleGallery(env: WorkerEnv, headOnly = false): Promise<Response> {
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

  return jsonResponse({ cards, recent }, 200, { 'cache-control': 'public, max-age=30' }, headOnly)
}

async function handleForge(
  request: Request,
  env: WorkerEnv,
  ctx: ExecutionContext,
): Promise<Response> {
  // Also bound chunked requests before parsing or normalizing their contents.
  const reader = request.body?.getReader()
  if (!reader) return jsonResponse({ error: 'Send a JSON body.' }, 400)
  let body: Partial<ForgeRequest>
  try {
    const bytes = new Uint8Array(16 * 1024)
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (size + value.length > bytes.length) {
        await reader.cancel()
        return jsonResponse({ error: 'Forge requests must fit in 16 KiB.' }, 413)
      }
      bytes.set(value, size)
      size += value.length
    }
    body = JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)))
  } catch {
    return jsonResponse({ error: 'Send a JSON body with github, x, and universe.' }, 400)
  }

  const validated = validateForgeInput(body)
  if (!validated.ok) {
    return jsonResponse({ error: validated.error }, 400)
  }

  const { github, x, universe, xContext } = validated.value
  if (!xContext) {
    const showcase = findShowcaseCard(github, x, universe)
    if (showcase) {
      ctx.waitUntil(captureServerEvent(env, 'card_cache_hit', showcase.slug, { universe, showcase: true }))
      return jsonResponse({ card: showcase })
    }
  }

  const { CACHE, PORTRAITS, QUOTA } = env
  if (!CACHE) return jsonResponse({ error: 'Card storage is unavailable.' }, 503)

  let refund: (() => Promise<void>) | undefined
  try {
    const loadGitHub = async () => {
      if (!github) return null
      const key = `gh:v1:${github}`
      const cached = await CACHE.get<GitHubDossier>(key, 'json')
      if (cached?.login) return cached
      const fresh = await fetchGitHubDossier(github, env.GITHUB_TOKEN)
      ctx.waitUntil(CACHE.put(key, JSON.stringify(fresh), { expirationTtl: 1800 }))
      return fresh
    }

    // Resolve the identity once. The card key is the cache index, so discovering
    // an X handle and entering it explicitly cannot create divergent aliases.
    const discovered = x ? null : await loadGitHub()
    const effectiveX = x || canonicalXHandle(discovered?.twitterUsername)
    // The readable prefix alone conflates e.g. GitHub "a-b" and the pair
    // "a", "@b". Include the full identity even when the prefix is shortened.
    const fingerprint = await shortHash(JSON.stringify([github, effectiveX, xContext.toLowerCase()]))
    const slug = buildDeterministicSlug(github, effectiveX, universe, fingerprint)
    let cached = await CACHE.get<CharacterCard>(`card:${slug}`, 'json')
    if (!cached && !xContext) {
      // Old share links combined handles ambiguously. Verify provenance before
      // reusing one, including cards formerly indexed with a blank X handle.
      const legacy = buildDeterministicSlug(github, effectiveX, universe)
      const old = await CACHE.get<CharacterCard>(`card:${legacy}`, 'json')
      if (old && (old.provenance.github || '').toLowerCase() === github &&
          canonicalXHandle(old.provenance.x) === effectiveX) {
        cached = old
      }
    }
    if (cached) {
      ctx.waitUntil(captureServerEvent(env, 'card_cache_hit', cached.slug, { universe, showcase: false }))
      return jsonResponse({ card: { ...cached, provenance: { ...cached.provenance, cached: true } } })
    }

    if (!QUOTA || !PORTRAITS) {
      return jsonResponse({ error: 'Fresh portraits are temporarily unavailable.' }, 503)
    }
    const ip = request.headers.get('CF-Connecting-IP') || 'local'
    const ipHash = await ipFingerprint(ip, env.RATE_LIMIT_SALT || 'sigil-rl-v3')
    const quota = QUOTA.getByName('forge')
    const reservation = await quota.reserve(ipHash, slug)
    if (!reservation.allowed) {
      const headers = { 'retry-after': String(reservation.retryAfterSeconds) }
      if (reservation.status === 409) return jsonResponse({ error: reservation.reason }, 409, headers)
      ctx.waitUntil(captureServerEvent(env, 'forge_rate_limited', 'anon', { universe }))
      return jsonResponse({ error: reservation.reason }, 429, {
        ...headers,
        'x-ratelimit-limit': String(HOURLY_IP_LIMIT),
        'x-ratelimit-remaining': '0',
      })
    }
    refund = () => quota.refund(reservation.id)
    const { remainingHourly } = reservation

    const [ghDossier, xDossier] = await Promise.all([
      x ? loadGitHub() : discovered,
      lookupXProfile(effectiveX, xContext),
    ])

    const persona = await synthesizeCharacter(
      env.OPENROUTER_API_KEY || '',
      universe,
      ghDossier,
      xDossier,
    )

    const portrait = await generatePortrait(env, universe, persona.visualPrompt)

    // A retry may now own the slug. Keep the paid attempt but discard its late result.
    if (Date.now() >= reservation.expiresAt) {
      return jsonResponse({ error: 'The forge timed out. Try again to check for a saved card.' }, 504)
    }

    await PORTRAITS.put(`portraits/${slug}`, portrait.bytes, {
      httpMetadata: {
        contentType: portrait.contentType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
      customMetadata: { slug, universe, imageModel: portrait.imageModel },
    })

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

    await CACHE.put(`card:${slug}`, JSON.stringify(card), { expirationTtl: 60 * 60 * 24 * 30 })
    refund = undefined

    // Gallery maintenance must never undo a successful generation.
    ctx.waitUntil((async () => {
      const prev = await CACHE.get<string[]>('gallery:recent', 'json')
      const next = [slug, ...(prev || []).filter(s => s !== slug)].slice(0, 12)
      await CACHE.put('gallery:recent', JSON.stringify(next))
    })().catch(() => {}))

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
          limitHourly: HOURLY_IP_LIMIT,
        },
      },
      200,
      {
        'x-ratelimit-limit': String(HOURLY_IP_LIMIT),
        'x-ratelimit-remaining': String(remainingHourly),
      },
    )
  } catch (err) {
    if (refund) {
      await refund().catch(error => reportServerError(env, error, { route: '/api/forge', stage: 'refund' }))
    }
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
  const decoded = safeDecodeSegment(rawSlug)
  const slug = decoded ? decoded.replace(/\.(png|jpg|jpeg|webp)$/i, '').toLowerCase() : ''
  if (!/^[a-z0-9_-]{2,96}$/.test(slug)) {
    return new Response('Invalid OG slug', { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS } })
  }

  const ogKey = `og/v2/${slug}.png`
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

  const [card, portrait] = await Promise.all([
    loadCardBySlug(env, slug),
    loadPortraitBytes(request, env, slug),
  ])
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
  const decoded = safeDecodeSegment(rawSlug)
  const slug = decoded ? decoded.replace(/\.(png|jpg|jpeg|webp)$/i, '').toLowerCase() : ''
  if (!/^[a-z0-9_-]{2,96}$/.test(slug)) {
    return new Response('Invalid portrait slug', { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS } })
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
      headers.set('referrer-policy', 'strict-origin-when-cross-origin')
      return new Response(request.method === 'HEAD' ? null : assetRes.body, { status: 200, headers })
    }
  }

  if (env.PORTRAITS) {
    const obj = await env.PORTRAITS.get(`portraits/${slug}`)
    if (obj) {
      const headers = new Headers()
      headers.set('content-type', obj.httpMetadata?.contentType || 'image/jpeg')
      headers.set('cache-control', 'public, max-age=31536000, immutable')
      headers.set('etag', obj.httpEtag)
      const validators = request.headers.get('if-none-match')?.split(',') ?? []
      if (validators.some(tag => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === obj.httpEtag)) {
        await obj.body.cancel()
        return new Response(null, { status: 304, headers })
      }
      headers.set('x-content-type-options', 'nosniff')
      headers.set('referrer-policy', 'strict-origin-when-cross-origin')
      return new Response(request.method === 'HEAD' ? null : obj.body, { status: 200, headers })
    }
  }

  return new Response('Portrait not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS } })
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
  const [html, card] = await Promise.all([
    env.ASSETS.fetch(new Request(indexUrl)).then(response => response.text()),
    cardSlug ? loadCardBySlug(env, cardSlug) : null,
  ])

  let meta = defaultOgMeta(origin)
  let status = 200

  if (cardSlug) {
    if (card) {
      meta = cardToOgMeta(card, origin)
    } else {
      status = 404
      meta = {
        title: PAGE_TITLES.notfound,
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

  // Discover the actual hero alongside CSS and JS, including on deep links.
  const hero = cardSlug ? card : pageTitle ? null : SHOWCASE_CARDS[0]
  const rendered = injectOgMeta(html, meta, hero?.portraitUrl)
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
    const isHead = request.method === 'HEAD'
    const isRead = request.method === 'GET' || isHead
    const origin = env.PUBLIC_ORIGIN || url.origin

    // Machine-readable API spec & agent guide
    if (pathname === '/openapi.json') {
      if (!isRead) return methodNotAllowed('GET, HEAD')
      return jsonResponse(
        buildOpenApiSpec(origin, env.APP_VERSION || '1.0.0'),
        200,
        { 'cache-control': 'public, max-age=300' },
        isHead,
      )
    }

    if (pathname === '/llms.txt') {
      if (!isRead) return methodNotAllowed('GET, HEAD')
      const body = buildLlmsTxt(origin, env.APP_VERSION || '1.0.0')
      return new Response(isHead ? null : body, {
        status: 200,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'public, max-age=300',
          ...SECURITY_HEADERS,
        },
      })
    }

    // API routes
    if (pathname === '/api/health') {
      if (!isRead) return methodNotAllowed('GET, HEAD')
      return handleHealth(env, isHead)
    }

    if (pathname === '/api/config') {
      if (!isRead) return methodNotAllowed('GET, HEAD')
      return handleConfig(env, isHead)
    }

    if (pathname === '/api/universes') {
      if (!isRead) return methodNotAllowed('GET, HEAD')
      return handleUniverses(isHead)
    }

    if (pathname === '/api/gallery') {
      if (!isRead) return methodNotAllowed('GET, HEAD')
      return handleGallery(env, isHead)
    }

    if (pathname === '/api/forge') {
      if (request.method !== 'POST') {
        return methodNotAllowed('POST', 'Method not allowed. Use POST /api/forge.')
      }
      return handleForge(request, env, ctx)
    }

    if (pathname.startsWith('/api/card/')) {
      if (!isRead) return methodNotAllowed('GET, HEAD')
      const decoded = safeDecodeSegment(pathname.slice('/api/card/'.length))
      if (decoded === null) {
        return jsonResponse({ error: 'Invalid card slug encoding.' }, 400, {}, isHead)
      }
      const slug = decoded.replace(/\/+$/, '')
      const card = await loadCardBySlug(env, slug)
      if (!card) {
        return jsonResponse({ error: 'Character card not found.' }, 404, {}, isHead)
      }
      return jsonResponse({ card }, 200, { 'cache-control': 'public, max-age=60' }, isHead)
    }

    if (pathname.startsWith('/api/portrait/')) {
      if (!isRead) return methodNotAllowed('GET, HEAD')
      const rawSlug = pathname.slice('/api/portrait/'.length)
      return handlePortrait(request, env, rawSlug)
    }

    if (pathname.startsWith('/api/og/')) {
      if (!isRead) return methodNotAllowed('GET, HEAD')
      const rawSlug = pathname.slice('/api/og/'.length)
      return handleOgImage(request, env, ctx, rawSlug)
    }

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'API endpoint not found.' }, 404, {}, isHead)
    }

    // Dynamic OG-injected HTML routes
    if (pathname.startsWith('/c/') && isRead) {
      const decoded = safeDecodeSegment(pathname.slice('/c/'.length))
      const slug = (decoded ?? '').replace(/\/+$/, '')
      return serveAppHtmlWithMeta(request, env, slug || 'invalid')
    }

    if (pathname === '/' && isRead) {
      return serveAppHtmlWithMeta(request, env)
    }

    if ((pathname === '/privacy' || pathname === '/privacy/') && isRead) {
      return serveAppHtmlWithMeta(
        request,
        env,
        undefined,
        PAGE_TITLES.privacy,
        'Plain-English privacy policy for Sigil: what public GitHub and X data is read, how portraits are cached, and how IP rate limiting works.',
      )
    }

    if ((pathname === '/terms' || pathname === '/terms/') && isRead) {
      return serveAppHtmlWithMeta(
        request,
        env,
        undefined,
        PAGE_TITLES.terms,
        'Plain-English terms of use for Sigil, the Misty Step character portrait press.',
      )
    }

    // Missing bundles must never cache the SPA shell under an immutable URL.
    const asset = await env.ASSETS.fetch(request)
    if (!isRead || asset.status !== 404) return asset
    if (pathname.startsWith('/assets/')) {
      return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } })
    }
    const shell = await env.ASSETS.fetch(new Request(new URL('/index.html', url)))
    return new Response(isHead ? null : shell.body, { status: 404, headers: shell.headers })
  },
}

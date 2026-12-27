import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { describe, it, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { SHOWCASE_CARDS } from '../src/shared/showcase'
import { UNIVERSES, type CharacterCard } from '../src/shared/types'
import { fetchGallery } from '../src/client/lib/api'
import { QuotaLedger, HOURLY_IP_LIMIT } from '../src/worker/rateLimit'
import type { ForgeQuota } from '../src/worker/entry'
import worker, { type WorkerEnv } from '../src/worker/index'

type JsonSchema = Record<string, unknown>
type OpenApiDoc = {
  openapi: string
  info: { title: string; version: string }
  paths: Record<string, Record<string, Record<string, unknown>>>
  components: {
    schemas: Record<string, JsonSchema>
    headers?: Record<string, unknown>
    responses?: Record<string, unknown>
  }
}

function resolveRef(doc: OpenApiDoc, ref: string): JsonSchema {
  if (!ref.startsWith('#/')) throw new Error(`Unsupported $ref: ${ref}`)
  const parts = ref.slice(2).split('/')
  let cur: unknown = doc
  for (const part of parts) {
    cur = (cur as Record<string, unknown>)[part]
    if (cur === undefined) throw new Error(`Broken $ref: ${ref}`)
  }
  return cur as JsonSchema
}

function validateSchema(doc: OpenApiDoc, schema: JsonSchema, value: unknown, path = '$'): string[] {
  if (typeof schema.$ref === 'string') {
    return validateSchema(doc, resolveRef(doc, schema.$ref), value, path)
  }

  const errors: string[] = []

  if (schema.type !== undefined) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type]
    const matches = allowed.some((t) => {
      if (t === 'null') return value === null
      if (t === 'array') return Array.isArray(value)
      if (t === 'integer') return typeof value === 'number' && Number.isInteger(value)
      if (t === 'number') return typeof value === 'number' && Number.isFinite(value)
      if (t === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value)
      return typeof value === t
    })
    if (!matches) {
      errors.push(`${path}: expected type ${allowed.join('|')}, got ${value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value}`)
      return errors
    }
  }

  if (schema.const !== undefined && value !== schema.const) {
    errors.push(`${path}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`)
  }

  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    errors.push(`${path}: value ${JSON.stringify(value)} not in enum ${JSON.stringify(schema.enum)}`)
  }

  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      errors.push(`${path}: length ${value.length} < minLength ${schema.minLength}`)
    }
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
      errors.push(`${path}: length ${value.length} > maxLength ${schema.maxLength}`)
    }
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${path}: "${value}" does not match pattern ${schema.pattern}`)
    }
    if (schema.format === 'date-time' && Number.isNaN(Date.parse(value))) {
      errors.push(`${path}: "${value}" is not a valid date-time`)
    }
    if (schema.format === 'uri') {
      try {
        new URL(value)
      } catch {
        errors.push(`${path}: "${value}" is not a valid URI`)
      }
    }
  }

  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) {
      errors.push(`${path}: ${value} < minimum ${schema.minimum}`)
    }
    if (typeof schema.maximum === 'number' && value > schema.maximum) {
      errors.push(`${path}: ${value} > maximum ${schema.maximum}`)
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      errors.push(`${path}: length ${value.length} < minItems ${schema.minItems}`)
    }
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
      errors.push(`${path}: length ${value.length} > maxItems ${schema.maxItems}`)
    }
    if (schema.items && typeof schema.items === 'object') {
      value.forEach((item, idx) => {
        errors.push(...validateSchema(doc, schema.items as JsonSchema, item, `${path}[${idx}]`))
      })
    }
  }

  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>
    if (Array.isArray(schema.required)) {
      for (const key of schema.required as string[]) {
        if (!Object.hasOwn(obj, key)) {
          errors.push(`${path}: missing required property "${key}"`)
        }
      }
    }
    const props = (schema.properties as Record<string, JsonSchema> | undefined) ?? {}
    for (const [k, v] of Object.entries(obj)) {
      if (Object.hasOwn(props, k)) {
        errors.push(...validateSchema(doc, props[k], v, `${path}.${k}`))
      } else if (schema.additionalProperties === false) {
        errors.push(`${path}: unexpected additional property "${k}"`)
      }
    }
  }

  if (Array.isArray(schema.anyOf)) {
    const branchOk = (schema.anyOf as JsonSchema[]).some(
      (branch) => validateSchema(doc, branch, value, path).length === 0,
    )
    if (!branchOk) {
      errors.push(`${path}: failed anyOf constraint`)
    }
  }

  return errors
}

function assertMatchesSchema(doc: OpenApiDoc, schemaRef: string, value: unknown) {
  const errors = validateSchema(doc, { $ref: schemaRef }, value)
  assert.deepEqual(errors, [], `Schema validation failed for ${schemaRef}:\n${errors.join('\n')}`)
}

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

function createMemoryR2(): R2Bucket & { objects: Map<string, { body: Uint8Array; contentType: string; etag: string }> } {
  const objects = new Map<string, { body: Uint8Array; contentType: string; etag: string }>()
  return {
    objects,
    async get(key: string) {
      const item = objects.get(key)
      if (!item) return null
      return {
        body: new Response(item.body as Uint8Array<ArrayBuffer>).body,
        httpEtag: item.etag,
        httpMetadata: { contentType: item.contentType },
        async arrayBuffer() {
          return item.body.buffer.slice(item.body.byteOffset, item.body.byteOffset + item.body.byteLength)
        },
      }
    },
    async put(key: string, value: ArrayBuffer | Uint8Array, opts?: { httpMetadata?: { contentType?: string } }) {
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(value)
      objects.set(key, {
        body: bytes,
        contentType: opts?.httpMetadata?.contentType || 'application/octet-stream',
        etag: `"etag-${key}"`,
      })
    },
  } as unknown as R2Bucket & { objects: Map<string, { body: Uint8Array; contentType: string; etag: string }> }
}

function createMockAssets(): Fetcher {
  return {
    async fetch(input: RequestInfo | URL) {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url.endsWith('.jpg')) {
        return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
          status: 200,
          headers: { 'content-type': 'image/jpeg' },
        })
      }
      return new Response('<!doctype html><html><head></head><body>SPA</body></html>', {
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

function createQuotaNamespace(t: TestContext): DurableObjectNamespace<ForgeQuota> {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const ledger = new QuotaLedger({
    sql: {
      exec(query: string, ...args: string[]) {
        const rows = db.prepare(query).all(...args)
        return { one: () => rows[0], toArray: () => rows }
      },
    } as unknown as SqlStorage,
    transactionSync(fn) {
      db.exec('BEGIN')
      try {
        const result = fn()
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  })
  return {
    getByName() {
      return {
        reserve: (ipHash: string, slug: string) => ledger.reserve(ipHash, slug),
        refund: (id: string) => ledger.refund(id),
      }
    },
  } as unknown as DurableObjectNamespace<ForgeQuota>
}

describe('Headless-by-Default OpenAPI 3.1, /llms.txt, and live Worker contract', () => {
  const makeEnv = (overrides: Partial<WorkerEnv> = {}): WorkerEnv => ({
    ASSETS: createMockAssets(),
    CACHE: createMemoryKV(),
    PORTRAITS: createMemoryR2(),
    APP_VERSION: '1.0.0',
    RELEASE: 'deadbeef',
    PUBLIC_ORIGIN: 'https://sigil.mistystep.io',
    ...overrides,
  })

  it('wires /openapi.json and /llms.txt into wrangler.jsonc run_worker_first', () => {
    const wrangler = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
    assert.ok(wrangler.assets.run_worker_first.includes('/openapi.json'))
    assert.ok(wrangler.assets.run_worker_first.includes('/llms.txt'))
    assert.ok(wrangler.assets.run_worker_first.includes('/api/*'))
  })

  it('serves OpenAPI 3.1.0 at /openapi.json with explicit security on every operation', async () => {
    const env = makeEnv()
    const res = await worker.fetch(new Request('https://sigil.mistystep.io/openapi.json'), env, createExecCtx())
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type') || '', /application\/json/)
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')

    const spec = (await res.json()) as OpenApiDoc
    assert.equal(spec.openapi, '3.1.0')
    assert.equal(spec.info.version, '1.0.0')

    const expectedPaths = [
      '/api/health',
      '/api/config',
      '/api/universes',
      '/api/gallery',
      '/api/card/{slug}',
      '/api/forge',
      '/api/portrait/{slug}',
      '/api/og/{slug}',
      '/openapi.json',
      '/llms.txt',
    ]
    for (const p of expectedPaths) {
      assert.ok(spec.paths[p], `Missing path ${p} in /openapi.json`)
    }

    const opIds = new Set<string>()
    for (const [pathKey, pathItem] of Object.entries(spec.paths)) {
      for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
        const op = pathItem[method]
        if (!op) continue
        assert.ok(Array.isArray(op.security), `${method.toUpperCase()} ${pathKey} must declare explicit security`)
        assert.equal(typeof op.operationId, 'string')
        assert.ok(!opIds.has(op.operationId as string), `Duplicate operationId ${op.operationId}`)
        opIds.add(op.operationId as string)
        assert.ok(Array.isArray(op.tags) && (op.tags as unknown[]).length > 0)
      }
    }

    const headRes = await worker.fetch(
      new Request('https://sigil.mistystep.io/openapi.json', { method: 'HEAD' }),
      env,
      createExecCtx(),
    )
    assert.equal(headRes.status, 200)
    assert.equal(await headRes.text(), '')
  })

  it('serves /llms.txt as text/plain; charset=utf-8 aligned with live routes, universes, and showcase slugs', async () => {
    const env = makeEnv()
    const res = await worker.fetch(new Request('https://sigil.mistystep.io/llms.txt'), env, createExecCtx())
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'text/plain; charset=utf-8')
    const text = await res.text()

    assert.match(text, /# Sigil/)
    assert.match(text, /\/openapi\.json/)
    assert.match(text, /\/api\/health/)
    assert.match(text, /\/api\/universes/)
    assert.match(text, /\/api\/gallery/)
    assert.match(text, /\/api\/card\//)
    assert.match(text, /\/api\/forge/)
    assert.match(text, /\/api\/portrait\//)
    assert.match(text, /\/api\/og\//)
    for (const u of UNIVERSES) {
      assert.ok(text.includes(u.id), `/llms.txt missing universe ${u.id}`)
    }
    for (const c of SHOWCASE_CARDS) {
      assert.ok(text.includes(c.slug), `/llms.txt missing showcase slug ${c.slug}`)
    }

    const headRes = await worker.fetch(
      new Request('https://sigil.mistystep.io/llms.txt', { method: 'HEAD' }),
      env,
      createExecCtx(),
    )
    assert.equal(headRes.status, 200)
    assert.equal(headRes.headers.get('content-type'), 'text/plain; charset=utf-8')
    assert.equal(await headRes.text(), '')
  })

  it('validates /api/health, /api/config, /api/universes, /api/gallery, and /api/card/:slug against live OpenAPI schemas', async () => {
    const kv = createMemoryKV()
    const env = makeEnv({ CACHE: kv })
    const spec = (await (await worker.fetch(new Request('https://sigil.mistystep.io/openapi.json'), env, createExecCtx())).json()) as OpenApiDoc

    // /api/health + follow discovery links
    const healthRes = await worker.fetch(new Request('https://sigil.mistystep.io/api/health'), env, createExecCtx())
    assert.equal(healthRes.status, 200)
    const health = (await healthRes.json()) as { ok: boolean; status: string; release: string; links: { openapi: string; llms: string } }
    assertMatchesSchema(spec, '#/components/schemas/HealthResponse', health)
    assert.equal(health.ok, true)
    assert.equal(health.status, 'ok')
    assert.equal(health.release, 'deadbeef')
    assert.equal(health.links.openapi, '/openapi.json')
    assert.equal(health.links.llms, '/llms.txt')

    // Follow links advertised by /api/health
    const linkedSpecRes = await worker.fetch(new Request(`https://sigil.mistystep.io${health.links.openapi}`), env, createExecCtx())
    const linkedLlmsRes = await worker.fetch(new Request(`https://sigil.mistystep.io${health.links.llms}`), env, createExecCtx())
    assert.equal(linkedSpecRes.status, 200)
    assert.equal(linkedLlmsRes.status, 200)

    // /api/config
    const configRes = await worker.fetch(new Request('https://sigil.mistystep.io/api/config'), env, createExecCtx())
    assert.equal(configRes.status, 200)
    assertMatchesSchema(spec, '#/components/schemas/PublicConfig', await configRes.json())

    // /api/universes
    const uniRes = await worker.fetch(new Request('https://sigil.mistystep.io/api/universes'), env, createExecCtx())
    assert.equal(uniRes.status, 200)
    const uniBody = (await uniRes.json()) as { universes: Array<{ id: string }> }
    assertMatchesSchema(spec, '#/components/schemas/UniversesResponse', uniBody)
    assert.deepEqual(uniBody.universes.map((u) => u.id), UNIVERSES.map((u) => u.id))

    // /api/gallery (with a cached recent card too)
    const recentCard: CharacterCard = {
      ...SHOWCASE_CARDS[0],
      slug: 'octocat-cyberpunk-noir-1234567890abcdef',
      serial: '420',
      universe: 'cyberpunk-noir',
      portraitUrl: '/api/portrait/octocat-cyberpunk-noir-1234567890abcdef',
      shareUrl: '/c/octocat-cyberpunk-noir-1234567890abcdef',
      provenance: {
        ...SHOWCASE_CARDS[0].provenance,
        github: 'octocat',
        isShowcase: false,
      },
    }
    await kv.put(`card:${recentCard.slug}`, JSON.stringify(recentCard))
    await kv.put('gallery:recent', JSON.stringify([recentCard.slug]))

    const galleryRes = await worker.fetch(new Request('https://sigil.mistystep.io/api/gallery'), env, createExecCtx())
    assert.equal(galleryRes.status, 200)
    const galleryBody = (await galleryRes.json()) as { cards: CharacterCard[]; recent: CharacterCard[] }
    assertMatchesSchema(spec, '#/components/schemas/GalleryResponse', galleryBody)
    assert.equal(galleryBody.cards.length, 6)
    assert.equal(galleryBody.recent.length, 1)
    assert.equal(galleryBody.recent[0].slug, recentCard.slug)

    // /api/card/:slug for all showcase cards, recent card, 404, and 400 malformed encoding
    for (const card of [...SHOWCASE_CARDS, recentCard]) {
      const cardRes = await worker.fetch(
        new Request(`https://sigil.mistystep.io/api/card/${card.slug}`),
        env,
        createExecCtx(),
      )
      assert.equal(cardRes.status, 200)
      assertMatchesSchema(spec, '#/components/schemas/CardResponse', await cardRes.json())
    }

    const notFoundRes = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/card/missing-card-slug'),
      env,
      createExecCtx(),
    )
    assert.equal(notFoundRes.status, 404)
    assertMatchesSchema(spec, '#/components/schemas/ErrorResponse', await notFoundRes.json())

    const badEncodingRes = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/card/%ZZ'),
      env,
      createExecCtx(),
    )
    assert.equal(badEncodingRes.status, 400)
    assertMatchesSchema(spec, '#/components/schemas/ErrorResponse', await badEncodingRes.json())
  })

  it('validates POST /api/forge payloads (including Chrome UI payload), fresh forge rate-limit headers, and error contracts', async (t) => {
    const kv = createMemoryKV()
    const r2 = createMemoryR2()
    const quota = createQuotaNamespace(t)
    const env = makeEnv({
      CACHE: kv,
      PORTRAITS: r2,
      QUOTA: quota,
      OPENROUTER_API_KEY: 'test-key',
      AI: {
        async run() {
          return { image: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64') }
        },
      },
    })
    const spec = (await (await worker.fetch(new Request('https://sigil.mistystep.io/openapi.json'), env, createExecCtx())).json()) as OpenApiDoc

    // 1. Validate exact payloads sent by Chrome UI & headless clients against ForgeRequest schema
    const validPayloads = [
      { github: 'torvalds', x: '', universe: 'dark-high-fantasy', xContext: '' },
      { github: 'torvalds', universe: 'dark-high-fantasy' },
      { github: 'https://github.com/torvalds', universe: 'dark-high-fantasy' },
      { x: '@dan_abramov2', universe: 'silver-age-graphic-novel' },
    ]
    for (const payload of validPayloads) {
      assertMatchesSchema(spec, '#/components/schemas/ForgeRequest', payload)
      const res = await worker.fetch(
        new Request('https://sigil.mistystep.io/api/forge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
        env,
        createExecCtx(),
      )
      assert.equal(res.status, 200)
      assertMatchesSchema(spec, '#/components/schemas/ForgeResponse', await res.json())
    }

    // 2. Fresh forge with mocked fetch (zero external network / paid calls)
    const origFetch = globalThis.fetch
    t.after(() => {
      globalThis.fetch = origFetch
    })
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url.includes('openrouter.ai')) {
        return Response.json({
          choices: [{
            message: {
              content: JSON.stringify({
                characterName: 'Aria Vance',
                epithet: 'Archivist of the Glass Spire',
                characterClass: 'Level 42 Orbital Systems Mage',
                signatureRelic: {
                  name: 'The Schema Astrolabe',
                  lore: 'Maps every route and contract across the sector.',
                  repoRef: 'astrolabe',
                },
                stats: [
                  { label: 'Contract Precision', value: 96 },
                  { label: 'Zero-Overflow Grace', value: 92 },
                  { label: 'Small Talk', value: 18 },
                ],
                fatalFlaw: 'Refuses to deploy until every OpenAPI header has a test.',
                flavorQuote: 'If the spec lies, the fleet flies blind.',
                visualPrompt: 'Painted sci-fi star-navigator holding a brass astrolabe.',
              }),
            },
          }],
        })
      }
      if (url.includes('api.github.com/users/aria/repos')) {
        return Response.json([
          { name: 'astrolabe', description: 'OpenAPI verifier', language: 'TypeScript', stargazers_count: 120, fork: false },
        ])
      }
      if (url.includes('api.github.com/users/aria')) {
        return Response.json({ login: 'aria', name: 'Aria Vance', bio: 'Systems builder', followers: 42, public_repos: 7 })
      }
      return new Response('', { status: 404 })
    }) as typeof fetch

    const freshPayload = { github: 'aria', universe: 'sci-fi-space-opera' as const }
    assertMatchesSchema(spec, '#/components/schemas/ForgeRequest', freshPayload)
    const freshRes = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/forge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.10' },
        body: JSON.stringify(freshPayload),
      }),
      env,
      createExecCtx(),
    )
    assert.equal(freshRes.status, 200)
    assert.equal(freshRes.headers.get('x-ratelimit-limit'), String(HOURLY_IP_LIMIT))
    assert.equal(freshRes.headers.get('x-ratelimit-remaining'), String(HOURLY_IP_LIMIT - 1))
    const freshBody = (await freshRes.json()) as { card: CharacterCard; rateLimit?: { remainingHourly: number; limitHourly: number } }
    assertMatchesSchema(spec, '#/components/schemas/ForgeResponse', freshBody)
    assert.equal(freshBody.rateLimit?.limitHourly, HOURLY_IP_LIMIT)
    assert.equal(freshBody.rateLimit?.remainingHourly, HOURLY_IP_LIMIT - 1)

    // Verify generated portrait is fetchable via GET & HEAD /api/portrait/:slug
    const portraitRes = await worker.fetch(
      new Request(`https://sigil.mistystep.io${freshBody.card.portraitUrl}`),
      env,
      createExecCtx(),
    )
    assert.equal(portraitRes.status, 200)
    assert.equal(portraitRes.headers.get('content-type'), 'image/jpeg')
    assert.ok(portraitRes.headers.get('etag'))

    const portraitHead = await worker.fetch(
      new Request(`https://sigil.mistystep.io${freshBody.card.portraitUrl}`, { method: 'HEAD' }),
      env,
      createExecCtx(),
    )
    assert.equal(portraitHead.status, 200)
    assert.equal(await portraitHead.text(), '')

    // 3. Error contracts: 400, 413, 503
    const badReq = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/forge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ github: '', x: '', universe: 'dark-high-fantasy' }),
      }),
      env,
      createExecCtx(),
    )
    assert.equal(badReq.status, 400)
    assertMatchesSchema(spec, '#/components/schemas/ErrorResponse', await badReq.json())

    const oversizedReq = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/forge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ github: 'aria', universe: 'sci-fi-space-opera', xContext: 'a'.repeat(17 * 1024) }),
      }),
      env,
      createExecCtx(),
    )
    assert.equal(oversizedReq.status, 413)
    assertMatchesSchema(spec, '#/components/schemas/ErrorResponse', await oversizedReq.json())

    // 404 when GitHub user does not exist
    const ghMissingRes = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/forge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.11' },
        body: JSON.stringify({ github: 'no-such-user-xyz', universe: 'cyberpunk-noir' }),
      }),
      env,
      createExecCtx(),
    )
    assert.equal(ghMissingRes.status, 404)
    assertMatchesSchema(spec, '#/components/schemas/ErrorResponse', await ghMissingRes.json())

    // 409 concurrent lock & 429 quota exceeded
    const busyEnv = makeEnv({
      CACHE: kv,
      PORTRAITS: r2,
      QUOTA: {
        getByName() {
          return {
            reserve: () => ({
              allowed: false,
              status: 409,
              retryAfterSeconds: 5,
              reason: 'This portrait is being forged. Try again in a few seconds.',
            }),
            refund: () => {},
          }
        },
      } as unknown as DurableObjectNamespace<ForgeQuota>,
    })
    const conflictRes = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/forge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ x: 'busyuser', universe: 'cyberpunk-noir' }),
      }),
      busyEnv,
      createExecCtx(),
    )
    assert.equal(conflictRes.status, 409)
    assert.equal(conflictRes.headers.get('retry-after'), '5')
    assertMatchesSchema(spec, '#/components/schemas/ErrorResponse', await conflictRes.json())

    const limitedEnv = makeEnv({
      CACHE: kv,
      PORTRAITS: r2,
      QUOTA: {
        getByName() {
          return {
            reserve: () => ({
              allowed: false,
              status: 429,
              retryAfterSeconds: 1800,
              reason: 'You reached the limit of 10 fresh portraits per hour. Try again in about 30 min. Saved cards stay open.',
            }),
            refund: () => {},
          }
        },
      } as unknown as DurableObjectNamespace<ForgeQuota>,
    })
    const rateLimitedRes = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/forge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ x: 'rateuser', universe: 'cyberpunk-noir' }),
      }),
      limitedEnv,
      createExecCtx(),
    )
    assert.equal(rateLimitedRes.status, 429)
    assert.equal(rateLimitedRes.headers.get('retry-after'), '1800')
    assert.equal(rateLimitedRes.headers.get('x-ratelimit-limit'), String(HOURLY_IP_LIMIT))
    assert.equal(rateLimitedRes.headers.get('x-ratelimit-remaining'), '0')
    assertMatchesSchema(spec, '#/components/schemas/ErrorResponse', await rateLimitedRes.json())

    const noCacheRes = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/forge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ github: 'someone', universe: 'cyberpunk-noir' }),
      }),
      makeEnv({ CACHE: undefined }),
      createExecCtx(),
    )
    assert.equal(noCacheRes.status, 503)
    assertMatchesSchema(spec, '#/components/schemas/ErrorResponse', await noCacheRes.json())
  })

  it('returns clean JSON 405 on wrong methods and JSON 404 on unknown /api/* routes (never SPA HTML)', async () => {
    const env = makeEnv()
    const spec = (await (await worker.fetch(new Request('https://sigil.mistystep.io/openapi.json'), env, createExecCtx())).json()) as OpenApiDoc

    const wrongForgeMethod = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/forge', { method: 'GET' }),
      env,
      createExecCtx(),
    )
    assert.equal(wrongForgeMethod.status, 405)
    assert.equal(wrongForgeMethod.headers.get('allow'), 'POST')
    assertMatchesSchema(spec, '#/components/schemas/ErrorResponse', await wrongForgeMethod.json())

    for (const path of ['/api/health', '/api/config', '/api/universes', '/api/gallery', '/openapi.json', '/llms.txt']) {
      const res = await worker.fetch(
        new Request(`https://sigil.mistystep.io${path}`, { method: 'POST' }),
        env,
        createExecCtx(),
      )
      assert.equal(res.status, 405, `Expected 405 for POST ${path}`)
      assert.equal(res.headers.get('allow'), 'GET, HEAD')
      assertMatchesSchema(spec, '#/components/schemas/ErrorResponse', await res.json())
    }

    const unknownApi = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/does-not-exist'),
      env,
      createExecCtx(),
    )
    assert.equal(unknownApi.status, 404)
    assert.match(unknownApi.headers.get('content-type') || '', /application\/json/)
    assertMatchesSchema(spec, '#/components/schemas/ErrorResponse', await unknownApi.json())
  })

  it('preloads only the requested plate and keeps changeable HTML out of immutable storage', async () => {
    const env = makeEnv()
    const get = (path: string) => worker.fetch(new Request('https://sigil.mistystep.io' + path), env, createExecCtx())
    for (const [path, card] of [['/', SHOWCASE_CARDS[0]], [SHOWCASE_CARDS[1].shareUrl, SHOWCASE_CARDS[1]]] as const) {
      const response = await get(path)
      assert.doesNotMatch(response.headers.get('cache-control') ?? '', /immutable/)
      const links = (await response.text()).match(/<link rel="preload"[^>]+>/g)
      assert.equal(links?.length, 1)
      assert.ok(links?.[0].includes(`href="${card.portraitUrl}"`))
    }
    for (const path of ['/privacy', '/terms', '/c/expired']) {
      assert.doesNotMatch(await (await get(path)).text(), /rel="preload"/)
    }
  })

  it('revalidates immutable R2 portraits without sending the image twice', async () => {
    const bucket = createMemoryR2()
    const env = makeEnv({ PORTRAITS: bucket })
    await bucket.put('portraits/test-card', new Uint8Array([1, 2, 3]))
    const read = (validator: string, method = 'GET') => worker.fetch(
      new Request('https://sigil.mistystep.io/api/portrait/test-card', {
        method, headers: { 'If-None-Match': validator },
      }),
      env,
      createExecCtx(),
    )
    const fresh = await read('"old"')
    assert.equal(fresh.status, 200)
    assert.equal((await fresh.arrayBuffer()).byteLength, 3)
    const etag = fresh.headers.get('etag')
    assert.ok(etag)
    for (const method of ['GET', 'HEAD']) {
      for (const validator of [etag, '*', `"old", W/${etag}`]) {
        const response = await read(validator, method)
        assert.equal(response.status, 304)
        assert.equal(response.body, null)
        assert.equal(response.headers.get('etag'), etag)
        assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable')
      }
    }
  })

  it('handles /api/portrait/:slug and /api/og/:slug media and error cases cleanly', async () => {
    const r2 = createMemoryR2()
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    await r2.put('og/v2/torvalds-dark-high-fantasy.png', pngBytes, {
      httpMetadata: { contentType: 'image/png' },
    })
    const env = makeEnv({ PORTRAITS: r2 })

    const showcasePortrait = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/portrait/torvalds-dark-high-fantasy.jpg'),
      env,
      createExecCtx(),
    )
    assert.equal(showcasePortrait.status, 200)
    assert.equal(showcasePortrait.headers.get('content-type'), 'image/jpeg')

    const badPortrait = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/portrait/%ZZ'),
      env,
      createExecCtx(),
    )
    assert.equal(badPortrait.status, 400)

    const missingPortrait = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/portrait/missing-card-999'),
      env,
      createExecCtx(),
    )
    assert.equal(missingPortrait.status, 404)

    const ogCached = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/og/torvalds-dark-high-fantasy.png'),
      env,
      createExecCtx(),
    )
    assert.equal(ogCached.status, 200)
    assert.equal(ogCached.headers.get('content-type'), 'image/png')

    const ogHead = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/og/torvalds-dark-high-fantasy.png', { method: 'HEAD' }),
      env,
      createExecCtx(),
    )
    assert.equal(ogHead.status, 200)
    assert.equal(await ogHead.text(), '')

    const badOg = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/og/x'),
      env,
      createExecCtx(),
    )
    assert.equal(badOg.status, 400)

    const missingOg = await worker.fetch(
      new Request('https://sigil.mistystep.io/api/og/missing-card-999.png'),
      env,
      createExecCtx(),
    )
    assert.equal(missingOg.status, 404)
  })

  it('client fetchGallery merges recent cards without duplicating showcase cards', async (t) => {
    const origFetch = globalThis.fetch
    t.after(() => {
      globalThis.fetch = origFetch
    })
    const recentCard: CharacterCard = {
      ...SHOWCASE_CARDS[0],
      slug: 'fresh-recent-card-1234',
      serial: '777',
    }
    globalThis.fetch = (async () =>
      Response.json({
        cards: SHOWCASE_CARDS,
        recent: [SHOWCASE_CARDS[0], recentCard],
      })) as typeof fetch

    const merged = await fetchGallery()
    assert.equal(merged.length, SHOWCASE_CARDS.length + 1)
    assert.equal(merged[merged.length - 1].slug, recentCard.slug)
  })
})

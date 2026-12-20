import type { PublicConfig } from '@shared/types'
import { fetchPublicConfig } from './api'

let configCache: PublicConfig | null = null
let anonId = ''

function getAnonId(): string {
  if (anonId) return anonId
  try {
    const stored = sessionStorage.getItem('sigil.session')
    if (stored) {
      anonId = stored
      return anonId
    }
    anonId = crypto.randomUUID()
    sessionStorage.setItem('sigil.session', anonId)
  } catch {
    anonId = 'session-' + Math.random().toString(36).slice(2, 10)
  }
  return anonId
}

function parseSentryDsn(dsn: string): { envelopeUrl: string; publicKey: string } | null {
  try {
    const parsed = new URL(dsn)
    const projectId = parsed.pathname.replace(/^\/+/, '')
    if (!parsed.username || !projectId) return null
    return {
      envelopeUrl: `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`,
      publicKey: parsed.username,
    }
  } catch {
    return null
  }
}

export async function initTelemetry(): Promise<void> {
  try {
    configCache = await fetchPublicConfig()
  } catch {
    return
  }

  if (configCache.sentryDsn) {
    window.addEventListener('error', (event) => {
      void captureClientError(event.error || new Error(event.message))
    })
    window.addEventListener('unhandledrejection', (event) => {
      void captureClientError(event.reason)
    })
  }
}

export async function trackEvent(
  event: string,
  properties: Record<string, string | number | boolean | undefined> = {},
): Promise<void> {
  if (!configCache?.posthogKey) return
  const host = configCache.posthogHost.replace(/\/$/, '')
  try {
    await fetch(`${host}/capture/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        api_key: configCache.posthogKey,
        event,
        distinct_id: getAnonId(),
        properties: {
          app: 'sigil',
          version: configCache.version,
          pathname: window.location.pathname,
          ...properties,
        },
      }),
    })
  } catch {
    // Silent non-blocking analytics
  }
}

export async function captureClientError(err: unknown): Promise<void> {
  if (!configCache?.sentryDsn) return
  const target = parseSentryDsn(configCache.sentryDsn)
  if (!target) return
  const error = err instanceof Error ? err : new Error(String(err))
  const eventId = crypto.randomUUID().replace(/-/g, '')
  const header = JSON.stringify({
    event_id: eventId,
    sent_at: new Date().toISOString(),
    dsn: configCache.sentryDsn,
  })
  const payload = JSON.stringify({
    event_id: eventId,
    timestamp: Math.floor(Date.now() / 1000),
    platform: 'javascript',
    level: 'error',
    release: configCache.version,
    tags: { app: 'sigil', surface: 'client' },
    exception: {
      values: [{ type: error.name || 'Error', value: error.message.slice(0, 500) }],
    },
  })
  try {
    await fetch(target.envelopeUrl, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${target.publicKey}, sentry_client=sigil-web/1.0`,
      },
      body: `${header}\n{"type":"event"}\n${payload}`,
    })
  } catch {
    // Silent non-blocking reporting
  }
}

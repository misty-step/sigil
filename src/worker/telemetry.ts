export interface TelemetryEnv {
  POSTHOG_KEY?: string
  POSTHOG_HOST?: string
  SENTRY_DSN?: string
  APP_VERSION?: string
  RELEASE?: string
}

/**
 * Fires a lightweight, cookieless server-side PostHog event when POSTHOG_KEY is configured.
 * Never throws and never sends raw IP addresses or secrets.
 */
export async function captureServerEvent(
  env: TelemetryEnv,
  event: string,
  distinctId: string,
  properties: Record<string, string | number | boolean | undefined> = {},
): Promise<void> {
  if (!env.POSTHOG_KEY) return
  const host = (env.POSTHOG_HOST || 'https://us.i.posthog.com').replace(/\/$/, '')
  try {
    await fetch(`${host}/capture/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(3000),
      body: JSON.stringify({
        api_key: env.POSTHOG_KEY,
        event,
        distinct_id: distinctId,
        properties: {
          app: 'sigil',
          version: env.APP_VERSION || '1.0.0',
          release: env.RELEASE || 'dev',
          ...properties,
        },
      }),
    })
  } catch {
    // Non-blocking telemetry
  }
}

function parseSentryDsn(dsn: string): { envelopeUrl: string; publicKey: string } | null {
  try {
    const parsed = new URL(dsn)
    const projectId = parsed.pathname.replace(/^\/+/, '')
    if (!parsed.username || !projectId) return null
    const envelopeUrl = `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`
    return { envelopeUrl, publicKey: parsed.username }
  } catch {
    return null
  }
}

/**
 * Ships a lightweight Sentry envelope when SENTRY_DSN is configured.
 */
export async function reportServerError(
  env: TelemetryEnv,
  err: unknown,
  context: Record<string, string> = {},
): Promise<void> {
  if (!env.SENTRY_DSN) return
  const target = parseSentryDsn(env.SENTRY_DSN)
  if (!target) return

  const error = err instanceof Error ? err : new Error(String(err))
  const eventId = crypto.randomUUID().replace(/-/g, '')
  const sentAt = new Date().toISOString()

  const header = JSON.stringify({
    event_id: eventId,
    sent_at: sentAt,
    dsn: env.SENTRY_DSN,
  })
  const itemHeader = JSON.stringify({ type: 'event' })
  const payload = JSON.stringify({
    event_id: eventId,
    timestamp: Math.floor(Date.now() / 1000),
    platform: 'javascript',
    level: 'error',
    release: env.RELEASE || env.APP_VERSION || '1.0.0',
    tags: { app: 'sigil', ...context },
    exception: {
      values: [
        {
          type: error.name || 'Error',
          value: error.message.slice(0, 500),
        },
      ],
    },
  })

  try {
    await fetch(target.envelopeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${target.publicKey}, sentry_client=sigil-worker/1.0`,
      },
      signal: AbortSignal.timeout(3000),
      body: `${header}\n${itemHeader}\n${payload}`,
    })
  } catch {
    // Non-blocking telemetry
  }
}

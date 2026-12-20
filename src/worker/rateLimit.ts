export interface RateLimitResult {
  allowed: boolean
  retryAfterSeconds: number
  remainingHourly: number
  limitHourly: number
  reason?: string
}

export const HOURLY_IP_LIMIT = 6
export const DAILY_IP_LIMIT = 18
export const GLOBAL_DAILY_LIMIT = 250

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Checks and increments strict per-IP and global generation quotas in KV.
 * Raw IP addresses are hashed with a daily/salt scope before storage so no PII is retained.
 */
export async function checkAndConsumeGenerationLimit(
  kv: KVNamespace | undefined,
  clientIp: string,
  salt = 'sigil-rl-v1',
  now = Date.now(),
): Promise<RateLimitResult> {
  if (!kv) {
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remainingHourly: HOURLY_IP_LIMIT - 1,
      limitHourly: HOURLY_IP_LIMIT,
    }
  }

  const hourBucket = Math.floor(now / 3_600_000)
  const dayBucket = Math.floor(now / 86_400_000)
  const ipHash = (await sha256Hex(`${salt}:${dayBucket}:${clientIp || 'unknown'}`)).slice(0, 24)

  const hourKey = `rl:ip:h:${hourBucket}:${ipHash}`
  const dayKey = `rl:ip:d:${dayBucket}:${ipHash}`
  const globalKey = `rl:global:d:${dayBucket}`

  const [hourRaw, dayRaw, globalRaw] = await Promise.all([
    kv.get(hourKey),
    kv.get(dayKey),
    kv.get(globalKey),
  ])

  const hourCount = Number.parseInt(hourRaw || '0', 10) || 0
  const dayCount = Number.parseInt(dayRaw || '0', 10) || 0
  const globalCount = Number.parseInt(globalRaw || '0', 10) || 0

  if (globalCount >= GLOBAL_DAILY_LIMIT) {
    const nextDayMs = (dayBucket + 1) * 86_400_000
    return {
      allowed: false,
      retryAfterSeconds: Math.max(60, Math.ceil((nextDayMs - now) / 1000)),
      remainingHourly: 0,
      limitHourly: HOURLY_IP_LIMIT,
      reason: 'The forge hit its daily studio limit. Cached gallery cards stay open — check back soon.',
    }
  }

  if (hourCount >= HOURLY_IP_LIMIT) {
    const nextHourMs = (hourBucket + 1) * 3_600_000
    return {
      allowed: false,
      retryAfterSeconds: Math.max(30, Math.ceil((nextHourMs - now) / 1000)),
      remainingHourly: 0,
      limitHourly: HOURLY_IP_LIMIT,
      reason: `You can forge up to ${HOURLY_IP_LIMIT} fresh portraits per hour. Cached handles still load immediately.`,
    }
  }

  if (dayCount >= DAILY_IP_LIMIT) {
    const nextDayMs = (dayBucket + 1) * 86_400_000
    return {
      allowed: false,
      retryAfterSeconds: Math.max(60, Math.ceil((nextDayMs - now) / 1000)),
      remainingHourly: 0,
      limitHourly: HOURLY_IP_LIMIT,
      reason: `Daily limit of ${DAILY_IP_LIMIT} fresh portraits reached for this connection. Try again tomorrow.`,
    }
  }

  await Promise.all([
    kv.put(hourKey, String(hourCount + 1), { expirationTtl: 3700 }),
    kv.put(dayKey, String(dayCount + 1), { expirationTtl: 86_500 }),
    kv.put(globalKey, String(globalCount + 1), { expirationTtl: 86_500 }),
  ])

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingHourly: Math.max(0, HOURLY_IP_LIMIT - (hourCount + 1)),
    limitHourly: HOURLY_IP_LIMIT,
  }
}

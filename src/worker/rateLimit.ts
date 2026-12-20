export interface RateLimitCheck {
  allowed: boolean
  retryAfterSeconds: number
  remainingHourly: number
  limitHourly: number
  reason?: string
  keys?: {
    hourKey: string
    dayKey: string
    globalKey: string
    hourCount: number
    dayCount: number
    globalCount: number
  }
}

export const HOURLY_IP_LIMIT = 10
export const DAILY_IP_LIMIT = 30
export const GLOBAL_DAILY_LIMIT = 300

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function formatWait(seconds: number): string {
  if (seconds < 90) {
    const s = Math.max(15, Math.round(seconds))
    return `about ${s} seconds`
  }
  const mins = Math.max(1, Math.ceil(seconds / 60))
  if (mins < 90) {
    return mins === 1 ? 'about 1 minute' : `about ${mins} minutes`
  }
  const hours = Math.max(1, Math.round(mins / 60))
  return hours === 1 ? 'about 1 hour' : `about ${hours} hours`
}

/**
 * Read-only pre-check against per-IP hourly/daily and global daily quotas in KV.
 * Raw IP addresses are hashed with a daily/salt scope before lookup so no PII is retained.
 */
export async function checkGenerationLimit(
  kv: KVNamespace | undefined,
  clientIp: string,
  salt = 'sigil-rl-v2',
  now = Date.now(),
): Promise<RateLimitCheck> {
  if (!kv) {
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remainingHourly: HOURLY_IP_LIMIT,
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
    const retryAfterSeconds = Math.max(60, Math.ceil((nextDayMs - now) / 1000))
    return {
      allowed: false,
      retryAfterSeconds,
      remainingHourly: 0,
      limitHourly: HOURLY_IP_LIMIT,
      reason: `The forge hit its daily studio limit. Try again in ${formatWait(retryAfterSeconds)} — saved gallery cards stay open.`,
    }
  }

  if (hourCount >= HOURLY_IP_LIMIT) {
    const nextHourMs = (hourBucket + 1) * 3_600_000
    const retryAfterSeconds = Math.max(30, Math.ceil((nextHourMs - now) / 1000))
    return {
      allowed: false,
      retryAfterSeconds,
      remainingHourly: 0,
      limitHourly: HOURLY_IP_LIMIT,
      reason: `You reached the limit of ${HOURLY_IP_LIMIT} fresh portraits per hour. Try again in ${formatWait(retryAfterSeconds)} — previously forged handles still open right away.`,
    }
  }

  if (dayCount >= DAILY_IP_LIMIT) {
    const nextDayMs = (dayBucket + 1) * 86_400_000
    const retryAfterSeconds = Math.max(60, Math.ceil((nextDayMs - now) / 1000))
    return {
      allowed: false,
      retryAfterSeconds,
      remainingHourly: 0,
      limitHourly: HOURLY_IP_LIMIT,
      reason: `Daily limit of ${DAILY_IP_LIMIT} fresh portraits reached for this connection. Try again in ${formatWait(retryAfterSeconds)}.`,
    }
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingHourly: Math.max(0, HOURLY_IP_LIMIT - hourCount),
    limitHourly: HOURLY_IP_LIMIT,
    keys: { hourKey, dayKey, globalKey, hourCount, dayCount, globalCount },
  }
}

/**
 * Increments the per-IP and global generation counters ONLY after a fresh card succeeds,
 * so typos and upstream errors never burn a visitor's quota.
 */
export async function recordGenerationSuccess(
  kv: KVNamespace | undefined,
  check: RateLimitCheck,
): Promise<number> {
  if (!kv || !check.keys) {
    return Math.max(0, check.remainingHourly - 1)
  }
  const { hourKey, dayKey, globalKey, hourCount, dayCount, globalCount } = check.keys
  await Promise.all([
    kv.put(hourKey, String(hourCount + 1), { expirationTtl: 3700 }),
    kv.put(dayKey, String(dayCount + 1), { expirationTtl: 86_500 }),
    kv.put(globalKey, String(globalCount + 1), { expirationTtl: 86_500 }),
  ])
  return Math.max(0, HOURLY_IP_LIMIT - (hourCount + 1))
}

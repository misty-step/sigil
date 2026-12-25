export const HOURLY_IP_LIMIT = 10
export const DAILY_IP_LIMIT = 30
export const GLOBAL_DAILY_LIMIT = 300

const HOUR = 3_600_000
const DAY = 24 * HOUR
const FORGE_LOCK_MS = 5 * 60_000

export type Reservation =
  | { allowed: true; id: string; expiresAt: number; remainingHourly: number }
  | { allowed: false; status: 409 | 429; retryAfterSeconds: number; reason: string }

export async function ipFingerprint(ip: string, salt: string, now = Date.now()): Promise<string> {
  const input = new TextEncoder().encode(`${salt}:${Math.floor(now / DAY)}:${ip}`)
  const digest = await crypto.subtle.digest('SHA-256', input)
  return [...new Uint8Array(digest, 0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function limited(message: string, waitMs: number): Reservation {
  const seconds = Math.ceil(waitMs / 1000)
  const minutes = Math.ceil(seconds / 60)
  const wait = minutes < 90 ? `${minutes} min` : `${Math.ceil(minutes / 60)} hr`
  return {
    allowed: false,
    status: 429,
    retryAfterSeconds: seconds,
    reason: `${message} Try again in about ${wait}. Saved cards stay open.`,
  }
}

// One row per paid attempt, including work in progress. A success keeps its
// reservation. Only the owner of a failed attempt can remove that exact row.
export class QuotaLedger {
  constructor(private readonly storage: Pick<DurableObjectStorage, 'sql' | 'transactionSync'>) {
    storage.sql.exec(`CREATE TABLE IF NOT EXISTS reservations (
      id TEXT PRIMARY KEY, slug TEXT UNIQUE, ip TEXT NOT NULL, started INTEGER NOT NULL
    )`)
  }

  reserve(ip: string, slug: string, now = Date.now()): Reservation {
    const day = now - now % DAY
    const hour = now - now % HOUR
    const lockCutoff = now - FORGE_LOCK_MS
    const { sql } = this.storage
    return this.storage.transactionSync(() => {
      // Keep late-night locks across midnight, without charging the new day.
      sql.exec('DELETE FROM reservations WHERE started < ? AND started <= ?', day, lockCutoff)
      // A crashed Worker may already have incurred a charge. Free only the slug.
      sql.exec('UPDATE reservations SET slug = NULL WHERE slug = ? AND started <= ?', slug, lockCutoff)
      if (sql.exec('SELECT 1 FROM reservations WHERE slug = ?', slug).toArray().length) {
        return {
          allowed: false,
          status: 409,
          retryAfterSeconds: 5,
          reason: 'This portrait is being forged. Try again in a few seconds.',
        }
      }

      const counts = sql.exec<{ total: number; daily: number; hourly: number }>(
        `SELECT count(*) AS total,
                count(CASE WHEN ip = ? THEN 1 END) AS daily,
                count(CASE WHEN ip = ? AND started >= ? THEN 1 END) AS hourly
         FROM reservations WHERE started >= ?`,
        ip, ip, hour, day,
      ).one()
      if (counts.total >= GLOBAL_DAILY_LIMIT) {
        return limited('The forge hit its daily studio limit.', day + DAY - now)
      }
      if (counts.daily >= DAILY_IP_LIMIT) {
        return limited(`Daily limit of ${DAILY_IP_LIMIT} fresh portraits reached.`, day + DAY - now)
      }
      if (counts.hourly >= HOURLY_IP_LIMIT) {
        return limited(`You reached the limit of ${HOURLY_IP_LIMIT} fresh portraits per hour.`, hour + HOUR - now)
      }

      const id = crypto.randomUUID()
      sql.exec('INSERT INTO reservations (id, slug, ip, started) VALUES (?, ?, ?, ?)', id, slug, ip, now)
      return {
        allowed: true,
        id,
        expiresAt: now + FORGE_LOCK_MS,
        remainingHourly: HOURLY_IP_LIMIT - counts.hourly - 1,
      }
    })
  }

  refund(id: string): void {
    this.storage.sql.exec('DELETE FROM reservations WHERE id = ?', id)
  }
}

import type { CharacterCard, ForgeRequest, ForgeResponse, PublicConfig } from '@shared/types'

export class ApiError extends Error {
  readonly status: number
  readonly retryAfter?: number
  constructor(status: number, message: string, retryAfter?: number) {
    super(message)
    this.status = status
    this.retryAfter = retryAfter
  }
}

export async function fetchGallery(): Promise<CharacterCard[]> {
  const res = await fetch('/api/gallery', { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new ApiError(res.status, 'Could not load showcase gallery.')
  const data = (await res.json()) as { cards: CharacterCard[]; recent?: CharacterCard[] }
  const seen = new Set(data.cards.map((c) => c.slug))
  const merged = [...data.cards]
  for (const item of data.recent ?? []) {
    if (!seen.has(item.slug)) {
      seen.add(item.slug)
      merged.push(item)
    }
  }
  return merged
}

export async function fetchCard(slug: string): Promise<CharacterCard> {
  const res = await fetch(`/api/card/${encodeURIComponent(slug)}`, {
    headers: { Accept: 'application/json' },
  })
  const data = (await res.json().catch(() => ({}))) as { card?: CharacterCard; error?: string }
  if (!res.ok || !data.card) {
    throw new ApiError(res.status, data.error || 'Character card not found.')
  }
  return data.card
}

export async function forgeCard(payload: ForgeRequest): Promise<ForgeResponse> {
  const res = await fetch('/api/forge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = (await res.json().catch(() => ({}))) as ForgeResponse & { error?: string }
  if (!res.ok || !data.card) {
    const retryAfterHeader = res.headers.get('retry-after')
    const retryAfter = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : undefined
    throw new ApiError(
      res.status,
      data.error || 'The forge hit a snag. Try again in a moment.',
      Number.isFinite(retryAfter) ? retryAfter : undefined,
    )
  }
  return data
}

export async function fetchPublicConfig(): Promise<PublicConfig> {
  const res = await fetch('/api/config', { headers: { Accept: 'application/json' } })
  if (!res.ok) {
    return {
      version: '1.0.0',
      posthogKey: null,
      posthogHost: 'https://us.i.posthog.com',
      sentryDsn: null,
    }
  }
  return (await res.json()) as PublicConfig
}

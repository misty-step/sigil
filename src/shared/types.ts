export type UniverseId =
  | 'sci-fi-space-opera'
  | 'dark-high-fantasy'
  | 'silver-age-graphic-novel'
  | 'cyberpunk-noir'

export interface UniverseSpec {
  id: UniverseId
  label: string
  shortLabel: string
  tagline: string
  plateAccent: string
  artDirection: string
}

export const UNIVERSES: readonly UniverseSpec[] = [
  {
    id: 'sci-fi-space-opera',
    label: 'Sci-Fi Space Opera',
    shortLabel: 'Space Opera',
    tagline: 'Star-guild regalia, orbital telemetry, gilded astrolabes',
    plateAccent: '#F09B4B',
    artDirection:
      'retro-futurist painted sci-fi space opera book cover illustration (Moebius and classic paperback guild aesthetic), luminous nebula rim light, ornate star-navigator regalia, stylized illustrated character archetype, never a photorealistic likeness of a living person',
  },
  {
    id: 'dark-high-fantasy',
    label: 'Dark High Fantasy',
    shortLabel: 'High Fantasy',
    tagline: 'Candlelit grimoires, weathered iron, ancient oaths',
    plateAccent: '#F07154',
    artDirection:
      'lush oil-painted dark high fantasy collectible card illustration, dramatic chiaroscuro candlelight, weathered brass and obsidian relics, cloaked or armored mythic archetype, painterly brushwork, never a photorealistic likeness of a living person',
  },
  {
    id: 'silver-age-graphic-novel',
    label: 'Silver-Age Graphic Novel',
    shortLabel: 'Graphic Novel',
    tagline: 'Heavy brush ink, halftone dots, bold heroic drama',
    plateAccent: '#F26B4E',
    artDirection:
      'bold 1960s silver-age comic book cover illustration, expressive brush inks, printed Ben-Day halftone shading, warm vermilion, ochre, and cobalt palette, stylized costumed comic archetype, never a photorealistic likeness of a living person',
  },
  {
    id: 'cyberpunk-noir',
    label: 'Cyberpunk Noir',
    shortLabel: 'Cyberpunk Noir',
    tagline: 'Rain-slicked sodium light, analog decks, shadow intrigue',
    plateAccent: '#7EA2FF',
    artDirection:
      'moody rain-soaked neo-noir cyberpunk painted graphic illustration, sodium-vapor amber and cool cyan reflections, weathered trench coat and glowing analog cyberdeck, dramatic shadow framing, stylized fictional character archetype, never a photorealistic likeness of a living person',
  },
] as const

export const UNIVERSE_BY_ID: Record<UniverseId, UniverseSpec> = Object.fromEntries(
  UNIVERSES.map((u) => [u.id, u]),
) as Record<UniverseId, UniverseSpec>

export interface CardStat {
  label: string
  value: number
}

export interface SignatureRelic {
  name: string
  lore: string
  repoRef?: string
}

export interface RepoHighlight {
  name: string
  description: string
  language: string
  stars: number
}

export type XLookupStatus = 'none' | 'fetched' | 'boosted' | 'fetched_and_boosted' | 'blocked'

export interface CardProvenance {
  github?: string
  x?: string
  xStatus: XLookupStatus
  xNote?: string
  followers?: number
  publicRepos?: number
  languages: string[]
  topRepos: RepoHighlight[]
  recentCommitCount?: number
  recentCommits?: string[]
  synthesisModel: string
  imageModel: string
  cached: boolean
  isShowcase?: boolean
}

export interface CharacterCard {
  slug: string
  serial: string
  universe: UniverseId
  characterName: string
  epithet: string
  characterClass: string
  signatureRelic: SignatureRelic
  stats: [CardStat, CardStat, CardStat]
  fatalFlaw: string
  flavorQuote: string
  visualPrompt: string
  portraitUrl: string
  shareUrl: string
  createdAt: string
  provenance: CardProvenance
}

export interface ForgeRequest {
  github?: string
  x?: string
  universe: UniverseId
  xContext?: string
}

export interface ForgeResponse {
  card: CharacterCard
  rateLimit?: {
    remainingHourly: number
    limitHourly: number
  }
}

export interface PublicConfig {
  version: string
  posthogKey: string | null
  posthogHost: string
  sentryDsn: string | null
}

const GITHUB_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/
const X_RE = /^[a-zA-Z0-9_]{1,15}$/

export function sanitizeHandle(raw: string | undefined): string {
  if (typeof raw !== 'string') return ''
  let s = raw.trim()
  s = s.replace(/^https?:\/\/(www\.)?(github\.com|x\.com|twitter\.com)\//i, '')
  s = s.replace(/^@+/, '')
  s = s.split(/[/?#]/)[0] || ''
  return s.trim()
}

export function canonicalXHandle(raw?: string): string {
  const x = sanitizeHandle(raw).toLowerCase()
  return X_RE.test(x) ? x : ''
}

export const X_CONTEXT_LIMIT = 1200

export function cleanProfileText(raw: string, limit = X_CONTEXT_LIMIT): string {
  return raw.normalize('NFC')
    .replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, limit)
    .replace(/[\ud800-\udbff]$/, '')
    .trimEnd()
}

export function validateForgeInput(raw: Partial<ForgeRequest>): {
  ok: true
  value: { github: string; x: string; universe: UniverseId; xContext: string }
} | {
  ok: false
  error: string
} {
  if (!raw || typeof raw !== 'object' ||
      [raw.github, raw.x, raw.xContext].some(value => value !== undefined && typeof value !== 'string')) {
    return { ok: false, error: 'Handles and pasted X context must be text.' }
  }
  const github = sanitizeHandle(raw.github).toLowerCase()
  const x = canonicalXHandle(raw.x)
  const universe = raw.universe
  const xContext = cleanProfileText(raw.xContext ?? '')

  if (!github && !x) {
    return { ok: false, error: 'Enter a GitHub username, an X handle, or both to forge a card.' }
  }
  if (github && !GITHUB_RE.test(github)) {
    return {
      ok: false,
      error: 'GitHub usernames use letters, numbers, or single hyphens (up to 39 characters).',
    }
  }
  if (sanitizeHandle(raw.x) && !x) {
    return {
      ok: false,
      error: 'X handles use letters, numbers, or underscores (up to 15 characters).',
    }
  }
  if (typeof universe !== 'string' || !Object.hasOwn(UNIVERSE_BY_ID, universe)) {
    return { ok: false, error: 'Choose one of the four genre universes.' }
  }

  return { ok: true, value: { github, x, universe, xContext } }
}

export function formatHandleSummary(github?: string, x?: string): string {
  const parts: string[] = []
  if (github) parts.push(`gh/${github}`)
  if (x) parts.push(`@${x}`)
  return parts.join(' · ') || 'unknown'
}

export function buildDeterministicSlug(
  github: string,
  x: string,
  universe: UniverseId,
  fingerprint = '',
): string {
  const base = github && x && github !== x ? `${github}-${x}` : github || x
  const safeBase = base.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'wanderer'
  const suffix = fingerprint ? `-${fingerprint.slice(0, 16)}` : ''
  return `${safeBase}-${universe}${suffix}`
}

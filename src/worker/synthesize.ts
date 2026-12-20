import {
  UNIVERSE_BY_ID,
  type CardStat,
  type SignatureRelic,
  type UniverseId,
} from '../shared/types'
import type { GitHubDossier } from './github'
import type { XDossier } from './xLookup'

export interface SynthesizedPersona {
  characterName: string
  epithet: string
  characterClass: string
  signatureRelic: SignatureRelic
  stats: [CardStat, CardStat, CardStat]
  fatalFlaw: string
  flavorQuote: string
  visualPrompt: string
  synthesisModel: string
}

const SYNTHESIS_MODEL = 'google/gemini-helium'

function clampStat(n: unknown): number {
  const num = Number(n)
  if (!Number.isFinite(num)) return 50
  return Math.max(1, Math.min(99, Math.round(num)))
}

function cleanLine(value: unknown, fallback: string, maxLen: number): string {
  const str = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  return (str || fallback).slice(0, maxLen)
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim()
  try {
    return JSON.parse(trimmed) as Record<string, unknown>
  } catch {
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>
    }
    throw new Error('Model returned non-JSON persona payload')
  }
}

export function buildSynthesisPrompt(
  universe: UniverseId,
  github: GitHubDossier | null,
  x: XDossier,
): string {
  const spec = UNIVERSE_BY_ID[universe]

  const sections: string[] = []
  if (github) {
    sections.push(`GitHub Profile:
- Username: @${github.login} (${github.name})
- Bio: ${github.bio || 'none'}
- Company: ${github.company || 'independent'} | Location: ${github.location || 'unspecified'}
- Public Reach: ${github.followers} followers, ${github.publicRepos} public repositories
- Primary Languages: ${github.languages.join(', ') || 'polyglot'}
- Top Repositories: ${
      github.topRepos.length > 0
        ? github.topRepos
            .map(
              (r) =>
                `${r.name} (${r.language}, ${r.stars} stars)${r.description ? `: ${r.description}` : ''}`,
            )
            .join(' | ')
        : 'none listed'
    }
- Recent Public Commits / PRs: ${
      github.recentCommits.length > 0
        ? github.recentCommits.join(' | ')
        : 'no recent public commit messages'
    }`)
  }

  if (x.handle || x.pastedContext) {
    const xLines = [
      `X Handle: ${x.handle ? `@${x.handle}` : 'none'}`,
      `X Signal Status: ${x.status}`,
    ]
    if (x.displayName) xLines.push(`X Display Name: ${x.displayName}`)
    if (x.bio) xLines.push(`X Bio: ${x.bio}`)
    if (x.posts.length > 0) xLines.push(`Recent Public X Posts: ${x.posts.join(' || ')}`)
    if (x.pastedContext) xLines.push(`User-Provided X Bio / Posts Booster: ${x.pastedContext}`)
    if (x.status === 'blocked') {
      xLines.push(
        'Important: X blocked unauthenticated post lookup, so weave the @handle itself into the character identity honestly without inventing fake direct quotes from unseen posts.',
      )
    }
    sections.push(`X Presence:\n${xLines.map((l) => `- ${l}`).join('\n')}`)
  }

  return `You are the Master Lorewriter of Sigil, forging a hilarious, razor-sharp, affectionate collectible character card grounded strictly in the real dossier below.

Chosen Universe: ${spec.label}
Art Direction: ${spec.artDirection}

${sections.join('\n\n')}

Output strictly valid JSON with these exact keys:
{
  "characterName": string,
  "epithet": string,
  "characterClass": string,
  "signatureRelic": { "name": string, "lore": string, "repoRef": string },
  "stats": [
    { "label": string, "value": integer 1-99 },
    { "label": string, "value": integer 1-99 },
    { "label": string, "value": integer 1-99 }
  ],
  "fatalFlaw": string,
  "flavorQuote": string,
  "visualPrompt": string
}

Craft Rules:
1. Be genuinely witty, dramatic, and eerily grounded in their REAL repos, languages, commits, bio, or X posts/handle. Never use generic filler.
2. Lengths:
   - characterName: their real name or dramatic handle form (max 30 chars)
   - epithet: 3-6 dramatic words (max 56 chars)
   - characterClass: 2-4 mythic/genre words (max 38 chars)
   - signatureRelic.name: 2-5 words (max 42 chars)
   - signatureRelic.lore: 1 crisp sentence referencing an actual repo, commit, or X post (max 125 chars)
   - signatureRelic.repoRef: exact repo name if GitHub data exists, else "@handle"
   - stats: 3 witty, specific labels (max 22 chars each). Give strong contrast — make at least one stat hilariously low or weirdly obsessive!
   - fatalFlaw: 1 sharp, affectionate, funny sentence (max 125 chars)
   - flavorQuote: 1 punchy in-universe sentence without surrounding quotation marks (max 115 chars)
   - visualPrompt: 2-3 vivid sentences describing a stylized vertical 3:4 portrait painting in the ${spec.label} style depicting a fictional mythic/genre character archetype holding or surrounded by imagery inspired by their relic and repos. IMPORTANT: make it clearly stylized painted/illustrated character art (never a photorealistic photo of a living human). Center the figure in the upper two-thirds with rich atmospheric lighting, and include ZERO text, ZERO letters, ZERO numbers, ZERO watermarks, and ZERO card borders inside the image.`
}

export async function synthesizeCharacter(
  openrouterApiKey: string,
  universe: UniverseId,
  github: GitHubDossier | null,
  x: XDossier,
  fetcher: typeof fetch = fetch,
): Promise<SynthesizedPersona> {
  if (!openrouterApiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured on this Worker.')
  }

  const prompt = buildSynthesisPrompt(universe, github, x)
  const res = await fetcher('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${openrouterApiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://sigil.mistystep.io',
      'X-Title': 'Sigil Character Press',
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model: SYNTHESIS_MODEL,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
      reasoning: { effort: 'low' },
      max_tokens: 1500,
    }),
  })

  const body = (await res.json().catch(() => ({}))) as {
    model?: string
    error?: { message?: string }
    choices?: Array<{ message?: { content?: string } }>
  }

  if (!res.ok) {
    throw new Error(
      `Character synthesis failed (HTTP ${res.status}): ${body?.error?.message || res.statusText}`,
    )
  }

  const rawContent = body?.choices?.[0]?.message?.content
  if (!rawContent) {
    throw new Error('Character synthesis returned an empty response.')
  }

  const parsed = extractJsonObject(rawContent)
  const fallbackName = github?.name || x.displayName || (x.handle ? `@${x.handle}` : 'The Wanderer')
  const rawRelic = (parsed.signatureRelic ?? {}) as Record<string, unknown>
  const rawStats = Array.isArray(parsed.stats) ? parsed.stats : []

  if (rawStats.length < 3) {
    throw new Error('Character synthesis returned fewer than 3 flavor stats.')
  }

  const stats: [CardStat, CardStat, CardStat] = [0, 1, 2].map((idx) => {
    const item = (rawStats[idx] ?? {}) as Record<string, unknown>
    return {
      label: cleanLine(item.label, `Trait ${idx + 1}`, 24),
      value: clampStat(item.value),
    }
  }) as [CardStat, CardStat, CardStat]

  const visualPrompt = cleanLine(
    parsed.visualPrompt,
    `${UNIVERSE_BY_ID[universe].artDirection}. Dramatic vertical 3:4 stylized character portrait of ${fallbackName}, zero text or borders.`,
    900,
  )

  return {
    characterName: cleanLine(parsed.characterName, fallbackName, 36),
    epithet: cleanLine(parsed.epithet, 'Architect of Uncharted Code', 64),
    characterClass: cleanLine(parsed.characterClass, 'Mythic Builder', 44),
    signatureRelic: {
      name: cleanLine(rawRelic.name, 'The Uncommitted Artifact', 48),
      lore: cleanLine(rawRelic.lore, 'Forged in late-night commits and quiet obsession.', 140),
      repoRef: cleanLine(rawRelic.repoRef, github?.topRepos[0]?.name || '', 48) || undefined,
    },
    stats,
    fatalFlaw: cleanLine(
      parsed.fatalFlaw,
      'Cannot resist rewriting one more subsystem at 2 a.m.',
      140,
    ),
    flavorQuote: cleanLine(parsed.flavorQuote, 'It compiles cleanly in this universe.', 130).replace(
      /^["“”]+|["“”]+$/g,
      '',
    ),
    visualPrompt,
    synthesisModel: body.model || SYNTHESIS_MODEL,
  }
}

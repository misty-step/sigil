import type { RepoHighlight } from '../shared/types'

export interface GitHubDossier {
  login: string
  name: string
  bio: string
  company: string
  location: string
  blog: string
  twitterUsername: string
  followers: number
  publicRepos: number
  createdAt: string
  topRepos: RepoHighlight[]
  languages: string[]
  recentCommits: string[]
}

export class UpstreamLookupError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

interface GitHubUserPayload {
  login: string
  name?: string | null
  bio?: string | null
  company?: string | null
  location?: string | null
  blog?: string | null
  twitter_username?: string | null
  followers?: number
  public_repos?: number
  created_at?: string
}

interface GitHubRepoPayload {
  name: string
  full_name?: string
  description?: string | null
  language?: string | null
  stargazers_count?: number
  fork?: boolean
}

interface GitHubCommitPayload {
  commit?: {
    message?: string
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
}

function buildApiHeaders(githubToken?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': 'sigil-mistystep-io/1.0',
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  if (githubToken) {
    headers.Authorization = `Bearer ${githubToken}`
  }
  return headers
}

/**
 * Parses GitHub's official public Atom activity feed (https://github.com/{username}.atom)
 * for verbatim recent commit messages and pushed repositories without consuming api.github.com quota.
 */
export function parseAtomCommits(xml: string): { commits: string[]; repos: string[] } {
  const commits: string[] = []
  const repos: string[] = []
  const seenRepos = new Set<string>()
  const seenCommits = new Set<string>()

  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)]
  for (const m of entries) {
    const entry = m[1]
    const titleRaw = (entry.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1] || ''
    const title = decodeHtmlEntities(titleRaw).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
    const repoMatch = title.match(/\bpushed\s+([^\s]+)$/i) || title.match(/\bin\s+([^\s]+)$/i)
    const repoShort = repoMatch ? repoMatch[1].split('/').pop() || repoMatch[1] : ''
    if (repoShort && !seenRepos.has(repoShort)) {
      seenRepos.add(repoShort)
      repos.push(repoShort)
    }

    const contentRaw = (entry.match(/<content[^>]*>([\s\S]*?)<\/content>/) || [])[1] || ''
    const decoded = decodeHtmlEntities(contentRaw)
    const quotes = [...decoded.matchAll(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/g)]
    for (const q of quotes) {
      const msg = q[1]
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 95)
      if (!msg || msg.startsWith('Merge pull request')) continue
      const formatted = repoShort ? `${repoShort}: ${msg}` : msg
      if (!seenCommits.has(formatted)) {
        seenCommits.add(formatted)
        commits.push(formatted)
      }
      if (commits.length >= 6) break
    }
    if (commits.length >= 6) break
  }

  return { commits, repos }
}

async function fetchAtomActivity(
  username: string,
  fetcher: typeof fetch,
): Promise<{ commits: string[]; repos: string[] }> {
  try {
    const res = await fetcher(`https://github.com/${encodeURIComponent(username)}.atom`, {
      headers: {
        'User-Agent': 'sigil-mistystep-io/1.0',
        Accept: 'application/atom+xml, application/xml, text/xml',
      },
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return { commits: [], repos: [] }
    const xml = await res.text()
    return parseAtomCommits(xml)
  } catch {
    return { commits: [], repos: [] }
  }
}

async function fetchRepoRecentCommits(
  fullName: string,
  headers: Record<string, string>,
  fetcher: typeof fetch,
): Promise<string[]> {
  const parts = fullName.split('/')
  if (parts.length !== 2) return []
  const repoShort = parts[1]
  try {
    const res = await fetcher(
      `https://api.github.com/repos/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}/commits?per_page=4`,
      { headers, signal: AbortSignal.timeout(5000) },
    )
    if (!res.ok) return []
    const items = (await res.json().catch(() => [])) as GitHubCommitPayload[]
    if (!Array.isArray(items)) return []
    const lines: string[] = []
    for (const item of items) {
      const firstLine = (item?.commit?.message ?? '').split('\n')[0].trim().slice(0, 95)
      if (firstLine && !firstLine.startsWith('Merge pull request')) {
        lines.push(`${repoShort}: ${firstLine}`)
      }
      if (lines.length >= 4) break
    }
    return lines
  } catch {
    return []
  }
}

/**
 * Fallback when api.github.com hits shared Cloudflare PoP rate limits (403/429):
 * reads the public GitHub profile page and public Atom activity feed directly.
 */
async function fetchPublicProfileFallback(
  username: string,
  atom: { commits: string[]; repos: string[] },
  fetcher: typeof fetch,
): Promise<GitHubDossier> {
  const res = await fetcher(`https://github.com/${encodeURIComponent(username)}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; SigilBot/1.0; +https://sigil.mistystep.io)',
      Accept: 'text/html',
    },
    signal: AbortSignal.timeout(8000),
  })

  if (res.status === 404) {
    throw new UpstreamLookupError(
      404,
      `Could not find a public GitHub profile for "${username}". Check the spelling or forge with an X handle instead.`,
    )
  }
  if (!res.ok) {
    throw new UpstreamLookupError(
      503,
      'GitHub public API rate limit reached right now. Try again in a minute.',
    )
  }

  const html = await res.text()
  const titleMatch = html.match(/<title>([^<]+)<\/title>/)
  let name = username
  if (titleMatch) {
    const rawTitle = decodeHtmlEntities(titleMatch[1])
    const paren = rawTitle.match(/\(([^)]+)\)/)
    if (paren?.[1]) name = paren[1].trim()
  }

  const bioMatch =
    html.match(/data-bio-text="([^"]*)"/) ||
    html.match(/class="p-note user-profile-bio[^>]*>[\s\S]*?<div[^>]*>([\s\S]*?)<\/div>/)
  const bio = bioMatch
    ? decodeHtmlEntities(bioMatch[1]).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 220)
    : ''

  const pinnedRepos = [...html.matchAll(/<span class="repo"[^>]*>([\s\S]*?)<\/span>/g)]
    .map((m) => decodeHtmlEntities(m[1]).replace(/<[^>]+>/g, '').trim())
    .filter(Boolean)

  const langs = [
    ...new Set(
      [...html.matchAll(/itemprop="programmingLanguage">([^<]+)<\/span>/g)]
        .map((m) => decodeHtmlEntities(m[1]).trim())
        .filter(Boolean),
    ),
  ].slice(0, 4)

  const repoNames = [...new Set([...pinnedRepos, ...atom.repos])].slice(0, 6)
  const topRepos: RepoHighlight[] = repoNames.map((r, i) => ({
    name: r,
    description: '',
    language: langs[i % Math.max(1, langs.length)] || 'Code',
    stars: 0,
  }))

  return {
    login: username,
    name,
    bio,
    company: '',
    location: '',
    blog: '',
    twitterUsername: '',
    followers: 0,
    publicRepos: repoNames.length,
    createdAt: '',
    topRepos,
    languages: langs,
    recentCommits: atom.commits.slice(0, 6),
  }
}

export async function fetchGitHubDossier(
  username: string,
  githubToken?: string,
  fetcher: typeof fetch = fetch,
): Promise<GitHubDossier> {
  const encoded = encodeURIComponent(username)
  let activeHeaders = buildApiHeaders(githubToken)

  let [userRes, reposRes, atom] = await Promise.all([
    fetcher(`https://api.github.com/users/${encoded}`, {
      headers: activeHeaders,
      signal: AbortSignal.timeout(8000),
    }),
    fetcher(`https://api.github.com/users/${encoded}/repos?sort=pushed&per_page=15&type=owner`, {
      headers: activeHeaders,
      signal: AbortSignal.timeout(8000),
    }),
    fetchAtomActivity(username, fetcher),
  ])

  // If an optional configured token expired or was revoked, retry publicly without auth.
  if (userRes.status === 401 && githubToken) {
    activeHeaders = buildApiHeaders(undefined)
    ;[userRes, reposRes] = await Promise.all([
      fetcher(`https://api.github.com/users/${encoded}`, {
        headers: activeHeaders,
        signal: AbortSignal.timeout(8000),
      }),
      fetcher(`https://api.github.com/users/${encoded}/repos?sort=pushed&per_page=15&type=owner`, {
        headers: activeHeaders,
        signal: AbortSignal.timeout(8000),
      }),
    ])
  }

  if (userRes.status === 404) {
    throw new UpstreamLookupError(
      404,
      `Could not find a public GitHub profile for "${username}". Check the spelling or forge with an X handle instead.`,
    )
  }

  // If shared Cloudflare PoP egress hits api.github.com's unauthenticated rate limit,
  // gracefully read the real public GitHub profile + Atom commit feed instead of failing 503.
  if (userRes.status === 403 || userRes.status === 429) {
    return fetchPublicProfileFallback(username, atom, fetcher)
  }

  if (!userRes.ok) {
    throw new UpstreamLookupError(
      502,
      `GitHub returned HTTP ${userRes.status} while reading "${username}".`,
    )
  }

  const user = (await userRes.json()) as GitHubUserPayload
  const rawRepos = reposRes.ok ? ((await reposRes.json().catch(() => [])) as GitHubRepoPayload[]) : []
  const nonForks = (Array.isArray(rawRepos) ? rawRepos : []).filter((r) => !r.fork)
  const ownedRepos = nonForks.length > 0 ? nonForks : Array.isArray(rawRepos) ? rawRepos : []
  const sortedRepos = ownedRepos
    .slice()
    .sort((a, b) => (b.stargazers_count ?? 0) - (a.stargazers_count ?? 0))

  const topRepos: RepoHighlight[] = sortedRepos.slice(0, 6).map((r) => ({
    name: r.name,
    description: (r.description ?? '').trim().slice(0, 140),
    language: r.language || 'Code',
    stars: r.stargazers_count ?? 0,
  }))

  const langCounts = new Map<string, number>()
  for (const r of sortedRepos) {
    if (r.language) {
      langCounts.set(r.language, (langCounts.get(r.language) ?? 0) + 1)
    }
  }
  const languages = [...langCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([lang]) => lang)
    .slice(0, 4)

  const recentCommits = [...atom.commits]
  // If Atom feed had fewer than 2 commits, fetch commits on the top recently pushed repo
  if (recentCommits.length < 2 && ownedRepos.length > 0) {
    const targetFull = ownedRepos[0].full_name || `${user.login}/${ownedRepos[0].name}`
    const fetched = await fetchRepoRecentCommits(targetFull, activeHeaders, fetcher)
    for (const msg of fetched) {
      if (!recentCommits.includes(msg) && recentCommits.length < 6) {
        recentCommits.push(msg)
      }
    }
  }

  return {
    login: user.login,
    name: (user.name || user.login).trim(),
    bio: (user.bio ?? '').trim().slice(0, 220),
    company: (user.company ?? '').trim().slice(0, 80),
    location: (user.location ?? '').trim().slice(0, 80),
    blog: (user.blog ?? '').trim().slice(0, 120),
    twitterUsername: (user.twitter_username ?? '').trim().replace(/^@+/, ''),
    followers: user.followers ?? 0,
    publicRepos: user.public_repos ?? 0,
    createdAt: user.created_at ?? '',
    topRepos,
    languages,
    recentCommits: recentCommits.slice(0, 6),
  }
}

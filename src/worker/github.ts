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
  description?: string | null
  language?: string | null
  stargazers_count?: number
  fork?: boolean
  topics?: string[]
}

interface GitHubEventPayload {
  type?: string
  repo?: { name?: string }
  payload?: {
    commits?: Array<{ message?: string }>
    pull_request?: { title?: string }
  }
}

function buildHeaders(githubToken?: string): Record<string, string> {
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

async function fetchBundle(
  encoded: string,
  headers: Record<string, string>,
  fetcher: typeof fetch,
): Promise<[Response, Response, Response]> {
  return Promise.all([
    fetcher(`https://api.github.com/users/${encoded}`, {
      headers,
      signal: AbortSignal.timeout(8000),
    }),
    fetcher(`https://api.github.com/users/${encoded}/repos?sort=pushed&per_page=20&type=owner`, {
      headers,
      signal: AbortSignal.timeout(8000),
    }),
    fetcher(`https://api.github.com/users/${encoded}/events/public?per_page=20`, {
      headers,
      signal: AbortSignal.timeout(8000),
    }),
  ])
}

export async function fetchGitHubDossier(
  username: string,
  githubToken?: string,
  fetcher: typeof fetch = fetch,
): Promise<GitHubDossier> {
  const encoded = encodeURIComponent(username)
  let [userRes, reposRes, eventsRes] = await fetchBundle(
    encoded,
    buildHeaders(githubToken),
    fetcher,
  )

  // If an optional configured token expired or was revoked, retry publicly without auth.
  if (userRes.status === 401 && githubToken) {
    ;[userRes, reposRes, eventsRes] = await fetchBundle(encoded, buildHeaders(undefined), fetcher)
  }

  if (userRes.status === 404) {
    throw new UpstreamLookupError(
      404,
      `Could not find a public GitHub profile for "${username}". Check the spelling or forge with an X handle instead.`,
    )
  }
  if (userRes.status === 403 || userRes.status === 429) {
    throw new UpstreamLookupError(
      503,
      'GitHub public API rate limit reached right now. Try again in a minute.',
    )
  }
  if (!userRes.ok) {
    throw new UpstreamLookupError(
      502,
      `GitHub returned HTTP ${userRes.status} while reading "${username}".`,
    )
  }

  const user = (await userRes.json()) as GitHubUserPayload
  const rawRepos = reposRes.ok ? ((await reposRes.json().catch(() => [])) as GitHubRepoPayload[]) : []
  const rawEvents = eventsRes.ok
    ? ((await eventsRes.json().catch(() => [])) as GitHubEventPayload[])
    : []

  const nonForks = (Array.isArray(rawRepos) ? rawRepos : []).filter((r) => !r.fork)
  const sortedRepos = (nonForks.length > 0 ? nonForks : Array.isArray(rawRepos) ? rawRepos : [])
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

  const recentCommits: string[] = []
  for (const ev of Array.isArray(rawEvents) ? rawEvents : []) {
    const repoShort = ev.repo?.name?.split('/').pop() || ev.repo?.name || 'repo'
    if (ev.type === 'PushEvent' && Array.isArray(ev.payload?.commits)) {
      for (const c of ev.payload.commits.slice(0, 2)) {
        const line = (c.message ?? '').split('\n')[0].trim().slice(0, 95)
        if (line) recentCommits.push(`${repoShort}: ${line}`)
      }
    } else if (ev.type === 'PullRequestEvent' && ev.payload?.pull_request?.title) {
      recentCommits.push(`${repoShort} PR: ${ev.payload.pull_request.title.slice(0, 85)}`)
    }
    if (recentCommits.length >= 6) break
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
    recentCommits,
  }
}

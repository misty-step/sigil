import { canonicalXHandle, cleanProfileText, type XLookupStatus } from '../shared/types'

export interface XDossier {
  handle: string
  displayName: string
  bio: string
  posts: string[]
  pastedContext: string
  status: XLookupStatus
  note: string
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function parseSyndicationHtml(html: string): { displayName: string; bio: string; posts: string[] } {
  const nextDataMatch = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/,
  )
  if (nextDataMatch) {
    try {
      const parsed = JSON.parse(nextDataMatch[1]) as {
        props?: {
          pageProps?: {
            timeline?: {
              entries?: Array<{
                content?: {
                  tweet?: {
                    full_text?: string
                    text?: string
                    user?: { name?: string; description?: string }
                  }
                }
              }>
            }
          }
        }
      }
      const entries = parsed?.props?.pageProps?.timeline?.entries ?? []
      let displayName = ''
      let bio = ''
      const posts: string[] = []
      for (const entry of entries) {
        const tweet = entry?.content?.tweet
        if (!tweet) continue
        if (!displayName && tweet.user?.name) displayName = tweet.user.name.trim()
        if (!bio && tweet.user?.description) bio = tweet.user.description.trim()
        const text = (tweet.full_text || tweet.text || '').replace(/\s+/g, ' ').trim()
        if (text && posts.length < 5) {
          posts.push(text.slice(0, 220))
        }
      }
      if (displayName || bio || posts.length > 0) {
        return { displayName, bio, posts }
      }
    } catch {
      // Fall through to lightweight text extraction
    }
  }
  return { displayName: '', bio: '', posts: [] }
}

/**
 * Attempts real public X profile/posts lookup without bypassing auth controls.
 * When X blocks unauthenticated scrapes, reports status honestly and combines
 * with any optional user-pasted bio/posts booster so the X handle is never ignored.
 */
export async function lookupXProfile(
  handle: string,
  pastedContext: string,
  fetcher: typeof fetch = fetch,
): Promise<XDossier> {
  const cleanHandle = canonicalXHandle(handle)
  const cleanPasted = cleanProfileText(pastedContext)

  if (!cleanHandle) {
    return {
      handle: '',
      displayName: '',
      bio: '',
      posts: [],
      pastedContext: cleanPasted,
      status: cleanPasted ? 'boosted' : 'none',
      note: cleanPasted ? 'Included pasted X context.' : '',
    }
  }

  let displayName = ''
  let bio = ''
  let posts: string[] = []

  // 1. Try X's public syndication timeline endpoint
  try {
    const res = await fetcher(
      `https://syndication.twitter.com/srv/timeline-profile/screen-name/${encodeURIComponent(cleanHandle)}`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; SigilBot/1.0; +https://sigil.mistystep.io)',
          Accept: 'text/html,application/json',
        },
        signal: AbortSignal.timeout(3500),
      },
    )
    if (res.ok) {
      const html = await res.text()
      const parsed = parseSyndicationHtml(html)
      displayName = cleanProfileText(parsed.displayName, 80)
      bio = cleanProfileText(parsed.bio, 320)
      posts = parsed.posts
    }
  } catch {
    // Public endpoint blocked or timed out; fall through cleanly
  }

  // 2. Fallback: public oEmbed metadata check (returns author_name if available)
  if (!displayName && posts.length === 0) {
    try {
      const oembedRes = await fetcher(
        `https://publish.twitter.com/oembed?url=${encodeURIComponent(`https://x.com/${cleanHandle}`)}&omit_script=true`,
        {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(2500),
        },
      )
      if (oembedRes.ok) {
        const data = (await oembedRes.json()) as { author_name?: string; html?: string }
        if (data.author_name && data.author_name.toLowerCase() !== cleanHandle.toLowerCase()) {
          displayName = cleanProfileText(data.author_name, 80)
        }
        const text = data.html ? stripHtml(data.html) : ''
        if (text && text.length > 25 && !/Tweets by/i.test(text)) {
          posts.push(text.slice(0, 220))
        }
      }
    } catch {
      // Blocked or unavailable
    }
  }

  const fetchedSomething = Boolean(bio || posts.length > 0 || displayName)

  if (fetchedSomething && cleanPasted) {
    return {
      handle: cleanHandle,
      displayName,
      bio,
      posts,
      pastedContext: cleanPasted,
      status: 'fetched_and_boosted',
      note: `Read public X metadata for @${cleanHandle} and blended your pasted posts.`,
    }
  }

  if (fetchedSomething) {
    return {
      handle: cleanHandle,
      displayName,
      bio,
      posts,
      pastedContext: '',
      status: 'fetched',
      note: `Read public X profile signals for @${cleanHandle}.`,
    }
  }

  if (cleanPasted) {
    return {
      handle: cleanHandle,
      displayName: '',
      bio: '',
      posts: [],
      pastedContext: cleanPasted,
      status: 'boosted',
      note: `X blocked live unauthenticated lookup for @${cleanHandle}, so we forged from your pasted X bio/posts.`,
    }
  }

  return {
    handle: cleanHandle,
    displayName: '',
    bio: '',
    posts: [],
    pastedContext: '',
    status: 'blocked',
    note: `X blocked live unauthenticated scraping for @${cleanHandle}. We forged directly around @${cleanHandle} — paste a bio or 2 recent posts anytime to sharpen the lore.`,
  }
}

import { UNIVERSE_BY_ID, type CharacterCard } from '../shared/types'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export interface OgMeta {
  title: string
  description: string
  imageUrl: string
  canonicalUrl: string
  cardType?: 'summary_large_image' | 'summary'
}

export function cardToOgMeta(card: CharacterCard, origin: string): OgMeta {
  const universe = UNIVERSE_BY_ID[card.universe]?.label || 'Sigil'
  const title = `${card.characterName} — ${card.epithet} | Sigil`
  const description = `${card.characterClass} (${universe}). Relic: ${card.signatureRelic.name}. "${card.flavorQuote}"`
  return {
    title,
    description: description.slice(0, 200),
    imageUrl: `${origin}/api/og/${encodeURIComponent(card.slug)}.png`,
    canonicalUrl: `${origin}/c/${encodeURIComponent(card.slug)}`,
    cardType: 'summary_large_image',
  }
}

export function defaultOgMeta(origin: string, showcaseSlug = 'torvalds-dark-high-fantasy'): OgMeta {
  return {
    title: 'Sigil — Dramatic X & GitHub Character Portrait Press',
    description:
      'Enter an X handle or GitHub username, choose a genre universe, and forge a custom collectible character card with live AI lore and original portrait art.',
    imageUrl: `${origin}/api/og/${encodeURIComponent(showcaseSlug)}.png`,
    canonicalUrl: `${origin}/`,
    cardType: 'summary_large_image',
  }
}

export function injectOgMeta(html: string, meta: OgMeta, portraitUrl?: string): string {
  const title = escapeHtml(meta.title)
  const desc = escapeHtml(meta.description)
  const img = escapeHtml(meta.imageUrl)
  const url = escapeHtml(meta.canonicalUrl)
  const cardType = meta.cardType || 'summary_large_image'

  const tags = [
    ...(portraitUrl ? [`<link rel="preload" as="image" fetchpriority="high" href="${escapeHtml(portraitUrl)}" />`] : []),
    `<title>${title}</title>`,
    `<meta name="description" content="${desc}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Sigil" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${desc}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${img}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="${cardType}" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${desc}" />`,
    `<meta name="twitter:image" content="${img}" />`,
  ].join('\n    ')

  const markerRe = /<!--\s*SIGIL_OG_META_START\s*-->[\s\S]*?<!--\s*SIGIL_OG_META_END\s*-->/
  if (markerRe.test(html)) {
    return html.replace(
      markerRe,
      () => `<!-- SIGIL_OG_META_START -->\n    ${tags}\n    <!-- SIGIL_OG_META_END -->`,
    )
  }

  return html.replace('</head>', () => `    ${tags}\n  </head>`)
}

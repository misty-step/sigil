import type { CharacterCard } from './types'

export const PAGE_TITLES = {
  studio: 'Sigil — Dramatic X & GitHub Character Portrait Press',
  privacy: 'Privacy Policy — Sigil',
  terms: 'Terms of Use — Sigil',
  notfound: 'This sigil burned off — Sigil',
}

export function cardTitle(card: CharacterCard): string {
  return `${card.characterName} — ${card.epithet} | Sigil`
}

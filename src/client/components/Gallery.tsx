import React, { useState } from 'react'
import { formatHandleSummary, UNIVERSE_BY_ID, UNIVERSES, type CharacterCard, type UniverseId } from '@shared/types'

interface GalleryProps {
  cards: CharacterCard[]
  activeSlug: string
  onSelectCard: (card: CharacterCard) => void
}

export function Gallery({ cards, activeSlug, onSelectCard }: GalleryProps) {
  const [filter, setFilter] = useState<'all' | UniverseId>('all')

  const visible = filter === 'all' ? cards : cards.filter((c) => c.universe === filter)

  return (
    <section id="gallery" className="gallery-section" aria-labelledby="gallery-heading">
      <div className="gallery-header">
        <div className="gallery-title-group">
          <h2 id="gallery-heading" className="gallery-heading">
            Showcase gallery
          </h2>
          <p className="gallery-subtitle">
            Forged from real public repositories and live AI lore. Pick any plate to inspect, download, or remix.
          </p>
        </div>

        <div className="gallery-filters" role="tablist" aria-label="Filter showcase by universe">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            className={`filter-pill ${filter === 'all' ? 'is-active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All
          </button>
          {UNIVERSES.map((u) => (
            <button
              key={u.id}
              type="button"
              role="tab"
              aria-selected={filter === u.id}
              className={`filter-pill ${filter === u.id ? 'is-active' : ''}`}
              onClick={() => setFilter(u.id)}
            >
              {u.shortLabel}
            </button>
          ))}
        </div>
      </div>

      <div className="gallery-grid">
        {visible.map((card) => {
          const universe = UNIVERSE_BY_ID[card.universe]
          const isCurrent = card.slug === activeSlug
          return (
            <button
              key={card.slug}
              type="button"
              className={`gallery-card ${isCurrent ? 'is-current' : ''}`}
              onClick={() => onSelectCard(card)}
              aria-haspopup="dialog"
              aria-pressed={isCurrent}
            >
              <div className="gallery-card-media">
                <img
                  src={card.portraitUrl}
                  alt={`${card.characterName} — ${card.epithet}`}
                  loading="lazy"
                  fetchPriority="low"
                  decoding="async"
                />
                <span className="gallery-card-serial">#{card.serial}</span>
              </div>
              <div className="gallery-card-meta">
                <div className="gallery-card-top">
                  <span className="gallery-card-universe">{universe?.shortLabel}</span>
                  <span className="gallery-card-handle">
                    {formatHandleSummary(card.provenance.github, card.provenance.x)}
                  </span>
                </div>
                <h3 className="gallery-card-name">{card.characterName}</h3>
                <p className="gallery-card-epithet">{card.epithet}</p>
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}

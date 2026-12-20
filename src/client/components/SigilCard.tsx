import React, { useEffect, useRef, useState } from 'react'
import { formatHandleSummary, UNIVERSE_BY_ID, type CharacterCard } from '@shared/types'
import { downloadCardPng } from '../lib/exportPng'
import { trackEvent } from '../lib/telemetry'
import { ActionIcon } from './SigilMark'

interface SigilCardProps {
  card: CharacterCard
  isForging: boolean
  forgingStep: string
  onOpenBoosterForCard?: (card: CharacterCard) => void
}

export function SigilCard({ card, isForging, forgingStep, onOpenBoosterForCard }: SigilCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null)
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 24, active: false })
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [downloadState, setDownloadState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const [reducedMotion, setReducedMotion] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReducedMotion(mq.matches)
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    setCopyState('idle')
    setDownloadState('idle')
  }, [card.slug])

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || isForging || e.pointerType !== 'mouse') return
    const el = cardRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    const ry = (px - 0.5) * 9
    const rx = (0.5 - py) * 9
    setTilt({
      rx: Math.max(-5.5, Math.min(5.5, rx)),
      ry: Math.max(-5.5, Math.min(5.5, ry)),
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
      active: true,
    })
  }

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 24, active: false })
  }

  const handleDownload = async () => {
    if (downloadState === 'busy') return
    setDownloadState('busy')
    try {
      await downloadCardPng(card)
      setDownloadState('done')
      void trackEvent('card_downloaded_png', { slug: card.slug, universe: card.universe })
      setTimeout(() => setDownloadState('idle'), 2600)
    } catch {
      setDownloadState('error')
      setTimeout(() => setDownloadState('idle'), 3000)
    }
  }

  const handleCopyShare = async () => {
    const shareHref = `${window.location.origin}${card.shareUrl}`
    try {
      await navigator.clipboard.writeText(shareHref)
      setCopyState('copied')
      void trackEvent('card_copied_link', { slug: card.slug, universe: card.universe })
      setTimeout(() => setCopyState('idle'), 2600)
    } catch {
      setCopyState('failed')
      setTimeout(() => setCopyState('idle'), 2600)
    }
  }

  const universe = UNIVERSE_BY_ID[card.universe]
  const shareUrlAbsolute =
    typeof window !== 'undefined' ? `${window.location.origin}${card.shareUrl}` : `https://sigil.mistystep.io${card.shareUrl}`
  const postOnXUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(
    `${card.characterName} — ${card.epithet} (${universe?.label || 'Sigil'}). Forged on Sigil:`,
  )}&url=${encodeURIComponent(shareUrlAbsolute)}`

  const cardStyle = reducedMotion
    ? undefined
    : ({
        '--tilt-rx': `${tilt.rx.toFixed(2)}deg`,
        '--tilt-ry': `${tilt.ry.toFixed(2)}deg`,
        '--sheen-x': `${tilt.gx}%`,
        '--sheen-y': `${tilt.gy}%`,
        '--plate-accent': universe?.plateAccent || '#E85B3A',
      } as React.CSSProperties)

  return (
    <div className="card-stage">
      <div className="card-perspective">
        <article
          ref={cardRef}
          data-calm
          className={`sigil-card ${tilt.active ? 'is-tilting' : ''} ${isForging ? 'is-forging' : ''}`}
          style={{
            ...cardStyle,
            ['--plate-accent' as string]: universe?.plateAccent || '#E85B3A',
          }}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          aria-label={`${card.characterName}, ${card.epithet}`}
        >
          <div className="sigil-card-plate">
            <div className="sigil-card-art-wrap">
              <img
                src={card.portraitUrl}
                alt={`Illustrated ${universe?.label || ''} character portrait for ${card.characterName}`}
                className="sigil-card-portrait"
                decoding="async"
              />
              <div className="sigil-card-top-scrim" aria-hidden="true" />
              <div className="sigil-card-bottom-scrim" aria-hidden="true" />

              <div className="sigil-card-header">
                <div className="sigil-card-header-left">
                  <span className="sigil-card-universe">{universe?.label}</span>
                  <span className="sigil-card-handles">
                    {formatHandleSummary(card.provenance.github, card.provenance.x)}
                  </span>
                </div>
                <span className="sigil-card-serial">#{card.serial}</span>
              </div>

              <div className="sigil-card-identity">
                <span className="sigil-card-class">{card.characterClass}</span>
                <h2 className="sigil-card-name">{card.characterName}</h2>
                <p className="sigil-card-epithet">{card.epithet}</p>
              </div>
            </div>
            <div className="sigil-card-sheen" aria-hidden="true" />

            <div className="sigil-card-body">

              <div className="sigil-card-stats" aria-label="Character stats">
                {card.stats.map((stat) => (
                  <div key={stat.label} className="sigil-stat">
                    <div className="sigil-stat-row">
                      <span className="sigil-stat-label">{stat.label}</span>
                      <span className="sigil-stat-value">{String(stat.value).padStart(2, '0')}</span>
                    </div>
                    <div className="sigil-stat-track" aria-hidden="true">
                      <div className="sigil-stat-fill" style={{ width: `${stat.value}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="sigil-card-relic">
                <span className="sigil-card-subhead">
                  Relic · {card.signatureRelic.name}
                </span>
                <p className="sigil-card-relic-lore">{card.signatureRelic.lore}</p>
              </div>

              <div className="sigil-card-flaw">
                <span className="sigil-card-subhead">Fatal Flaw</span>
                <p className="sigil-card-flaw-text">{card.fatalFlaw}</p>
              </div>

              <blockquote className="sigil-card-quote">“{card.flavorQuote}”</blockquote>

              <div className="sigil-card-foot">
                <span>sigil.mistystep.io</span>
                <span>
                  {card.provenance.languages.slice(0, 3).join(' · ') || 'Public archive'}
                </span>
              </div>
            </div>

            {isForging && (
              <div className="sigil-card-veil" role="status" aria-live="polite">
                <div className="sigil-veil-inner">
                  <div className="sigil-veil-pulse" aria-hidden="true" />
                  <p className="sigil-veil-title">Setting the plate…</p>
                  <p className="sigil-veil-step">{forgingStep}</p>
                </div>
              </div>
            )}
          </div>
        </article>
      </div>

      <div className="card-actions">
        <button
          type="button"
          className="sigil-btn-solid"
          onClick={handleDownload}
          disabled={isForging || downloadState === 'busy'}
        >
          <ActionIcon name={downloadState === 'done' ? 'check' : 'download'} />
          <span>
            {downloadState === 'busy'
              ? 'Rendering PNG…'
              : downloadState === 'done'
                ? 'PNG Saved'
                : downloadState === 'error'
                  ? 'Export Failed'
                  : 'Download PNG'}
          </span>
        </button>

        <button
          type="button"
          className="sigil-btn-outline"
          onClick={handleCopyShare}
          disabled={isForging}
        >
          <ActionIcon name={copyState === 'copied' ? 'check' : 'copy'} />
          <span>
            {copyState === 'copied'
              ? 'Link Copied'
              : copyState === 'failed'
                ? 'Copy Failed'
                : 'Copy Share Link'}
          </span>
        </button>

        <a
          href={postOnXUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="sigil-btn-outline"
          onClick={() => void trackEvent('card_share_x_clicked', { slug: card.slug })}
        >
          <ActionIcon name="share" />
          <span>Post on X</span>
        </a>
      </div>

      {card.provenance.x &&
        card.provenance.xStatus === 'blocked' &&
        !card.provenance.isShowcase &&
        onOpenBoosterForCard && (
          <div className="card-x-notice" role="status">
            <p>
              X blocked unauthenticated lookups for <strong>@{card.provenance.x}</strong>. Paste
              their bio or 2 posts to sharpen this card’s voice.
            </p>
            <button
              type="button"
              className="card-x-notice-btn"
              onClick={() => onOpenBoosterForCard(card)}
            >
              Add X posts
            </button>
          </div>
        )}

      <div className="card-provenance-strip">
        {card.provenance.topRepos.length > 0 && (
          <span>
            Grounded in{' '}
            {card.provenance.topRepos
              .slice(0, 3)
              .map((r) => r.name)
              .join(', ')}
          </span>
        )}
        <span>
          {card.provenance.cached ? 'Cached edition' : 'Fresh pressing'}
        </span>
      </div>
    </div>
  )
}

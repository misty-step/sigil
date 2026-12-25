import React from 'react'
import { UNIVERSES, X_CONTEXT_LIMIT, type UniverseId } from '@shared/types'

interface ForgeFormProps {
  github: string
  xHandle: string
  universe: UniverseId
  xContext: string
  showBooster: boolean
  isForging: boolean
  error: string | null
  onGithubChange: (val: string) => void
  onXHandleChange: (val: string) => void
  onUniverseChange: (val: UniverseId) => void
  onXContextChange: (val: string) => void
  onToggleBooster: () => void
  onSubmit: (e: React.FormEvent) => void
  onQuickTry: (github: string, x: string, universe: UniverseId) => void
}

const QUICK_PICKS: ReadonlyArray<{ label: string; github: string; x: string; universe: UniverseId }> = [
  { label: 'torvalds', github: 'torvalds', x: '', universe: 'dark-high-fantasy' },
  { label: 'mitchellh', github: 'mitchellh', x: 'mitchellh', universe: 'sci-fi-space-opera' },
  { label: 'gaearon', github: 'gaearon', x: 'dan_abramov2', universe: 'silver-age-graphic-novel' },
  { label: 'rauchg', github: 'rauchg', x: 'rauchg', universe: 'cyberpunk-noir' },
]

export function ForgeForm({
  github,
  xHandle,
  universe,
  xContext,
  showBooster,
  isForging,
  error,
  onGithubChange,
  onXHandleChange,
  onUniverseChange,
  onXContextChange,
  onToggleBooster,
  onSubmit,
  onQuickTry,
}: ForgeFormProps) {
  const canSubmit = !isForging

  return (
    <form className="forge-panel" data-calm onSubmit={onSubmit} noValidate>
      <div className="forge-inputs">
        <div className="forge-field">
          <label htmlFor="sigil-github" className="forge-label">
            GitHub username
          </label>
          <div className="forge-input-wrap">
            <span className="forge-prefix" aria-hidden="true">
              gh/
            </span>
            <input
              id="sigil-github"
              name="github"
              type="text"
              inputMode="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="torvalds"
              value={github}
              onChange={(e) => onGithubChange(e.target.value)}
              disabled={isForging}
              className="forge-input"
            />
          </div>
        </div>

        <div className="forge-field">
          <label htmlFor="sigil-x" className="forge-label">
            X handle
          </label>
          <div className="forge-input-wrap">
            <span className="forge-prefix" aria-hidden="true">
              @
            </span>
            <input
              id="sigil-x"
              name="x"
              type="text"
              inputMode="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="rauchg"
              value={xHandle}
              onChange={(e) => onXHandleChange(e.target.value)}
              disabled={isForging}
              className="forge-input"
            />
          </div>
        </div>
      </div>

      <div className="forge-booster-row">
        <button
          type="button"
          className="forge-booster-toggle"
          onClick={onToggleBooster}
          aria-expanded={showBooster}
          aria-controls="sigil-x-booster"
        >
          {showBooster ? 'Hide X bio & posts booster' : 'Paste X bio or recent posts (optional)'}
        </button>
      </div>

      {showBooster && (
        <div id="sigil-x-booster" className="forge-field forge-booster-panel">
          <label htmlFor="sigil-x-context" className="forge-label">
            X bio or 1–3 recent posts
          </label>
          <textarea
            id="sigil-x-context"
            name="xContext"
            rows={3}
            maxLength={X_CONTEXT_LIMIT}
            placeholder="X blocks most unauthenticated scrapes. Paste a bio or a couple signature posts so the lore nails their voice."
            value={xContext}
            onChange={(e) => onXContextChange(e.target.value)}
            disabled={isForging}
            className="forge-textarea"
          />
        </div>
      )}

      <fieldset className="forge-universes">
        <legend className="forge-label">Universe</legend>
        <div className="universe-grid" role="radiogroup" aria-label="Genre universe">
          {UNIVERSES.map((u) => {
            const active = u.id === universe
            return (
              <button
                key={u.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={isForging}
                onClick={() => onUniverseChange(u.id)}
                className={`universe-pill ${active ? 'is-selected' : ''}`}
              >
                <span className="universe-pill-title universe-title-full">{u.label}</span>
                <span className="universe-pill-title universe-title-short">{u.shortLabel}</span>
                <span className="universe-pill-sub">{u.tagline}</span>
              </button>
            )
          })}
        </div>
      </fieldset>

      {error && (
        <p className="forge-error" role="alert">
          {error}
        </p>
      )}

      <div className="forge-submit-row">
        <button type="submit" className="sigil-cta-primary" disabled={!canSubmit}>
          {isForging ? 'Forging character plate…' : 'Forge Card'}
        </button>
      </div>

      <div className="forge-quick-row">
        <span className="forge-quick-label">Try a real press:</span>
        <div className="forge-quick-chips">
          {QUICK_PICKS.map((pick) => (
            <button
              key={pick.label}
              type="button"
              className="forge-chip"
              disabled={isForging}
              onClick={() => onQuickTry(pick.github, pick.x, pick.universe)}
            >
              {pick.label}
            </button>
          ))}
        </div>
      </div>
    </form>
  )
}

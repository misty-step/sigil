import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createTheme } from '@misty-step/manaburn/theme.mjs'
import { SHOWCASE_BY_SLUG, SHOWCASE_CARDS } from '@shared/showcase'
import { cardTitle, PAGE_TITLES } from '@shared/titles'
import { validateForgeInput, type CharacterCard, type UniverseId } from '@shared/types'
import { ApiError, fetchCard, fetchGallery, forgeCard } from './lib/api'
import { initTelemetry, trackEvent } from './lib/telemetry'
import { Header } from './components/Header'
import { ForgeForm } from './components/ForgeForm'
import { SigilCard } from './components/SigilCard'
import { Gallery } from './components/Gallery'
import { LegalPage } from './components/LegalPage'
import { NotFound } from './components/NotFound'
import { HalftoneBg } from './components/HalftoneBg'
import type { ThemeMode } from './components/SigilMark'

const FORGING_STEPS = [
  'Reading public GitHub repos & X signals…',
  'Drafting character lore, stats, and signature relic…',
  'Painting your full-bleed 3:4 character portrait…',
  'Finishing the collectible plate…',
]

function normalizePathname(raw: string): string {
  if (!raw || raw === '/') return '/'
  return raw.replace(/\/+$/, '') || '/'
}

// Only explicit navigation (e.g. Remix) should take the reader away from the gallery.
function focusField(id: string) {
  const field = document.getElementById(id)
  field?.focus({ preventScroll: true })
  field?.scrollIntoView({
    block: 'center',
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  })
}

export function App() {
  const [pathname, setPathname] = useState<string>(() => normalizePathname(window.location.pathname))
  const [themeMode, setThemeMode] = useState<ThemeMode>('system')
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light')
  const themeCtrlRef = useRef<ReturnType<typeof createTheme> | null>(null)

  const [gallery, setGallery] = useState<CharacterCard[]>(() => [...SHOWCASE_CARDS])
  const [activeCard, setActiveCard] = useState<CharacterCard>(() => {
    const initialPath = normalizePathname(window.location.pathname)
    if (initialPath.startsWith('/c/')) {
      try {
        const slug = decodeURIComponent(initialPath.slice('/c/'.length)).trim().toLowerCase()
        if (slug && SHOWCASE_BY_SLUG[slug]) return SHOWCASE_BY_SLUG[slug]
      } catch {
        // Ignore malformed URI on initial mount; route effect handles 404.
      }
    }
    return SHOWCASE_CARDS[0]
  })
  const previewRef = useRef<HTMLDialogElement>(null)
  const [preview, setPreview] = useState<CharacterCard | null>(null)
  const [cardNotFound, setCardNotFound] = useState(false)
  const galleryRef = useRef<CharacterCard[]>(gallery)
  galleryRef.current = gallery

  const [github, setGithub] = useState('')
  const [xHandle, setXHandle] = useState('')
  const [universe, setUniverse] = useState<UniverseId>('dark-high-fantasy')
  const [xContext, setXContext] = useState('')
  const [showBooster, setShowBooster] = useState(false)
  const [isForging, setIsForging] = useState(false)
  const [forgingStepIdx, setForgingStepIdx] = useState(0)
  const [formError, setFormError] = useState<string | null>(null)

  // Mount Manaburn theme controller with live OS prefers-color-scheme updates
  useEffect(() => {
    const ctrl = createTheme(window)
    themeCtrlRef.current = ctrl
    setThemeMode(ctrl.preference)
    setResolvedTheme(ctrl.resolved)
    const unsub = ctrl.subscribe(({ preference, resolved }) => {
      setThemeMode(preference)
      setResolvedTheme(resolved)
    })
    return () => {
      unsub()
      ctrl.destroy()
      themeCtrlRef.current = null
    }
  }, [])

  // Init optional cookieless PostHog + Sentry hooks
  useEffect(() => {
    void initTelemetry()
  }, [])

  // Fetch live gallery (pre-seeded showcase + any recently forged cached cards)
  useEffect(() => {
    fetchGallery()
      .then((cards) => {
        if (cards.length > 0) setGallery(cards)
      })
      .catch(() => {
        // Keep bundled showcase cards seamlessly
      })
  }, [])

  // Sync browser back/forward navigation
  useEffect(() => {
    const onPop = () => {
      previewRef.current?.close()
      setPathname(normalizePathname(window.location.pathname))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Load card when visiting /c/:slug directly
  useEffect(() => {
    if (!pathname.startsWith('/c/')) {
      setCardNotFound(false)
      return
    }
    let slug = ''
    try {
      slug = decodeURIComponent(pathname.slice('/c/'.length)).trim().toLowerCase()
    } catch {
      setCardNotFound(true)
      return
    }
    if (!slug) {
      setCardNotFound(true)
      return
    }
    const localMatch = SHOWCASE_BY_SLUG[slug] || galleryRef.current.find((c) => c.slug === slug)
    if (localMatch) {
      setActiveCard(localMatch)
      setUniverse(localMatch.universe)
      setCardNotFound(false)
      return
    }
    let cancelled = false
    fetchCard(slug)
      .then((card) => {
        if (cancelled) return
        setActiveCard(card)
        setUniverse(card.universe)
        setCardNotFound(false)
      })
      .catch(() => {
        if (cancelled) return
        setCardNotFound(true)
      })
    return () => {
      cancelled = true
    }
  }, [pathname])

  // Cycle forging status line honestly while AI synthesis & painting run
  useEffect(() => {
    if (!isForging) {
      setForgingStepIdx(0)
      return
    }
    const id = window.setInterval(() => {
      setForgingStepIdx((prev) => Math.min(FORGING_STEPS.length - 1, prev + 1))
    }, 3200)
    return () => window.clearInterval(id)
  }, [isForging])

  const navigate = useCallback((nextPath: string) => {
    const normalized = normalizePathname(nextPath)
    if (normalized !== pathname) {
      window.history.pushState({}, '', normalized)
      setPathname(normalized)
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [pathname])

  const cycleTheme = useCallback(() => {
    const ctrl = themeCtrlRef.current
    if (!ctrl) return
    const order: ThemeMode[] = ['system', 'light', 'dark']
    const next = order[(order.indexOf(ctrl.preference) + 1) % order.length]
    ctrl.set(next)
  }, [])

  const runForge = useCallback(
    async (ghInput: string, xInput: string, uni: UniverseId, ctxInput: string) => {
      setFormError(null)
      const check = validateForgeInput({
        github: ghInput,
        x: xInput,
        universe: uni,
        xContext: ctxInput,
      })
      if (!check.ok) {
        setFormError(check.error)
        document.getElementById('sigil-github')?.focus({ preventScroll: true })
        return
      }

      setIsForging(true)
      setForgingStepIdx(0)
      try {
        const res = await forgeCard(check.value)
        setActiveCard(res.card)
        setCardNotFound(false)
        setGallery((prev) => {
          const exists = prev.some((c) => c.slug === res.card.slug)
          return exists ? prev : [res.card, ...prev]
        })
        const nextUrl = res.card.shareUrl
        if (normalizePathname(window.location.pathname) !== nextUrl) {
          window.history.pushState({}, '', nextUrl)
          setPathname(nextUrl)
        }
        void trackEvent('card_forged_ui', {
          slug: res.card.slug,
          universe: res.card.universe,
          cached: res.card.provenance.cached,
        })
      } catch (err) {
        if (err instanceof ApiError) {
          setFormError(err.message)
        } else {
          setFormError('Could not reach the Sigil press. Please try again.')
        }
      } finally {
        setIsForging(false)
      }
    },
    [],
  )

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void runForge(github, xHandle, universe, xContext)
  }

  const handleQuickTry = (ghVal: string, xVal: string, uni: UniverseId) => {
    setGithub(ghVal)
    setXHandle(xVal)
    setUniverse(uni)
    setXContext('')
    setFormError(null)
    void runForge(ghVal, xVal, uni, '')
  }

  const handleSelectGalleryCard = (card: CharacterCard) => {
    setActiveCard(card)
    setCardNotFound(false)
    setFormError(null)
    if (card.provenance.github) setGithub(card.provenance.github)
    else setGithub('')
    if (card.provenance.x) setXHandle(card.provenance.x)
    else setXHandle('')
    setUniverse(card.universe)
    if (normalizePathname(window.location.pathname) !== card.shareUrl) {
      window.history.pushState({}, '', card.shareUrl)
      setPathname(card.shareUrl)
    }
    setPreview(card)
    previewRef.current?.showModal()
  }

  const handleOpenBoosterForCard = (card: CharacterCard) => {
    setGithub(card.provenance.github || '')
    setXHandle(card.provenance.x || '')
    setUniverse(card.universe)
    setShowBooster(true)
    previewRef.current?.close()
    requestAnimationFrame(() => focusField('sigil-x-context'))
  }

  const routeView = useMemo(() => {
    if (pathname === '/privacy') return 'privacy' as const
    if (pathname === '/terms') return 'terms' as const
    if (pathname === '/' || pathname.startsWith('/c/')) {
      return cardNotFound ? ('notfound' as const) : ('studio' as const)
    }
    return 'notfound' as const
  }, [pathname, cardNotFound])

  // pushState does not update the tab. Keep the server title while a deep link loads.
  useEffect(() => {
    if (routeView !== 'studio' || pathname === '/') {
      document.title = PAGE_TITLES[routeView]
    } else if (pathname.toLowerCase() === activeCard.shareUrl) {
      document.title = cardTitle(activeCard)
    }
  }, [routeView, pathname, activeCard])

  return (
    <div className="sigil-shell">
      <HalftoneBg resolvedTheme={resolvedTheme} paused={!!preview || isForging} />

      <Header
        currentPath={pathname}
        themeMode={themeMode}
        onCycleTheme={cycleTheme}
        onNavigate={navigate}
      />

      {routeView === 'privacy' && <LegalPage kind="privacy" onNavigate={navigate} />}
      {routeView === 'terms' && <LegalPage kind="terms" onNavigate={navigate} />}
      {routeView === 'notfound' && <NotFound onNavigate={navigate} />}

      {routeView === 'studio' && (
        <main className="sigil-main">
          <section className="hero-bench" aria-label="Character portrait press">
            <div className="hero-left">
              <div className="hero-copy" data-calm>
                <h1 className="hero-title">
                  Turn any handle into a <em>collectible legend.</em>
                </h1>
                <p className="hero-lead">
                  Enter a GitHub username or X handle, pick a universe, and press a custom
                  character card with live AI lore and original portrait art.
                </p>
              </div>

              <ForgeForm
                github={github}
                xHandle={xHandle}
                universe={universe}
                xContext={xContext}
                showBooster={showBooster}
                isForging={isForging}
                error={formError}
                onGithubChange={setGithub}
                onXHandleChange={setXHandle}
                onUniverseChange={setUniverse}
                onXContextChange={setXContext}
                onToggleBooster={() => setShowBooster((s) => !s)}
                onSubmit={handleSubmit}
                onQuickTry={handleQuickTry}
              />
            </div>

            <div className="hero-right">
              <SigilCard
                card={activeCard}
                isForging={isForging}
                forgingStep={FORGING_STEPS[forgingStepIdx]}
                onOpenBoosterForCard={handleOpenBoosterForCard}
              />
            </div>
          </section>

          <Gallery
            cards={gallery}
            activeSlug={activeCard.slug}
            onSelectCard={handleSelectGalleryCard}
          />

          <dialog
            ref={previewRef}
            className="gallery-preview"
            aria-label="Inspect card"
            onClose={() => setPreview(null)}
          >
            <div className="preview-controls">
              <button type="button" className="filter-pill" onClick={() => previewRef.current?.close()}>
                Close
              </button>
              <button
                type="button"
                className="filter-pill"
                onClick={() => {
                  previewRef.current?.close()
                  focusField('sigil-github')
                }}
              >
                Remix at the press
              </button>
            </div>
            {preview && (
              <SigilCard
                card={preview}
                isForging={false}
                forgingStep=""
                onOpenBoosterForCard={handleOpenBoosterForCard}
              />
            )}
          </dialog>
        </main>
      )}

      <footer className="sigil-footer" data-calm>
        <div className="sigil-footer-inner">
          <span className="sigil-footer-brand">Sigil · Misty Step</span>
          <div className="sigil-footer-links">
            <a
              href="/privacy"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
                e.preventDefault()
                navigate('/privacy')
              }}
            >
              Privacy
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
                e.preventDefault()
                navigate('/terms')
              }}
            >
              Terms
            </a>
            <a
              href="https://github.com/misty-step/sigil"
              target="_blank"
              rel="noopener noreferrer"
            >
              MIT Source
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}

import React from 'react'
import { SigilMark, ThemeIcon, type ThemeMode } from './SigilMark'

interface HeaderProps {
  currentPath: string
  themeMode: ThemeMode
  onCycleTheme: () => void
  onNavigate: (path: string) => void
}

const NEXT_THEME_LABEL: Record<ThemeMode, string> = {
  system: 'Theme: System. Switch to Light',
  light: 'Theme: Light. Switch to Dark',
  dark: 'Theme: Dark. Switch to System',
}

export function Header({ currentPath, themeMode, onCycleTheme, onNavigate }: HeaderProps) {
  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    onNavigate(path)
  }

  return (
    <header className="sigil-header">
      <div className="sigil-header-inner">
        <a
          href="/"
          className="sigil-brand"
          onClick={(e) => handleLink(e, '/')}
          aria-label="Sigil home"
        >
          <SigilMark size={26} />
          <span className="sigil-wordmark">Sigil</span>
        </a>

        <nav className="sigil-nav" aria-label="Primary">
          <a
            href="/#gallery"
            className="sigil-nav-link"
            onClick={(e) => {
              if (currentPath === '/' || currentPath.startsWith('/c/')) {
                e.preventDefault()
                const el = document.getElementById('gallery')
                if (el) el.scrollIntoView({ behavior: 'smooth' })
                else onNavigate('/')
              } else {
                handleLink(e, '/')
              }
            }}
          >
            Gallery
          </a>
          <a
            href="/privacy"
            className={`sigil-nav-link ${currentPath === '/privacy' ? 'is-active' : ''}`}
            aria-current={currentPath === '/privacy' ? 'page' : undefined}
            onClick={(e) => handleLink(e, '/privacy')}
          >
            Privacy
          </a>
          <a
            href="/terms"
            className={`sigil-nav-link ${currentPath === '/terms' ? 'is-active' : ''}`}
            aria-current={currentPath === '/terms' ? 'page' : undefined}
            onClick={(e) => handleLink(e, '/terms')}
          >
            Terms
          </a>
          <button
            type="button"
            className="sigil-theme-btn"
            onClick={onCycleTheme}
            aria-label={NEXT_THEME_LABEL[themeMode]}
            title={NEXT_THEME_LABEL[themeMode]}
          >
            <ThemeIcon mode={themeMode} />
          </button>
        </nav>
      </div>
    </header>
  )
}

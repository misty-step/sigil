import React from 'react'
import { SigilMark } from './SigilMark'

interface NotFoundProps {
  onNavigate: (path: string) => void
}

export function NotFound({ onNavigate }: NotFoundProps) {
  return (
    <main className="notfound-main">
      <div className="notfound-card">
        <SigilMark size={36} />
        <h1 className="notfound-heading">This sigil burned off.</h1>
        <p className="notfound-body">
          That card either expired from the press or never existed. Return to the studio to forge a
          fresh plate from any GitHub or X handle.
        </p>
        <a
          href="/"
          className="sigil-cta-primary notfound-cta"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
            e.preventDefault()
            onNavigate('/')
          }}
        >
          Return to the press
        </a>
      </div>
    </main>
  )
}

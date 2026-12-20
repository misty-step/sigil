import React from 'react'
import { createRoot } from 'react-dom/client'
import '@misty-step/manaburn/manaburn.css'
import './styles/sigil.css'
import { App } from './App'

const rootEl = document.getElementById('root')
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
}

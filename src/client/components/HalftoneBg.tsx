import React, { useEffect, useRef } from 'react'
import type { mountField } from '@misty-step/manaburn/field.mjs'

interface HalftoneBgProps {
  resolvedTheme: 'light' | 'dark'
  paused: boolean
}

export function HalftoneBg({ resolvedTheme, paused }: HalftoneBgProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fieldRef = useRef<ReturnType<typeof mountField> | null>(null)

  const settings = useRef({ resolvedTheme, paused })

  useEffect(() => {
    settings.current = { resolvedTheme, paused }
    fieldRef.current?.setTheme(resolvedTheme)
    fieldRef.current?.pause(paused)
  }, [resolvedTheme, paused])

  useEffect(() => {
    const host = hostRef.current
    const canvas = canvasRef.current
    if (!host || !canvas) return
    let disposed = false

    // Let the press and type paint before compiling the decorative WebGL field.
    void document.fonts.ready
      .then(() => import('@misty-step/manaburn/field.mjs'))
      .then(({ mountField }) => {
        if (disposed) return
        const field = mountField(host, canvas, settings.current.resolvedTheme)
        fieldRef.current = field
        // A single WebGL sample per cell. The CSS mask shapes the dots
        // without running another full-resolution shader on every frame.
        field.tune({ speed: 0.45, cell: 5, dot: 1 })
        field.pause(settings.current.paused)
      })
      .catch(() => { /* Keep the solid canvas if WebGL is unavailable. */ })

    return () => {
      disposed = true
      fieldRef.current?.destroy()
      fieldRef.current = null
    }
  }, [])

  return (
    <div ref={hostRef} className="sigil-field-host" aria-hidden="true">
      <canvas ref={canvasRef} className="sigil-field-canvas" />
    </div>
  )
}

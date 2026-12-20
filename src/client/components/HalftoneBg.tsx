import React, { useEffect, useRef } from 'react'
import { mountField } from '@misty-step/manaburn/field.mjs'

interface HalftoneBgProps {
  resolvedTheme: 'light' | 'dark'
}

export function HalftoneBg({ resolvedTheme }: HalftoneBgProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fieldRef = useRef<ReturnType<typeof mountField> | null>(null)

  useEffect(() => {
    const host = hostRef.current
    const canvas = canvasRef.current
    if (!host || !canvas) return
    try {
      const field = mountField(host, canvas, resolvedTheme)
      field.tune({ speed: 0.45, dot: 0.65 })
      fieldRef.current = field
      return () => {
        field.destroy()
        fieldRef.current = null
      }
    } catch {
      return undefined
    }
    // Mount once; theme updates flow through setTheme below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    fieldRef.current?.setTheme(resolvedTheme)
  }, [resolvedTheme])

  return (
    <div ref={hostRef} className="sigil-field-host" aria-hidden="true">
      <canvas ref={canvasRef} className="sigil-field-canvas" />
    </div>
  )
}

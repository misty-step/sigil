import { formatHandleSummary, UNIVERSE_BY_ID, type CharacterCard } from '@shared/types'

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not load portrait image for export.'))
    img.src = src
  })
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const test = current ? `${current} ${word}` : word
    if (ctx.measureText(test).width <= maxWidth) {
      current = test
    } else {
      if (current) lines.push(current)
      current = word
      if (lines.length === maxLines - 1) break
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current)
  }
  if (lines.length === maxLines) {
    const last = lines[maxLines - 1]
    if (ctx.measureText(last).width > maxWidth) {
      let trimmed = last
      while (trimmed.length > 4 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
        trimmed = trimmed.slice(0, -1)
      }
      lines[maxLines - 1] = `${trimmed}…`
    }
  }
  return lines
}

/**
 * Renders a publication-grade 1050x1470 collectible character card PNG directly on Canvas 2D
 * using the loaded Manaburn typography and the real full-bleed portrait image.
 */
export async function downloadCardPng(card: CharacterCard): Promise<void> {
  if (document.fonts?.ready) {
    await document.fonts.ready
  }

  const width = 1050
  const height = 1470
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D unavailable in this browser.')

  const img = await loadImage(card.portraitUrl)
  const universe = UNIVERSE_BY_ID[card.universe]
  const accent = universe?.plateAccent || '#E85B3A'

  // Card outer dark slate paper frame
  ctx.fillStyle = '#0E1115'
  drawRoundedRect(ctx, 0, 0, width, height, 42)
  ctx.fill()

  // Clip inner collectible plate
  const pad = 26
  const innerX = pad
  const innerY = pad
  const innerW = width - pad * 2
  const innerH = height - pad * 2

  ctx.save()
  drawRoundedRect(ctx, innerX, innerY, innerW, innerH, 24)
  ctx.clip()

  // Draw full-bleed portrait cover crop anchored slightly high so heads stay clear
  const scale = Math.max(innerW / img.naturalWidth, (innerH * 0.78) / img.naturalHeight)
  const drawW = img.naturalWidth * scale
  const drawH = img.naturalHeight * scale
  const drawX = innerX + (innerW - drawW) / 2
  const drawY = innerY + Math.min(0, (innerH * 0.72 - drawH) * 0.25)
  ctx.drawImage(img, drawX, drawY, drawW, drawH)

  // Quiet top scrim for universe + serial legibility
  const topGrad = ctx.createLinearGradient(0, innerY, 0, innerY + 170)
  topGrad.addColorStop(0, 'rgba(11, 13, 17, 0.84)')
  topGrad.addColorStop(1, 'rgba(11, 13, 17, 0)')
  ctx.fillStyle = topGrad
  ctx.fillRect(innerX, innerY, innerW, 170)

  // Rich lower editorial plate scrim (keeps face in upper half untouched)
  const botGrad = ctx.createLinearGradient(0, innerY + innerH * 0.44, 0, innerY + innerH)
  botGrad.addColorStop(0, 'rgba(12, 15, 20, 0)')
  botGrad.addColorStop(0.24, 'rgba(12, 15, 20, 0.78)')
  botGrad.addColorStop(0.42, 'rgba(12, 15, 20, 0.96)')
  botGrad.addColorStop(1, 'rgba(12, 15, 20, 0.99)')
  ctx.fillStyle = botGrad
  ctx.fillRect(innerX, innerY + innerH * 0.42, innerW, innerH * 0.58)

  // Top metadata strip
  const left = innerX + 42
  const right = innerX + innerW - 42
  const contentW = right - left

  ctx.fillStyle = '#ECE8DE'
  ctx.font = '500 22px "IBM Plex Mono", monospace'
  ctx.textBaseline = 'top'
  ctx.fillText(universe?.label || 'Sigil', left, innerY + 34)

  ctx.fillStyle = accent
  ctx.textAlign = 'right'
  ctx.fillText(`#${card.serial}`, right, innerY + 34)
  ctx.textAlign = 'left'

  ctx.fillStyle = 'rgba(236, 232, 222, 0.72)'
  ctx.font = '400 20px "IBM Plex Mono", monospace'
  ctx.fillText(formatHandleSummary(card.provenance.github, card.provenance.x), left, innerY + 66)

  // Lower editorial plate layout
  let y = innerY + 755

  // Class pill line
  ctx.fillStyle = accent
  ctx.font = '500 22px "IBM Plex Mono", monospace'
  ctx.fillText(card.characterClass, left, y)
  y += 34

  // Character Name in Instrument Serif
  ctx.fillStyle = '#F5F1E8'
  ctx.font = '400 72px "Instrument Serif", Georgia, serif'
  const nameLines = wrapText(ctx, card.characterName, contentW, 2)
  for (const line of nameLines) {
    ctx.fillText(line, left, y)
    y += 70
  }

  // Epithet in italic Instrument Serif
  ctx.fillStyle = 'rgba(236, 232, 222, 0.88)'
  ctx.font = 'italic 400 34px "Instrument Serif", Georgia, serif'
  const epithetLines = wrapText(ctx, card.epithet, contentW, 1)
  ctx.fillText(epithetLines[0] || card.epithet, left, y + 2)
  y += 50

  // Hairline divider
  ctx.strokeStyle = 'rgba(236, 232, 222, 0.18)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(left, y)
  ctx.lineTo(right, y)
  ctx.stroke()
  y += 24

  // 3 Flavor Stats in 3 clean columns
  const colGap = 24
  const colW = (contentW - colGap * 2) / 3
  card.stats.forEach((stat, idx) => {
    const sx = left + idx * (colW + colGap)
    ctx.fillStyle = 'rgba(236, 232, 222, 0.68)'
    ctx.font = '400 18px "IBM Plex Sans", sans-serif'
    const labelLine = wrapText(ctx, stat.label, colW - 44, 1)[0] || stat.label
    ctx.fillText(labelLine, sx, y)

    ctx.fillStyle = '#F5F1E8'
    ctx.font = '500 24px "IBM Plex Mono", monospace'
    ctx.textAlign = 'right'
    ctx.fillText(String(stat.value).padStart(2, '0'), sx + colW, y - 3)
    ctx.textAlign = 'left'

    // Bar track
    ctx.fillStyle = 'rgba(236, 232, 222, 0.16)'
    drawRoundedRect(ctx, sx, y + 32, colW, 7, 4)
    ctx.fill()

    ctx.fillStyle = accent
    drawRoundedRect(ctx, sx, y + 32, Math.max(10, (colW * stat.value) / 100), 7, 4)
    ctx.fill()
  })
  y += 66

  // Signature Relic block
  ctx.fillStyle = 'rgba(236, 232, 222, 0.06)'
  drawRoundedRect(ctx, left, y, contentW, 118, 14)
  ctx.fill()
  ctx.strokeStyle = 'rgba(236, 232, 222, 0.14)'
  ctx.lineWidth = 1
  ctx.stroke()

  ctx.fillStyle = accent
  ctx.font = '500 19px "IBM Plex Mono", monospace'
  ctx.fillText(`Relic · ${card.signatureRelic.name}`, left + 20, y + 18)

  ctx.fillStyle = 'rgba(236, 232, 222, 0.88)'
  ctx.font = '400 21px "IBM Plex Sans", sans-serif'
  const relicLines = wrapText(ctx, card.signatureRelic.lore, contentW - 40, 2)
  relicLines.forEach((line, idx) => {
    ctx.fillText(line, left + 20, y + 48 + idx * 28)
  })
  y += 138

  // Fatal Flaw
  ctx.fillStyle = 'rgba(236, 232, 222, 0.62)'
  ctx.font = '500 18px "IBM Plex Mono", monospace'
  ctx.fillText('Fatal Flaw', left, y)
  y += 26

  ctx.fillStyle = 'rgba(236, 232, 222, 0.9)'
  ctx.font = '400 21px "IBM Plex Sans", sans-serif'
  const flawLines = wrapText(ctx, card.fatalFlaw, contentW, 2)
  flawLines.forEach((line, idx) => {
    ctx.fillText(line, left, y + idx * 28)
  })
  y += flawLines.length * 28 + 20

  // Italic Flavor Quote
  ctx.fillStyle = '#F5F1E8'
  ctx.font = 'italic 400 27px "Instrument Serif", Georgia, serif'
  const quoteLines = wrapText(ctx, `“${card.flavorQuote}”`, contentW, 2)
  quoteLines.forEach((line, idx) => {
    ctx.fillText(line, left, y + idx * 33)
  })

  // Quiet bottom imprint
  const footY = innerY + innerH - 36
  ctx.fillStyle = 'rgba(236, 232, 222, 0.48)'
  ctx.font = '400 17px "IBM Plex Mono", monospace'
  ctx.fillText('sigil.mistystep.io', left, footY)
  ctx.textAlign = 'right'
  ctx.fillText(
    card.provenance.languages.slice(0, 3).join(' · ') || 'Public Archive',
    right,
    footY,
  )
  ctx.textAlign = 'left'

  ctx.restore()

  // Crisp hairline outer rim around inner plate
  ctx.strokeStyle = 'rgba(236, 232, 222, 0.22)'
  ctx.lineWidth = 2
  drawRoundedRect(ctx, innerX, innerY, innerW, innerH, 24)
  ctx.stroke()

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Could not encode card PNG.')

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `sigil-${card.slug}.png`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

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

/**
 * Wraps text into at most `maxLines` lines without dropping words early.
 * Only appends an ellipsis when the text genuinely exceeds `maxLines`.
 */
export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  if (words.length === 0) return []

  const allLines: string[] = []
  let current = words[0]
  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`
    if (ctx.measureText(test).width <= maxWidth) {
      current = test
    } else {
      allLines.push(current)
      current = words[i]
    }
  }
  allLines.push(current)

  if (allLines.length <= maxLines) {
    return allLines
  }

  const kept = allLines.slice(0, maxLines - 1)
  let tail = allLines.slice(maxLines - 1).join(' ')
  while (tail.length > 4 && ctx.measureText(`${tail}…`).width > maxWidth) {
    tail = tail.slice(0, -1).trimEnd()
  }
  kept.push(`${tail}…`)
  return kept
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
  const accent = universe?.plateAccent || '#F07154'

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
  const left = innerX + 42
  const right = innerX + innerW - 42
  const contentW = right - left

  ctx.save()
  drawRoundedRect(ctx, innerX, innerY, innerW, innerH, 24)
  ctx.clip()

  // Pre-measure lower plate text so we never clip relic lore, fatal flaw, or quote
  ctx.font = '400 70px "Instrument Serif", Georgia, serif'
  const nameLines = wrapText(ctx, card.characterName, contentW, 2)

  ctx.font = 'italic 400 32px "Instrument Serif", Georgia, serif'
  const epithetLines = wrapText(ctx, card.epithet, contentW, 2)

  ctx.font = '400 20px "IBM Plex Sans", sans-serif'
  const relicLines = wrapText(ctx, card.signatureRelic.lore, contentW - 40, 3)

  ctx.font = '400 20px "IBM Plex Sans", sans-serif'
  const flawLines = wrapText(ctx, card.fatalFlaw, contentW, 3)

  ctx.font = 'italic 400 26px "Instrument Serif", Georgia, serif'
  const quoteLines = wrapText(ctx, `“${card.flavorQuote}”`, contentW, 3)

  const relicBoxH = 54 + relicLines.length * 27 + 14
  const lowerContentH =
    32 + // class
    nameLines.length * 66 +
    epithetLines.length * 38 +
    14 + // divider gap
    68 + // stats
    relicBoxH +
    18 +
    26 + // fatal flaw heading
    flawLines.length * 27 +
    18 +
    quoteLines.length * 32 +
    54 // bottom imprint space

  const plateStartY = Math.max(innerY + 620, innerY + innerH - lowerContentH - 12)

  // Draw full-bleed portrait cover crop anchored slightly high so heads stay clear
  const artHeight = Math.max(760, plateStartY - innerY + 180)
  const scale = Math.max(innerW / img.naturalWidth, artHeight / img.naturalHeight)
  const drawW = img.naturalWidth * scale
  const drawH = img.naturalHeight * scale
  const drawX = innerX + (innerW - drawW) / 2
  const drawY = innerY + Math.min(0, (artHeight - drawH) * 0.2)
  ctx.drawImage(img, drawX, drawY, drawW, drawH)

  // Quiet top scrim for universe + serial + handle legibility
  const topGrad = ctx.createLinearGradient(0, innerY, 0, innerY + 184)
  topGrad.addColorStop(0, 'rgba(13, 16, 22, 0.95)')
  topGrad.addColorStop(0.58, 'rgba(13, 16, 22, 0.92)')
  topGrad.addColorStop(0.8, 'rgba(13, 16, 22, 0.45)')
  topGrad.addColorStop(1, 'rgba(13, 16, 22, 0)')
  ctx.fillStyle = topGrad
  ctx.fillRect(innerX, innerY, innerW, 184)

  // Rich lower editorial plate scrim (keeps subject in upper half clear)
  const scrimTop = plateStartY - 190
  const botGrad = ctx.createLinearGradient(0, scrimTop, 0, innerY + innerH)
  botGrad.addColorStop(0, 'rgba(12, 15, 20, 0)')
  botGrad.addColorStop(0.22, 'rgba(12, 15, 20, 0.86)')
  botGrad.addColorStop(0.36, 'rgba(12, 15, 20, 0.98)')
  botGrad.addColorStop(1, 'rgba(12, 15, 20, 1)')
  ctx.fillStyle = botGrad
  ctx.fillRect(innerX, scrimTop, innerW, innerY + innerH - scrimTop)

  // Top metadata strip
  ctx.fillStyle = '#ECE8DE'
  ctx.font = '500 22px "IBM Plex Mono", monospace'
  ctx.textBaseline = 'top'
  ctx.fillText(universe?.label || 'Sigil', left, innerY + 34)

  ctx.fillStyle = accent
  ctx.textAlign = 'right'
  ctx.fillText(`#${card.serial}`, right, innerY + 34)
  ctx.textAlign = 'left'

  ctx.fillStyle = '#E6E1D6'
  ctx.font = '400 20px "IBM Plex Mono", monospace'
  ctx.fillText(formatHandleSummary(card.provenance.github, card.provenance.x), left, innerY + 66)

  // Lower editorial plate layout
  let y = plateStartY

  // Class line
  ctx.fillStyle = accent
  ctx.font = '500 22px "IBM Plex Mono", monospace'
  ctx.fillText(card.characterClass, left, y)
  y += 32

  // Character Name in Instrument Serif
  ctx.fillStyle = '#F5F1E8'
  ctx.font = '400 70px "Instrument Serif", Georgia, serif'
  for (const line of nameLines) {
    ctx.fillText(line, left, y)
    y += 66
  }

  // Epithet in italic Instrument Serif
  ctx.fillStyle = 'rgba(236, 232, 222, 0.88)'
  ctx.font = 'italic 400 32px "Instrument Serif", Georgia, serif'
  for (const line of epithetLines) {
    ctx.fillText(line, left, y)
    y += 38
  }
  y += 6

  // Hairline divider
  ctx.strokeStyle = 'rgba(236, 232, 222, 0.18)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(left, y)
  ctx.lineTo(right, y)
  ctx.stroke()
  y += 18

  // 3 Flavor Stats in 3 clean columns
  const colGap = 24
  const colW = (contentW - colGap * 2) / 3
  card.stats.forEach((stat, idx) => {
    const sx = left + idx * (colW + colGap)
    ctx.fillStyle = 'rgba(236, 232, 222, 0.72)'
    ctx.font = '400 17px "IBM Plex Sans", sans-serif'
    ctx.fillText(stat.label, sx, y, colW - 44)

    ctx.fillStyle = '#F5F1E8'
    ctx.font = '500 24px "IBM Plex Mono", monospace'
    ctx.textAlign = 'right'
    ctx.fillText(String(stat.value).padStart(2, '0'), sx + colW, y - 3)
    ctx.textAlign = 'left'

    ctx.fillStyle = 'rgba(236, 232, 222, 0.16)'
    drawRoundedRect(ctx, sx, y + 31, colW, 7, 4)
    ctx.fill()

    ctx.fillStyle = accent
    drawRoundedRect(ctx, sx, y + 31, Math.max(10, (colW * stat.value) / 100), 7, 4)
    ctx.fill()
  })
  y += 58

  // Signature Relic block (auto-sized to fit every wrapped line cleanly)
  ctx.fillStyle = 'rgba(236, 232, 222, 0.06)'
  drawRoundedRect(ctx, left, y, contentW, relicBoxH, 14)
  ctx.fill()
  ctx.strokeStyle = 'rgba(236, 232, 222, 0.14)'
  ctx.lineWidth = 1
  ctx.stroke()

  ctx.fillStyle = accent
  ctx.font = '500 19px "IBM Plex Mono", monospace'
  ctx.fillText(`Relic · ${card.signatureRelic.name}`, left + 20, y + 18)

  ctx.fillStyle = 'rgba(236, 232, 222, 0.9)'
  ctx.font = '400 20px "IBM Plex Sans", sans-serif'
  relicLines.forEach((line, idx) => {
    ctx.fillText(line, left + 20, y + 48 + idx * 27)
  })
  y += relicBoxH + 18

  // Fatal Flaw (full lines, never mid-sentence cut)
  ctx.fillStyle = accent
  ctx.font = '500 18px "IBM Plex Mono", monospace'
  ctx.fillText('Fatal Flaw', left, y)
  y += 26

  ctx.fillStyle = 'rgba(236, 232, 222, 0.92)'
  ctx.font = '400 20px "IBM Plex Sans", sans-serif'
  flawLines.forEach((line, idx) => {
    ctx.fillText(line, left, y + idx * 27)
  })
  y += flawLines.length * 27 + 16

  // Italic Flavor Quote
  ctx.fillStyle = '#F5F1E8'
  ctx.font = 'italic 400 26px "Instrument Serif", Georgia, serif'
  quoteLines.forEach((line, idx) => {
    ctx.fillText(line, left, y + idx * 32)
  })

  // Quiet bottom imprint
  const footY = innerY + innerH - 34
  ctx.fillStyle = 'rgba(236, 232, 222, 0.52)'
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

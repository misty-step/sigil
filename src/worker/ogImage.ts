import { formatHandleSummary, UNIVERSE_BY_ID, type CharacterCard } from '../shared/types'

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

/**
 * Renders a genuine 1200x630 wide Open Graph collectible card PNG for X summary_large_image
 * unfurling: full-bleed 3:4 character portrait on the left + editorial Manaburn slate plate
 * (name, epithet, class, 3 stats, signature relic, quote) on the right.
 */
export async function renderOgCardPng(
  card: CharacterCard,
  portraitBytes: Uint8Array,
  portraitContentType: string,
): Promise<Uint8Array> {
  const { ImageResponse } = await import('workers-og')
  const universe = UNIVERSE_BY_ID[card.universe]
  const accent = universe?.plateAccent || '#F07154'
  const dataUri = `data:${portraitContentType};base64,${uint8ToBase64(portraitBytes)}`
  const handles = formatHandleSummary(card.provenance.github, card.provenance.x)

  const statsHtml = card.stats
    .map((s) => {
      const pct = Math.max(6, Math.min(100, s.value))
      return `
        <div style="display:flex;flex-direction:column;width:196px;">
          <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
            <span style="font-size:14px;color:rgba(244,240,230,0.74);white-space:nowrap;overflow:hidden;">${esc(s.label.slice(0, 18))}</span>
            <span style="font-size:18px;font-weight:700;color:#F6F2E9;">${String(s.value).padStart(2, '0')}</span>
          </div>
          <div style="display:flex;height:6px;width:100%;border-radius:999px;background:rgba(244,240,230,0.16);overflow:hidden;">
            <div style="display:flex;height:6px;width:${pct}%;border-radius:999px;background:${accent};"></div>
          </div>
        </div>
      `
    })
    .join('')

  const html = `
    <div style="display:flex;width:1200px;height:630px;background:#0E1115;color:#F5F1E8;padding:24px;box-sizing:border-box;font-family:sans-serif;">
      <div style="display:flex;width:100%;height:100%;border-radius:22px;overflow:hidden;border:2px solid rgba(236,232,222,0.2);background:#13171D;">
        <div style="display:flex;position:relative;width:438px;height:100%;flex-shrink:0;background:#090C10;">
          <img src="${dataUri}" width="438" height="582" style="width:438px;height:582px;object-fit:cover;object-position:center top;" />
        </div>

        <div style="display:flex;flex-direction:column;justify-content:space-between;flex:1;padding:34px 38px 30px 38px;background:#0D1016;">
          <div style="display:flex;flex-direction:column;width:100%;">
            <div style="display:flex;width:100%;justify-content:space-between;align-items:center;margin-bottom:14px;">
              <span style="font-size:16px;font-weight:600;color:${accent};">${esc(universe?.label || 'Sigil')}</span>
              <span style="font-size:15px;color:rgba(244,240,230,0.7);background:rgba(244,240,230,0.08);padding:4px 12px;border-radius:999px;">#${esc(card.serial)} · ${esc(handles)}</span>
            </div>

            <div style="display:flex;font-size:16px;font-weight:600;color:${accent};margin-bottom:6px;">
              ${esc(card.characterClass)}
            </div>

            <div style="display:flex;font-size:52px;font-weight:700;line-height:1.05;color:#F6F2E9;margin-bottom:8px;">
              ${esc(card.characterName)}
            </div>

            <div style="display:flex;font-size:24px;font-style:italic;color:rgba(244,240,230,0.84);margin-bottom:22px;">
              ${esc(card.epithet)}
            </div>

            <div style="display:flex;justify-content:space-between;padding:16px 0;border-top:1px solid rgba(244,240,230,0.16);border-bottom:1px solid rgba(244,240,230,0.16);margin-bottom:18px;">
              ${statsHtml}
            </div>

            <div style="display:flex;flex-direction:column;background:rgba(244,240,230,0.05);border:1px solid rgba(244,240,230,0.12);border-radius:12px;padding:14px 16px;margin-bottom:16px;">
              <span style="font-size:15px;font-weight:700;color:${accent};margin-bottom:4px;">Relic · ${esc(card.signatureRelic.name)}</span>
              <span style="font-size:17px;line-height:1.35;color:rgba(244,240,230,0.9);">${esc(card.signatureRelic.lore)}</span>
            </div>

            <div style="display:flex;font-size:19px;font-style:italic;line-height:1.3;color:#F6F2E9;">
              “${esc(card.flavorQuote)}”
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;padding-top:12px;border-top:1px solid rgba(244,240,230,0.12);font-size:15px;color:rgba(244,240,230,0.58);">
            <span>sigil.mistystep.io</span>
            <span>${esc(card.provenance.languages.slice(0, 3).join(' · ') || 'Collectible Character Press')}</span>
          </div>
        </div>
      </div>
    </div>
  `

  const res = new ImageResponse(html, { width: 1200, height: 630 })
  const buf = await res.arrayBuffer()
  return new Uint8Array(buf)
}

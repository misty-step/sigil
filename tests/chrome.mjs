// Exercise the built Worker with local bindings and the bundled, free showcase only.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const origin = 'http://127.0.0.1:8787'
const output = process.argv[2]
if (output) await mkdir(output, { recursive: true })

async function check(browser, width, height, colorScheme) {
  const options = {
    viewport: { width, height }, colorScheme,
    isMobile: width === 390, hasTouch: width === 390,
    permissions: ['clipboard-read', 'clipboard-write'],
  }
  const page = await browser.newPage(options)
  const errors = []
  let documents = 0
  page.on('pageerror', err => errors.push(err.message))
  page.on('request', req => {
    if (req.isNavigationRequest() && req.frame() === page.mainFrame()) documents++
  })
  const screenshot = async name => {
    if (output) await page.screenshot({ path: join(output, `${width}-${colorScheme}-${name}.png`) })
  }
  const position = () => page.evaluate(() => scrollY)
  // Wait for layout and scroll anchoring after filtering or history navigation.
  const center = target => target.evaluate(async el => {
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return scrollY
  })
  const studio = page.locator('.hero-right')
  const preview = page.getByRole('dialog')
  const missing = await page.request.get(origin + '/assets/missing-f3c9129f.js')
  assert.equal(missing.status(), 404)
  assert.equal(missing.headers()['cache-control'], 'no-store')
  const fallback = await page.request.get(origin + '/unknown')
  assert.equal(fallback.status(), 404)
  assert.match(await fallback.text(), /id="root"/)
  await page.goto(origin)
  await studio.locator('img').evaluate(img => img.decode())
  await page.evaluate(() => document.fonts.ready)
  const assets = await page.evaluate(() => performance.getEntriesByType('resource')
    .map(entry => entry.name).filter(url => new URL(url).pathname.startsWith('/assets/')))
  assert.ok(assets.some(url => url.endsWith('.css')))
  assert.ok(assets.some(url => url.endsWith('.woff2')))
  assert.ok(assets.some(url => url.endsWith('.js')))
  for (const url of assets) {
    const file = await page.request.get(url)
    assert.equal(file.status(), 200)
    assert.equal(file.headers()['cache-control'], 'public, max-age=31536000, immutable')
    const cached = await page.request.get(url, { headers: { 'If-None-Match': file.headers().etag } })
    assert.equal(cached.status(), 304)
  }
  await screenshot('press')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)

  await page.locator('.forge-booster-toggle').click()
  await page.locator('#sigil-x-context').fill('Testing a draft')
  await page.locator('.forge-booster-toggle').click()
  await page.locator('.forge-booster-toggle').click()
  assert.equal(await page.locator('#sigil-x-context').inputValue(), 'Testing a draft')
  await page.locator('#sigil-x-context').clear()
  await page.locator('.forge-booster-toggle').click()
  await page.locator('.sigil-cta-primary').click()
  await page.getByRole('alert').waitFor()
  await page.locator('#sigil-github').fill('torvalds')
  await page.getByRole('radio', { name: /High Fantasy/ }).click()
  await page.locator('.sigil-cta-primary').click()
  await page.waitForURL(origin + '/c/torvalds-dark-high-fantasy')

  const linusTitle = 'Linus Torvalds — Sovereign of the Obsidian Kernel | Sigil'
  assert.equal(await page.title(), linusTitle)
  const space = page.getByRole('tab', { name: 'Space Opera' })
  const filterY = await center(space)
  await space.click()
  assert.equal(await space.getAttribute('aria-selected'), 'true')
  assert.equal(await position(), filterY)
  const tile = page.locator('.gallery-card').filter({ hasText: 'Mitchell Hashimoto' })
  const y = await center(tile)
  await tile.press('Enter')
  await preview.locator('img').evaluate(img => img.decode())
  const url = origin + '/c/mitchellh-sci-fi-space-opera'
  assert.equal(page.url(), url)
  const mitchellTitle = 'Mitchell Hashimoto — Warden of the Vouched Guild | Sigil'
  assert.equal(await page.title(), mitchellTitle)
  assert.equal(await position(), y)
  assert.ok(await preview.evaluate(el => el.scrollWidth <= el.clientWidth))
  const { width: w, height: h } = await preview.locator('article').boundingBox()
  assert.ok(Math.abs(w * 1.4 - h) < 1)
  await screenshot('gallery')
  await preview.getByText('Copy Share Link').click()
  await preview.getByText('Link Copied').waitFor()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  assert.equal(copied, url)
  const reopened = await browser.newPage(options)
  await reopened.goto(copied)
  await reopened.locator('.hero-right img').evaluate(img => img.decode())
  assert.equal(await reopened.title(), mitchellTitle)
  assert.equal(await reopened.locator('meta[property="og:title"]').getAttribute('content'), mitchellTitle)
  assert.equal(await reopened.locator('.hero-right .sigil-card-serial').textContent(), '#002')
  assert.equal(
    await reopened.locator('.hero-right img').getAttribute('src'),
    await preview.locator('img').getAttribute('src'),
  )
  await reopened.close()
  await page.bringToFront()
  const download = page.waitForEvent('download')
  await preview.getByText('Download PNG').click()
  const png = await readFile(await (await download).path())
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1050, 1470])
  assert.equal(new URL(await preview.getByRole('link', { name: 'Post on X' }).getAttribute('href')).searchParams.get('url'), url)
  await page.keyboard.press('Escape')
  await preview.waitFor({ state: 'hidden' })
  assert.equal(await position(), y)
  assert.ok(await tile.evaluate(el => document.activeElement === el))
  assert.equal(await page.locator('#sigil-github').inputValue(), 'mitchellh')
  await page.goBack()
  await studio.getByText('Linus Torvalds').waitFor()
  assert.equal(await page.title(), linusTitle)
  await page.goForward()
  await studio.getByText('Mitchell Hashimoto').waitFor()
  assert.equal(await page.title(), mitchellTitle)

  // Moving from a long repository list to a short one at the end of the grid
  // used to clamp the page's scroll range, even with the dialog open.
  await page.getByRole('tab', { name: 'All' }).click()
  for (const card of await page.locator('.gallery-card').all()) {
    const before = await center(card)
    if (width === 390) await card.tap()
    else await card.click()
    await preview.locator('img').evaluate(img => img.decode())
    assert.equal(await position(), before)
    await preview.getByText('Close').click()
    assert.equal(await position(), before)
  }
  await tile.click()
  await preview.getByText('Remix at the press').click()
  assert.equal(await page.evaluate(() => document.activeElement.id), 'sigil-github')
  assert.equal(documents, 1)
  assert.deepEqual(errors, [])
  await page.close()
  console.log(`Passed ${width}×${height} ${colorScheme}`)
}

const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const scheme of ['light', 'dark']) {
    await check(browser, 1440, 900, scheme)
    await check(browser, 390, 844, scheme)
  }
} finally {
  await browser.close()
}

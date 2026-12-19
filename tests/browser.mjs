// Usage: node tests/browser.mjs <demo-url> [output-directory]
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright-core'

const base = new URL(process.argv[2])
const output = process.argv[3] || 'work/screens'
const source = 'https://github.com/loaff123/monai-wave-bench'
const live = base.hostname === 'loaff123.github.io'
if (live) assert.equal(base.pathname, '/monai-wave-bench/')
await mkdir(output, { recursive: true })

async function checkLinks(page) {
  const anchor = page.locator('#source')
  await anchor.waitFor({ state: 'visible' })
  assert.equal(await anchor.getAttribute('href'), source)
  if (!live) return
  // Check both destinations in the same clean session. Keep GitHub's own
  // optional requests separate from the demo's resource/error assertions.
  const repo = await page.context().newPage()
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await repo.goto(await anchor.getAttribute('href'), { waitUntil: 'domcontentloaded' })
      assert(response.ok(), `GitHub HTTP ${response.status()}`)
      assert.equal(repo.url(), source)
      const link = repo.locator(`article a[href="${base.href}"]`).first()
      await link.waitFor({ state: 'visible', timeout: 12000 })
      const demo = await repo.goto(await link.getAttribute('href'), { waitUntil: 'domcontentloaded' })
      assert(demo.ok(), `Pages HTTP ${demo.status()}`)
      assert.equal(repo.url(), base.href)
      await repo.close()
      return
    } catch (error) {
      if (attempt === 2) throw error
      await sleep(2000 * (attempt + 1))
    }
  }
}

async function exercise(browser, name, width, height) {
  const mobile = name === 'mobile'
  const context = await browser.newContext({
    viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
    deviceScaleFactor: 1, locale: 'en-US'
  })
  await context.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  const errors = [], assets = new Set()
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', e => errors.push(e.message))
  page.on('requestfailed', r => errors.push(`${r.url()} ${r.failure()?.errorText}`))
  page.on('response', r => {
    if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`)
    if (/^https?:/.test(r.url())) assets.add(r.url())
  })
  const fit = async phase => {
    const w = await page.evaluate(() => document.documentElement.scrollWidth)
    assert(w <= width + 1, `${name} ${phase}: ${w}px wide for ${width}px viewport`)
  }
  const capture = async (suffix = '') => {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await fit(suffix || 'revealed')
    await page.screenshot({ path: join(output, name + suffix + '.png'), animations: 'disabled' })
  }
  const response = await page.goto(base.href)
  assert(response.ok(), `Demo HTTP ${response.status()}`)
  assert.equal(page.url(), base.href)
  assert.equal(await page.evaluate(() => !!navigator.gpu), false)
  const $ = selector => page.locator('#' + selector)
  const click = id => mobile ? $(id).tap() : $(id).click()
  const key = async k => {
    await page.evaluate(() => document.activeElement.blur())
    await page.keyboard.press(k)
  }
  const pressed = async id => (await $(id).getAttribute('aria-pressed')) === 'true'
  const clock = async () => Number(await $('clock').inputValue())
  const language = () => page.locator('html').getAttribute('lang')
  const close = (a, b) => assert(Math.abs(a - b) < 1e-6, `${a} != ${b}`)
  const hidden = id => $(id).waitFor({ state: 'hidden' })
  const visible = id => $(id).waitFor({ state: 'visible' })
  await visible('reveal')
  await page.waitForFunction(() => typeof window.benchmarkRender === 'function')
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await language(), 'en')
  assert(await pressed('g7') && await pressed('angled'))
  await hidden('observed')
  await capture('-initial')

  const data = await (await context.request.get(new URL('data.json', base).href)).json()
  for (const run of ['base', 'lab', 'changed']) {
    for (const [i, peak] of data.peaks[run].entries()) {
      const sample = data.t.findIndex(t => Math.abs(t - peak.t) < 1e-6)
      assert(sample >= 0, `missing ${run} crest sample ${i}`)
      close(data[run][i][sample], peak.mm)
    }
  }
  const peakTime = i => data.peaks.base[i].t
  async function checkPeak(i) {
    const text = await $('peak').innerText()
    assert.match(text, /[0-9.]+\s*s/)
    close(Number(text.match(/[0-9.]+/)[0]), peakTime(i))
  }
  await checkPeak(1)
  await click('reveal')
  await visible('observed')
  assert(!await pressed('play'))
  close(await clock(), peakTime(1))
  await capture()
  assert.match(await $('observed').innerText(),/38\.95 mm/)
  assert.match(await $('error').innerText(),/2\.56 mm high/)
  assert.match(await $('level').innerText(),/41\.51 mm/)
  await click('lang')
  assert.equal(await language(), 'zh-CN')
  await visible('observed')
  close(await clock(), peakTime(1))
  await fit('Chinese')
  await click('lang')

  for (const [id, i] of [['g5', 0], ['g9', 2]]) {
    await click(id)
    assert(await pressed(id))
    await checkPeak(i)
    if(i===0) assert.match(await $('error').innerText(),/Flat lab peak/)
    await click('jump')
    close(await clock(), peakTime(i))
  }
  for (const id of ['section', 'overhead', 'angled']) {
    await click(id)
    assert(await pressed(id))
    await fit(id)
  }
  await click('flow')
  assert(!await pressed('flow'))
  await click('flow')
  await click('first')
  assert.match(await $('inspection').innerText(),/x [0-9.]+ m, y [0-9.]+ m/)
  await key('ArrowRight')
  close(await clock(), peakTime(2) + 0.05)
  await key('ArrowLeft')
  close(await clock(), peakTime(2))
  await key('7')
  assert(await pressed('g7'))
  await key('Space')
  assert(await pressed('play'))
  await page.waitForFunction(t => Number(document.querySelector('#clock').value) !== t, await clock())
  await key('Space')
  assert(!await pressed('play'))

  if (!await $('observed').isVisible()) await click('reveal')
  await click('compare')
  await visible('altered')
  assert((await $('altered').innerText()).includes('Model prediction only · No lab measurement'))
  await hidden('observed')
  await hidden('reveal')
  await capture('-compare')
  if(data.raiseMm===45){
    assert.match(await $('altResult').innerText(),/17\.05 s/)
    assert.match(await $('error').innerText(),/0\.44 mm lower/)
  }
  assert(!(await $('observed').isVisible()))
  if (await pressed('play')) await click('play')
  const time = await clock()
  await click('lang')
  await visible('altered')
  await hidden('observed')
  close(await clock(), time)
  await fit('Chinese comparison')
  await click('reset')
  await hidden('altered')
  await visible('reveal')
  await hidden('observed')
  assert.equal(await language(), 'zh-CN')
  assert(await pressed('g7') && await pressed('angled'))
  await click('lang')
  await key('5')
  assert(await pressed('g5'))
  await key('r')
  assert(await pressed('g7'))
  if (await pressed('play')) await click('play')
  const renderMs = await page.evaluate(() => window.benchmarkRender())
  assert(Number.isFinite(renderMs) && renderMs > 0)
  await page.locator('summary').click()
  await fit('technical details')
  for (const link of await page.locator('a[href^="./"]').all()) {
    const url = new URL(await link.getAttribute('href'),base)
    const r = await context.request.get(url.href)
    assert(r.ok() && (await r.body()).length > 40, 'Missing download: '+url)
  }
  await checkLinks(page)
  assert(assets.size > 1)
  for (const url of assets) assert(url.startsWith(base.href), 'Asset outside project: ' + url)
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ name, width, height, chrome: browser.version(),
    assets: assets.size, webgpu: false, liveLinks: live, renderMs, errors }))
  await context.close()
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  await exercise(browser, 'desktop', 1440, 900)
  await exercise(browser, 'mobile', 390, 844)
} finally {
  await browser.close()
}

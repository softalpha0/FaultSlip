// The home page in a real browser. It needs only the site: no database, no login.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { openBrowser, pause, until } from './browser.mjs'

const { SITE } = process.env
let browser
before(async () => { browser = await openBrowser() })
after(() => browser?.close())

const size = (width, height) => browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 })
const press = async (key, code) => {
  for (const type of ['keyDown', 'keyUp']) await browser.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code })
}

test('it fits every screen, and "Try it" shows without scrolling', async () => {
  for (const [width, height] of [[320, 568], [360, 640], [375, 812], [768, 1024], [1024, 768], [1280, 800], [1920, 1080]]) {
    await size(width, height)
    await browser.goto(`${SITE}/`)
    await browser.run('document.fonts.load("700 40px heading")')
    const page = await browser.run(`({
      fits: document.documentElement.scrollWidth <= innerWidth,
      tryIt: [...document.querySelectorAll('section button')].find((b) => b.textContent === 'Try it').getBoundingClientRect().bottom,
      bottom: Math.round(document.documentElement.scrollHeight - scrollY - document.querySelector('footer:last-of-type').getBoundingClientRect().bottom),
    })`)
    assert.ok(page.fits, `${width}: no sideways scrolling`)
    assert.ok(page.tryIt <= height, `${width}x${height}: Try it ends at ${page.tryIt}`)
    assert.ok(Math.abs(page.bottom) <= 1, `${width}: ${page.bottom}px of empty space under the footer`)
  }
})

test('the sample screens are labelled, and nothing in them can be used', async () => {
  await size(1280, 800)
  await browser.goto(`${SITE}/`)
  const screens = await browser.run(`[...document.querySelectorAll('[role=img]')].map((s) => ({ name: s.getAttribute('aria-label'), label: s.innerText.trim().startsWith('Sample'), off: [...s.querySelectorAll('button, input, select, textarea, a')].every((e) => e.closest('[inert]')) }))`)
  assert.equal(screens.length, 9)
  for (const { name, label, off } of screens) assert.ok(name.startsWith('Sample screen. ') && label && off, name)
})

test('the keyboard reaches every control in order, with a ring that shows', async () => {
  await browser.goto(`${SITE}/`)
  await pause(500)
  const stops = []
  for (let i = 0; i < 40; i++) {
    await press('Tab', 9)
    const stop = await browser.run(`(() => { const e = document.activeElement; if (e === document.body) return null; const s = getComputedStyle(e); return { text: e.innerText.trim(), ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 } })()`)
    if (!stop) break
    stops.push(stop)
  }
  assert.deepEqual(stops.map((s) => s.text), [
    'Skip the menu', 'FaultSlip', 'How it works', 'Features', 'The story', 'Questions', 'Log in', 'Try it',
    'Try it', 'See how it works',
    'Does the customer need an app?', 'Can an answer be changed?', 'Is it a legal signature?', 'What happens to photos?', 'Who can see a slip?',
    'Try it', 'Log in', 'GitHub', 'MIT licence',
  ])
  assert.ok(stops.every((s) => s.ring))
})

test('the phone menu opens and closes, and opens even without JavaScript', async () => {
  await size(375, 812)
  const open = () => browser.run(`document.querySelector('header details').open`)
  const summary = `document.querySelector('header summary')`
  await browser.scripts(false)
  await browser.goto(`${SITE}/`)
  await browser.tap(summary)
  assert.equal(await open(), true)
  await browser.scripts(true)
  await browser.goto(`${SITE}/`)
  await pause(1000)
  await browser.tap(summary)
  await until('it opens', open)
  await press('Escape', 27)
  await until('Escape closes it', async () => !(await open()))
  await browser.tap(summary)
  await until('it opens again', open)
  await browser.tap(`[...document.querySelectorAll('header details a')].find((a) => a.textContent === 'Questions')`)
  await until('a link closes it', async () => !(await open()))
  assert.equal(await browser.run('location.hash'), '#questions')
})

test('it asks for nothing outside this site', async () => {
  const from = browser.requests.length
  await browser.goto(`${SITE}/`)
  await pause(1000)
  const urls = browser.requests.slice(from).map((r) => r.url).filter((url) => !url.startsWith('data:'))
  assert.deepEqual(urls.filter((url) => new URL(url).origin !== new URL(SITE).origin), [])
})

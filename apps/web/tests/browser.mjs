// Drives the Edge or Chrome already on this computer. Set BROWSER to use another one.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const program = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((path) => path && existsSync(path))

export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export async function until(what, check, ms = 30_000) {
  for (const end = Date.now() + ms; Date.now() < end; await pause(100)) {
    const value = await Promise.resolve().then(check).catch(() => null)
    if (value) return value
  }
  throw new Error(`Never happened: ${what}`)
}

export async function openBrowser(flags = []) {
  if (!program) throw new Error('No Edge or Chrome found. Set BROWSER to its path.')
  const folder = await mkdtemp(join(tmpdir(), 'faultslip-browser-'))
  const child = spawn(program, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', ...flags, `--user-data-dir=${folder}`, 'about:blank'], { stdio: 'ignore' })
  const port = await until('the browser starts', async () => (await readFile(join(folder, 'DevToolsActivePort'), 'utf8')).split('\n')[0])
  const tab = await until('a tab opens', async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'))
  const socket = new WebSocket(tab.webSocketDebuggerUrl)
  await new Promise((resolve) => (socket.onopen = resolve))

  let last = 0
  const waiting = new Map()
  const listeners = new Map()
  const requests = [] // every address the browser asks for
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    waiting.set(++last, { resolve, reject })
    socket.send(JSON.stringify({ id: last, method, params }))
  })
  socket.onmessage = ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data)
    if (method === 'Network.requestWillBeSent') requests.push({ url: params.request.url, method: params.request.method, type: params.type })
    if (!id) return listeners.get(method)?.(params)
    if (error) waiting.get(id).reject(new Error(error.message))
    else waiting.get(id).resolve(result)
    waiting.delete(id)
  }
  const run = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  await send('Page.enable')
  await send('Network.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true })

  return {
    send, run, requests,
    /** Calls back for each event of one kind that the browser reports. */
    on: (method, listener) => listeners.set(method, listener),
    scripts: (on) => send('Emulation.setScriptExecutionDisabled', { value: !on }),
    async goto(url) {
      await send('Page.navigate', { url })
      await until(`${url} loads`, () => run(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`))
    },
    /** A real tap in the middle of the element that the expression finds. */
    async tap(find) {
      const at = await run(`(() => { const e = ${find}; if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
      if (!at) throw new Error(`Nothing to tap: ${find}`)
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 })
    },
    async type(id, text) {
      await run(`document.getElementById(${JSON.stringify(id)}).focus()`)
      await send('Input.insertText', { text })
    },
    async pressEnter() {
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' && { text: '\r' }) })
    },
    async close() {
      const gone = new Promise((resolve) => child.once('exit', resolve))
      await send('Browser.close').catch(() => {})
      await gone
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
    },
  }
}

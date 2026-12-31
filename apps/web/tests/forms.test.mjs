// With slow or broken JavaScript, a browser sends a form by itself. What was typed must never reach the address.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { openBrowser, pause, until } from './browser.mjs'
import { closeDb, customer, needsStaff, newStaff, post, rows, SITE, slipForm } from './setup.mjs'

let browser
before(async () => { browser = await openBrowser() })
after(async () => {
  await browser?.close()
  await closeDb()
})

const FORM = `document.querySelector('main form')`
const SUBMIT = `[...${FORM}.querySelectorAll('button')].find((b) => b.type === 'submit')`
const button = (label) => `[...document.querySelectorAll('main button')].find((b) => b.textContent.startsWith(${JSON.stringify(label)}))`

async function choosePhoto() {
  const { root } = await browser.send('DOM.getDocument')
  const { nodeId } = await browser.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#camera' })
  await browser.send('DOM.setFileInputFiles', { nodeId, files: [fileURLToPath(new URL('./part.jpg', import.meta.url))] })
  await until('the photo is ready', () => browser.run(`!!document.querySelector('main form img.photo')`))
}

/**
 * Types into a form and sends it with JavaScript off. `opens` names a button that shows the form:
 * that needs JavaScript, so there it is switched off once the form is open.
 */
async function sendWithoutScripts(path, typed, opens) {
  const { goto, pressEnter, requests, run, scripts, tap, type } = browser
  await scripts(Boolean(opens))
  await goto(SITE + path)
  if (opens) {
    await until('the page is ready', async () => {
      if (!(await run(`!!${FORM} && !!document.getElementById(${JSON.stringify(Object.keys(typed)[0])})`))) await tap(button(opens))
      return run(`!!document.getElementById(${JSON.stringify(Object.keys(typed)[0])}) && !${SUBMIT}.disabled`)
    })
    await scripts(false)
  }
  for (const [id, text] of Object.entries(typed)) {
    await run(`document.getElementById(${JSON.stringify(id)}).value = ''`)
    await type(id, text)
    assert.equal(await run(`document.getElementById(${JSON.stringify(id)}).value`), text)
  }
  const from = requests.length
  const pages = () => requests.slice(from).filter((r) => r.type === 'Document')
  if (!opens) {
    assert.equal(await run(`${SUBMIT}.disabled`), true, 'the button waits for the page to be ready')
    await tap(SUBMIT)
    await pressEnter()
    await pause(500)
    assert.deepEqual(pages(), [], 'an early tap or Enter sends nothing')
    // Even if the button could be tapped, the address must stay clean.
    await run(`${SUBMIT}.disabled = false`)
  }
  await tap(SUBMIT)
  await until('the browser sends the form', () => pages().length)
  await until('the next page', () => run(`document.readyState === 'complete'`))
  await pause(300)

  assert.equal(pages()[0].method, 'POST')
  assert.equal(await run('location.href'), SITE + path)
  for (const { url } of requests.slice(from)) {
    for (const [id, text] of Object.entries(typed)) {
      assert.ok(!decodeURIComponent(url.replaceAll('+', ' ')).includes(text), `${id} is in an address`)
    }
  }
  await scripts(true)
}

const login = { email: 'typed-here@example.com', password: 'typed-secret-1' }
const slip = { note: 'Typed fault note', labour: '7,654' }

test('sign-in form', () => sendWithoutScripts('/workshop', login))
test('set up your login form', () => sendWithoutScripts('/workshop', { code: 'typed-code-1', ...login }, 'First time here'))

test('forms behind the login', needsStaff, async (t) => {
  const staff = await newStaff()
  const [own] = await rows('insert into workshops default values returning id')
  await rows('update staff set workshop_id = $1 where user_id = (select id from auth."user" where email = $2)', [own.id, staff.email])
  const { cookie } = staff
  const at = cookie.indexOf('=')
  const set = await browser.send('Network.setCookie', { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: SITE, secure: SITE.startsWith('https') })
  assert.ok(set.success)
  const newJob = async () => (await (await post('/api/workshop/jobs', { ...customer, itemType: 'laptop', itemName: 'Test laptop' }, { cookie })).json()).id

  await t.test('workshop name', () => sendWithoutScripts('/workshop', { workshopName: 'Typed Repairs' }))
  await rows("update workshops set name = 'Test Repairs' where id = $1", [own.id])
  await t.test('change the workshop name', () => sendWithoutScripts('/workshop', { workshopName: 'Typed Repairs' }, 'Change name'))
  await t.test('new job', () => sendWithoutScripts('/workshop/new', { itemName: 'Typed laptop', customerName: 'Typed Person', customerPhone: '08011122233' }))
  const jobId = await newJob()
  await t.test('add a fault', () => sendWithoutScripts(`/workshop/jobs/${jobId}`, slip))
  assert.equal((await post(`/api/workshop/jobs/${jobId}/slips`, slipForm(), { cookie })).status, 201)
  const before = await rows('select * from slips where job_id = $1', [jobId])
  await t.test('edit a fault', () => sendWithoutScripts(`/workshop/jobs/${jobId}`, slip, 'Edit'))
  assert.deepEqual(await rows('select * from slips where job_id = $1', [jobId]), before, 'nothing was changed')
})

test('tapping again while a save finishes never saves twice', needsStaff, async (t) => {
  const { goto, run, send, tap, type } = browser
  const [own] = await rows("insert into workshops (name) values ('Test Repairs') returning id")
  const staff = await newStaff()
  await rows('update staff set workshop_id = $1 where user_id = (select id from auth."user" where email = $2)', [own.id, staff.email])
  const at = staff.cookie.indexOf('=')
  await send('Network.setCookie', { name: staff.cookie.slice(0, at), value: staff.cookie.slice(at + 1), url: SITE, secure: SITE.startsWith('https') })
  // Slow data, so there is time to tap again between the save and the next page.
  const slow = (latency) => send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: -1, uploadThroughput: -1 })
  const ready = (label) => until(`${label} is ready`, () => run(`!!${button(label)} && !${button(label)}.disabled`))
  /** Taps the form's button over and over, as fast as it can, until the check passes. */
  async function tapUntil(what, check) {
    await slow(700)
    await run(`window.taps = 0; window.tapping = setInterval(() => { const b = document.querySelector('main form') && ${SUBMIT}; if (b && !b.disabled) { window.taps++; b.click() } }, 20)`)
    await until(what, check)
    const taps = await run('clearInterval(window.tapping), window.taps')
    await slow(0)
    return taps
  }
  const jobs = () => rows('select * from jobs where workshop_id = $1', [own.id])
  const slips = () => rows('select * from slips where job_id in (select id from jobs where workshop_id = $1)', [own.id])

  await t.test('new job', async () => {
    await goto(`${SITE}/workshop/new`)
    await ready('Save and add')
    await run(`document.getElementById('itemType').focus()`)
    await run(`(() => { const s = document.getElementById('itemType'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'laptop'); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
    for (const [id, text] of [['itemName', 'Twice laptop'], ['customerName', customer.customerName], ['customerPhone', customer.customerPhone]]) await type(id, text)
    await tapUntil('the job page opens', () => run(`/jobs\\/[0-9a-f-]{36}$/.test(location.pathname) && document.querySelector('h1').textContent === 'Twice laptop'`))
    assert.equal((await jobs()).length, 1)
  })

  await t.test('add a fault', async () => {
    const [job] = await jobs()
    await goto(`${SITE}/workshop/jobs/${job.id}`)
    await ready('Save this fault')
    await choosePhoto()
    await type('note', 'Tapped twice')
    await run(`document.querySelector('input[value=fix_soon]').click()`)
    await run(`(() => { const s = document.getElementById('condition'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'none'); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
    await type('labour', '5,000')
    await tapUntil('the fault shows', () => run(`!!${button('Delete this draft')}`))
    assert.equal((await slips()).length, 1)
  })

  await t.test('forms that stay on the page work again after saving', async () => {
    for (const note of ['First edit', 'Second edit']) {
      await ready('Edit')
      await tap(button('Edit'))
      await ready('Save')
      await run(`document.getElementById('note').value = ''`)
      await type('note', note)
      await tap(SUBMIT)
      await until(`${note} shows`, () => run(`document.querySelector('main .note')?.textContent === ${JSON.stringify(note)} && !document.getElementById('note')`))
      assert.equal((await slips())[0].note, note)
    }
    await goto(`${SITE}/workshop`)
    for (const name of ['First name', 'Second name']) {
      await ready('Change name')
      await tap(button('Change name'))
      await ready('Save the name')
      await run(`document.getElementById('workshopName').value = ''`)
      await type('workshopName', name)
      await tap(SUBMIT)
      await until(`${name} shows`, () => run(`document.querySelector('.workshop-name strong')?.textContent === ${JSON.stringify(name)}`))
    }
  })

  await t.test('a form works again after a mistake', async () => {
    await goto(`${SITE}/workshop/new`)
    await ready('Save and add')
    for (let i = 0; i < 2; i++) {
      await tap(SUBMIT)
      await until('the mistake shows', () => run(`!!document.getElementById('itemName-error')`))
      await ready('Save and add')
    }
    assert.equal((await jobs()).length, 1)
  })

  await t.test('sign in', async () => {
    await send('Network.clearBrowserCookies')
    await goto(`${SITE}/workshop`)
    await ready('Sign in')
    await type('email', staff.email)
    await type('password', staff.password)
    assert.equal(await tapUntil('the jobs list opens', () => run(`document.body.innerText.includes('Twice laptop')`)), 1, 'one tap is enough')
  })
})

// With slow or broken JavaScript, a browser sends a form by itself. What was typed must never reach the address.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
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

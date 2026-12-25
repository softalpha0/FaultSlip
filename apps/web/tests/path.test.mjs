// The whole path against a running app and its real database. See README, "Tests".
//   SITE, WORKSHOP_CODE, BACKEND_URL, PUBLISHABLE_KEY
// For a deployed app also set DB_TOKEN to the output of: aws amplifygen3 db token -e preview --output json
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { createDatabaseConnector } from '@aws-amplifygen3/db-js'
import pg from 'pg'

const { SITE, WORKSHOP_CODE, BACKEND_URL, PUBLISHABLE_KEY } = process.env
const jpeg = await readFile(new URL('./part.jpg', import.meta.url))
const IN_USE = ['23001', '23503'] // which one depends on the Postgres version
let db
let cookie

const post = (path, body, headers = {}) =>
  fetch(SITE + path, {
    method: 'POST',
    headers: body instanceof FormData ? headers : { 'content-type': 'application/json', ...headers },
    body: body instanceof FormData ? body : JSON.stringify(body),
  })
const fields = {
  note: 'Timing chain is loose. This is the real cause.', warning: 'not_safe', condition: 'new', part: '80,000',
  labour: '30,000', customerName: 'Test Customer', customerPhone: '08000000000', carModel: 'Test Sedan', carYear: '2012',
}
function slipForm(changes = {}, photo = jpeg) {
  const form = new FormData()
  for (const [key, value] of Object.entries({ ...fields, ...changes })) form.set(key, value)
  form.set('photo', new Blob([photo]), 'fault.jpg')
  return form
}
async function makeSlip() {
  const response = await post('/api/workshop/slips', slipForm(), { cookie })
  assert.equal(response.status, 201, await response.clone().text())
  const { token, jobId } = await response.json()
  return { token, jobId, ...(await readPage(token)) }
}
/** Reads the slip id and fingerprint the way a browser gets them: from the page itself. */
async function readPage(token) {
  const response = await fetch(`${SITE}/s/${token}`)
  const html = await response.text()
  const pick = (name) => html.match(new RegExp(`${name}\\\\?":\\\\?"([0-9a-f-]+)`))?.[1]
  return { html, page: response, slipId: pick('slipId'), fingerprint: pick('fingerprint') }
}
const answer = (slip, choice, extra = {}) =>
  post(`/api/answer/${slip.token}`, { slipId: slip.slipId, fingerprint: slip.fingerprint, answer: choice, ...extra })
const rows = async (sql, values) => (await db.query(sql, values)).rows
const decisions = (slip) => rows('select * from decisions where slip_id = $1', [slip.slipId])
const slipState = async (id) => (await rows('select state from slips where id = $1', [id]))[0].state

/** Runs SQL as the database owner and expects the database to refuse it. Always rolled back. */
async function refused(sql, values, code) {
  await db.query('begin')
  try {
    await assert.rejects(db.query(sql, values), (error) => {
      assert.ok([code].flat().includes(error.code), `${sql} -> ${error.code} ${error.message}`)
      return true
    })
  } finally {
    await db.query('rollback')
  }
}

before(async () => {
  if (process.env.DB_TOKEN) {
    const { host, port, user, database, token } = JSON.parse(process.env.DB_TOKEN)
    db = new pg.Client({ host, port, user, database, password: token, ssl: { rejectUnauthorized: true } })
  } else {
    db = new pg.Client(await createDatabaseConnector({ backendUrl: BACKEND_URL }).pgConfig())
  }
  await db.connect()
  const response = await post('/api/workshop/session', { code: WORKSHOP_CODE })
  assert.equal(response.status, 200, await response.clone().text())
  const set = response.headers.getSetCookie()[0]
  assert.match(set, /HttpOnly/i)
  assert.match(set, /SameSite=strict/i)
  cookie = set.split(';')[0]
})
after(() => db?.end())

test('the mechanic page is closed without the workshop code', async () => {
  assert.equal((await post('/api/workshop/session', { code: 'wrong-code-here' })).status, 401)
  assert.equal((await post('/api/workshop/slips', slipForm())).status, 401)
  assert.equal((await post('/api/workshop/slips', slipForm(), { cookie: 'workshop=9999999999999.abc' })).status, 401)
  const slip = await makeSlip()
  const job = await fetch(`${SITE}/workshop/jobs/${slip.jobId}`, { redirect: 'manual' })
  assert.ok(!(await job.text()).includes(fields.customerName))
})

test('bad slips and files that are not photos are refused', async () => {
  for (const form of [slipForm({ part: '80k' }), slipForm({ warning: '' }), slipForm({}, Buffer.from('hello')), slipForm({}, Buffer.alloc(400_000, 1))]) {
    assert.equal((await post('/api/workshop/slips', form, { cookie })).status, 400)
  }
  // When deployed, Amplify's firewall stops this one first, with 403.
  const code = (await post('/api/workshop/slips', slipForm({}, Buffer.from('<svg/>')), { cookie })).status
  assert.ok([400, 403].includes(code), String(code))
})

test('the link opens with no login, shows the slip, and opening it is not an answer', async () => {
  const slip = await makeSlip()
  for (let i = 0; i < 3; i++) await fetch(`${SITE}/s/${slip.token}`, { headers: { 'user-agent': 'WhatsApp/2.24' } })
  await fetch(`${SITE}/s/${slip.token}`, { method: 'HEAD' })
  assert.equal((await fetch(`${SITE}/api/answer/${slip.token}`)).status, 405)
  for (const text of [fields.note, '₦110,000', 'not safe to drive until this is fixed']) assert.ok(slip.html.includes(text), text)
  assert.ok(!slip.html.includes(fields.customerPhone), 'the page must not show the phone number')
  assert.match(slip.page.headers.get('x-robots-tag'), /noindex/)
  assert.deepEqual(await decisions(slip), [])
  assert.equal(await slipState(slip.slipId), 'sent')
})

test('approve saves the exact warning, price and time, once', async () => {
  const slip = await makeSlip()
  const started = Date.now()
  const replies = await Promise.all([1, 2, 3, 4].map(() => answer(slip, 'approved')))
  assert.deepEqual(replies.map((r) => r.status), [200, 200, 200, 200])
  const saved = await decisions(slip)
  assert.equal(saved.length, 1)
  assert.equal(saved[0].answer, 'approved')
  assert.equal(Number(saved[0].agreed_total_kobo), 11_000_000)
  assert.equal(saved[0].warning_shown, 'The workshop says this car is not safe to drive until this is fixed.')
  assert.equal(saved[0].slip_snapshot.note, fields.note)
  assert.ok(Math.abs(saved[0].decided_at.getTime() - started) < 120_000)
  assert.equal(await slipState(slip.slipId), 'approved')
  await answer(slip, 'declined', { understood: true })
  assert.equal((await decisions(slip))[0].answer, 'approved', 'a later tap cannot change the answer')
})

test('refusing needs the second tap', async () => {
  const slip = await makeSlip()
  assert.equal((await answer(slip, 'declined')).status, 400)
  assert.deepEqual(await decisions(slip), [])
  assert.equal((await answer(slip, 'declined', { understood: true })).status, 200)
  const [saved] = await decisions(slip)
  assert.equal(saved.answer, 'declined')
  assert.equal(saved.understood, true)
  assert.match(saved.warning_shown, /not safe to drive/)
})

test('an answer is refused if the slip changed after the page was opened', async () => {
  const opened = await makeSlip()
  const change = await post(`/api/workshop/slips/${opened.slipId}`, { ...fields, part: '95,000' }, { cookie })
  assert.equal(change.status, 200)
  assert.equal((await answer(opened, 'approved')).status, 409)
  assert.equal((await answer(opened, 'declined', { understood: true })).status, 409)
  assert.deepEqual(await decisions(opened), [])
  const now = { ...opened, ...(await readPage(opened.token)) }
  assert.notEqual(now.slipId, opened.slipId)
  assert.ok(now.html.includes('₦125,000'))
  assert.equal((await answer({ ...now, fingerprint: opened.fingerprint }, 'approved')).status, 409)
  assert.equal((await answer(now, 'approved')).status, 200)
  assert.equal(Number((await decisions(now))[0].agreed_total_kobo), 12_500_000)
  const late = await post(`/api/workshop/slips/${now.slipId}`, { ...fields, part: '99,000' }, { cookie })
  assert.equal(late.status, 409, 'the workshop cannot change an answered slip')
})

test('a change and an answer at the same moment never both win', async () => {
  for (let i = 0; i < 4; i++) {
    const slip = await makeSlip()
    const [a, c] = await Promise.all([
      answer(slip, 'approved'), post(`/api/workshop/slips/${slip.slipId}`, { ...fields, part: '99,000' }, { cookie }),
    ])
    assert.deepEqual([a.status, c.status].sort(), [200, 409])
  }
})

test('one link cannot answer or show another job', async () => {
  const [mine, other] = [await makeSlip(), await makeSlip()]
  assert.equal((await answer({ ...other, token: mine.token }, 'approved')).status, 404)
  assert.deepEqual(await decisions(other), [])
  const photo = other.html.match(/\/photo\/([0-9a-f-]{36})/)[1]
  const own = await fetch(`${SITE}/s/${other.token}/photo/${photo}`)
  assert.equal(own.headers.get('content-type'), 'image/jpeg')
  assert.equal((await fetch(`${SITE}/s/${mine.token}/photo/${photo}`)).status, 404)
  assert.equal((await fetch(`${SITE}/s/${'A'.repeat(43)}`)).status, 404)
  const crossSite = await post(`/api/answer/${other.token}`, { slipId: other.slipId, fingerprint: other.fingerprint, answer: 'approved' }, { 'sec-fetch-site': 'cross-site' })
  assert.equal(crossSite.status, 403)
})

test('the database itself refuses to change or delete an answer', async () => {
  const slip = await makeSlip()
  await answer(slip, 'declined', { understood: true })
  const id = [slip.slipId]
  await refused("update decisions set answer = 'approved' where slip_id = $1", id, 'FS001')
  await refused('update decisions set agreed_total_kobo = 1 where slip_id = $1', id, 'FS001')
  await refused("update decisions set warning_shown = 'x' where slip_id = $1", id, 'FS001')
  await refused('update decisions set decided_at = now() where slip_id = $1', id, 'FS001')
  await refused('delete from decisions where slip_id = $1', id, 'FS001')
  await refused('truncate decisions', [], 'FS001')
  await refused('truncate slips cascade', [], 'FS001')
  await refused('truncate jobs cascade', [], 'FS001')
  await refused('update slips set part_kobo = 1 where id = $1', id, 'FS001')
  await refused("update slips set warning = 'can_wait' where id = $1", id, 'FS001')
  await refused("update slips set note = 'new note' where id = $1", id, 'FS001')
  await refused("update slips set state = 'sent' where id = $1", id, 'FS001')
  await refused('delete from slips where id = $1', id, 'FS001')
  await refused("update photos set type = 'image/jpeg' where id = (select photo_id from slips where id = $1)", id, 'FS001')
  await refused('delete from photos where id = (select photo_id from slips where id = $1)', id, IN_USE)
  await refused('delete from jobs where id = $1', [slip.jobId], IN_USE)
  const again = `insert into decisions (slip_id, answer, understood, agreed_total_kobo, warning_shown, slip_snapshot, decided_at)
                 values ($1, 'approved', false, 11000000, 'x', '{}', now())`
  await refused(again, id, 'FS002')
})

test('the database refuses a made-up answer', async () => {
  const slip = await makeSlip()
  const insert = (answered, understood, total) =>
    [`insert into decisions (slip_id, answer, understood, agreed_total_kobo, warning_shown, slip_snapshot, decided_at)
      values ($1, $2, $3, $4, 'x', '{}', now())`, [slip.slipId, answered, understood, total]]
  await refused(...insert('approved', false, 1), 'FS003')
  await refused(...insert('declined', false, 11_000_000), '23514')
  await refused("update slips set state = 'approved' where id = $1", [slip.slipId], 'FS001')
})

test('a stranger with the public key cannot read or write anything through the Data API', async () => {
  await makeSlip()
  assert.ok(PUBLISHABLE_KEY && BACKEND_URL)
  const call = (path, init = {}) =>
    fetch(`${BACKEND_URL}/rest/${path}`, { ...init, headers: { apikey: PUBLISHABLE_KEY, 'content-type': 'application/json' } })
  for (const table of ['jobs', 'slips', 'photos', 'decisions']) {
    for (const [method, body] of [['GET'], ['POST', '{}'], ['PATCH', '{}'], ['DELETE']]) {
      const response = await call(method === 'GET' ? `${table}?select=*` : `${table}?id=not.is.null`, { method, body })
      const text = await response.text()
      assert.equal(response.status, 401, `${method} ${table}: ${response.status} ${text}`)
      assert.match(text, /42501/, `${method} ${table}: ${text}`)
      assert.ok(!text.includes(fields.customerPhone))
    }
  }
  const hidden = await call('attempts')
  assert.equal(hidden.status, 404, await hidden.text())
  const grants = await rows(`select r.role, t.name, p.kind from unnest(array['anon','authenticated']) r(role),
    unnest(array['jobs','slips','photos','decisions']) t(name), unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p(kind)
    where has_table_privilege(r.role, 'public.' || t.name, p.kind)`)
  assert.deepEqual(grants, [], 'signed-in strangers have no access either')
  const open = await rows("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity")
  assert.deepEqual(open, [])
})

test('only a hash of the link is stored', async () => {
  const slip = await makeSlip()
  const [job] = await rows('select * from jobs where id = $1', [slip.jobId])
  assert.ok(!JSON.stringify(job).includes(slip.token))
})

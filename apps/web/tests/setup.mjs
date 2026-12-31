// Shared by the tests that run against a running app and its real database. See README, "Tests".
//   SITE, BACKEND_URL, PUBLISHABLE_KEY
//   WORKSHOP_CODE: set it to test the workshop pages too. Without it, those tests are skipped
//                  and slips are put straight into the database.
//   DB_TOKEN:      for a deployed app, the output of: aws amplifygen3 db token -e preview --output json
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createDatabaseConnector } from '@aws-amplifygen3/db-js'
import pg from 'pg'

export const { SITE, WORKSHOP_CODE, BACKEND_URL, PUBLISHABLE_KEY } = process.env
export const needsStaff = { skip: WORKSHOP_CODE ? false : 'needs WORKSHOP_CODE' }
export const jpeg = await readFile(new URL('./part.jpg', import.meta.url))

let db
if (process.env.DB_TOKEN) {
  const { host, port, user, database, token } = JSON.parse(process.env.DB_TOKEN)
  db = new pg.Client({ host, port, user, database, password: token, ssl: { rejectUnauthorized: true } })
} else {
  db = new pg.Client(await createDatabaseConnector({ backendUrl: BACKEND_URL }).pgConfig())
}
await db.connect()
export const closeDb = () => db.end()
export const rows = async (sql, values) => (await db.query(sql, values)).rows

/** Runs SQL as the database owner and expects the database to refuse it. Always rolled back. */
export async function refused(sql, values, code) {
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
/** Runs work as the database owner, then undoes all of it. */
export async function undone(work) {
  await db.query('begin')
  try {
    await work()
  } finally {
    await db.query('rollback')
  }
}

export const post = (path, body, headers = {}) =>
  fetch(SITE + path, {
    method: 'POST',
    headers: body instanceof FormData ? headers : { 'content-type': 'application/json', ...headers },
    body: body instanceof FormData ? body : JSON.stringify(body),
  })
export const get = (path, cookie) => fetch(SITE + path, { headers: cookie ? { cookie } : {}, redirect: 'manual' })

export const newEmail = () => `test-${randomBytes(6).toString('hex')}@example.com`
export const newPassword = () => randomBytes(12).toString('hex')
export const cookieOf = (response) => {
  const line = response.headers.getSetCookie().find((c) => /session_token=[^;]/.test(c)) ?? ''
  assert.match(line, /HttpOnly/i)
  assert.match(line, /SameSite=lax/i)
  return line.split(';')[0]
}
export async function newStaff() {
  const email = newEmail()
  const password = newPassword()
  const response = await post('/api/session/join', { code: WORKSHOP_CODE, email, password })
  assert.equal(response.status, 201, await response.clone().text())
  return { email, password, cookie: cookieOf(response) }
}

export const car = { itemType: 'car', itemName: 'Test Saloon, 2012' }
export const customer = { customerName: 'Test Customer', customerPhone: '08000000000' }
export const fault = {
  note: 'Timing chain is loose. This is the real cause.', warning: 'not_safe', condition: 'new', part: '80,000', labour: '30,000',
}
export function slipForm(changes = {}, photo = jpeg) {
  const form = new FormData()
  for (const [key, value] of Object.entries({ ...fault, ...changes })) form.set(key, value)
  form.set('photo', new Blob([photo]), 'fault.jpg')
  return form
}

let testWorkshop
/** Puts a sent job straight into the database, following the same rules as the app. */
export async function seedJob(item = car, slips = [fault]) {
  const kobo = (naira) => Number(String(naira).replaceAll(',', '')) * 100
  // A workshop of their own keeps made-up jobs out of the real jobs list.
  testWorkshop ??= rows("select id from workshops where name = 'Automated tests'").then(async ([found]) =>
    (found ?? (await rows("insert into workshops (name) values ('Automated tests') returning id"))[0]).id)
  const [job] = await rows(
    `insert into jobs (workshop_id, customer_name, customer_phone, item_type, item_name) values ($1, $2, $3, $4, $5) returning id`,
    [await testWorkshop, customer.customerName, customer.customerPhone, item.itemType, item.itemName],
  )
  const [photo] = await rows('insert into photos (job_id, image) values ($1, $2) returning id', [job.id, jpeg])
  for (const slip of slips) {
    await rows(
      `insert into slips (job_id, photo_id, note, warning, condition, part_kobo, labour_kobo) values ($1, $2, $3, $4, $5, $6, $7)`,
      [job.id, photo.id, slip.note, slip.warning, slip.condition, kobo(slip.part), kobo(slip.labour)],
    )
  }
  await rows("update slips set state = 'sent' where job_id = $1", [job.id])
  const token = randomBytes(32).toString('base64url')
  await rows("insert into job_links (token_hash, job_id, expires_at) values ($1, $2, now() + interval '1 day')",
    [createHash('sha256').update(token).digest('hex'), job.id])
  return { jobId: job.id, token, ...(await readPage(token)) }
}

/** Reads what a browser gets: the page, and the fingerprint of each slip on it. */
export async function readPage(token) {
  const page = await get(`/s/${token}`)
  const html = await page.text()
  const fingerprints = Object.fromEntries([...html.matchAll(/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\\?":\\?"([0-9a-f]{64})/g)].map((m) => [m[1], m[2]]))
  const [slipId] = Object.keys(fingerprints)
  return { page, html, fingerprints, slipId, fingerprint: fingerprints[slipId] }
}
export const reread = async (slip) => ({ ...slip, ...(await readPage(slip.token)) })

export const answer = (slip, choice, slipId = slip.slipId, changes = {}) =>
  post(`/api/answer/${slip.token}`, {
    slipId, fingerprint: slip.fingerprints[slipId], answer: choice, understood: choice === 'declined', ...changes,
  })
export const decisions = (slipId) => rows('select * from decisions where slip_id = $1', [slipId])
export const slipOf = async (id) => (await rows('select * from slips where id = $1', [id]))[0]
/** An answer written straight into the database, for `rows` or `refused`. */
export const madeUp = (slipId, answered, understood, total) =>
  [`insert into decisions (slip_id, answer, understood, agreed_total_kobo, warning_label, warning_shown, slip_snapshot, decided_at)
    values ($1, $2, $3, $4, 'x', 'x', '{}', now())`, [slipId, answered, understood, total]]
/** The words a person sees, without tags or scripts. */
export const visible = (html) =>
  html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

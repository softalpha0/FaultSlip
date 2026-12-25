import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import {
  answer, closeDb, cookieOf, customer, decisions, fault, get, needsStaff, newEmail, newPassword, newStaff, post, refused, reread, rows,
  slipForm, slipOf, visible, WORKSHOP_CODE,
} from './setup.mjs'

after(closeDb)

describe('workshop', needsStaff, () => {
  let staff
  let cookie
  let workshopId
  const laptop = { itemType: 'laptop', itemName: 'Test laptop, 14 inch' }

  before(async () => {
    staff = await newStaff()
    cookie = staff.cookie
    // A new workshop of its own, with no name yet.
    const [own] = await rows('insert into workshops default values returning id')
    workshopId = own.id
    await rows('update staff set workshop_id = $1 where user_id = (select id from auth."user" where email = $2)', [own.id, staff.email])
  })
  const ok = async (response, status = 200) => {
    assert.equal(response.status, status, await response.clone().text())
    return response.json()
  }
  const newJob = async (item = laptop) => (await ok(await post('/api/workshop/jobs', { ...customer, ...item }, { cookie }), 201)).id
  const addSlip = (jobId, changes, photo) => post(`/api/workshop/jobs/${jobId}/slips`, slipForm(changes, photo), { cookie })
  const send = async (jobId, body = {}) => (await ok(await post(`/api/workshop/jobs/${jobId}/send`, body, { cookie }))).token
  const change = (slipId, body) => post(`/api/workshop/slips/${slipId}`, body, { cookie })
  const slipsOf = (jobId) => rows('select * from slips where job_id = $1 order by created_at', [jobId])
  async function sentJob(item) {
    const jobId = await newJob(item)
    await ok(await addSlip(jobId), 201)
    return reread({ jobId, token: await send(jobId) })
  }
  const bill = async (job) => visible(await (await get(`/s/${job.token}/bill`)).text())
  /** Sends a new version, and returns the page the customer now sees. */
  async function newVersion(job, part) {
    await ok(await change(job.slipId, { ...fault, part }))
    return reread({ ...job, token: await send(job.jobId) })
  }

  test('the workshop name is needed before the first send, and customers see it', async () => {
    const jobId = await newJob()
    await ok(await addSlip(jobId), 201)
    assert.equal((await post(`/api/workshop/jobs/${jobId}/send`, {}, { cookie })).status, 409)
    assert.equal((await slipsOf(jobId))[0].state, 'draft', 'nothing was sent')
    for (const path of ['/workshop', `/workshop/jobs/${jobId}`, `/workshop/jobs/${jobId}/bill`]) {
      const text = visible(await (await get(path, cookie)).text())
      assert.ok(text.includes('Your workshop’s name') && !text.includes('Send on WhatsApp'), path)
    }
    const setName = (workshopName, headers = { cookie }) => post('/api/workshop/name', { workshopName }, headers)
    assert.equal((await setName('Stranger Repairs', {})).status, 401)
    for (const bad of ['', ' x ', 'x'.repeat(61), 5]) assert.equal((await setName(bad)).status, 400)
    const others = () => rows('select id, name from workshops where id <> $1 order by id', [workshopId])
    const before = await others()
    await ok(await setName('  Test   Repairs '))
    assert.deepEqual(await rows('select name from workshops where id = $1', [workshopId]), [{ name: 'Test Repairs' }])
    assert.deepEqual(await others(), before, 'no other workshop changed')
    const page = await (await get(`/workshop/jobs/${jobId}`, cookie)).text()
    assert.ok(page.includes('Hello Test Customer. This is Test Repairs. We checked your laptop.'))
    const job = { jobId, token: await send(jobId) }
    assert.ok(visible((await reread(job)).html).includes('From Test Repairs'))
    assert.ok((await bill(job)).includes('From Test Repairs'))
  })

  test('changing the workshop name changes no job, slip or answer', async () => {
    const job = await sentJob()
    await answer(job, 'declined')
    const all = async () => [await rows('select * from jobs where id = $1', [job.jobId]), await slipsOf(job.jobId), await decisions(job.slipId)]
    const before = await all()
    await ok(await post('/api/workshop/name', { workshopName: 'Test Repairs' }, { cookie }))
    assert.deepEqual(await all(), before)
  })

  test('login: only the workshop code makes one, and only the right password opens it', async () => {
    const email = newEmail()
    const password = newPassword()
    assert.equal((await post('/api/session/join', { code: 'wrong-code-here', email, password })).status, 401)
    assert.equal((await post('/api/session/join', { code: WORKSHOP_CODE, email, password: 'short' })).status, 400)
    assert.equal((await post('/api/session', { email, password })).status, 401)
    assert.equal((await post('/api/session/join', { code: WORKSHOP_CODE, email: staff.email, password })).status, 409)
    assert.equal((await post('/api/session', { email: staff.email, password })).status, 401)
    const again = await post('/api/session', { email: staff.email, password: staff.password })
    assert.equal(again.status, 200)
    const second = cookieOf(again)
    assert.ok(visible(await (await get('/workshop', second)).text()).includes('New job'))
    await post('/api/session/end', {}, { cookie: second })
    assert.ok(!visible(await (await get('/workshop', second)).text()).includes('New job'), 'signing out ends the session')
  })

  test('a login that belongs to no workshop sees nothing', async () => {
    const other = await newStaff()
    await rows('delete from staff where user_id = (select id from auth."user" where email = $1)', [other.email])
    assert.equal((await post('/api/workshop/jobs', { ...customer, ...laptop }, { cookie: other.cookie })).status, 401)
    // The code and the right password finish a set-up that was cut off halfway.
    assert.equal((await post('/api/session/join', { code: WORKSHOP_CODE, email: other.email, password: other.password })).status, 201)
    assert.equal((await post('/api/workshop/jobs', { ...customer, ...laptop }, { cookie: other.cookie })).status, 201)
  })

  test('one workshop cannot see or change the jobs of another', async () => {
    const job = await sentJob()
    const other = await newStaff()
    const [place] = await rows("insert into workshops (name) values ('Other') returning id")
    await rows('update staff set workshop_id = $1 where user_id = (select id from auth."user" where email = $2)', [place.id, other.email])
    const as = { cookie: other.cookie }
    assert.equal((await post(`/api/workshop/slips/${job.slipId}`, fault, as)).status, 409)
    assert.equal((await post(`/api/workshop/jobs/${job.jobId}/send`, {}, as)).status, 409)
    assert.equal((await post(`/api/workshop/jobs/${job.jobId}/slips`, slipForm(), as)).status, 404)
    assert.equal((await get(`/workshop/jobs/${job.jobId}`, other.cookie)).status, 404)
    assert.equal((await get(`/workshop/photo/${(await slipOf(job.slipId)).photo_id}`, other.cookie)).status, 404)
    assert.ok(!(await (await get('/workshop', other.cookie)).text()).includes(laptop.itemName))
  })

  test('bad details and files that are not photos are refused', async () => {
    assert.equal((await post('/api/workshop/jobs', { ...customer, itemType: 'boat', itemName: 'x' }, { cookie })).status, 400)
    const jobId = await newJob()
    for (const [changes, photo] of [[{ part: '80k' }], [{ warning: '' }], [{}, Buffer.from('hello')], [{}, Buffer.alloc(400_000, 1)]]) {
      assert.equal((await addSlip(jobId, changes, photo)).status, 400)
    }
    assert.equal((await slipsOf(jobId)).length, 0)
  })

  test('the customer sees nothing until it is sent, and drafts can still change', async () => {
    const jobId = await newJob()
    assert.equal((await post(`/api/workshop/jobs/${jobId}/send`, {}, { cookie })).status, 409, 'nothing to send')
    await ok(await addSlip(jobId), 201)
    const [draft] = await slipsOf(jobId)
    await ok(await change(draft.id, { ...fault, part: '70,000' }))
    const token = await send(jobId)
    await ok(await addSlip(jobId, { note: 'Second fault, not sent' }), 201)
    const second = (await slipsOf(jobId)).find((slip) => slip.state === 'draft')
    const seen = await reread({ token })
    assert.ok(seen.html.includes('₦100,000') && !seen.html.includes('Second fault'))
    assert.equal((await answer({ token, fingerprints: { [second.id]: 'a'.repeat(64) } }, 'approved', second.id)).status, 404)
    await send(jobId, { what: 'bill' })
    assert.equal((await slipOf(second.id)).state, 'draft', 'sharing the bill sends no draft')
    await ok(await change(second.id, { action: 'discard' }))
    assert.equal((await slipsOf(jobId)).length, 1)
    assert.equal((await change(seen.slipId, { action: 'discard' })).status, 409, 'a sent slip stays')
  })

  test('sending again makes a new link, and the old one still works', async () => {
    const job = await sentJob()
    const token = await send(job.jobId)
    assert.notEqual(token, job.token)
    for (const each of [token, job.token]) assert.equal((await get(`/s/${each}`)).status, 200)
    const links = await rows('select * from job_links where job_id = $1', [job.jobId])
    assert.equal(links.length, 2)
    assert.ok(!JSON.stringify(links).includes(token), 'only a hash is stored')
  })

  test('an answer to an out-of-date page is refused', async () => {
    const old = await sentJob()
    const now = await newVersion(old, '95,000')
    assert.notEqual(now.slipId, old.slipId)
    for (const choice of ['approved', 'declined']) assert.equal((await answer(old, choice)).status, 409)
    assert.equal((await answer(now, 'approved', now.slipId, { fingerprint: old.fingerprint })).status, 409)
    assert.equal((await answer(now, 'approved')).status, 200)
    assert.equal(Number((await decisions(now.slipId))[0].agreed_total_kobo), 12_500_000)
  })

  test('approving a new version never doubles the bill', async () => {
    const first = await sentJob()
    await answer(first, 'approved')
    const second = await newVersion(first, '95,000')
    assert.ok((await bill(second)).includes('Total to pay ₦110,000'), 'the old approval stands while the new one waits')
    await answer(second, 'approved')
    assert.ok((await bill(second)).includes('Total to pay ₦125,000'))
    assert.equal((await slipOf(first.slipId)).state, 'replaced')
    assert.equal((await decisions(first.slipId)).length, 1, 'the first answer is kept')
  })

  test('refusing a new version leaves the old approval', async () => {
    const first = await sentJob()
    await answer(first, 'approved')
    const second = await newVersion(first, '95,000')
    await answer(second, 'declined')
    const text = await bill(second)
    assert.ok(text.includes('Total to pay ₦110,000') && text.includes('Warnings you refused'))
  })

  test('a refusal leaves the list only when a later version is approved', async () => {
    const first = await sentJob()
    await answer(first, 'declined')
    const second = await newVersion(first, '20,000')
    assert.ok((await bill(second)).includes('Warnings you refused'))
    await answer(second, 'approved')
    assert.ok(!(await bill(second)).includes('Warnings you refused'))
    assert.equal((await decisions(first.slipId))[0].answer, 'declined')
  })

  test('a change and an answer at the same moment never lose the answer', async () => {
    for (let i = 0; i < 4; i++) {
      const job = await sentJob()
      const [a] = await Promise.all([answer(job, 'approved'), newVersion(job, '99,000')])
      const saved = await decisions(job.slipId)
      assert.equal(saved.length, a.status === 200 ? 1 : 0)
      const { state } = await slipOf(job.slipId)
      assert.equal(state, a.status === 200 ? 'approved' : 'replaced')
    }
  })

  test('not done lowers the bill, once, and nothing can raise it', async () => {
    const job = await sentJob()
    assert.equal((await change(job.slipId, { action: 'not-done' })).status, 409, 'only approved work')
    await answer(job, 'approved')
    await ok(await change(job.slipId, { action: 'not-done' }))
    const text = await bill(job)
    assert.ok(text.includes('Total to pay ₦0') && text.includes('Approved, but not done'), text)
    assert.equal((await change(job.slipId, { action: 'not-done' })).status, 409)
    await refused('update slips set not_done_at = null where id = $1', [job.slipId], 'FS001')
    await refused("update slips set not_done_at = now() + interval '1 day' where id = $1", [job.slipId], 'FS001')
    await refused('update slips set part_kobo = part_kobo + 1 where id = $1', [job.slipId], 'FS001')
  })

  test('the jobs list counts what is waiting, and no screen of a laptop says car or drive', async () => {
    const job = await sentJob({ itemType: 'laptop', itemName: 'Counting laptop' })
    const list = visible(await (await get('/workshop', cookie)).text())
    assert.match(list, /Counting laptop Test Customer 1 not answered/)
    for (const choice of [null, 'declined']) {
      if (choice) await answer(job, choice)
      for (const path of [`/workshop/jobs/${job.jobId}`, `/workshop/jobs/${job.jobId}/bill`]) {
        const response = await get(path, cookie)
        assert.equal(response.status, 200)
        const html = await response.text()
        assert.ok(html.includes('Not safe to use') || !choice, path)
        assert.doesNotMatch(html, /\bcars?\b|\bdriv(e|es|ing|en)\b/i, path)
      }
    }
  })
})

import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import {
  answer, BACKEND_URL, car, closeDb, customer, decisions, fault, get, post, PUBLISHABLE_KEY, refused, reread, rows, seedJob, SITE,
  slipOf, undone, visible,
} from './setup.mjs'

const IN_USE = ['23001', '23503'] // which one depends on the Postgres version
const PRIVATE_TABLES = ['jobs', 'slips', 'photos', 'voices', 'decisions', 'job_links', 'staff', 'workshops']
after(closeDb)

test('the link opens with no login, and opening it is not an answer', async () => {
  const slip = await seedJob()
  for (let i = 0; i < 3; i++) await fetch(`${SITE}/s/${slip.token}`, { headers: { 'user-agent': 'WhatsApp/2.24' } })
  await fetch(`${SITE}/s/${slip.token}`, { method: 'HEAD' })
  assert.equal((await get(`/api/answer/${slip.token}`)).status, 405)
  for (const text of [fault.note, '₦110,000', 'Not safe to drive', 'this car is not safe to drive until this is fixed']) {
    assert.ok(slip.html.includes(text), text)
  }
  assert.match(slip.html, /<title>What we found on your car \| FaultSlip<\/title>/)
  assert.ok(!slip.html.includes(customer.customerPhone), 'the page must not show the phone number')
  assert.match(slip.page.headers.get('x-robots-tag'), /noindex/)
  assert.deepEqual(await decisions(slip.slipId), [])
  assert.equal((await slipOf(slip.slipId)).state, 'sent')
})

test('an item that is not a car never says car or drive', async () => {
  const items = {
    phone: ['Phone, 6 inch', 'phone'], laptop: ['Laptop, 14 inch', 'laptop'], generator: ['Generator, 3.5 kVA', 'generator'],
    ac: ['Split AC, 1.5 HP', 'AC'], appliance: ['Fridge, two doors', 'appliance'], other: ['Water pump', 'item'],
  }
  for (const [itemType, [itemName, noun]] of Object.entries(items)) {
    const levels = ['not_safe', 'fix_soon', 'can_wait'].map((warning) => ({ ...fault, note: `Fault ${warning}`, warning }))
    const job = await seedJob({ itemType, itemName }, levels)
    assert.ok(job.html.includes(`<title>What we found on your ${noun} | FaultSlip</title>`), itemType)
    assert.ok(job.html.includes('Not safe to use') && job.html.includes('You can keep using it. Plan to fix this later.'))
    const serious = (await rows("select id from slips where job_id = $1 and warning = 'not_safe'", [job.jobId]))[0].id
    assert.equal((await answer(job, 'declined', serious)).status, 200)
    const [saved] = await decisions(serious)
    assert.deepEqual([saved.warning_label, saved.warning_shown], ['Not safe to use', 'The workshop says this is not safe to use until it is fixed.'])
    const bill = await (await get(`/s/${job.token}/bill`)).text()
    assert.ok(bill.includes(`<title>Final bill for your ${noun} | FaultSlip</title>`))
    // The whole page, scripts included: nothing hidden may say it either.
    for (const html of [(await reread(job)).html, bill]) assert.doesNotMatch(html, /\bcars?\b|\bdriv(e|es|ing|en)\b/i, itemType)
  }
})

test('a link preview says nothing about the customer, the fault or the price', async () => {
  const job = await seedJob()
  for (const path of ['', '/bill']) {
    const html = await (await fetch(`${SITE}/s/${job.token}${path}`, { headers: { 'user-agent': 'WhatsApp/2.24' } })).text()
    const tags = [...html.matchAll(/<title>.*?<\/title>|<meta [^>]*>/g)].map(([tag]) => tag).join('\n')
    const says = 'See the photo, the warning and the price, then choose what to do.'
    assert.ok(tags.includes(`<meta name="description" content="${says}"`) && tags.includes(`<meta property="og:description" content="${says}"`), tags)
    assert.doesNotMatch(tags, /og:image|twitter:image|photo\/|₦|110,000|Not safe/)
    for (const secret of [customer.customerName, customer.customerPhone, fault.note, car.itemName]) assert.ok(!tags.includes(secret), secret)
  }
})

test('a workshop with no name yet still has working customer pages', async () => {
  const job = await seedJob()
  assert.ok(visible(job.html).includes('From Automated tests'))
  const [nameless] = await rows('insert into workshops default values returning id')
  const [row] = await rows(`insert into jobs (workshop_id, customer_name, customer_phone, item_type, item_name) values ($1, 'Test Customer', '08000000000', 'phone', 'Phone') returning id`, [nameless.id])
  await rows('update job_links set job_id = $1 where job_id = $2', [row.id, job.jobId])
  for (const path of ['', '/bill']) {
    const page = await get(`/s/${job.token}${path}`)
    assert.equal(page.status, 200)
    assert.ok(!visible(await page.text()).includes('From '))
  }
})

test('the logo is the tab icon', async () => {
  assert.match(await (await get('/')).text(), /<link rel="icon" href="\/icon\.svg[^>]*type="image\/svg\+xml"/)
  for (const [path, type] of [['/icon.svg', /svg/], ['/favicon.ico', /icon/]]) {
    const icon = await get(path)
    assert.equal(icon.status, 200)
    assert.match(icon.headers.get('content-type'), type)
  }
})

test('the most serious fault comes first', async () => {
  const job = await seedJob(car, ['can_wait', 'not_safe', 'fix_soon'].map((warning) => ({ ...fault, note: `N-${warning}`, warning })))
  const text = visible(job.html)
  assert.ok(text.indexOf('N-not_safe') < text.indexOf('N-fix_soon') && text.indexOf('N-fix_soon') < text.indexOf('N-can_wait'))
})

test('approve saves the exact warning, price and time, once', async () => {
  const slip = await seedJob()
  const started = Date.now()
  const replies = await Promise.all([1, 2, 3, 4].map(() => answer(slip, 'approved')))
  assert.deepEqual(replies.map((r) => r.status), [200, 200, 200, 200])
  const saved = await decisions(slip.slipId)
  assert.equal(saved.length, 1)
  assert.equal(Number(saved[0].agreed_total_kobo), 11_000_000)
  assert.equal(saved[0].warning_label, 'Not safe to drive')
  assert.equal(saved[0].warning_shown, 'The workshop says this car is not safe to drive until this is fixed.')
  assert.equal(saved[0].slip_snapshot.note, fault.note)
  assert.equal(saved[0].slip_snapshot.item_name, car.itemName)
  assert.ok(Math.abs(saved[0].decided_at.getTime() - started) < 120_000)
})

test('an answer from an old tab says it changed nothing', async () => {
  const slip = await seedJob()
  await answer(slip, 'approved')
  const late = await answer(slip, 'declined')
  assert.equal(late.status, 200)
  assert.deepEqual(await late.json(), { status: 'already', answer: 'approved' })
  assert.equal((await decisions(slip.slipId))[0].answer, 'approved')
})

test('refusing needs the second tap', async () => {
  const slip = await seedJob()
  assert.equal((await answer(slip, 'declined', slip.slipId, { understood: false })).status, 400)
  assert.deepEqual(await decisions(slip.slipId), [])
  assert.equal((await answer(slip, 'declined')).status, 200)
  const [saved] = await decisions(slip.slipId)
  assert.deepEqual([saved.answer, saved.understood], ['declined', true])
})

test('the bill charges only approved work and never calls silence a refusal', async () => {
  const job = await seedJob(car, ['yes', 'no', 'silent'].map((note) => ({ ...fault, note: `Work-${note}` })))
  const ids = Object.fromEntries((await rows('select id, note from slips where job_id = $1', [job.jobId])).map((s) => [s.note, s.id]))
  await answer(job, 'approved', ids['Work-yes'])
  await answer(job, 'declined', ids['Work-no'])
  const text = visible(await (await get(`/s/${job.token}/bill`)).text())
  const [approved, rest] = text.split('Warnings you refused')
  const [refusedPart, silent] = rest.split('Not answered')
  assert.ok(approved.includes('Work-yes') && approved.includes('Total to pay ₦110,000'), approved)
  assert.ok(refusedPart.includes('Work-no') && refusedPart.includes('Not safe to drive') && !refusedPart.includes('Work-silent'))
  assert.ok(silent.includes('Work-silent'))
})

test('one link cannot answer or show another job', async () => {
  const [mine, other] = [await seedJob(), await seedJob()]
  assert.equal((await answer({ ...other, token: mine.token }, 'approved')).status, 404)
  assert.deepEqual(await decisions(other.slipId), [])
  const photo = (await slipOf(other.slipId)).photo_id
  assert.equal((await get(`/s/${other.token}/photo/${photo}`)).headers.get('content-type'), 'image/jpeg')
  assert.equal((await get(`/s/${mine.token}/photo/${photo}`)).status, 404)
  for (const path of ['', '/bill']) assert.equal((await get(`/s/${'A'.repeat(43)}${path}`)).status, 404)
  const crossSite = await post(`/api/answer/${other.token}`, { slipId: other.slipId, fingerprint: other.fingerprint, answer: 'approved' }, { 'sec-fetch-site': 'cross-site' })
  assert.equal(crossSite.status, 403)
})

test('an expired link shows nothing and saves nothing', async () => {
  const slip = await seedJob()
  await rows("update job_links set expires_at = now() - interval '1 minute' where job_id = $1", [slip.jobId])
  assert.equal((await get(`/s/${slip.token}`)).status, 404)
  assert.equal((await answer(slip, 'approved')).status, 404)
})

test('the database itself refuses to change or delete an answer', async () => {
  const slip = await seedJob()
  await answer(slip, 'declined')
  const id = [slip.slipId]
  for (const change of ["answer = 'approved'", 'agreed_total_kobo = 1', "warning_shown = 'x'", "warning_label = 'x'", 'decided_at = now()', "slip_snapshot = '{}'"]) {
    await refused(`update decisions set ${change} where slip_id = $1`, id, 'FS001')
  }
  for (const change of ['part_kobo = 1', "warning = 'can_wait'", "note = 'new'", "state = 'sent'", "state = 'draft'", "state = 'approved'", "state = 'replaced'", 'not_done_at = now()', 'sent_at = now()', 'fault_id = gen_random_uuid()']) {
    await refused(`update slips set ${change} where id = $1`, id, 'FS001')
  }
  for (const change of ["item_type = 'phone'", "item_name = 'x'", 'is_sample = true, workshop_id = null', "created_at = now() - interval '9 days'"]) {
    await refused(`update jobs set ${change} where id = $1`, [slip.jobId], 'FS001')
  }
  await refused('delete from decisions where slip_id = $1', id, 'FS001')
  await refused('delete from slips where id = $1', id, 'FS001')
  for (const table of ['decisions', 'slips cascade', 'jobs cascade']) await refused(`truncate ${table}`, [], 'FS001')
  await refused("update photos set type = 'image/jpeg' where id = (select photo_id from slips where id = $1)", id, 'FS001')
  await refused('delete from photos where id = (select photo_id from slips where id = $1)', id, IN_USE)
  await refused('delete from jobs where id = $1', [slip.jobId], IN_USE)
  await refused(...madeUp(slip.slipId, 'approved', false, 11_000_000), 'FS002')
})

const madeUp = (slipId, answered, understood, total) =>
  [`insert into decisions (slip_id, answer, understood, agreed_total_kobo, warning_label, warning_shown, slip_snapshot, decided_at)
    values ($1, $2, $3, $4, 'x', 'x', '{}', now())`, [slipId, answered, understood, total]]

test('the database refuses a made-up answer', async () => {
  const slip = await seedJob()
  await refused(...madeUp(slip.slipId, 'approved', false, 1), 'FS003')
  await refused(...madeUp(slip.slipId, 'declined', false, 11_000_000), '23514')
  await refused("update slips set state = 'approved' where id = $1", [slip.slipId], 'FS001')
})

test('each press of Try it makes a separate sample that can be used', async () => {
  const [a, b] = await Promise.all([1, 2].map(async () => {
    const response = await post('/api/sample', {})
    assert.equal(response.status, 201, await response.clone().text())
    return reread(await response.json())
  }))
  assert.notEqual(a.token, b.token)
  assert.equal(Object.keys(a.fingerprints).length, 2)
  assert.equal(Object.keys(a.fingerprints).filter((id) => id in b.fingerprints).length, 0)
  assert.ok(visible(a.html).includes('From Sample Workshop'))
  assert.ok(visible(a.html).includes('Changing only the camshaft part will not fix it.'))
  assert.equal((await answer(a, 'approved')).status, 200)
  assert.deepEqual(await rows('select 1 from decisions where slip_id = any ($1)', [Object.keys(b.fingerprints)]), [])
})

test('the clean-up removes only old samples, never a real job or answer', async () => {
  const real = await seedJob()
  await answer(real, 'declined')
  const fresh = await reread(await (await post('/api/sample', {})).json())
  await answer(fresh, 'approved')
  await undone(async () => {
    const count = async (id) => (await rows('select count(*)::int n from decisions where slip_id = $1', [id]))[0].n
    // now() is fixed inside a transaction, so make old jobs instead: one sample, one real.
    const [old] = await rows("insert into jobs (is_sample, customer_name, customer_phone, item_type, item_name, created_at) values (true, 'S', '08000000000', 'car', 'Old sample', now() - interval '25 hours') returning id")
    const [oldReal] = await rows("insert into jobs (workshop_id, customer_name, customer_phone, item_type, item_name, created_at) select id, 'R', '08000000000', 'car', 'Old real', now() - interval '90 days' from workshops limit 1 returning id")
    const made = []
    for (const job of [old, oldReal]) {
      const [photo] = await rows("insert into photos (job_id, image) values ($1, '\\xffd8') returning id", [job.id])
      const [slip] = await rows("insert into slips (job_id, photo_id, note, warning, condition, part_kobo, labour_kobo) values ($1, $2, 'A fault', 'fix_soon', 'new', 100, 100) returning id", [job.id, photo.id])
      await rows("update slips set state = 'sent' where id = $1", [slip.id])
      await rows(...madeUp(slip.id, 'declined', true, 200))
      made.push(slip.id)
    }
    await rows('select private.clean_samples()')
    assert.deepEqual([await count(made[0]), await count(made[1]), await count(real.slipId), await count(fresh.slipId)], [0, 1, 1, 1])
    assert.equal((await rows('select 1 from jobs where id = $1', [old.id])).length, 0)
  })
})

test('the saved sample is a ready-made page that says it is only a sample', async () => {
  const response = await get('/sample')
  const html = await response.text()
  assert.equal(response.status, 200)
  assert.ok(visible(html).includes('Sample only. This is a saved copy.'))
  assert.ok(html.includes('data:image/jpeg;base64,'), 'the pictures are inside the page')
})

test('the home page tells the story in order, and only with facts we have', async () => {
  const html = await (await get('/')).text()
  const text = visible(html).replaceAll('₦ ', '₦')
  const words = ['You were told.', 'See how it works', 'Not safe to drive', 'The problem', 'The repairer sends the fault', 'The customer chooses',
    'The answer is locked', 'A photo and a plain warning', 'Approve or refuse, with no login', 'New price, new answer',
    'A final bill with only approved work', 'Records that stay as they were', 'Ogotech Automobile Engineering',
    '₦1.2 million, shared between the workshop and the customer', 'We don’t claim FaultSlip would have saved the engine', 'For any repair',
    'Our story comes from a car workshop', 'Does the customer need an app?', 'Can an answer be changed?', 'Is it a legal signature?',
    'What happens to photos?', 'Who can see a slip?', 'Be the customer for a minute.', 'MIT licence']
  const places = words.map((word) => text.indexOf(word))
  assert.ok(!places.includes(-1), `missing: ${words.filter((_, i) => places[i] === -1)}`)
  assert.deepEqual(places, places.toSorted((x, y) => x - y), 'in this order')
  const drawing = await get('/sample/photo/0.jpg')
  assert.equal(drawing.headers.get('content-type'), 'image/jpeg')
  assert.equal((await get('/sample/photo/9.jpg')).status, 404)
})

test('a stranger with the public key cannot read, write or sign up', async () => {
  await seedJob()
  assert.ok(PUBLISHABLE_KEY && BACKEND_URL)
  const call = (path, init = {}) =>
    fetch(BACKEND_URL + path, { ...init, headers: { apikey: PUBLISHABLE_KEY, 'content-type': 'application/json' } })
  for (const table of PRIVATE_TABLES) {
    for (const [method, body] of [['GET'], ['POST', '{}'], ['PATCH', '{}'], ['DELETE']]) {
      const response = await call(`/rest/${table}?${method === 'GET' ? 'select=*' : `${table === 'decisions' ? 'decided_at' : 'created_at'}=not.is.null`}`, { method, body })
      const text = await response.text()
      assert.equal(response.status, 401, `${method} ${table}: ${response.status} ${text}`)
      assert.match(text, /42501/, `${method} ${table}: ${text}`)
    }
  }
  const hidden = await call('/rest/attempts')
  assert.equal(hidden.status, 404, await hidden.text())
  const grants = await rows(`select r.role, t.name, p.kind from unnest(array['anon','authenticated']) r(role),
    unnest($1::text[]) t(name), unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p(kind)
    where has_table_privilege(r.role, 'public.' || t.name, p.kind)`, [PRIVATE_TABLES])
  assert.deepEqual(grants, [], 'signed-in strangers have no access either')
  const open = await rows("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not (relrowsecurity and relname = any ($1))", [PRIVATE_TABLES])
  assert.deepEqual(open, [], 'every table is locked, and this test knows every table')
  const signUp = await call('/auth/sign-up/email', { method: 'POST', body: JSON.stringify({ email: 'stranger@example.com', password: 'long-enough-1', name: 'x' }) })
  assert.equal(signUp.status, 400, await signUp.text())
})

test('the workshop pages are closed without a login', async () => {
  const job = await seedJob()
  for (const cookie of [undefined, '__Host-amplifygen3.session_token=made.up; amplifygen3.session_token=made.up']) {
    for (const path of ['/api/workshop/jobs', `/api/workshop/jobs/${job.jobId}/slips`, `/api/workshop/jobs/${job.jobId}/send`, `/api/workshop/slips/${job.slipId}`]) {
      assert.equal((await post(path, {}, cookie ? { cookie } : {})).status, 401, path)
    }
    for (const path of ['/workshop', `/workshop/jobs/${job.jobId}`, `/workshop/jobs/${job.jobId}/bill`]) {
      assert.ok(!(await (await get(path, cookie)).text()).includes(car.itemName), path)
    }
    assert.equal((await get(`/workshop/photo/${(await slipOf(job.slipId)).photo_id}`, cookie)).status, 404)
  }
})

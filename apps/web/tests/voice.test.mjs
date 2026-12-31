// The optional voice message: saving, locking, who can hear it, and recording in a real browser.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { aac, fakes, voiceOf } from '../../../packages/core/samples/voices.ts'
import { openBrowser, pause, until } from './browser.mjs'
import { answer, closeDb, customer, decisions, fault, get, madeUp, needsStaff, newStaff, post, refused, reread, rows, SITE, slipForm, slipOf, undone } from './setup.mjs'

after(closeDb)

describe('voice message', needsStaff, () => {
  let staff
  let workshopId
  before(async () => { [staff, workshopId] = await ownWorkshop() })

  async function ownWorkshop() {
    const member = await newStaff()
    const [own] = await rows("insert into workshops (name) values ('Test Repairs') returning id")
    await rows('update staff set workshop_id = $1 where user_id = (select id from auth."user" where email = $2)', [own.id, member.email])
    return [member, own.id]
  }
  const as = () => ({ cookie: staff.cookie })
  const ok = async (response, status = 200) => {
    assert.equal(response.status, status, await response.clone().text())
    return response.json()
  }
  const newJob = async () => (await ok(await post('/api/workshop/jobs', { ...customer, itemType: 'laptop', itemName: 'Test laptop' }, as()), 201)).id
  function form(voice, changes) {
    const made = slipForm(changes)
    if (typeof voice === 'string') made.set('voice', voice)
    else if (voice) made.set('voice', new Blob([voice], { type: 'audio/mp4' }), 'voice.mp4')
    return made
  }
  const add = (jobId, voice) => post(`/api/workshop/jobs/${jobId}/slips`, form(voice), as())
  const change = (slipId, voice, changes) => post(`/api/workshop/slips/${slipId}`, form(voice, changes), as())
  const newest = async (jobId) => (await rows('select * from slips where job_id = $1 order by version desc, created_at desc limit 1', [jobId]))[0]
  const voices = (jobId) => rows('select id, octet_length(audio) size from voices where job_id = $1', [jobId])
  const send = async (jobId) => reread({ jobId, token: (await ok(await post(`/api/workshop/jobs/${jobId}/send`, {}, as()))).token })
  async function sentJob(voice = aac) {
    const jobId = await newJob()
    await ok(await add(jobId, voice), 201)
    const job = await send(jobId)
    return { ...job, voiceId: (await slipOf(job.slipId)).voice_id }
  }
  /** The fingerprint worked out by hand, so a change in the app's own code can't hide. With no voice it is the original recipe. */
  const fingerprintOf = (slip, ...voice) => createHash('sha256').update(JSON.stringify([
    slip.id, slip.version, slip.photo_id, slip.note, slip.warning, 'Not safe to use', 'The workshop says this is not safe to use until it is fixed.',
    slip.condition, Number(slip.part_kobo), Number(slip.labour_kobo), 'laptop', 'Test laptop', ...voice,
  ])).digest('hex')
  const HEAR = 'Hear the workshop explain'

  test('a fault saves with a voice message and without one', async () => {
    const without = await sentJob(null)
    assert.equal(without.voiceId, null)
    assert.ok(!without.html.includes(HEAR) && !without.html.includes('<audio'), 'nothing shows when there is none')
    assert.equal((await answer(without, 'approved')).status, 200)

    const job = await sentJob()
    assert.ok(job.html.includes(HEAR))
    const tag = job.html.match(/<audio[^>]*>/)[0]
    assert.ok(job.html.includes(job.voiceId) && !/ src=|autoplay/i.test(tag), `it has nothing to load before a tap: ${tag}`)
    for (const text of [fault.note, '₦110,000', 'Not safe to use']) assert.ok(job.html.includes(text), 'the written details stay')
    const page = await (await get(`/workshop/jobs/${job.jobId}`, staff.cookie)).text()
    assert.ok(page.includes(`/workshop/voice/${job.voiceId}`))
  })

  test('too long, too big and fake files are refused, and nothing is saved', async () => {
    const jobId = await newJob()
    const says = async (voice) => (await ok(await add(jobId, voice), 400)).errors
    assert.deepEqual(await says(voiceOf(33)), { voice: 'Keep the voice message under 30 seconds.' })
    assert.deepEqual(await says(voiceOf(20, 500)), { voice: 'This voice message is too big. Record a shorter one.' })
    for (const [name, bytes] of Object.entries(fakes)) assert.match((await says(bytes)).voice, /could not be read/, name)
    assert.match((await says('hello')).voice, /could not be read/)
    const far = await add(jobId, Buffer.alloc(900_000, 1))
    assert.equal(far.status, 400)
    assert.deepEqual([await newest(jobId), await voices(jobId)], [undefined, []])
    await ok(await add(jobId, voiceOf(30, 256)), 201) // the full 30 seconds at 96,000 bits a second
    assert.ok((await voices(jobId))[0].size > 350_000)
    await refused('insert into voices (job_id, audio) values ($1, $2)', [jobId, Buffer.alloc(400 * 1024 + 1)], '23514')
    await undone(() => rows('insert into voices (job_id, audio) values ($1, $2)', [jobId, Buffer.alloc(400 * 1024)]))
  })

  test('only the workshop and a working customer link can open it', async () => {
    const [mine, other] = [await sentJob(), await sentJob()]
    const path = `/s/${mine.token}/voice/${mine.voiceId}`
    const heard = await get(path)
    assert.equal(heard.status, 200)
    assert.equal(heard.headers.get('content-type'), 'audio/mp4')
    assert.match(heard.headers.get('cache-control'), /private/)
    assert.doesNotMatch(heard.headers.get('cache-control'), /public/)
    assert.equal((await get(`/workshop/voice/${mine.voiceId}`, staff.cookie)).status, 200)

    const [stranger] = await ownWorkshop()
    const closed = [
      await get(`/s/${other.token}/voice/${mine.voiceId}`), await get(`/s/${'A'.repeat(43)}/voice/${mine.voiceId}`),
      await get(`/s/${mine.token}/voice/not-an-id`), await get(`/workshop/voice/${mine.voiceId}`), await get(`/workshop/voice/${mine.voiceId}`, stranger.cookie),
    ]
    await rows("update job_links set expires_at = now() - interval '1 minute' where job_id = $1", [mine.jobId])
    closed.push(await get(path))
    for (const response of closed) {
      assert.equal(response.status, 404)
      assert.equal(response.headers.get('cache-control'), 'no-store')
    }
    assert.equal((await post(`/api/workshop/slips/${other.slipId}`, form('none'), { cookie: stranger.cookie })).status, 409)
  })

  test('parts of the file can be asked for', async () => {
    const job = await sentJob()
    for (const [path, cookie] of [[`/s/${job.token}/voice/${job.voiceId}`], [`/workshop/voice/${job.voiceId}`, staff.cookie]]) {
      const ask = async (range) => {
        const response = await fetch(SITE + path, { headers: { ...(range && { range }), ...(cookie && { cookie }) } })
        return { status: response.status, part: response.headers.get('content-range'), accepts: response.headers.get('accept-ranges'), body: Buffer.from(await response.arrayBuffer()) }
      }
      const whole = await ask()
      const size = whole.body.length
      assert.deepEqual([whole.status, whole.accepts, whole.part], [200, 'bytes', null])
      for (const [range, start, end] of [['bytes=0-1', 0, 1], ['bytes=100-', 100, size - 1], ['bytes=-50', size - 50, size - 1], [`bytes=10-${size + 99}`, 10, size - 1]]) {
        const got = await ask(range)
        assert.deepEqual([got.status, got.part], [206, `bytes ${start}-${end}/${size}`], range)
        assert.ok(got.body.equals(whole.body.subarray(start, end + 1)), range)
      }
      const past = await ask(`bytes=${size}-`)
      assert.deepEqual([past.status, past.part], [416, `bytes */${size}`])
      assert.equal((await ask('lines=1-2')).status, 200)
    }
  })

  test('a draft can get, change and lose its message, and none is left behind', async () => {
    const jobId = await newJob()
    await ok(await add(jobId), 201)
    const { id } = await newest(jobId)
    await ok(await change(id, aac))
    const first = (await newest(jobId)).voice_id
    assert.ok(first)
    await ok(await change(id, undefined, { part: '70,000' }))
    assert.equal((await newest(jobId)).voice_id, first, 'editing the words leaves it')
    await ok(await change(id, voiceOf(5)))
    assert.notEqual((await newest(jobId)).voice_id, first)
    assert.equal((await voices(jobId)).length, 1, 'the old one is deleted')
    assert.equal((await change(id, fakes.webm)).status, 400)
    assert.equal((await voices(jobId)).length, 1)
    await ok(await change(id, 'none'))
    assert.deepEqual([(await newest(jobId)).voice_id, await voices(jobId)], [null, []])
    await ok(await change(id, aac))
    await ok(await post(`/api/workshop/slips/${id}`, { action: 'discard' }, as()))
    assert.deepEqual([await newest(jobId), await voices(jobId)], [undefined, []], 'deleting the draft deletes it')
  })

  test('once sent, the message is locked', async () => {
    const job = await sentJob()
    const spare = await sentJob()
    const locked = async () => {
      await refused('update slips set voice_id = null where id = $1', [job.slipId], 'FS001')
      await refused("update voices set audio = '\\x00' where id = $1", [job.voiceId], 'FS001')
      await refused('delete from voices where id = $1', [job.voiceId], ['23001', '23503'])
      await refused('truncate voices', [], '0A000')
    }
    await locked()
    await refused('update slips set voice_id = $2 where id = $1', [job.slipId, spare.voiceId], 'FS001')
    assert.equal((await answer(job, 'declined')).status, 200)
    await locked()
    assert.equal((await decisions(job.slipId))[0].slip_snapshot.voice_id, job.voiceId, 'the answer names the message')
  })

  test('a new version never carries the old message, and the old one keeps its own', async () => {
    const old = await sentJob()
    await ok(await change(old.slipId, undefined, { part: '95,000' }))
    assert.equal((await newest(old.jobId)).voice_id, null)
    const draft = await newest(old.jobId)
    await refused('update slips set voice_id = $2 where id = $1', [draft.id, old.voiceId], '23505')
    const now = await send(old.jobId)
    assert.ok(!now.html.includes(HEAR))
    assert.equal((await slipOf(old.slipId)).voice_id, old.voiceId)
    assert.equal((await get(`/workshop/voice/${old.voiceId}`, staff.cookie)).status, 200)
    assert.equal((await answer(now, 'approved')).status, 200)

    await ok(await change(now.slipId, voiceOf(4), { part: '99,000' }))
    const third = await send(old.jobId)
    assert.ok(third.html.includes(HEAR))
    assert.equal((await voices(old.jobId)).length, 2)
  })

  test('an answer counts only for the exact message on the page', async () => {
    const job = await sentJob()
    const slip = await slipOf(job.slipId)
    const fingerprint = (...voice) => fingerprintOf(slip, ...voice)
    assert.equal(job.fingerprint, fingerprint(job.voiceId))
    for (const wrong of [fingerprint(), fingerprint(slip.photo_id)]) {
      assert.equal((await answer(job, 'approved', job.slipId, { fingerprint: wrong })).status, 409)
    }
    assert.deepEqual(await decisions(job.slipId), [])
    assert.equal((await answer(job, 'approved')).status, 200)
  })

  test('the database change only adds: slips sent and answered before it stay exactly the same', async () => {
    const file = (name) => readFile(new URL(`../../../migrations/${name}.sql`, import.meta.url), 'utf8')
    const before = await file('20261225164819_any_item_versions_bill_login_sample')
    const oldFunction = (name) => before.match(new RegExp(`create (?:or replace )?function private\\.${name}\\(\\)[\\s\\S]*?\\nend \\$\\$;`))[0].replace(/^create function/, 'create or replace function')
    await undone(async () => {
      // Back to the database as it was before voice messages.
      await rows('alter table slips drop column voice_id')
      await rows('drop table voices')
      for (const name of ['guard_slip', 'clean_samples']) await rows(oldFunction(name))

      const [job] = await rows("insert into jobs (workshop_id, customer_name, customer_phone, item_type, item_name) values ($1, 'Old', '08000000000', 'laptop', 'Test laptop') returning id", [workshopId])
      const [photo] = await rows("insert into photos (job_id, image) values ($1, '\\xffd8') returning id", [job.id])
      const ids = {}
      for (const choice of ['approved', 'declined', 'open']) {
        const [slip] = await rows("insert into slips (job_id, photo_id, note, warning, condition, part_kobo, labour_kobo) values ($1, $2, $3, 'not_safe', 'new', 8000000, 3000000) returning id", [job.id, photo.id, `Fault ${choice}`])
        ids[choice] = slip.id
        await rows("update slips set state = 'sent' where id = $1", [slip.id])
      }
      const decide = (choice) => rows(...madeUp(ids[choice], choice, choice === 'declined', 11_000_000))
      await decide('approved')
      await decide('declined')
      const everything = async () => ({
        slips: await rows('select * from slips where job_id = $1 order by note', [job.id]),
        decisions: await rows('select * from decisions where slip_id = any ($1) order by slip_id', [Object.values(ids)]),
        bill: await rows("select s.note, d.answer, d.agreed_total_kobo from slips s left join decisions d on d.slip_id = s.id where s.job_id = $1 and s.not_done_at is null order by s.note", [job.id]),
      })
      const old = await everything()
      const oldFingerprints = old.slips.map((slip) => fingerprintOf(slip))

      for (const name of ['20261231120000_voice_messages', '20261231130000_voice_400_kb']) await rows(await file(name))
      const now = await everything()
      assert.deepEqual(now.slips, old.slips.map((slip) => ({ ...slip, voice_id: null })), 'only an empty voice_id is new')
      assert.deepEqual([now.decisions, now.bill], [old.decisions, old.bill])
      assert.deepEqual(now.slips.map((slip) => fingerprintOf(slip)), oldFingerprints)
      assert.ok(now.decisions.every((made) => !('voice_id' in made.slip_snapshot)), 'the saved copies are untouched')

      // The old answers are still locked, and an old open slip can still be answered.
      await rows('savepoint locked')
      await assert.rejects(rows("update decisions set answer = 'approved' where slip_id = $1", [ids.declined]), { code: 'FS001' })
      await rows('rollback to locked')
      await assert.rejects(rows('update slips set part_kobo = 1 where id = $1', [ids.open]), { code: 'FS001' })
      await rows('rollback to locked')
      await rows(...madeUp(ids.open, 'approved', false, 11_000_000))
      assert.equal((await slipOf(ids.open)).state, 'approved')
    })
    // The page still works out the original fingerprint for a slip without a voice message.
    const plain = await sentJob(null)
    assert.equal(plain.fingerprint, fingerprintOf(await slipOf(plain.slipId)))
  })

  test('the clean-up deletes the message of an old sample, and no other', async () => {
    const real = await sentJob()
    await undone(async () => {
      const make = async (columns, values) => {
        const [job] = await rows(`insert into jobs (${columns}, customer_name, customer_phone, item_type, item_name, created_at) values (${values}, 'S', '08000000000', 'car', 'Old', now() - interval '25 hours') returning id`)
        const [photo] = await rows("insert into photos (job_id, image) values ($1, '\\xffd8') returning id", [job.id])
        const [voice] = await rows("insert into voices (job_id, audio) values ($1, '\\x00') returning id", [job.id])
        const [slip] = await rows("insert into slips (job_id, photo_id, voice_id, note, warning, condition, part_kobo, labour_kobo) values ($1, $2, $3, 'A fault', 'fix_soon', 'new', 100, 100) returning id", [job.id, photo.id, voice.id])
        await rows("update slips set state = 'sent' where id = $1", [slip.id])
        return voice.id
      }
      const sample = await make('is_sample', 'true')
      const oldReal = await make('workshop_id', `'${workshopId}'`)
      await rows('select private.clean_samples()')
      const left = (await rows('select id from voices where id = any ($1)', [[sample, oldReal, real.voiceId]])).map((row) => row.id)
      assert.deepEqual(left.sort(), [oldReal, real.voiceId].sort())
    })
  })

  describe('in a browser', () => {
    let browser
    const button = (label) => `[...document.querySelectorAll('main button')].find((b) => b.innerText.trim().startsWith(${JSON.stringify(label)}) && !b.disabled)`
    const says = (text) => until(text, () => browser.run(`document.querySelector('main').innerText.includes(${JSON.stringify(text)})`))
    const press = async (label) => {
      await until(`${label} can be tapped`, () => browser.run(`!!${button(label)}`))
      await browser.tap(button(label))
    }
    const microphone = (setting) => browser.send('Browser.setPermission', { origin: SITE, permission: { name: 'microphone' }, setting })
    before(async () => {
      browser = await openBrowser(['--use-fake-device-for-media-stream'])
      // Remember every microphone track, to see that each one is really switched off, and every sound that plays.
      await browser.send('Page.addScriptToEvaluateOnNewDocument', { source: `
        window.tracks = []; window.asked = 0; window.plays = 0; window.blocked = []; window.made = []; window.freed = []; window.fetched = []
        const { createObjectURL, revokeObjectURL } = URL
        URL.createObjectURL = (b) => { const url = createObjectURL.call(URL, b); window.made.push({ url, type: b.type, size: b.size }); return url }
        URL.revokeObjectURL = (url) => { window.freed.push(url); revokeObjectURL.call(URL, url) }
        const realFetch = window.fetch
        window.fetch = (what, ...rest) => { window.fetched.push(String(what?.url ?? what)); return realFetch(what, ...rest) }
        document.addEventListener('securitypolicyviolation', (e) => window.blocked.push(e.violatedDirective + ' ' + e.blockedURI))
        const real = navigator.mediaDevices?.getUserMedia.bind(navigator.mediaDevices)
        if (real) navigator.mediaDevices.getUserMedia = async (...a) => { window.asked++; const s = await real(...a); window.tracks.push(...s.getTracks()); return s }
        document.addEventListener('playing', () => window.plays++, true)` })
    })
    after(() => browser?.close())

    async function openForm() {
      const at = staff.cookie.indexOf('=')
      await browser.send('Network.setCookie', { name: staff.cookie.slice(0, at), value: staff.cookie.slice(at + 1), url: SITE, secure: SITE.startsWith('https') })
      const jobId = await newJob()
      await browser.goto(`${SITE}/workshop/jobs/${jobId}`)
      await until('the form is ready', () => browser.run(`!!${button('Save this fault')}`))
      return jobId
    }
    async function fillIn() {
      const { root } = await browser.send('DOM.getDocument')
      const { nodeId } = await browser.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#camera' })
      await browser.send('DOM.setFileInputFiles', { nodeId, files: [fileURLToPath(new URL('./part.jpg', import.meta.url))] })
      await until('the photo is ready', () => browser.run(`!!document.querySelector('main form img.photo')`))
      await browser.type('note', 'Recorded in a browser')
      await browser.run(`document.querySelector('input[value=fix_soon]').click()`)
      await browser.type('part', '5,000')
      await browser.run(`(() => { const s = document.getElementById('condition'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'new'); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
    }
    /** The sound really moves forward, and the site's own security rules are on and blocked nothing. */
    async function heard() {
      const player = 'document.querySelector("audio")'
      await until('it plays', () => browser.run(`window.plays === 1 && ${player}.currentTime > 0.2`))
      assert.ok((await browser.run(`${player}.currentSrc`)).startsWith('blob:'), 'it plays from memory')
      assert.deepEqual(await browser.run('window.blocked'), [])
      const rules = (await fetch(await browser.run('location.href'), { headers: { cookie: staff.cookie } })).headers.get('content-security-policy')
      assert.match(rules, /media-src 'self' blob:/)
      // The rules are really enforced: sound from anywhere else is stopped.
      await browser.run(`new Audio('data:audio/mp4;base64,AAAA').load()`)
      await until('other sound is blocked', () => browser.run(`window.blocked.some((b) => b.startsWith('media-src'))`))
    }
    const allOff = () => browser.run(`window.tracks.length > 0 && window.tracks.every((t) => t.readyState === 'ended')`)

    test('record, play, delete, record again, save, and the customer hears it', async () => {
      await microphone('granted')
      const jobId = await openForm()
      await fillIn()
      assert.equal(await browser.run('window.asked'), 0, 'the microphone is asked for only after Record')
      await press('Record')
      await says('0:01 of 0:')
      assert.equal(await browser.run(`!!${button('Save this fault')}`), false, 'saving waits for the recording')
      await press('Stop')
      await until('Play shows', () => browser.run(`!!${button('▶ Play')}`))
      assert.equal(await allOff(), true, 'the microphone is off')
      await press('▶ Play')
      const asked = browser.requests.length
      await heard()
      assert.deepEqual(await browser.run(`window.fetched.filter((url) => url.startsWith('blob:') || url.includes('/voice/'))`), [], 'an unsaved recording is played directly')
      assert.equal(browser.requests.slice(asked).filter((r) => r.url.includes('/voice/')).length, 0)
      await press('Delete')
      await press('Record')
      await says('0:01 of 0:')
      await press('Stop')
      await until('Play shows', () => browser.run(`!!${button('▶ Play')}`))
      await press('Save this fault')
      await until('it is saved', async () => (await newest(jobId))?.voice_id)
      const job = await send(jobId)

      await browser.goto(`${SITE}/s/${job.token}`)
      await says(HEAR)
      await pause(1500)
      const sounds = () => browser.requests.filter((r) => r.url.includes(`/s/${job.token}/voice/`)).length
      assert.deepEqual([await browser.run('window.plays'), sounds()], [0, 0], 'it never plays or downloads by itself')
      await press('▶ Play')
      await heard()
      assert.ok(await browser.run(`(() => { const a = document.querySelector('audio'); return a.duration > 0.9 && a.duration < 5 })()`), 'the length is right')
    })

    test('the timer stops the recording by itself', async () => {
      await microphone('granted')
      const jobId = await openForm()
      await fillIn()
      await press('Record')
      const most = await until('the timer shows', () => browser.run(`Number(document.querySelector('[role=timer]')?.innerText.match(/of 0:(\\d+)/)?.[1])`))
      assert.equal(most, 30, 'the full 30 seconds, even in a browser that records at 96,000 bits a second')
      await until('it stops', () => browser.run(`!!${button('▶ Play')}`), 36_000)
      assert.equal(await allOff(), true)
      await press('Save this fault')
      await until('the longest message is saved', async () => (await newest(jobId))?.voice_id)
      const [{ size }] = await voices(jobId)
      assert.ok(size > 1000 && size <= 400 * 1024, `${size} bytes`)
    })

    test('leaving the page or switching away turns the microphone off', async () => {
      await microphone('granted')
      await openForm()
      await press('Record')
      await says('0:01 of 0:')
      // A click on a link inside the app keeps the page's scripts, so the tracks can still be looked at.
      await browser.run(`Object.defineProperty(document, 'hidden', { value: true, configurable: true }), document.dispatchEvent(new Event('visibilitychange'))`)
      assert.equal(await allOff(), true)
      await until('what was recorded is kept', () => browser.run(`!!${button('▶ Play')}`))
      await openForm()
      await press('Record')
      await says('0:01 of 0:')
      await browser.run(`window.dispatchEvent(new PageTransitionEvent('pagehide'))`)
      assert.equal(await allOff(), true)
    })

    test('a refused microphone, or a phone that cannot record, never stops the fault', async () => {
      await microphone('denied')
      const jobId = await openForm()
      await fillIn()
      await press('Record')
      await says('The microphone was not allowed. You can still save the fault without a voice message.')
      await browser.run('delete window.MediaRecorder')
      await press('Record')
      await says('This phone can’t record here.')
      await press('Save this fault')
      await until('it is saved', () => newest(jobId))
      assert.equal((await newest(jobId)).voice_id, null)
    })

    describe('a saved message, with replies like the live site', () => {
      const ERROR = 'This voice message could not play here. Please read the written note.'
      let asked // what the page asked for
      let reply // how the next replies go: 'ok', 'fails', 'missing', or a promise to wait for
      before(async () => {
        // The live site drops Content-Length, and the total size of a part.
        browser.on('Fetch.requestPaused', async ({ requestId, request }) => {
          const range = Object.entries(request.headers).find(([name]) => name.toLowerCase() === 'range')?.[1]
          asked.push({ url: request.url, range })
          const how = await reply
          const answer = async () => {
            if (how === 'fails') return browser.send('Fetch.failRequest', { requestId, errorReason: 'ConnectionReset' })
            if (how === 'missing') return browser.send('Fetch.fulfillRequest', { requestId, responseCode: 404, body: '' })
            const body = Buffer.from(await (await fetch(request.url)).arrayBuffer())
            const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(range ?? '') ?? []
            const part = from ? body.subarray(Number(from), to ? Number(to) + 1 : undefined) : body
            const headers = { 'content-type': 'audio/mp4', 'accept-ranges': 'bytes', 'cache-control': 'no-store', ...(from && { 'content-range': `bytes ${from}-${Number(from) + part.length - 1}/*` }) }
            return browser.send('Fetch.fulfillRequest', {
              requestId, responseCode: from ? 206 : 200, body: part.toString('base64'), responseHeaders: Object.entries(headers).map(([name, value]) => ({ name, value })),
            })
          }
          await answer().catch(() => {}) // the page may have stopped the download
        })
        await browser.send('Fetch.enable', { patterns: [{ urlPattern: '*/voice/*' }] })
      })
      after(() => browser.send('Fetch.disable'))

      const player = (n = 0) => `document.querySelectorAll('audio')[${n}]`
      const playButton = (n = 0) => `${player(n)}.parentElement.querySelector('button')`
      const words = (n = 0) => browser.run(`${playButton(n)}.innerText.trim()`)
      const tap = (n = 0) => browser.tap(playButton(n))
      const sounding = (n = 0) => until('it plays', () => browser.run(`!${player(n)}.paused && ${player(n)}.currentTime > 0 && ${playButton(n)}.innerText.includes('Pause')`))
      const shows = (text) => browser.run(`document.querySelector('main').innerText.includes(${JSON.stringify(text)})`)
      async function open(job) {
        asked = []
        reply = 'ok'
        await browser.goto(`${SITE}/s/${job.token}`)
        await says(HEAR)
        await pause(700) // time for the page to become ready to tap
        // The test sound is short, so play it slowly.
        await browser.run(`document.addEventListener('play', (e) => { e.target.playbackRate = 0.1 }, true)`)
        assert.deepEqual([asked, await browser.run('window.made.length')], [[], 0], 'nothing is downloaded before a tap')
      }

      test('the whole file is downloaded once, without asking for parts, and played from memory', async () => {
        const job = await sentJob()
        const path = `${SITE}/s/${job.token}/voice/${job.voiceId}`
        // The stand-in really answers the way the live site does.
        asked = []
        reply = 'ok'
        await browser.goto(`${SITE}/s/${job.token}`)
        await browser.run(`fetch(${JSON.stringify(path)}, { headers: { range: 'bytes=0-1' } }).then((r) => { window.part = [r.status, r.headers.get('content-range'), r.headers.get('content-length')] }), 0`)
        assert.deepEqual(await until('a part comes back', () => browser.run('window.part')), [206, 'bytes 0-1/*', null])

        await open(job)
        await tap()
        await sounding()
        assert.deepEqual(asked, [{ url: path, range: undefined }])
        const [{ size }] = await voices(job.jobId)
        const [made] = await browser.run('window.made')
        assert.deepEqual([made.type, made.size, await browser.run(`${player()}.currentSrc`)], ['audio/mp4', size, made.url])
        assert.deepEqual(await browser.run('window.blocked'), [])

        await tap()
        await until('it stops', async () => (await browser.run(`${player()}.paused`)) && (await words()) === '▶ Play')
        await tap()
        await sounding()
        assert.deepEqual([asked.length, await browser.run('window.made.length')], [1, 1], 'a second tap downloads nothing')
      })

      test('a slow download shows Loading, and more taps do nothing', async () => {
        await open(await sentJob())
        let finish
        reply = new Promise((resolve) => { finish = resolve })
        await tap()
        await says('Loading…')
        for (let i = 0; i < 4; i++) await tap()
        await pause(500)
        assert.deepEqual([asked.length, await words(), await browser.run(`${player()}.paused`)], [1, 'Loading…', true])
        finish('ok')
        await sounding()
        assert.deepEqual([asked.length, await browser.run('window.made.length')], [1, 1])
      })

      test('a failed download shows the message, and the next tap tries again', async () => {
        await open(await sentJob())
        for (const how of ['fails', 'missing']) {
          reply = how
          const before = asked.length
          await tap()
          await until(`${how}: the message shows`, async () => asked.length === before + 1 && (await words()) === '▶ Play' && shows(ERROR))
        }
        reply = 'ok'
        await tap()
        await sounding()
        assert.deepEqual([asked.length, await shows(ERROR)], [3, false])
      })

      test('a phone that refuses to play after the download asks for one more tap, which plays at once', async () => {
        await open(await sentJob())
        await browser.run(`(() => {
          const { play } = HTMLMediaElement.prototype
          window.during = []
          HTMLMediaElement.prototype.play = function () {
            window.during.push(window.event?.type ?? 'nothing')
            if (window.during.length === 1) return Promise.reject(new DOMException('Not allowed', 'NotAllowedError'))
            return play.call(this)
          }
        })()`)
        await tap()
        await says('Ready. Tap Play again.')
        assert.deepEqual([await words(), await shows(ERROR)], ['▶ Play', false])
        await tap()
        await sounding()
        assert.equal((await browser.run('window.during'))[1], 'click', 'play() runs inside the tap itself')
        assert.deepEqual([asked.length, await shows('Ready. Tap Play again.')], [1, false])
      })

      test('leaving the page stops the download and the sound, and frees the memory', async () => {
        const job = await sentJob()
        const stopped = '[window.sound.paused, window.freed.length === 1 && window.freed[0] === window.made[0].url]'
        const leaving = {
          'moving to another page inside the app': async () => {
            await browser.run(`window.next.router.push('/s/${job.token}/bill')`)
            await until('the bill opens', () => browser.run(`location.pathname.endsWith('/bill') && !document.querySelector('audio')`))
          },
          'closing the page or opening another site': () => browser.run(`window.dispatchEvent(new PageTransitionEvent('pagehide'))`),
        }
        for (const [how, leave] of Object.entries(leaving)) {
          await open(job)
          await tap()
          await sounding()
          await browser.run(`window.sound = ${player()}, 0`)
          await leave()
          assert.deepEqual(await browser.run(stopped), [true, true], how)
        }

        await open(job)
        let finish
        reply = new Promise((resolve) => { finish = resolve })
        await browser.run(`(() => { const { abort } = AbortController.prototype; window.aborted = 0; AbortController.prototype.abort = function (...a) { window.aborted++; return abort.apply(this, a) } })()`)
        await tap()
        await says('Loading…')
        await browser.run(`window.dispatchEvent(new PageTransitionEvent('pagehide'))`)
        await until('Play shows again', async () => (await words()) === '▶ Play')
        finish('ok')
        await pause(700)
        assert.deepEqual(await browser.run(`[window.aborted > 0, window.made.length, ${player()}.paused]`), [true, 0, true])
        reply = 'ok'
        await tap() // coming back to the page, it still works
        await sounding()
      })

      test('with two messages, starting one stops the other', async () => {
        const jobId = await newJob()
        for (let i = 0; i < 2; i++) await ok(await add(jobId, aac), 201)
        await open(await send(jobId))
        await tap(0)
        await sounding(0)
        await tap(1)
        await sounding(1)
        assert.deepEqual([await browser.run(`${player(0)}.paused`), await words(0)], [true, '▶ Play'])
        await tap(0)
        await sounding(0)
        assert.deepEqual([await browser.run(`${player(1)}.paused`), asked.length], [true, 2], 'both are kept')

        // One that finishes downloading late never talks over the one tapped after it.
        const other = await newJob()
        for (let i = 0; i < 2; i++) await ok(await add(other, aac), 201)
        await open(await send(other))
        let finish
        reply = new Promise((resolve) => { finish = resolve })
        await tap(0)
        await until('the first is loading', async () => asked.length === 1)
        reply = 'ok'
        await tap(1)
        await sounding(1)
        finish('ok')
        await until('the first is ready', async () => (await words(0)) === '▶ Play')
        assert.deepEqual(await browser.run(`[${player(0)}.paused, ${player(1)}.paused]`), [true, false])
        await tap(0)
        await sounding(0)
        assert.deepEqual([await browser.run(`${player(1)}.paused`), asked.length], [true, 2])
      })
    })
  })
})

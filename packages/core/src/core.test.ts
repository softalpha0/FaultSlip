import { describe, expect, it } from 'vitest'
import {
  billMessage, bySeriousness, customerFaults, type Decision, faultsMessage, formatNaira, ITEMS, type ItemType, makeBill, parseNaira, readAnswer,
  readJob, readSlip, readWorkshopName, type SlipRecord, voiceSecondsAt, WARNINGS, warningWords, whatsAppLink, whatsAppNumber,
} from './index'
import { aac, fakes, opus, voiceOf } from '../samples/voices'
import { cleanJpeg, cleanVoice, hashLinkToken, newLinkToken, PHOTO_MAX_BYTES, slipFingerprint } from './server'

describe('money', () => {
  it('reads naira into whole kobo', () => {
    expect(parseNaira('45,000')).toBe(4_500_000)
    expect(parseNaira('₦ 1,200,000')).toBe(120_000_000)
    expect(parseNaira('10.5')).toBe(1050)
  })
  it('never guesses', () => {
    for (const bad of ['', '45k', '4,50', '-5', '1e6', '12.345', '45 000', '999999999999']) {
      expect(parseNaira(bad), bad).toBeNull()
    }
  })
  it('shows naira', () => {
    expect(formatNaira(4_500_000)).toBe('₦45,000')
    expect(formatNaira(1050)).toBe('₦10.50')
  })
})

const fields = { note: 'Timing chain is loose', warning: 'not_safe', condition: 'new', part: '80,000', labour: '30000' }

describe('slip', () => {
  it('accepts a complete slip', () => {
    expect(readSlip(fields)).toEqual({
      ok: true,
      value: { note: 'Timing chain is loose', warning: 'not_safe', condition: 'new', partKobo: 8_000_000, labourKobo: 3_000_000 },
    })
  })
  it.each([
    [{ warning: 'toString' }, 'warning'], [{ warning: '' }, 'warning'], [{ note: ' ' }, 'note'],
    [{ part: 'abc' }, 'part'], [{ part: '' }, 'part'], [{ condition: 'none' }, 'part'],
    [{ condition: 'none', part: '', labour: '' }, 'labour'],
  ])('refuses %o', (change, field) => {
    const result = readSlip({ ...fields, ...change })
    expect(result.ok ? {} : result.errors).toHaveProperty(field)
  })
  it('checks job details', () => {
    const job = { customerName: 'Ada', customerPhone: '0800 000 0000', itemType: 'laptop', itemName: 'Laptop, 14 inch' }
    expect(readJob(job)).toMatchObject({ ok: true, value: { customerPhone: '08000000000', itemType: 'laptop', itemName: 'Laptop, 14 inch' } })
    expect(readJob({ ...job, itemType: 'toString' }).ok).toBe(false)
    expect(readJob({ ...job, itemName: ' ' }).ok).toBe(false)
    expect(readJob({ ...job, customerPhone: 'call me' }).ok).toBe(false)
  })
})

describe('answer', () => {
  const base = { slipId: '0b0e7a52-8f4e-4b43-9d52-0c2b8f3f7a11', fingerprint: 'a'.repeat(64) }
  it('approves with one tap', () => {
    expect(readAnswer({ ...base, answer: 'approved' })).toMatchObject({ answer: 'approved' })
  })
  it('refuses only after the second tap', () => {
    expect(readAnswer({ ...base, answer: 'declined' })).toBeNull()
    expect(readAnswer({ ...base, answer: 'declined', understood: 'true' })).toBeNull()
    expect(readAnswer({ ...base, answer: 'declined', understood: true })).toMatchObject({ answer: 'declined' })
  })
  it('ignores junk', () => {
    for (const bad of [null, 'x', {}, { ...base, answer: 'maybe' }, { ...base, fingerprint: 'zz', answer: 'approved' }]) {
      expect(readAnswer(bad)).toBeNull()
    }
  })
})

describe('fingerprint', () => {
  const slip = {
    id: '1', version: 1, photoId: 'p', note: 'n', warning: 'can_wait', condition: 'new', partKobo: 1, labourKobo: 2,
  } as const
  const item = { type: 'car', name: 'Saloon car' } as const
  it('changes when anything the customer sees changes', () => {
    const changes = [
      { id: '2' }, { version: 2 }, { photoId: 'q' }, { note: 'm' }, { warning: 'not_safe' as const },
      { condition: 'tokunbo' as const }, { partKobo: 2 }, { labourKobo: 1 }, { partKobo: 2, labourKobo: 1 },
    ]
    const all = [slip, ...changes.map((change) => ({ ...slip, ...change }))].map((s) => slipFingerprint(s, item))
    all.push(slipFingerprint(slip, { ...item, type: 'phone' }), slipFingerprint(slip, { ...item, name: 'Other' }))
    expect(new Set(all).size).toBe(all.length)
    expect(slipFingerprint({ ...slip }, item)).toBe(all[0])
  })
})

describe('links', () => {
  it('hashes only well-formed tokens', () => {
    const token = newLinkToken()
    expect(hashLinkToken(token)).toMatch(/^[0-9a-f]{64}$/)
    expect(hashLinkToken(token)).not.toContain(token)
    expect(hashLinkToken('short')).toBeNull()
  })
})

describe('photo', () => {
  const segment = (marker: number, body: string) => {
    const data = Buffer.from(body)
    return Buffer.concat([Buffer.from([0xff, marker, 0, data.length + 2]), data])
  }
  const start = Buffer.from([0xff, 0xd8])
  const picture = [segment(0xdb, 'table'), segment(0xc0, 'size'), segment(0xda, 'scan'), Buffer.from('pixels'), Buffer.from([0xff, 0xd9])]
  it('removes location and comments, keeps the picture', () => {
    const clean = cleanJpeg(Buffer.concat([start, segment(0xe1, 'Exif GPS'), segment(0xfe, 'secret'), ...picture, Buffer.from('tail')]))
    expect(clean).toEqual(Buffer.concat([start, ...picture]))
  })
  it('refuses other files, cut-off files and big files', () => {
    expect(cleanJpeg(Buffer.from('<svg onload=alert(1)>'))).toBeNull()
    expect(cleanJpeg(Buffer.concat([start, segment(0xdb, 'table')]))).toBeNull()
    expect(cleanJpeg(Buffer.alloc(PHOTO_MAX_BYTES + 1, 0xff))).toBeNull()
  })
})

describe('wording', () => {
  it('uses the car words only for cars', () => {
    expect(warningWords('not_safe', 'car')).toMatchObject({
      label: 'Not safe to drive', text: 'The workshop says this car is not safe to drive until this is fixed.',
    })
    expect(warningWords('can_wait', 'car').text).toBe('You can drive. Plan to fix this later.')
    for (const type of (Object.keys(ITEMS) as ItemType[]).filter((key) => key !== 'car')) {
      expect(warningWords('not_safe', type).label).toBe('Not safe to use')
      expect(warningWords('can_wait', type).text).toBe('You can keep using it. Plan to fix this later.')
      const everything = JSON.stringify([ITEMS[type], WARNINGS.map((level) => warningWords(level, type))])
      expect(everything).not.toMatch(/\bcars?\b|driv/i)
    }
  })
  it('puts the most serious first', () => {
    const levels = WARNINGS.map((warning) => ({ warning })).sort(bySeriousness)
    expect(levels.map(({ warning }) => warning)).toEqual(['not_safe', 'fix_soon', 'can_wait'])
  })
})

describe('bill', () => {
  let next = 0
  const slip = (changes: Partial<SlipRecord> = {}): SlipRecord => {
    const id = `s${next++}`
    return {
      id, faultId: id, version: 1, photoId: 'p', note: id, warning: 'fix_soon', condition: 'new', partKobo: 100,
      labourKobo: 50, state: 'sent', notDoneAt: null, decision: null, ...changes,
    }
  }
  const said = (answer: Decision['answer'], agreedTotalKobo = 150): Partial<SlipRecord> => ({
    state: answer, decision: { answer, agreedTotalKobo, warningLabel: 'Fix soon', warningShown: 'w', decidedAt: '2026-12-25T10:00:00Z' },
  })

  it('charges only approved work, at the agreed price', () => {
    const bill = makeBill([slip(said('approved', 700)), slip(said('approved', 5)), slip(said('declined', 9000)), slip(), slip({ state: 'draft' })])
    expect(bill.totalKobo).toBe(705)
    expect([bill.approved, bill.refused, bill.unanswered].map((list) => list.length)).toEqual([2, 1, 1])
  })
  it('takes off work marked not done', () => {
    const bill = makeBill([slip({ ...said('approved'), notDoneAt: '2026-12-25T11:00:00Z' })])
    expect(bill).toMatchObject({ totalKobo: 0, approved: [] })
    expect(bill.notDone).toHaveLength(1)
  })
  it('never charges two versions of one fault', () => {
    const old = slip({ ...said('approved', 100), state: 'replaced' })
    const now = slip({ ...said('approved', 300), faultId: old.faultId, version: 2 })
    expect(makeBill([old, now]).totalKobo).toBe(300)
  })
  it('keeps an old approval while a dearer version waits or is refused', () => {
    const old = slip(said('approved', 100))
    expect(makeBill([old, slip({ faultId: old.faultId, version: 2 })]).totalKobo).toBe(100)
    const bill = makeBill([old, slip({ ...said('declined', 900), faultId: old.faultId, version: 2 })])
    expect(bill.totalKobo).toBe(100)
    expect(bill.refused).toHaveLength(1)
  })
  it('lists a refusal until a later version is approved', () => {
    const no = slip({ ...said('declined'), state: 'replaced' })
    const waiting = slip({ faultId: no.faultId, version: 2 })
    expect(makeBill([no, waiting]).refused).toHaveLength(1)
    expect(makeBill([no, { ...waiting, ...said('approved') }]).refused).toHaveLength(0)
  })
  it('shows the customer one card per fault and never a draft', () => {
    const old = slip(said('approved', 100))
    const now = slip({ faultId: old.faultId, version: 2 })
    const [only, ...rest] = customerFaults([old, now, slip({ faultId: old.faultId, version: 3, state: 'draft' }), slip({ state: 'draft' })])
    expect(rest).toEqual([])
    expect(only).toMatchObject({ slip: { id: now.id }, standing: { id: old.id } })
  })
})

describe('workshop name', () => {
  it('tidies a name and refuses a bad one', () => {
    expect(readWorkshopName('  Test \n Repairs ')).toBe('Test Repairs')
    for (const bad of ['', ' a ', 'x'.repeat(61), null, 7]) expect(readWorkshopName(bad)).toBeNull()
  })
  it('says who is writing', () => {
    const job = { customerName: 'Ada', workshopName: 'Test Repairs', itemType: 'laptop' } as const
    expect(faultsMessage(job)).toBe('Hello Ada. This is Test Repairs. We checked your laptop. See the photo, the warning and the price, then choose what to do:')
    expect(billMessage(job)).toBe('Hello Ada. This is Test Repairs. Here is the final bill for your laptop:')
  })
})

describe('whatsapp', () => {
  it('reads Nigerian and foreign numbers', () => {
    for (const phone of ['08031234567', '+234 803 123 4567', '2348031234567']) expect(whatsAppNumber(phone)).toBe('2348031234567')
    expect(whatsAppNumber('+44 7700 900123')).toBe('447700900123')
    expect(whatsAppNumber('12345678')).toBeNull()
  })
  it('keeps the message whole', () => {
    const link = new URL(whatsAppLink('08031234567', 'Hello Ada & co. https://x.test/s/a?b=1'))
    expect(link.pathname).toBe('/2348031234567')
    expect(link.searchParams.get('text')).toBe('Hello Ada & co. https://x.test/s/a?b=1')
  })
})

describe('voice message', () => {
  const length = (audio: Buffer) => audio.readUInt32BE(audio.indexOf('mvhd') + 20) / 1000 // the length the file states

  it('turns what a browser records into a plain MP4 with the right length', () => {
    for (const [raw, seconds] of [[aac, 1.88], [opus, 2.76]] as const) {
      const clean = cleanVoice(raw)
      if (!clean.ok) throw new Error(clean.problem)
      expect(length(clean.audio)).toBeCloseTo(seconds, 1)
      expect(clean.audio.includes('moof')).toBe(false)
      expect(cleanVoice(clean.audio)).toEqual(clean) // an ordinary MP4 is read too, and nothing is lost
    }
  })
  it('drops anything hidden in the file', () => {
    const extra = Buffer.concat([aac, Buffer.from([0, 0, 0, 14]), Buffer.from('udtaSECRET')])
    const clean = cleanVoice(extra)
    expect(clean.ok && !clean.audio.includes('SECRET')).toBe(true)
  })
  it('measures the length from the sound itself', () => {
    expect(cleanVoice(voiceOf(30)).ok).toBe(true)
    expect(cleanVoice(voiceOf(33))).toEqual({ ok: false, problem: 'too_long' })
  })
  it('has room for 30 seconds at 96,000 bits a second', () => {
    expect(cleanVoice(voiceOf(30, 256)).ok).toBe(true)
    expect(voiceSecondsAt(100_000)).toBe(30)
  })
  it('refuses a big file, and anything that is not a voice message', () => {
    expect(cleanVoice(voiceOf(20, 500))).toEqual({ ok: false, problem: 'too_big' })
    for (const [name, bytes] of Object.entries(fakes)) expect(cleanVoice(bytes), name).toEqual({ ok: false, problem: 'unreadable' })
  })
  it('never breaks on a damaged file', () => {
    for (let at = 0; at < 1400; at++) {
      for (const value of [0, 0xff]) {
        const damaged = Buffer.from(aac)
        damaged[at] = value
        expect(typeof cleanVoice(damaged).ok).toBe('boolean')
      }
    }
  })
  it('shortens the timer when a phone records at a higher rate', () => {
    expect([32_000, 64_000, 96_000, 128_000, 0, NaN].map(voiceSecondsAt)).toEqual([30, 30, 30, 24, 30, 30])
  })
  it('is part of what the customer answers, and slips without one keep the fingerprint they had', () => {
    const slip = { id: '1', version: 1, photoId: 'p', note: 'n', warning: 'can_wait', condition: 'new', partKobo: 1, labourKobo: 2 } as const
    const item = { type: 'car', name: 'Saloon' } as const
    const all = [slip, { ...slip, voiceId: 'a' }, { ...slip, voiceId: 'b' }].map((s) => slipFingerprint(s, item))
    expect(new Set(all).size).toBe(3)
    expect(slipFingerprint({ ...slip, voiceId: null }, item)).toBe(all[0])
    expect(all[0]).toBe('f9d62f81e241694322732e5a953bb5e979354f26f912ba65140ee20074cb24df')
  })
})

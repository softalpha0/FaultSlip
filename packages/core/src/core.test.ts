import { describe, expect, it } from 'vitest'
import { formatNaira, parseNaira, readAnswer, readJob, readSlip } from './index'
import {
  cleanJpeg, hashLinkToken, isWorkshopSession, newLinkToken, newWorkshopSession, PHOTO_MAX_BYTES,
  slipFingerprint,
} from './server'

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
    const job = { customerName: 'Ada', customerPhone: '0800 000 0000', carModel: 'Sedan X', carYear: '2012' }
    expect(readJob(job)).toMatchObject({ ok: true, value: { customerPhone: '08000000000', carYear: 2012 } })
    expect(readJob({ ...job, carYear: '1200' }).ok).toBe(false)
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
  it('changes when anything the customer sees changes', () => {
    const changes = [
      { id: '2' }, { version: 2 }, { photoId: 'q' }, { note: 'm' }, { warning: 'not_safe' as const },
      { condition: 'tokunbo' as const }, { partKobo: 2 }, { labourKobo: 1 }, { partKobo: 2, labourKobo: 1 },
    ]
    const all = [slip, ...changes.map((change) => ({ ...slip, ...change }))].map(slipFingerprint)
    expect(new Set(all).size).toBe(all.length)
    expect(slipFingerprint({ ...slip })).toBe(all[0])
  })
})

describe('links and sessions', () => {
  it('hashes only well-formed tokens', () => {
    const token = newLinkToken()
    expect(hashLinkToken(token)).toMatch(/^[0-9a-f]{64}$/)
    expect(hashLinkToken(token)).not.toContain(token)
    expect(hashLinkToken('short')).toBeNull()
  })
  it('accepts only a live session signed with the current code', () => {
    const session = newWorkshopSession('code-one', 2000)
    expect(isWorkshopSession('code-one', session, 1000)).toBe(true)
    expect(isWorkshopSession('code-one', session, 3000)).toBe(false)
    expect(isWorkshopSession('code-two', session, 1000)).toBe(false)
    expect(isWorkshopSession('code-one', session.replace('2000', '9000'), 1000)).toBe(false)
    expect(isWorkshopSession('code-one', undefined, 1000)).toBe(false)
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

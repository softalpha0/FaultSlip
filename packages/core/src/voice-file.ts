import { VOICE_MAX_BYTES, VOICE_MAX_SECONDS } from './voice'

/**
 * Checks a voice message by reading it, not by trusting its name, type or stated length.
 *
 * Phones write MP4 in different ways, and some leave out the length or get it wrong. So the sound is taken out and
 * put into a new, plain MP4 with the right length. That also drops metadata and anything hidden in the file.
 */
export type VoiceCheck = { ok: true; audio: Buffer } | { ok: false; problem: 'unreadable' | 'too_long' | 'too_big' }

type Box = { type: string; body: number; end: number }
type Sound = { rate: number; entry: () => Buffer; ticks: (sample: Buffer) => number }

const GRACE_SECONDS = 1 // a phone can stop a moment after the timer
const MAX_SAMPLES = 15_000
const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000]

function need(condition: unknown): asserts condition {
  if (!condition) throw new Error('not a voice message we can read')
}

export function cleanVoice(input: Uint8Array): VoiceCheck {
  if (input.length > VOICE_MAX_BYTES) return { ok: false, problem: 'too_big' }
  try {
    const file = Buffer.from(input)
    const top = boxes(file, 0, file.length)
    need(top[0]?.type === 'ftyp')
    const movie = inside(file, only(top, 'moov'))
    const media = inside(file, only(inside(file, only(movie, 'trak')), 'mdia')) // one track: no video, nothing else
    const handler = only(media, 'hdlr')
    need(text(file, handler.body + 8) === 'soun')
    const table = inside(file, only(inside(file, only(media, 'minf')), 'stbl'))
    const sound = readSound(file, only(table, 'stsd'))
    const samples = [...listedSamples(file, table), ...fragmentSamples(file, top, movie)]
    need(samples.length > 0 && samples.length <= MAX_SAMPLES)

    const ticks = samples.map(sound.ticks)
    const seconds = ticks.reduce((sum, each) => sum + each, 0) / sound.rate
    if (seconds > VOICE_MAX_SECONDS + GRACE_SECONDS) return { ok: false, problem: 'too_long' }
    const audio = writeFile(sound, samples, ticks)
    return audio.length > VOICE_MAX_BYTES ? { ok: false, problem: 'too_big' } : { ok: true, audio }
  } catch {
    return { ok: false, problem: 'unreadable' } // any read past the end lands here too
  }
}

// Reading ------------------------------------------------------------------------------------------

const text = (file: Buffer, at: number) => file.toString('latin1', at, at + 4)

function boxes(file: Buffer, from: number, to: number): Box[] {
  const found: Box[] = []
  for (let at = from; at + 8 <= to; ) {
    let size = file.readUInt32BE(at)
    let body = at + 8
    if (size === 1) {
      size = Number(file.readBigUInt64BE(body))
      body += 8
    } else if (size === 0) size = to - at
    const end = at + size
    need(end >= body && end <= to)
    found.push({ type: text(file, at + 4), body, end })
    at = end
  }
  return found
}
const inside = (file: Buffer, box: Box) => boxes(file, box.body, box.end)
const all = (list: Box[], type: string) => list.filter((box) => box.type === type)
function only(list: Box[], type: string) {
  const [box, ...more] = all(list, type)
  need(box && more.length === 0)
  return box
}

function take(file: Buffer, at: number, size: number) {
  need(size > 0 && at >= 0 && at + size <= file.length)
  return file.subarray(at, at + size)
}

/** Which kind of sound it is: AAC, or Opus from phones that can't make AAC. Nothing else is accepted. */
function readSound(file: Buffer, stsd: Box): Sound {
  const [entry, ...more] = boxes(file, stsd.body + 8, stsd.end)
  need(entry && more.length === 0)
  const isVersion1 = file.readUInt16BE(entry.body + 8) === 1
  const parts = boxes(file, entry.body + (isVersion1 ? 44 : 28), entry.end)
  if (entry.type === 'mp4a') {
    const wave = all(parts, 'wave')[0]
    return aac(aacSettings(file, only(wave ? inside(file, wave) : parts, 'esds')))
  }
  need(entry.type === 'Opus')
  const settings = only(parts, 'dOps')
  const channels = file[settings.body + 1]!
  need(settings.end - settings.body === 11 && file[settings.body] === 0 && file[settings.body + 10] === 0)
  need(channels === 1 || channels === 2)
  const kept = Buffer.from(file.subarray(settings.body, settings.end))
  return { rate: 48_000, ticks: opusTicks, entry: () => soundEntry('Opus', channels, 48_000, box('dOps', kept)) }
}

/** Walks the descriptors in an esds box down to the AAC settings. */
function aacSettings(file: Buffer, esds: Box) {
  let at = esds.body + 4
  const open = (tag: number) => {
    need(file[at++] === tag)
    let size = 0
    for (let more = true; more; ) {
      const byte = file[at++]!
      size = size * 128 + (byte & 127)
      more = byte > 127
    }
    need(at + size <= esds.end)
    return size
  }
  open(3)
  const flags = file[at + 2]!
  at += 3 + (flags & 0x80 ? 2 : 0) + (flags & 0x40 ? 1 + file[at + 3 + (flags & 0x80 ? 2 : 0)]! : 0) + (flags & 0x20 ? 2 : 0)
  open(4)
  need(file[at] === 0x40)
  at += 13
  const size = open(5)
  need(size >= 2 && size <= 32)
  return Buffer.from(file.subarray(at, at + size))
}

function aac(settings: Buffer): Sound {
  const kind = settings[0]! >> 3
  const rate = AAC_RATES[((settings[0]! & 7) << 1) | (settings[1]! >> 7)]
  const channels = (settings[1]! >> 3) & 15
  need((kind === 2 || kind === 5 || kind === 29) && rate && (channels === 1 || channels === 2))
  const part = (tag: number, ...bytes: Buffer[]) => {
    const body = Buffer.concat(bytes)
    return Buffer.concat([Buffer.from([tag, body.length]), body])
  }
  const decoder = part(4, Buffer.from([0x40, 0x15, 0, 0, 0]), u32(0, 0), part(5, settings))
  const esds = box('esds', u32(0), part(3, Buffer.from([0, 1, 0]), decoder, part(6, Buffer.from([2]))))
  // Every AAC sample lasts 1,024 ticks, whatever the file says.
  return { rate, ticks: () => 1024, entry: () => soundEntry('mp4a', channels, rate, esds) }
}

/** How long one Opus packet lasts, from its own first bytes. */
function opusTicks(packet: Buffer) {
  const kind = packet[0]! >> 3
  const each = kind < 12 ? [480, 960, 1920, 2880][kind & 3]! : kind < 16 ? [480, 960][kind & 1]! : [120, 240, 480, 960][kind & 3]!
  const code = packet[0]! & 3
  const frames = code === 0 ? 1 : code < 3 ? 2 : packet.readUInt8(1) & 63
  need(frames > 0 && frames * each <= 5760)
  return frames * each
}

/** Samples listed in the main index: an ordinary MP4. */
function listedSamples(file: Buffer, table: Box[]) {
  const sizes = only(table, 'stsz')
  const same = file.readUInt32BE(sizes.body + 4)
  const count = file.readUInt32BE(sizes.body + 8)
  need(count <= MAX_SAMPLES)
  const found: Buffer[] = []
  if (count === 0) return found
  const long = all(table, 'co64')[0]
  const chunks = long ?? only(table, 'stco')
  const chunkCount = file.readUInt32BE(chunks.body + 4)
  const groups = only(table, 'stsc')
  const groupCount = file.readUInt32BE(groups.body + 4)
  need(groupCount > 0)
  let group = 0
  for (let chunk = 1; chunk <= chunkCount && found.length < count; chunk++) {
    while (group + 1 < groupCount && file.readUInt32BE(groups.body + 8 + (group + 1) * 12) <= chunk) group++
    let at = long
      ? Number(file.readBigUInt64BE(chunks.body + 8 + (chunk - 1) * 8))
      : file.readUInt32BE(chunks.body + 8 + (chunk - 1) * 4)
    const inChunk = file.readUInt32BE(groups.body + 12 + group * 12)
    for (let i = 0; i < inChunk && found.length < count; i++) {
      const size = same || file.readUInt32BE(sizes.body + 12 + found.length * 4)
      found.push(take(file, at, size))
      at += size
    }
  }
  need(found.length === count)
  return found
}

/** Samples in fragments: how browsers write MP4 while still recording. */
function fragmentSamples(file: Buffer, top: Box[], movie: Box[]) {
  const extends_ = all(movie, 'mvex')[0]
  const defaults = extends_ && all(inside(file, extends_), 'trex')[0]
  const usualSize = defaults ? file.readUInt32BE(defaults.body + 16) : 0
  const found: Buffer[] = []
  for (const fragment of all(top, 'moof')) {
    const start = fragment.body - 8
    const track = inside(file, only(inside(file, fragment), 'traf'))
    const header = only(track, 'tfhd')
    const flags = file.readUInt32BE(header.body) & 0xffffff
    let at = header.body + 8
    const base = flags & 1 ? Number(file.readBigUInt64BE(at)) : start
    at += (flags & 1 ? 8 : 0) + (flags & 2 ? 4 : 0) + (flags & 8 ? 4 : 0)
    const defaultSize = flags & 0x10 ? file.readUInt32BE(at) : usualSize
    let next = base
    for (const run of all(track, 'trun')) {
      const has = file.readUInt32BE(run.body) & 0xffffff
      const count = file.readUInt32BE(run.body + 4)
      need(found.length + count <= MAX_SAMPLES)
      let row = run.body + 8
      if (has & 1) {
        next = base + file.readInt32BE(row)
        row += 4
      }
      if (has & 4) row += 4
      for (let i = 0; i < count; i++) {
        if (has & 0x100) row += 4
        const size = has & 0x200 ? file.readUInt32BE(row) : defaultSize
        row += (has & 0x200 ? 4 : 0) + (has & 0x400 ? 4 : 0) + (has & 0x800 ? 4 : 0)
        need(row <= run.end)
        found.push(take(file, next, size))
        next += size
      }
    }
  }
  return found
}

// Writing ------------------------------------------------------------------------------------------

function numbers(bytes: 2 | 4, values: number[]) {
  const out = Buffer.alloc(values.length * bytes)
  values.forEach((value, i) => out.writeUIntBE(value, i * bytes, bytes))
  return out
}
const u16 = (...values: number[]) => numbers(2, values)
const u32 = (...values: number[]) => numbers(4, values)
function box(type: string, ...parts: Buffer[]) {
  const body = Buffer.concat(parts)
  return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body])
}
const soundEntry = (type: string, channels: number, rate: number, settings: Buffer) =>
  box(type, u16(0, 0, 0, 1), u32(0, 0), u16(channels, 16, 0, 0), u32(rate * 65536), settings)

const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)

function writeFile(sound: Sound, samples: Buffer[], ticks: number[]) {
  const total = ticks.reduce((sum, each) => sum + each, 0)
  const ms = Math.round((total / sound.rate) * 1000)
  const runs: number[][] = []
  for (const each of ticks) {
    const last = runs.at(-1)
    if (last?.[1] === each) last[0]!++
    else runs.push([1, each])
  }
  const type = box('ftyp', Buffer.from('isom'), u32(512), Buffer.from('isomiso2mp41'))
  const index = (soundAt: number) => box('moov',
    box('mvhd', u32(0, 0, 0, 1000, ms, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, u32(0, 0, 0, 0, 0, 0, 2)),
    box('trak',
      box('tkhd', u32(7, 0, 0, 1, 0, ms, 0, 0), u16(0, 0, 0x100, 0), MATRIX, u32(0, 0)),
      box('mdia',
        box('mdhd', u32(0, 0, 0, sound.rate, total), u16(0x55c4, 0)),
        box('hdlr', u32(0, 0), Buffer.from('soun'), u32(0, 0, 0), Buffer.from('Voice\0')),
        box('minf',
          box('smhd', u32(0, 0)),
          box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))),
          box('stbl',
            box('stsd', u32(0, 1), sound.entry()),
            box('stts', u32(0, runs.length, ...runs.flat())),
            box('stsc', u32(0, 1, 1, samples.length, 1)),
            box('stsz', u32(0, 0, samples.length, ...samples.map((sample) => sample.length))),
            box('stco', u32(0, 1, soundAt)))))))
  const soundAt = type.length + index(0).length + 8
  return Buffer.concat([type, index(soundAt), box('mdat', ...samples)])
}

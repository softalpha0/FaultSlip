// Test recordings of beeps, made by a browser's pretend microphone. No real voice is in them.
import { readFileSync } from 'node:fs'

const file = (name: string) => readFileSync(new URL(name, import.meta.url))
export const aac = file('./aac.mp4')
export const opus = file('./opus.mp4')

const u32 = (...values: number[]) => {
  const out = Buffer.alloc(values.length * 4)
  values.forEach((value, i) => out.writeUInt32BE(value, i * 4))
  return out
}
const box = (type: string, ...parts: Buffer[]) => {
  const body = Buffer.concat(parts)
  return Buffer.concat([u32(body.length + 8), Buffer.from(type), body])
}

/** A file of any length: the start of a real recording, then as many samples as that length needs. */
export function voiceOf(seconds: number, sampleBytes = 16) {
  const count = Math.floor((seconds * 48_000) / 1024)
  const fragment = (soundAt: number) => box('moof', box('mfhd', u32(0, 1)), box('traf',
    box('tfhd', u32(0x020010, 1, sampleBytes)), box('trun', u32(1, count, soundAt))))
  const start = aac.subarray(0, aac.indexOf('moof') - 4)
  return Buffer.concat([start, fragment(fragment(0).length + 8), box('mdat', Buffer.alloc(count * sampleBytes, 1))])
}

/** Everything that is not a voice message, whatever its name says. */
export const fakes: Record<string, Buffer> = {
  empty: Buffer.alloc(0),
  text: Buffer.from('hello'),
  html: Buffer.from('<script>alert(1)</script>'.repeat(50)),
  photo: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500)]),
  mp3: Buffer.concat([Buffer.from('ID3'), Buffer.alloc(500, 0xff)]),
  webm: Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(500)]),
  'only the start of an MP4': aac.subarray(0, 32),
  'cut off': aac.subarray(0, aac.length - 2000),
  'a video': Buffer.from(aac.toString('latin1').replace('soun', 'vide'), 'latin1'),
  'another sound type': Buffer.from(aac.toString('latin1').replace('mp4a', 'alac'), 'latin1'),
}

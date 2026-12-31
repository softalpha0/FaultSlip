import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { warningWords, type ItemType } from './item'
import type { SlipContent } from './slip'

export { cleanVoice } from './voice-file'

export const PHOTO_MAX_BYTES = 200 * 1024
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

/** The link holds a 256-bit code. Only its hash is stored. */
export const newLinkToken = () => randomBytes(32).toString('base64url')
export const hashLinkToken = (token: string) =>
  /^[A-Za-z0-9_-]{43}$/.test(token) ? sha256(token) : null

/**
 * Stands for exactly what one customer page showed. The page sends it back with
 * the answer, voice message included; if anything differs from the saved slip, the answer is refused.
 */
export function slipFingerprint(
  slip: SlipContent & { id: string; version: number; photoId: string; voiceId?: string | null },
  item: { type: ItemType; name: string },
) {
  const { label, text } = warningWords(slip.warning, item.type)
  return sha256(
    JSON.stringify([
      slip.id, slip.version, slip.photoId, slip.note, slip.warning, label, text,
      slip.condition, slip.partKobo, slip.labourKobo, item.type, item.name,
      ...(slip.voiceId ? [slip.voiceId] : []), // left out when there is none, so slips sent before this still match
    ]),
  )
}

export function sameSecret(a: string, b: string) {
  return timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)))
}

/**
 * Checks that bytes are a JPEG and removes metadata (GPS location, camera, comments).
 * Returns null for anything else. The phone already does this; the server doesn't trust it.
 */
export function cleanJpeg(input: Uint8Array): Buffer | null {
  const bytes = Buffer.from(input)
  if (bytes.length > PHOTO_MAX_BYTES || bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8) return null
  const kept: Buffer[] = [bytes.subarray(0, 2)]
  let hasSize = false
  let at = 2
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1]!
    const length = bytes.readUInt16BE(at + 2)
    const end = at + 2 + length
    if (length < 2 || end > bytes.length) return null
    if (marker === 0xda) {
      const finish = bytes.lastIndexOf(Buffer.from([0xff, 0xd9]))
      if (!hasSize || finish < end) return null
      kept.push(bytes.subarray(at, finish + 2)) // also drops anything hidden after the picture
      return Buffer.concat(kept)
    }
    if (marker >= 0xc0 && marker <= 0xc2) hasSize = true
    const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe
    if (!isMetadata) kept.push(bytes.subarray(at, end))
    at = end
  }
  return null
}

import 'server-only'
import { VOICE_MAX_BYTES, VOICE_MAX_SECONDS } from '@faultslip/core'
import { cleanVoice } from '@faultslip/core/server'

/** The largest form: a photo, a voice message and the written details. */
export const FORM_MAX_BYTES = 220 * 1024 + VOICE_MAX_BYTES

const PROBLEMS = {
  unreadable: 'This voice message could not be read. Delete it or record it again.',
  too_long: `Keep the voice message under ${VOICE_MAX_SECONDS} seconds.`,
  too_big: 'This voice message is too big. Record a shorter one.',
}

/** What a form says about the voice message: a new one, "none" to remove it, or nothing, which leaves it as it was. */
export async function readVoice(value: unknown): Promise<{ voice?: Buffer | null; error?: string }> {
  if (value === null || value === undefined) return {}
  if (value === 'none') return { voice: null }
  const checked = value instanceof File ? cleanVoice(new Uint8Array(await value.arrayBuffer())) : null
  if (checked?.ok) return { voice: checked.audio }
  return { error: PROBLEMS[checked?.problem ?? 'unreadable'] }
}

/**
 * Sends a voice message, or the part that was asked for. Our player asks for the whole file and plays it from memory,
 * because the live site drops Content-Length and the total size, and an iPhone can't play parts without the total.
 */
export function voiceReply(request: Request, audio: Buffer | null) {
  if (!audio) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
  const size = audio.length
  const headers = { 'Content-Type': 'audio/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' }
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range')?.trim() ?? '') ?? []
  if (!from && !to) {
    return new Response(new Uint8Array(audio), { headers: { ...headers, 'Content-Length': String(size) } })
  }
  // "bytes=-500" means the last 500.
  const start = from ? Number(from) : Math.max(0, size - Number(to))
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1
  if (start > end) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } })
  return new Response(new Uint8Array(audio.subarray(start, end + 1)), {
    status: 206,
    headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
  })
}

export const VOICE_MAX_SECONDS = 30
export const VOICE_MAX_BYTES = 400 * 1024
/** What we ask the phone for. Speech stays clear, and 30 seconds is about 120 KB. */
export const VOICE_BITS_PER_SECOND = 32_000

/**
 * How long a phone can record. Some browsers won't go as low as we ask: Chrome makes at least 96,000 bits a second,
 * and 30 seconds of that fits too. If one ever goes higher, the timer ends sooner, so the message still fits.
 * The 5% is for the file's own index.
 */
export function voiceSecondsAt(bitsPerSecond: number) {
  const fits = Math.floor((VOICE_MAX_BYTES * 8 * 0.95) / bitsPerSecond)
  return fits > 0 ? Math.min(VOICE_MAX_SECONDS, fits) : VOICE_MAX_SECONDS
}

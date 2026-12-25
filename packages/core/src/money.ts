/** Money is whole kobo everywhere. 100 kobo = 1 naira. */
export const MAX_KOBO = 100_000_000 * 100

/** Reads what a person types ("45,000", "₦45000.50"). Returns null if unsure: it never guesses. */
export function parseNaira(input: string): number | null {
  const text = input.trim().replace(/^(₦|NGN|N)\s*/i, '')
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(text)) return null
  const [naira = '', kobo = ''] = text.replaceAll(',', '').split('.')
  const total = Number(naira) * 100 + Number(kobo.padEnd(2, '0'))
  return Number.isSafeInteger(total) && total <= MAX_KOBO ? total : null
}

export function formatNaira(kobo: number): string {
  const naira = Math.trunc(kobo / 100).toLocaleString('en-NG')
  const rest = kobo % 100
  return `₦${naira}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`
}

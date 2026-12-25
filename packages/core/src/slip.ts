import { ITEMS, WARNINGS, type ItemType, type Warning } from './item'
import { parseNaira } from './money'

export const CONDITIONS = {
  new: 'New part',
  tokunbo: 'Tokunbo part (used, imported from abroad)',
  none: 'No part, labour only',
} as const
export type Condition = keyof typeof CONDITIONS

export type Answer = 'approved' | 'declined'

/** Everything about a fault that the customer reads before answering. */
export interface SlipContent {
  note: string
  warning: Warning
  condition: Condition
  partKobo: number
  labourKobo: number
}

export interface JobDetails {
  customerName: string
  customerPhone: string
  itemType: ItemType
  itemName: string
}

export type Result<T> = { ok: true; value: T } | { ok: false; errors: Record<string, string> }
type Fields = Record<string, unknown>

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const isKey = <T extends object>(map: T, key: string): key is Extract<keyof T, string> =>
  Object.hasOwn(map, key)

const isWarning = (value: string): value is Warning => (WARNINGS as readonly string[]).includes(value)

export function readSlip(fields: Fields): Result<SlipContent> {
  const errors: Record<string, string> = {}
  const note = text(fields.note)
  const warning = text(fields.warning)
  const condition = text(fields.condition)
  const part = parseNaira(text(fields.part) || '0')
  const labour = parseNaira(text(fields.labour) || '0')

  if (note.length < 3) errors.note = 'Say what the fault is.'
  else if (note.length > 1000) errors.note = 'Keep the note under 1,000 letters.'
  if (!isWarning(warning)) errors.warning = 'Choose a warning level.'
  if (!isKey(CONDITIONS, condition)) errors.condition = 'Choose the part condition.'
  if (part === null) errors.part = 'Check the part price. Example: 45,000'
  if (labour === null) errors.labour = 'Check the labour price. Example: 15,000'
  if (part !== null && labour !== null) {
    if (part + labour === 0) errors.labour = 'Enter a price.'
    else if (condition === 'none' && part > 0) errors.part = 'You chose no part, so leave this empty.'
    else if (condition !== 'none' && part === 0) errors.part = 'Enter the part price.'
  }

  if (Object.keys(errors).length || !isWarning(warning) || !isKey(CONDITIONS, condition)) {
    return { ok: false, errors }
  }
  return { ok: true, value: { note, warning, condition, partKobo: part!, labourKobo: labour! } }
}

export function readJob(fields: Fields): Result<JobDetails> {
  const errors: Record<string, string> = {}
  const customerName = text(fields.customerName)
  const customerPhone = text(fields.customerPhone).replace(/[\s()-]/g, '')
  const itemType = text(fields.itemType)
  const itemName = text(fields.itemName)

  if (!customerName || customerName.length > 80) errors.customerName = 'Enter the customer’s name.'
  if (!/^\+?\d{7,15}$/.test(customerPhone)) errors.customerPhone = 'Check the phone number.'
  if (!isKey(ITEMS, itemType)) errors.itemType = 'Choose the type of item.'
  if (!itemName || itemName.length > 100) errors.itemName = 'Say what it is, in under 100 letters.'
  if (Object.keys(errors).length || !isKey(ITEMS, itemType)) return { ok: false, errors }
  return { ok: true, value: { customerName, customerPhone, itemType, itemName } }
}

export type AnswerRequest = { slipId: string; fingerprint: string; answer: Answer }

/** A refusal only counts after the second tap, "I understand, don't fix it". */
export function readAnswer(body: unknown): AnswerRequest | null {
  if (typeof body !== 'object' || body === null) return null
  const { slipId, fingerprint, answer, understood } = body as Fields
  if (typeof slipId !== 'string' || !/^[0-9a-f-]{36}$/.test(slipId)) return null
  if (typeof fingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(fingerprint)) return null
  if (answer === 'approved') return { slipId, fingerprint, answer }
  if (answer === 'declined' && understood === true) return { slipId, fingerprint, answer }
  return null
}

import { parseNaira } from './money'

export const WARNINGS = {
  can_wait: { label: 'Can wait', icon: '🕒', text: 'You can drive. Plan to fix this later.' },
  fix_soon: { label: 'Fix soon', icon: '⚠️', text: 'Fix this soon. It can get worse.' },
  not_safe: {
    label: 'Not safe to drive',
    icon: '⛔',
    text: 'The workshop says this car is not safe to drive until this is fixed.',
  },
} as const
export type Warning = keyof typeof WARNINGS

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
  carModel: string
  carYear: number
}

export type Result<T> = { ok: true; value: T } | { ok: false; errors: Record<string, string> }
type Fields = Record<string, unknown>

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const isKey = <T extends object>(map: T, key: string): key is Extract<keyof T, string> =>
  Object.hasOwn(map, key)

export function readSlip(fields: Fields): Result<SlipContent> {
  const errors: Record<string, string> = {}
  const note = text(fields.note)
  const warning = text(fields.warning)
  const condition = text(fields.condition)
  const part = parseNaira(text(fields.part) || '0')
  const labour = parseNaira(text(fields.labour) || '0')

  if (note.length < 3) errors.note = 'Say what the fault is.'
  else if (note.length > 1000) errors.note = 'Keep the note under 1,000 letters.'
  if (!isKey(WARNINGS, warning)) errors.warning = 'Choose a warning level.'
  if (!isKey(CONDITIONS, condition)) errors.condition = 'Choose the part condition.'
  if (part === null) errors.part = 'Check the part price. Example: 45,000'
  if (labour === null) errors.labour = 'Check the labour price. Example: 15,000'
  if (part !== null && labour !== null) {
    if (part + labour === 0) errors.labour = 'Enter a price.'
    else if (condition === 'none' && part > 0) errors.part = 'You chose no part, so leave this empty.'
    else if (condition !== 'none' && part === 0) errors.part = 'Enter the part price.'
  }

  if (Object.keys(errors).length || !isKey(WARNINGS, warning) || !isKey(CONDITIONS, condition)) {
    return { ok: false, errors }
  }
  return { ok: true, value: { note, warning, condition, partKobo: part!, labourKobo: labour! } }
}

export function readJob(fields: Fields, thisYear = new Date().getFullYear()): Result<JobDetails> {
  const errors: Record<string, string> = {}
  const customerName = text(fields.customerName)
  const customerPhone = text(fields.customerPhone).replace(/[\s()-]/g, '')
  const carModel = text(fields.carModel)
  const carYear = Number(text(fields.carYear))

  if (!customerName || customerName.length > 80) errors.customerName = 'Enter the customer’s name.'
  if (!/^\+?\d{7,15}$/.test(customerPhone)) errors.customerPhone = 'Check the phone number.'
  if (!carModel || carModel.length > 80) errors.carModel = 'Enter the car model.'
  if (!Number.isInteger(carYear) || carYear < 1950 || carYear > thisYear + 1) {
    errors.carYear = 'Check the car year.'
  }
  return Object.keys(errors).length
    ? { ok: false, errors }
    : { ok: true, value: { customerName, customerPhone, carModel, carYear } }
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

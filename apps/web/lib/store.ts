import 'server-only'
import type { Answer, AnswerRequest, Condition, JobDetails, SlipContent, Warning } from '@faultslip/core'
import { WARNINGS } from '@faultslip/core'
import { hashLinkToken, newLinkToken, slipFingerprint } from '@faultslip/core/server'
import type pg from 'pg'
import { query, transaction } from './db'

const LINK_DAYS = 30

interface SlipRow {
  id: string; job_id: string; photo_id: string; version: number; note: string; warning: Warning
  condition: Condition; part_kobo: number; labour_kobo: number
  state: 'sent' | 'approved' | 'declined' | 'replaced'
}
export interface Slip extends SlipContent {
  id: string; version: number; photoId: string; state: SlipRow['state']; fingerprint: string
}
export interface Decision {
  answer: Answer; agreedTotalKobo: number; warningShown: string; decidedAt: string
}

function toSlip(row: SlipRow): Slip {
  const content = {
    id: row.id, version: row.version, photoId: row.photo_id, note: row.note, warning: row.warning,
    condition: row.condition, partKobo: row.part_kobo, labourKobo: row.labour_kobo,
  }
  return { ...content, state: row.state, fingerprint: slipFingerprint(content) }
}

const contentValues = (slip: SlipContent) =>
  [slip.note, slip.warning, slip.condition, slip.partKobo, slip.labourKobo]

export async function createSlip(job: JobDetails, slip: SlipContent, photo: Buffer) {
  const token = newLinkToken()
  const jobId = await transaction(async (db) => {
    const { rows: [saved] } = await db.query<{ id: string }>(
      `insert into jobs (customer_name, customer_phone, car_model, car_year, link_token_hash, link_expires_at)
       values ($1, $2, $3, $4, $5, now() + make_interval(days => $6)) returning id`,
      [job.customerName, job.customerPhone, job.carModel, job.carYear, hashLinkToken(token), LINK_DAYS],
    )
    const { rows: [picture] } = await db.query<{ id: string }>(
      'insert into photos (job_id, image) values ($1, $2) returning id', [saved!.id, photo],
    )
    await db.query(
      `insert into slips (job_id, photo_id, note, warning, condition, part_kobo, labour_kobo)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [saved!.id, picture!.id, ...contentValues(slip)],
    )
    return saved!.id
  })
  return { jobId, token }
}

/** Saves a changed slip as a new version. Fails if the customer has already answered. */
export async function replaceSlip(slipId: string, slip: SlipContent) {
  return transaction(async (db) => {
    const { rows: [old] } = await db.query<SlipRow>('select * from slips where id = $1 for update', [slipId])
    if (!old || old.state !== 'sent') return false
    await db.query("update slips set state = 'replaced' where id = $1", [old.id])
    await db.query(
      `insert into slips (job_id, photo_id, version, replaces_id, note, warning, condition, part_kobo, labour_kobo)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [old.job_id, old.photo_id, old.version + 1, old.id, ...contentValues(slip)],
    )
    return true
  })
}

type AnswerResult = { status: 'saved' | 'already' | 'changed' | 'not_found'; answer?: Answer }

/** Saves one answer, only if the slip is still exactly what the customer's page showed. */
export async function saveAnswer(token: string, request: AnswerRequest): Promise<AnswerResult> {
  const hash = hashLinkToken(token)
  if (!hash) return { status: 'not_found' }
  return transaction(async (db) => {
    const { rows: [row] } = await db.query<SlipRow>(
      `select s.* from slips s join jobs j on j.id = s.job_id
       where s.id = $1 and j.link_token_hash = $2 and j.link_expires_at > now() for update of s`,
      [request.slipId, hash],
    )
    if (!row) return { status: 'not_found' }
    if (row.state === 'approved' || row.state === 'declined') return { status: 'already', answer: row.state }
    const slip = toSlip(row)
    if (row.state !== 'sent' || slip.fingerprint !== request.fingerprint) return { status: 'changed' }
    // The database fills in the snapshot and the time itself.
    await db.query(
      `insert into decisions (slip_id, answer, understood, agreed_total_kobo, warning_shown, slip_snapshot, decided_at)
       values ($1, $2, $3, $4, $5, '{}', now())`,
      [slip.id, request.answer, request.answer === 'declined', slip.partKobo + slip.labourKobo, WARNINGS[slip.warning].text],
    )
    return { status: 'saved', answer: request.answer }
  })
}

const CURRENT = `
  select s.*, d.answer, d.agreed_total_kobo, d.warning_shown, d.decided_at
  from slips s left join decisions d on d.slip_id = s.id
  where s.job_id = $1 and s.state <> 'replaced' order by s.created_at desc limit 1`
type CurrentRow = SlipRow & {
  answer: Answer | null; agreed_total_kobo: number; warning_shown: string; decided_at: Date
}

async function currentSlip(jobId: string) {
  const [row] = await query<CurrentRow & pg.QueryResultRow>(CURRENT, [jobId])
  if (!row) return null
  const decision: Decision | null = row.answer && {
    answer: row.answer, agreedTotalKobo: row.agreed_total_kobo, warningShown: row.warning_shown,
    decidedAt: row.decided_at.toISOString(),
  }
  return { slip: toSlip(row), decision }
}

/** What the link shows. Reading it changes nothing. */
export async function openLink(token: string) {
  const hash = hashLinkToken(token)
  if (!hash) return null
  const [job] = await query<{ id: string; car_model: string; car_year: number }>(
    'select id, car_model, car_year from jobs where link_token_hash = $1 and link_expires_at > now()', [hash],
  )
  const current = job && (await currentSlip(job.id))
  return current ? { car: `${job.car_model}, ${job.car_year}`, ...current } : null
}

export async function linkPhoto(token: string, photoId: string) {
  const hash = hashLinkToken(token)
  if (!hash) return null
  const [row] = await query<{ image: Buffer }>(
    `select p.image from photos p join jobs j on j.id = p.job_id
     where p.id = $1 and j.link_token_hash = $2 and j.link_expires_at > now()`, [photoId, hash],
  )
  return row?.image ?? null
}

export async function getJob(id: string) {
  const [job] = await query<{ customer_name: string; car_model: string; car_year: number }>(
    'select customer_name, car_model, car_year from jobs where id = $1', [id],
  )
  const current = job && (await currentSlip(id))
  return current
    ? { customerName: job.customer_name, car: `${job.car_model}, ${job.car_year}`, ...current }
    : null
}

import 'server-only'
import {
  type Answer, type AnswerRequest, type Condition, type Decision, type ItemType, type JobDetails, type SlipContent,
  type SlipRecord, type SlipState, type Warning, warningWords,
} from '@faultslip/core'
import { hashLinkToken, newLinkToken, slipFingerprint } from '@faultslip/core/server'
import type pg from 'pg'
import { cache } from 'react'
import { query, transaction } from './db'
import { SAMPLE_JOB, SAMPLE_PHOTOS, SAMPLE_SLIPS, SAMPLE_WORKSHOP } from './sample'

const LINK_DAYS = 90
const MAX_SLIPS_PER_JOB = 40

export interface Job {
  id: string; itemType: ItemType; itemName: string; isSample: boolean; customerName: string; customerPhone: string
}
interface JobRow {
  id: string; item_type: ItemType; item_name: string; is_sample: boolean; customer_name: string; customer_phone: string
}
const toJob = (row: JobRow): Job => ({
  id: row.id, itemType: row.item_type, itemName: row.item_name, isSample: row.is_sample,
  customerName: row.customer_name, customerPhone: row.customer_phone,
})

interface SlipRow {
  id: string; job_id: string; fault_id: string; photo_id: string; voice_id: string | null; version: number; note: string; warning: Warning
  condition: Condition; part_kobo: number; labour_kobo: number; state: SlipState; not_done_at: Date | null
}
interface DecisionColumns {
  answer: Answer | null; agreed_total_kobo: number; warning_label: string | null; warning_shown: string; decided_at: Date
}

function toSlip(row: SlipRow & Partial<DecisionColumns>, item: ItemType): SlipRecord {
  const decision: Decision | null = row.answer
    ? {
        answer: row.answer, agreedTotalKobo: row.agreed_total_kobo!, warningShown: row.warning_shown!,
        warningLabel: row.warning_label ?? warningWords(row.warning, item).label,
        decidedAt: row.decided_at!.toISOString(),
      }
    : null
  return {
    id: row.id, faultId: row.fault_id, version: row.version, photoId: row.photo_id, voiceId: row.voice_id, note: row.note,
    warning: row.warning, condition: row.condition, partKobo: row.part_kobo, labourKobo: row.labour_kobo,
    state: row.state, notDoneAt: row.not_done_at?.toISOString() ?? null, decision,
  }
}

const contentValues = (slip: SlipContent) =>
  [slip.note, slip.warning, slip.condition, slip.partKobo, slip.labourKobo]

async function jobSlips(jobId: string, item: ItemType) {
  const rows = await query<SlipRow & DecisionColumns & pg.QueryResultRow>(
    `select s.*, d.answer, d.agreed_total_kobo, d.warning_label, d.warning_shown, d.decided_at
     from slips s left join decisions d on d.slip_id = s.id
     where s.job_id = $1 order by s.created_at, s.version`, [jobId],
  )
  return rows.map((row) => toSlip(row, item))
}

// Workshop: every query names the workshop, so one workshop can't reach another's jobs. --------

/** Null until staff have set it. */
export const getWorkshopName = cache(async (workshopId: string) => {
  const [row] = await query<{ name: string | null }>('select name from workshops where id = $1', [workshopId])
  return row?.name ?? null
})

export const setWorkshopName = (workshopId: string, name: string) =>
  query('update workshops set name = $2 where id = $1', [workshopId, name])

export async function createJob(workshopId: string, job: JobDetails) {
  const [row] = await query<{ id: string }>(
    `insert into jobs (workshop_id, customer_name, customer_phone, item_type, item_name)
     values ($1, $2, $3, $4, $5) returning id`,
    [workshopId, job.customerName, job.customerPhone, job.itemType, job.itemName],
  )
  return row!.id
}

export interface JobSummary extends Job { drafts: number; waiting: number; approved: number; refused: number }

export async function listJobs(workshopId: string): Promise<JobSummary[]> {
  const rows = await query<JobRow & Record<'drafts' | 'waiting' | 'approved' | 'refused', number>>(
    `select j.*, count(s.id) filter (where s.state = 'draft') as drafts,
       count(s.id) filter (where s.state = 'sent') as waiting,
       count(s.id) filter (where s.state = 'approved') as approved,
       count(s.id) filter (where s.state = 'declined') as refused
     from jobs j left join slips s on s.job_id = j.id
     where j.workshop_id = $1 group by j.id order by j.created_at desc limit 100`, [workshopId],
  )
  return rows.map((row) => ({
    ...toJob(row), drafts: row.drafts, waiting: row.waiting, approved: row.approved, refused: row.refused,
  }))
}

export const getJob = cache(async (workshopId: string, id: string) => {
  const [row] = await query<JobRow & pg.QueryResultRow>('select * from jobs where id = $1 and workshop_id = $2', [id, workshopId])
  return row ? { job: toJob(row), slips: await jobSlips(id, row.item_type) } : null
})

export async function workshopPhoto(workshopId: string, photoId: string) {
  const [row] = await query<{ image: Buffer }>(
    'select p.image from photos p join jobs j on j.id = p.job_id where p.id = $1 and j.workshop_id = $2',
    [photoId, workshopId],
  )
  return row?.image ?? null
}

export async function workshopVoice(workshopId: string, voiceId: string) {
  const [row] = await query<{ audio: Buffer }>(
    'select v.audio from voices v join jobs j on j.id = v.job_id where v.id = $1 and j.workshop_id = $2',
    [voiceId, workshopId],
  )
  return row?.audio ?? null
}

async function saveVoice(db: pg.PoolClient, jobId: string, voice?: Buffer | null) {
  if (!voice) return null
  const { rows: [saved] } = await db.query<{ id: string }>('insert into voices (job_id, audio) values ($1, $2) returning id', [jobId, voice])
  return saved!.id
}

export async function addSlip(workshopId: string, jobId: string, slip: SlipContent, photo: Buffer, voice?: Buffer | null) {
  return transaction(async (db) => {
    const { rowCount } = await db.query(
      `select 1 from jobs j where j.id = $1 and j.workshop_id = $2
       and (select count(*) from slips s where s.job_id = j.id) < $3 for update`, [jobId, workshopId, MAX_SLIPS_PER_JOB],
    )
    if (!rowCount) return false
    const { rows: [picture] } = await db.query<{ id: string }>(
      'insert into photos (job_id, image) values ($1, $2) returning id', [jobId, photo],
    )
    await db.query(
      `insert into slips (job_id, photo_id, voice_id, note, warning, condition, part_kobo, labour_kobo)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`, [jobId, picture!.id, await saveVoice(db, jobId, voice), ...contentValues(slip)],
    )
    return true
  })
}

/** Runs a change on one of the workshop's slips, with the slip locked. */
function withSlip(workshopId: string, slipId: string, change: (db: pg.PoolClient, slip: SlipRow) => Promise<boolean>) {
  return transaction(async (db) => {
    const { rows: [slip] } = await db.query<SlipRow>(
      'select s.* from slips s join jobs j on j.id = s.job_id where s.id = $1 and j.workshop_id = $2 for update of s',
      [slipId, workshopId],
    )
    return slip ? change(db, slip) : false
  })
}

/**
 * Changes a draft, or starts a new version of a slip that was already sent. The customer sees neither until it is sent.
 * With no `voice`, a draft keeps the message it has, and null removes it. A new version starts with none: the old one may say the old price.
 */
export const saveSlip = (workshopId: string, slipId: string, content: SlipContent, voice?: Buffer | null) =>
  withSlip(workshopId, slipId, async (db, slip) => {
    if (slip.state === 'draft') {
      await db.query(
        'update slips set note = $2, warning = $3, condition = $4, part_kobo = $5, labour_kobo = $6 where id = $1',
        [slip.id, ...contentValues(content)],
      )
      if (voice !== undefined) {
        await db.query('update slips set voice_id = $2 where id = $1', [slip.id, await saveVoice(db, slip.job_id, voice)])
        await db.query('delete from voices where id = $1', [slip.voice_id])
      }
      return true
    }
    const { rowCount: taken } = await db.query('select 1 from slips where replaces_id = $1', [slip.id])
    if (slip.state === 'replaced' || taken) return false
    await db.query(
      `insert into slips (job_id, photo_id, voice_id, version, replaces_id, note, warning, condition, part_kobo, labour_kobo)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [slip.job_id, slip.photo_id, await saveVoice(db, slip.job_id, voice), slip.version + 1, slip.id, ...contentValues(content)],
    )
    return true
  })

export const discardDraft = (workshopId: string, slipId: string) =>
  withSlip(workshopId, slipId, async (db, slip) => {
    if (slip.state !== 'draft') return false
    await db.query('delete from slips where id = $1', [slip.id])
    await db.query('delete from photos p where p.id = $1 and not exists (select 1 from slips where photo_id = p.id)', [slip.photo_id])
    await db.query('delete from voices where id = $1', [slip.voice_id])
    return true
  })

export const markNotDone = (workshopId: string, slipId: string) =>
  withSlip(workshopId, slipId, async (db, slip) => {
    if (slip.state !== 'approved' || slip.not_done_at) return false
    await db.query('update slips set not_done_at = now() where id = $1', [slip.id])
    return true
  })

async function newLink(db: pg.PoolClient, jobId: string) {
  const token = newLinkToken()
  await db.query(
    'insert into job_links (token_hash, job_id, expires_at) values ($1, $2, now() + make_interval(days => $3))',
    [hashLinkToken(token), jobId, LINK_DAYS],
  )
  return token
}

/** Sends every draft and makes a link. The app first asks for a workshop name, so the customer knows who is writing. Sharing the bill leaves drafts alone. Only a hash of the link is kept, so each send makes a new one. */
export async function sendJob(workshopId: string, jobId: string, what: 'faults' | 'bill') {
  return transaction(async (db) => {
    const { rows: [row] } = await db.query<JobRow>(
      'select * from jobs where id = $1 and workshop_id = $2 for update', [jobId, workshopId],
    )
    const { rows: [workshop] } = await db.query<{ name: string | null }>('select name from workshops where id = $1', [workshopId])
    if (!row || !workshop?.name) return null
    if (what === 'faults') await db.query("update slips set state = 'sent' where job_id = $1 and state = 'draft'", [jobId])
    const { rowCount } = await db.query("select 1 from slips where job_id = $1 and state <> 'draft' limit 1", [jobId])
    return rowCount ? { job: toJob(row), token: await newLink(db, jobId) } : null
  })
}

// Customer: every query starts from the link. --------------------------------------------------

const BY_LINK = 'from jobs j join job_links l on l.job_id = j.id where l.token_hash = $1 and l.expires_at > now()'

/** What the link shows. Reading it changes nothing. */
export const openLink = cache(async (token: string) => {
  const hash = hashLinkToken(token)
  if (!hash) return null
  const [row] = await query<JobRow & { workshop_name: string | null }>(
    `select j.*, (select name from workshops w where w.id = j.workshop_id) as workshop_name ${BY_LINK}`, [hash],
  )
  if (!row) return null
  const { customerName: _name, customerPhone: _phone, ...job } = toJob(row)
  const slips = (await jobSlips(row.id, row.item_type)).filter((slip) => slip.state !== 'draft')
  return { job, slips, workshopName: job.isSample ? SAMPLE_WORKSHOP : row.workshop_name }
})

export async function linkPhoto(token: string, photoId: string) {
  const hash = hashLinkToken(token)
  if (!hash) return null
  const [row] = await query<{ image: Buffer }>(
    `select p.image from photos p where p.id = $2
     and exists (select 1 from slips s where s.photo_id = p.id and s.state <> 'draft')
     and p.job_id in (select j.id ${BY_LINK})`, [hash, photoId],
  )
  return row?.image ?? null
}

export async function linkVoice(token: string, voiceId: string) {
  const hash = hashLinkToken(token)
  if (!hash) return null
  const [row] = await query<{ audio: Buffer }>(
    `select v.audio from voices v where v.id = $2
     and exists (select 1 from slips s where s.voice_id = v.id and s.state <> 'draft')
     and v.job_id in (select j.id ${BY_LINK})`, [hash, voiceId],
  )
  return row?.audio ?? null
}

type AnswerResult = { status: 'saved' | 'already' | 'changed' | 'not_found'; answer?: Answer }

/** Saves one answer, only if the slip is still exactly what the customer's page showed. */
export async function saveAnswer(token: string, request: AnswerRequest): Promise<AnswerResult> {
  const hash = hashLinkToken(token)
  if (!hash) return { status: 'not_found' }
  return transaction(async (db) => {
    const { rows: [job] } = await db.query<JobRow>(`select j.* ${BY_LINK}`, [hash])
    const { rows: [slip] } = job
      ? await db.query<SlipRow>("select * from slips where id = $1 and job_id = $2 and state <> 'draft' for update", [request.slipId, job.id])
      : { rows: [] }
    if (!job || !slip) return { status: 'not_found' }
    if (slip.state === 'approved' || slip.state === 'declined') return { status: 'already', answer: slip.state }
    const fingerprint = slipFingerprint(toSlip(slip, job.item_type), { type: job.item_type, name: job.item_name })
    if (slip.state !== 'sent' || fingerprint !== request.fingerprint) return { status: 'changed' }
    const { label, text } = warningWords(slip.warning, job.item_type)
    // The database fills in the snapshot and the time itself.
    await db.query(
      `insert into decisions (slip_id, answer, understood, agreed_total_kobo, warning_label, warning_shown, slip_snapshot, decided_at)
       values ($1, $2, $3, $4, $5, $6, '{}', now())`,
      [slip.id, request.answer, request.answer === 'declined', slip.part_kobo + slip.labour_kobo, label, text],
    )
    return { status: 'saved', answer: request.answer }
  })
}

// Try it: a fresh sample for each visitor. ------------------------------------------------------

export async function createSample() {
  await query('select private.clean_samples()')
  return transaction(async (db) => {
    const { rows: [job] } = await db.query<{ id: string }>(
      `insert into jobs (is_sample, customer_name, customer_phone, item_type, item_name)
       values (true, 'Sample Customer', '08000000000', $1, $2) returning id`, [SAMPLE_JOB.itemType, SAMPLE_JOB.itemName],
    )
    for (const [index, slip] of SAMPLE_SLIPS.entries()) {
      const { rows: [photo] } = await db.query<{ id: string }>(
        'insert into photos (job_id, image) values ($1, $2) returning id',
        [job!.id, Buffer.from(SAMPLE_PHOTOS[index]!, 'base64')],
      )
      await db.query(
        `insert into slips (job_id, photo_id, note, warning, condition, part_kobo, labour_kobo)
         values ($1, $2, $3, $4, $5, $6, $7)`, [job!.id, photo!.id, ...contentValues(slip)],
      )
    }
    await db.query("update slips set state = 'sent' where job_id = $1", [job!.id])
    return newLink(db, job!.id)
  })
}

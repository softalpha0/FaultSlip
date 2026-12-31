import { faultsMessage, type ItemType, makeBill, type SlipRecord } from '@faultslip/core'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { formatTime, SlipDetails, WarningBox } from '@/components/slip-view'
import { VoicePlayer } from '@/components/voice-player'
import { UUID } from '@/lib/http'
import { currentStaff } from '@/lib/session'
import { getJob, getWorkshopName } from '@/lib/store'
import { WorkshopName } from '../../workshop-name'
import { AddSlip } from './add-slip'
import { SendButtons } from './send-buttons'
import { SlipActions } from './slip-actions'

export const dynamic = 'force-dynamic'
type Props = { params: Promise<{ id: string }> }

async function load({ params }: Props) {
  const staff = await currentStaff()
  if (!staff) redirect('/workshop')
  const { id } = await params
  if (!UUID.test(id)) return null
  const [found, workshopName] = await Promise.all([getJob(staff.workshopId, id), getWorkshopName(staff.workshopId)])
  return found && { ...found, workshopName }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await load(props)
  return { title: `${found?.job.itemName ?? 'Job not found'} | FaultSlip` }
}

const STATES = { draft: 'Not sent', sent: 'Not answered', approved: 'Approved', declined: 'Refused', replaced: 'Replaced' } as const

export default async function JobPage(props: Props) {
  const found = await load(props)
  if (!found) notFound()
  const { job, slips, workshopName } = found
  const faults = Map.groupBy(slips, (slip) => slip.faultId)
  const drafts = slips.filter((slip) => slip.state === 'draft').length
  const sent = slips.length > drafts
  return (
    <>
      <a href="/workshop">← Jobs</a>
      <h1>{job.itemName}</h1>
      <p className="soft">{job.customerName} · {job.customerPhone}</p>
      {slips.length === 0 && <p className="card">No faults yet. Add the first one below.</p>}
      {[...faults.values()].map((versions) => <Fault key={versions[0]!.faultId} versions={versions} item={job.itemType} />)}
      <AddSlip key={slips.length} jobId={job.id} item={job.itemType} open={slips.length === 0} />
      {slips.length > 0 && (
        <div className="card">
          <h2>{drafts ? `Send ${drafts === 1 ? 'the new fault' : `${drafts} new faults`} to the customer` : 'Send the link again'}</h2>
          {workshopName ? (
            <SendButtons
              jobId={job.id} phone={job.customerPhone} what="faults" unsent={drafts}
              message={faultsMessage({ ...job, workshopName })}
            />
          ) : <WorkshopName name={null} />}
        </div>
      )}
      {sent && <a className="button plain" href={`/workshop/jobs/${job.id}/bill`}>Final bill ({makeBill(slips).approved.length} approved)</a>}
    </>
  )
}

function Fault({ versions, item }: { versions: SlipRecord[]; item: ItemType }) {
  const newest = versions.reduce((a, b) => (b.version > a.version ? b : a))
  const older = versions.filter((slip) => slip !== newest).reverse()
  return (
    <section className="card">
      <Version slip={newest} item={item} />
      <SlipActions key={newest.id + newest.state} slip={newest} item={item} />
      {older.length > 0 && (
        <details>
          <summary>Earlier versions ({older.length})</summary>
          {older.map((slip) => <Version key={slip.id} slip={slip} item={item} />)}
        </details>
      )}
    </section>
  )
}

function Version({ slip, item }: { slip: SlipRecord; item: ItemType }) {
  const { decision } = slip
  return (
    <>
      <p>
        <span className={`tag ${slip.state === 'sent' ? 'waiting' : slip.state}`}>{STATES[slip.state]}</span>
        {slip.notDoneAt && <span className="tag">Not done</span>}
        <span className="soft">Version {slip.version}</span>
      </p>
      {decision && <p>{decision.answer === 'approved' ? 'Approved' : 'Refused'} {formatTime(decision.decidedAt)}. This answer is locked.</p>}
      <img className="photo" src={`/workshop/photo/${slip.photoId}`} alt="The fault" loading="lazy" />
      {slip.voiceId && <div className="voice"><strong>Voice message</strong><VoicePlayer src={`/workshop/voice/${slip.voiceId}`} label={`voice message, version ${slip.version}`} /></div>}
      <WarningBox level={slip.warning} item={item} shown={decision ? { label: decision.warningLabel, text: decision.warningShown } : undefined} />
      <SlipDetails slip={slip} />
    </>
  )
}

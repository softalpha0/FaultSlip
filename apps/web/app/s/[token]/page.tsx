import { customerFaults, ITEMS, makeBill } from '@faultslip/core'
import { slipFingerprint } from '@faultslip/core/server'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ApprovedBar } from '@/components/faults'
import { linkMetadata } from '@/lib/link-metadata'
import { openLink } from '@/lib/store'
import { LiveFaults } from './live-faults'
import { SampleNote } from './sample-note'

export const dynamic = 'force-dynamic'
type Props = { params: Promise<{ token: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const opened = await openLink((await params).token)
  return linkMetadata(opened ? `What we found on your ${ITEMS[opened.job.itemType].noun}` : 'Link not found')
}

export default async function CustomerPage({ params }: Props) {
  const { token } = await params
  const opened = await openLink(token)
  if (!opened) notFound()
  const { job, slips, workshopName } = opened
  const faults = customerFaults(slips)
  const item = { type: job.itemType, name: job.itemName }
  const { noun } = ITEMS[job.itemType]
  return (
    <>
      {job.isSample && <SampleNote />}
      <h1>What the workshop found on your {noun}</h1>
      <p className="soft">{job.itemName}</p>
      {workshopName && <p>From <strong>{workshopName}</strong></p>}
      <LiveFaults
        token={token}
        item={job.itemType}
        faults={faults}
        photoAlt={job.isSample ? 'Sample drawing of the fault' : 'The fault, photographed by the workshop'}
        fingerprints={Object.fromEntries(faults.map(({ slip }) => [slip.id, slipFingerprint(slip, item)]))}
      />
      <ApprovedBar totalKobo={makeBill(slips).totalKobo}><a className="button" href={`/s/${token}/bill`}>See the bill</a></ApprovedBar>
    </>
  )
}

import { ITEMS, makeBill } from '@faultslip/core'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BillView } from '@/components/bill-view'
import { linkMetadata } from '@/lib/link-metadata'
import { openLink } from '@/lib/store'
import { SampleNote } from '../sample-note'

export const dynamic = 'force-dynamic'
type Props = { params: Promise<{ token: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const opened = await openLink((await params).token)
  return linkMetadata(opened ? `Final bill for your ${ITEMS[opened.job.itemType].noun}` : 'Link not found')
}

export default async function CustomerBill({ params }: Props) {
  const { token } = await params
  const opened = await openLink(token)
  if (!opened) notFound()
  const { job, slips, workshopName } = opened
  return (
    <>
      {job.isSample && <SampleNote />}
      <h1>Final bill for your {ITEMS[job.itemType].noun}</h1>
      {workshopName && <p>From <strong>{workshopName}</strong></p>}
      <BillView bill={makeBill(slips)} itemName={job.itemName} />
      <p className="soft">This is a record of what was said and agreed. It is not a legal signature.</p>
      <a className="button plain" href={`/s/${token}`}>Back to the faults</a>
    </>
  )
}

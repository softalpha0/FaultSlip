import { billMessage, makeBill } from '@faultslip/core'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { BillView } from '@/components/bill-view'
import { UUID } from '@/lib/http'
import { currentStaff } from '@/lib/session'
import { getJob, getWorkshopName } from '@/lib/store'
import { WorkshopName } from '../../../workshop-name'
import { SendButtons } from '../send-buttons'
import { ActionButton } from '../slip-actions'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Final bill | FaultSlip' }

export default async function WorkshopBill({ params }: { params: Promise<{ id: string }> }) {
  const staff = await currentStaff()
  if (!staff) redirect('/workshop')
  const { id } = await params
  const found = UUID.test(id) ? await getJob(staff.workshopId, id) : null
  if (!found) notFound()
  const { job, slips } = found
  const workshopName = await getWorkshopName(staff.workshopId)
  return (
    <>
      <a href={`/workshop/jobs/${job.id}`}>← {job.itemName}</a>
      <h1>Final bill</h1>
      {workshopName && <p className="soft">From {workshopName}</p>}
      <p>This is what {job.customerName} sees. You can take work off the bill, but you can’t add to it.</p>
      <BillView
        bill={makeBill(slips)}
        itemName={job.itemName}
        action={(slip) => (
          <div><ActionButton slipId={slip.id} action="not-done" label="Not done" ask="Take this off the bill? You can’t put it back." /></div>
        )}
      />
      <div className="card">
        <h2>Share the bill</h2>
        {workshopName ? (
          <SendButtons
            jobId={job.id} phone={job.customerPhone} what="bill"
            message={billMessage({ ...job, workshopName })}
          />
        ) : <WorkshopName name={null} />}
      </div>
    </>
  )
}

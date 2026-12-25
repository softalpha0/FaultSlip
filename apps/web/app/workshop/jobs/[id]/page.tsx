import { notFound, redirect } from 'next/navigation'
import { formatTime, SlipView } from '@/components/slip-view'
import { UUID } from '@/lib/http'
import { getJob } from '@/lib/store'
import { isWorkshop } from '@/lib/workshop'
import { ChangeSlip } from './change-slip'

export const dynamic = 'force-dynamic'

export default async function Job({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isWorkshop())) redirect('/workshop')
  const { id } = await params
  const job = UUID.test(id) ? await getJob(id) : null
  if (!job) notFound()
  const { slip, decision } = job
  return (
    <>
      <h1>{job.car}</h1>
      <p className="soft">{job.customerName} · Version {slip.version}</p>
      <div className="card">
        <h2>{!decision ? 'Not answered' : decision.answer === 'approved' ? 'Approved' : 'Refused'}</h2>
        {decision && <p>{formatTime(decision.decidedAt)}. This answer is locked.</p>}
        <SlipView slip={slip} warningText={decision?.warningShown} />
      </div>
      {!decision && <ChangeSlip key={slip.id} slip={slip} slipId={slip.id} />}
      <a href="/workshop">New fault slip</a>
    </>
  )
}

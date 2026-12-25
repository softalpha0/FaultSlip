import { WARNINGS } from '@faultslip/core'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { formatTime, SlipView } from '@/components/slip-view'
import { openLink } from '@/lib/store'
import { AnswerButtons } from './answer-buttons'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'A fault on your car | FaultSlip', robots: { index: false, follow: false } }

export default async function CustomerPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const opened = await openLink(token)
  if (!opened) notFound()
  const { car, slip, decision } = opened
  return (
    <>
      <h1>The workshop found a fault on your car</h1>
      <p className="soft">{car}</p>
      {decision && (
        <div className="card" role="status">
          <h2>{decision.answer === 'approved' ? 'You approved this repair' : 'You chose not to fix this'}</h2>
          <p>{formatTime(decision.decidedAt)}. Your answer is saved and can’t be edited.</p>
        </div>
      )}
      <div className="card">
        <img className="photo" src={`/s/${token}/photo/${slip.photoId}`} alt="The fault the mechanic photographed" />
        <SlipView slip={slip} warningText={decision?.warningShown} />
      </div>
      {!decision && (
        <AnswerButtons
          key={slip.id}
          token={token}
          slipId={slip.id}
          fingerprint={slip.fingerprint}
          totalKobo={slip.partKobo + slip.labourKobo}
          warning={{ level: slip.warning, label: WARNINGS[slip.warning].label, text: WARNINGS[slip.warning].text }}
        />
      )}
    </>
  )
}

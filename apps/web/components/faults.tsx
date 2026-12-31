'use client'
import { type Answer, bySeriousness, type FaultView, formatNaira, type ItemType } from '@faultslip/core'
import { useEffect, useRef, useState } from 'react'
import { formatTime, SlipDetails, WarningBox } from './slip-view'
import { VoicePlayer } from './voice-player'

export type Outcome =
  | { status: 'saved' }
  | { status: 'already'; answer: Answer }
  | { status: 'changed' }
  | { status: 'failed'; message: string }

interface Props {
  item: ItemType
  faults: FaultView[]
  photoUrl: (photoId: string) => string
  photoAlt: string
  voiceUrl?: (voiceId: string) => string
  answer: (slipId: string, answer: Answer) => Promise<Outcome>
  /** Loads the newest details. The cards then update by themselves. */
  reload: () => void
  reloading?: boolean
}

export function Faults({ faults, ...props }: Props) {
  const ordered = [...faults].sort((a, b) => bySeriousness(a.slip, b.slip))
  return ordered.map((fault, index) => (
    <FaultCard key={fault.slip.faultId} fault={fault} number={ordered.length > 1 ? `Fault ${index + 1} of ${ordered.length}` : 'The fault'} {...props} />
  ))
}

type CardProps = Omit<Props, 'faults'> & { fault: FaultView; number: string }

function FaultCard({ fault, number, item, photoUrl, photoAlt, voiceUrl, answer, reload, reloading }: CardProps) {
  const { slip, standing } = fault
  const { decision } = slip
  const [refusingId, setRefusingId] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [changedId, setChangedId] = useState('')
  const card = useRef<HTMLElement>(null)
  const confirmBox = useRef<HTMLDivElement>(null)
  const refusing = refusingId === slip.id && !decision
  const outOfDate = changedId === slip.id

  // Bring the second question into view, and move the keyboard and screen reader to it.
  useEffect(() => {
    if (!refusing) return
    confirmBox.current?.focus({ preventScroll: true })
    confirmBox.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [refusing])

  async function choose(choice: Answer) {
    setBusy(true)
    setNotice('')
    const outcome = await answer(slip.id, choice)
    setBusy(false)
    if (outcome.status === 'failed') return setNotice(outcome.message)
    if (outcome.status === 'changed') return setChangedId(slip.id)
    if (outcome.status === 'already') {
      setNotice(`You had already answered this: you ${outcome.answer === 'approved' ? 'approved it' : 'chose not to fix it'}. That answer stands, and this tap changed nothing.`)
    }
    reload()
    card.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function showNew() {
    setChangedId('')
    reload()
    card.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const total = slip.partKobo + slip.labourKobo
  return (
    <section className="card" ref={card} aria-label={number}>
      <h2>{number}</h2>
      <div role="status">{notice && <p className="notice">{notice}</p>}</div>
      {decision && (
        <p className={`answer ${decision.answer}`}>
          <strong>{decision.answer === 'approved' ? `✓ You approved ${formatNaira(decision.agreedTotalKobo)}` : '✕ You chose not to fix this'}</strong>
          <br />{formatTime(decision.decidedAt)}. This answer is locked.
          {slip.notDoneAt && <><br />The workshop marked this work as not done. It is off your bill.</>}
        </p>
      )}
      {standing?.decision && !standing.notDoneAt && (
        <p className="notice">
          You approved an earlier version for {formatNaira(standing.decision.agreedTotalKobo)}.{' '}
          {decision ? 'That approval still stands.' : 'That approval stands unless you approve this one.'}
        </p>
      )}
      <img className="photo" src={photoUrl(slip.photoId)} alt={photoAlt} />
      {slip.voiceId && voiceUrl && (
        <div className="voice"><strong>Hear the workshop explain</strong><VoicePlayer key={slip.voiceId} src={voiceUrl(slip.voiceId)} label="hear the workshop explain" /></div>
      )}
      <WarningBox level={slip.warning} item={item} shown={decision ? { label: decision.warningLabel, text: decision.warningShown } : undefined} />
      <SlipDetails slip={slip} />

      {!decision && outOfDate && (
        <div role="alert" className="notice">
          <p>The workshop changed this. Nothing was saved. Read the new details, then choose.</p>
          <button onClick={showNew}>Show the new details</button>
        </div>
      )}
      {!decision && !outOfDate && !refusing && (
        <>
          <button disabled={busy || reloading} onClick={() => choose('approved')}>{busy || reloading ? 'Please wait…' : `Approve ${formatNaira(total)}`}</button>
          <button className="plain" disabled={busy || reloading} onClick={() => setRefusingId(slip.id)}>Don’t fix it</button>
        </>
      )}
      {!outOfDate && refusing && (
        <div className="confirm" ref={confirmBox} tabIndex={-1} role="group" aria-labelledby={`refuse-${slip.id}`}>
          <h3 id={`refuse-${slip.id}`}>Before you refuse</h3>
          <WarningBox level={slip.warning} item={item} />
          <button className="stop" disabled={busy || reloading} onClick={() => choose('declined')}>{busy || reloading ? 'Saving…' : 'I understand, don’t fix it'}</button>
          <button className="plain" disabled={busy || reloading} onClick={() => setRefusingId('')}>Go back</button>
        </div>
      )}
    </section>
  )
}

export function ApprovedBar({ totalKobo, children }: { totalKobo: number; children: React.ReactNode }) {
  return (
    <aside className="bar" aria-label="Approved so far">
      <span>Approved so far<br /><strong>{formatNaira(totalKobo)}</strong></span>
      {children}
    </aside>
  )
}

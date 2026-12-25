import { type Bill, type Decision, formatNaira, type SlipRecord } from '@faultslip/core'
import type { ReactNode } from 'react'
import { formatTime } from './slip-view'

interface Props {
  bill: Bill
  itemName: string
  /** The workshop can add a "Not done" button to approved work. */
  action?: (slip: SlipRecord) => ReactNode
}

/** The same bill for both sides. Every number comes from makeBill. */
export function BillView({ bill, itemName, action }: Props) {
  return (
    <>
      <section className="card">
        <h2>Work you approved</h2>
        <p className="soft">{itemName}</p>
        {bill.approved.length === 0 && <p>No approved work yet.</p>}
        <ul className="lines">
          {bill.approved.map(({ slip, decision }) => (
            <li key={slip.id}>
              <Line slip={slip} amount={formatNaira(decision.agreedTotalKobo)} />
              <span className="soft">Approved {formatTime(decision.decidedAt)}</span>
              {action?.(slip)}
            </li>
          ))}
        </ul>
        <dl><dt className="total">Total to pay</dt><dd className="total">{formatNaira(bill.totalKobo)}</dd></dl>
      </section>

      {bill.notDone.length > 0 && (
        <section className="card">
          <h2>Approved, but not done</h2>
          <ul className="lines">
            {bill.notDone.map(({ slip }) => <li key={slip.id}><Line slip={slip} amount="Not charged" /></li>)}
          </ul>
        </section>
      )}

      {bill.refused.length > 0 && (
        <section className="card">
          <h2>Warnings you refused</h2>
          <ul className="lines">
            {bill.refused.map(({ slip, decision }) => <li key={slip.id}><Refused slip={slip} decision={decision} /></li>)}
          </ul>
        </section>
      )}

      {bill.unanswered.length > 0 && (
        <section className="card">
          <h2>Not answered</h2>
          <p className="soft">These are not in the bill.</p>
          <ul className="lines">
            {bill.unanswered.map((slip) => <li key={slip.id}><Line slip={slip} amount="Not answered" /></li>)}
          </ul>
        </section>
      )}
    </>
  )
}

function Line({ slip, amount }: { slip: SlipRecord; amount: string }) {
  return <span className="line"><span>{slip.note}</span><strong>{amount}</strong></span>
}

function Refused({ slip, decision }: { slip: SlipRecord; decision: Decision }) {
  return (
    <>
      <span className="line"><span>{slip.note}</span></span>
      <div className={`warning ${slip.warning}`}><strong>{decision.warningLabel}</strong><p>{decision.warningShown}</p></div>
      <span className="soft">Refused {formatTime(decision.decidedAt)}</span>
    </>
  )
}

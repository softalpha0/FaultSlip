import { CONDITIONS, formatNaira, WARNINGS, type SlipContent } from '@faultslip/core'

export function SlipView({ slip, warningText }: { slip: SlipContent; warningText?: string }) {
  const { label, icon, text } = WARNINGS[slip.warning]
  return (
    <>
      <div className={`warning ${slip.warning}`}>
        <strong><span aria-hidden="true">{icon}</span> {label}</strong>
        <p>{warningText ?? text}</p>
      </div>
      <strong>What the mechanic found</strong>
      <p className="note">{slip.note}</p>
      <dl>
        <dt>Part</dt><dd>{CONDITIONS[slip.condition]}</dd>
        <dt>Part cost</dt><dd>{formatNaira(slip.partKobo)}</dd>
        <dt>Labour</dt><dd>{formatNaira(slip.labourKobo)}</dd>
        <dt className="total">Total</dt><dd className="total">{formatNaira(slip.partKobo + slip.labourKobo)}</dd>
      </dl>
    </>
  )
}

export const formatTime = (iso: string) =>
  `${new Date(iso).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Lagos' })} (Lagos time)`

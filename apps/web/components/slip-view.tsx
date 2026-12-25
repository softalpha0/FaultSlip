import { CONDITIONS, formatNaira, type ItemType, type SlipContent, type Warning, warningWords } from '@faultslip/core'

export function WarningBox({ level, item, shown }: { level: Warning; item: ItemType; shown?: { label: string; text: string } }) {
  const words = warningWords(level, item)
  return (
    <div className={`warning ${level}`}>
      <strong><span aria-hidden="true">{words.icon}</span> {shown?.label ?? words.label}</strong>
      <p>{shown?.text ?? words.text}</p>
    </div>
  )
}

export function SlipDetails({ slip }: { slip: SlipContent }) {
  return (
    <>
      <strong>What the workshop found</strong>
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

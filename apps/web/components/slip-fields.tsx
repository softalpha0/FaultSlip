import { CONDITIONS, WARNINGS, type SlipContent } from '@faultslip/core'

export type Errors = Record<string, string>

export function Problem({ id, errors }: { id: string; errors: Errors }) {
  return errors[id] ? <p className="error" id={`${id}-error`}>{errors[id]}</p> : null
}

export function TextField({ id, label, errors, ...input }: { id: string; label: string; errors: Errors } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input id={id} name={id} aria-invalid={!!errors[id]} aria-describedby={errors[id] ? `${id}-error` : undefined} {...input} />
      <Problem id={id} errors={errors} />
    </>
  )
}

const naira = (kobo?: number) => (kobo ? String(kobo / 100) : '')

export function SlipFields({ errors, slip }: { errors: Errors; slip?: SlipContent }) {
  return (
    <>
      <label htmlFor="note">What is the fault?</label>
      <textarea id="note" name="note" rows={3} maxLength={1000} defaultValue={slip?.note} required />
      <Problem id="note" errors={errors} />

      <fieldset>
        <legend>Warning level</legend>
        {Object.entries(WARNINGS).map(([key, { label, icon }]) => (
          <label className="choice" key={key}>
            <input type="radio" name="warning" value={key} defaultChecked={slip?.warning === key} required />
            <span><span aria-hidden="true">{icon}</span> {label}</span>
          </label>
        ))}
        <Problem id="warning" errors={errors} />
      </fieldset>

      <label htmlFor="condition">Part condition</label>
      <select id="condition" name="condition" defaultValue={slip?.condition ?? ''} required>
        <option value="" disabled>Choose one</option>
        {Object.entries(CONDITIONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <Problem id="condition" errors={errors} />

      <TextField id="part" label="Part cost (₦)" inputMode="decimal" placeholder="45,000" defaultValue={naira(slip?.partKobo)} errors={errors} />
      <TextField id="labour" label="Labour cost (₦)" inputMode="decimal" placeholder="15,000" defaultValue={naira(slip?.labourKobo)} errors={errors} />
    </>
  )
}

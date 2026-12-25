import { type Condition, CONDITIONS, type ItemType, type SlipContent, WARNINGS, warningWords } from '@faultslip/core'
import { useState } from 'react'

export type Errors = Record<string, string>

export function Problem({ id, errors }: { id: string; errors: Errors }) {
  return errors[id] ? <p className="error" id={`${id}-error`}>{errors[id]}</p> : null
}

type TextFieldProps = { id: string; label: string; errors: Errors } & React.InputHTMLAttributes<HTMLInputElement>

export function TextField({ id, label, errors, ...input }: TextFieldProps) {
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input id={id} name={id} aria-invalid={!!errors[id]} aria-describedby={errors[id] ? `${id}-error` : undefined} {...input} />
      <Problem id={id} errors={errors} />
    </>
  )
}

const naira = (kobo?: number) => (kobo ? String(kobo / 100) : '')

export function SlipFields({ errors, item, slip }: { errors: Errors; item: ItemType; slip?: SlipContent }) {
  const [condition, setCondition] = useState<Condition | ''>(slip?.condition ?? '')
  const [part, setPart] = useState(naira(slip?.partKobo))

  function chooseCondition(next: Condition) {
    setCondition(next)
    if (next === 'none') setPart('')
  }
  return (
    <>
      <label htmlFor="note">What is the fault?</label>
      <textarea id="note" name="note" rows={3} maxLength={1000} defaultValue={slip?.note} />
      <Problem id="note" errors={errors} />

      <fieldset>
        <legend>Warning level</legend>
        {WARNINGS.map((level) => {
          const { icon, label, text } = warningWords(level, item)
          return (
            <label className="choice" key={level}>
              <input type="radio" name="warning" value={level} defaultChecked={slip?.warning === level} />
              <span><strong><span aria-hidden="true">{icon}</span> {label}</strong><br /><span className="soft">{text}</span></span>
            </label>
          )
        })}
        <Problem id="warning" errors={errors} />
      </fieldset>

      <label htmlFor="condition">Part condition</label>
      <select id="condition" name="condition" value={condition} onChange={(event) => chooseCondition(event.target.value as Condition)}>
        <option value="" disabled>Choose one</option>
        {Object.entries(CONDITIONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <Problem id="condition" errors={errors} />

      {condition !== 'none' && (
        <TextField
          id="part" label="Part cost (₦)" inputMode="decimal" placeholder="45,000" value={part}
          onChange={(event) => setPart(event.target.value)} errors={errors}
        />
      )}
      <TextField id="labour" label="Labour cost (₦)" inputMode="decimal" placeholder="15,000" defaultValue={naira(slip?.labourKobo)} errors={errors} />
    </>
  )
}

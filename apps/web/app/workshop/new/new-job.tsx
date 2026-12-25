'use client'
import { ITEMS, type ItemType } from '@faultslip/core'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Problem, TextField } from '@/components/fields'
import { post } from '@/lib/post'
import { useForm } from '@/lib/use-form'

export function NewJob() {
  const router = useRouter()
  const [type, setType] = useState<ItemType | ''>('')
  const { busy, blocked, errors, error, onSubmit } = useForm(
    (form) => post('/api/workshop/jobs', Object.fromEntries(form)),
    (data) => router.push(`/workshop/jobs/${data.id}`),
  )
  return (
    <form method="post" onSubmit={onSubmit} noValidate>
      <a href="/workshop">← Jobs</a>
      <h1>New job</h1>
      <label htmlFor="itemType">Type of item</label>
      <select id="itemType" name="itemType" value={type} onChange={(event) => setType(event.target.value as ItemType)}>
        <option value="" disabled>Choose one</option>
        {Object.entries(ITEMS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <Problem id="itemType" errors={errors} />
      <TextField id="itemName" label="What is it?" autoComplete="off" maxLength={100} placeholder={type ? ITEMS[type].example : ''} errors={errors} />
      <TextField id="customerName" label="Customer’s name" autoComplete="off" errors={errors} />
      <TextField id="customerPhone" label="Customer’s WhatsApp number" type="tel" autoComplete="off" errors={errors} />
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={blocked}>{busy ? 'Saving…' : 'Save and add a fault'}</button>
    </form>
  )
}

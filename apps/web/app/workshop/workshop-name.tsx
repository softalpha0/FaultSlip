'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { TextField } from '@/components/fields'
import { post } from '@/lib/post'
import { useForm } from '@/lib/use-form'

/** Shows the workshop's name and lets staff change it. With no name yet, it asks for one. */
export function WorkshopName({ name }: { name: string | null }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const { busy, blocked, errors, error, onSubmit } = useForm(
    (form) => post('/api/workshop/name', Object.fromEntries(form)),
    () => { setOpen(false); router.refresh() },
  )
  if (name && !open) {
    return (
      <p className="workshop-name">
        <strong>{name}</strong> <button className="plain small" onClick={() => setOpen(true)}>Change name</button>
      </p>
    )
  }
  return (
    <form method="post" onSubmit={onSubmit} noValidate>
      <TextField id="workshopName" label="Your workshop’s name" autoComplete="organization" maxLength={60} defaultValue={name ?? ''} errors={errors} />
      <p className="soft">Customers see it in your WhatsApp message, on their page and on the bill.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={blocked}>{busy ? 'Saving…' : 'Save the name'}</button>
      {name && <button type="button" className="plain" onClick={() => setOpen(false)}>Cancel</button>}
    </form>
  )
}

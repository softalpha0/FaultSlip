'use client'
import type { SlipContent } from '@faultslip/core'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { type Errors, SlipFields } from '@/components/slip-fields'
import { post } from '@/lib/post'

export function ChangeSlip({ slip, slipId }: { slip: SlipContent; slipId: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    const { ok, data } = await post(`/api/workshop/slips/${slipId}`, Object.fromEntries(new FormData(event.currentTarget)))
    setBusy(false)
    if (ok) return router.refresh()
    setErrors(data.errors ?? {})
    setError(data.error ?? 'Please try again.')
  }

  if (!open) return <button className="plain" onClick={() => setOpen(true)}>Change the price or details</button>
  return (
    <form className="card" onSubmit={submit} noValidate>
      <h2>Change this slip</h2>
      <p>This makes a new version. The customer’s link stays the same and shows the new details.</p>
      <SlipFields errors={errors} slip={slip} />
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Saving…' : 'Save the new version'}</button>
    </form>
  )
}

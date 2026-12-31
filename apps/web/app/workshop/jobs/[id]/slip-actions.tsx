'use client'
import type { ItemType, SlipRecord } from '@faultslip/core'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { SlipFields } from '@/components/fields'
import { useVoice, VoiceField } from '@/components/voice-recorder'
import { post } from '@/lib/post'
import { useForm } from '@/lib/use-form'

/** Change a slip, or delete one that was never sent. */
export function SlipActions({ slip, item }: { slip: SlipRecord; item: ItemType }) {
  const [open, setOpen] = useState(false)
  const draft = slip.state === 'draft'
  if (!open) {
    return (
      <>
        <button className="plain small" onClick={() => setOpen(true)}>{draft ? 'Edit' : 'Change the price or details'}</button>
        {draft && <ActionButton slipId={slip.id} action="discard" label="Delete this draft" ask="Delete this draft? The customer has not seen it." />}
      </>
    )
  }
  return <EditSlip slip={slip} item={item} draft={draft} close={() => setOpen(false)} />
}

function EditSlip({ slip, item, draft, close }: { slip: SlipRecord; item: ItemType; draft: boolean; close: () => void }) {
  const router = useRouter()
  const voice = useVoice(draft && slip.voiceId ? `/workshop/voice/${slip.voiceId}` : undefined)
  const { busy, blocked, errors, error, onSubmit } = useForm(
    (form) => {
      voice.addTo(form)
      return post(`/api/workshop/slips/${slip.id}`, form)
    },
    () => { close(); router.refresh() },
  )
  return (
    <form method="post" onSubmit={onSubmit} noValidate>
      <h3>{draft ? 'Edit this draft' : 'Make a new version'}</h3>
      {!draft && <p>The customer must answer the new version. What they already answered stays saved.</p>}
      <VoiceField voice={voice} errors={errors} />
      {slip.voiceId && (
        <p className="notice">
          {draft ? 'If you change the price, check that the voice message still matches.' : 'The earlier voice message is not copied, because it may say the old price. Record a new one if you want.'}
        </p>
      )}
      <SlipFields errors={errors} item={item} slip={slip} />
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={blocked || voice.busy}>{busy ? 'Saving…' : 'Save'}</button>
      <button type="button" className="plain" onClick={close}>Cancel</button>
    </form>
  )
}

export function ActionButton({ slipId, action, label, ask }: { slipId: string; action: 'discard' | 'not-done'; label: string; ask: string }) {
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run() {
    setBusy(true)
    const { ok, data } = await post(`/api/workshop/slips/${slipId}`, { action })
    setBusy(false)
    if (ok) router.refresh()
    else setError(data.error ?? 'Please try again.')
  }
  if (!asking) return <button className="plain small" onClick={() => setAsking(true)}>{label}</button>
  return (
    <div className="notice" role="group" aria-label={label}>
      <p>{ask}</p>
      <button className="small" disabled={busy} onClick={run}>{busy ? 'Please wait…' : 'Yes'}</button>
      <button className="plain small" disabled={busy} onClick={() => setAsking(false)}>No</button>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

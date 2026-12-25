'use client'
import { whatsAppLink, whatsAppNumber } from '@faultslip/core'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { post } from '@/lib/post'

interface Props { jobId: string; phone: string; message: string; what: 'faults' | 'bill'; unsent?: number }

export function SendButtons({ jobId, phone, message, what, unsent = 0 }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState('')
  const [note, setNote] = useState('')

  async function getLink() {
    // A link made earlier is fine again, unless there is something new to send.
    if (link && !unsent) return link
    setBusy(true)
    setNote('')
    const { ok, data } = await post(`/api/workshop/jobs/${jobId}/send`, { what })
    setBusy(false)
    if (!ok) {
      setNote(data.error ?? 'Please try again.')
      return null
    }
    const made = `${location.origin}/s/${data.token}${what === 'bill' ? '/bill' : ''}`
    setLink(made)
    router.refresh()
    return made
  }
  async function whatsApp() {
    const made = await getLink()
    if (made) location.href = whatsAppLink(phone, `${message} ${made}`)
  }
  async function copy() {
    const made = await getLink()
    if (!made) return
    try {
      await navigator.clipboard.writeText(made)
      setNote('Copied. Send it only to the customer.')
    } catch {
      setNote('Press and hold the link below to copy it.')
    }
  }
  return (
    <>
      <button disabled={busy} onClick={whatsApp}>{busy ? 'Please wait…' : 'Send on WhatsApp'}</button>
      <button className="plain" disabled={busy} onClick={copy}>Copy the link instead</button>
      <p role="status">{note}</p>
      {link && <input readOnly aria-label="Private link" value={link} onFocus={(event) => event.target.select()} />}
      <p className="soft">
        Anyone who has the link can answer. It works for 90 days.
        {!whatsAppNumber(phone) && ' We could not read this phone number, so WhatsApp will ask who to send it to.'}
      </p>
    </>
  )
}

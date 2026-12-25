'use client'
import { useEffect, useState } from 'react'
import { type Errors, Problem, SlipFields, TextField } from '@/components/slip-fields'
import { post } from '@/lib/post'
import { shrinkPhoto } from '@/lib/shrink-photo'

type Photo = { blob: Blob; url: string }

export function NewSlip() {
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [error, setError] = useState('')
  const [made, setMade] = useState<{ link: string; jobId: string } | null>(null)

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  async function choosePhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setPhotoBusy(true)
    setErrors({})
    try {
      const blob = await shrinkPhoto(file)
      setPhoto({ blob, url: URL.createObjectURL(blob) })
    } catch {
      setPhoto(null)
      setErrors({ photo: 'This photo could not be used. Take it again.' })
    }
    setPhotoBusy(false)
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    form.delete('camera')
    if (!photo) return setErrors({ photo: 'Take or choose a photo.' })
    form.set('photo', photo.blob, 'fault.jpg')
    setBusy(true)
    setError('')
    const { ok, data } = await post('/api/workshop/slips', form)
    setBusy(false)
    if (ok) {
      setMade({ link: `${location.origin}/s/${data.token}`, jobId: String(data.jobId) })
      scrollTo(0, 0)
    } else {
      setErrors(data.errors ?? {})
      setError(data.error ?? 'Please try again.')
    }
  }

  if (made) return <Made {...made} />

  return (
    <form onSubmit={submit} noValidate>
      <h1>New fault slip</h1>
      <label htmlFor="camera">Photo of the fault</label>
      <input id="camera" name="camera" type="file" accept="image/*" capture="environment" onChange={choosePhoto} />
      {photoBusy && <p role="status">Making the photo smaller…</p>}
      {photo && (
        <>
          <img className="photo" src={photo.url} alt="The photo you took" />
          <p className="soft">Ready to send: {Math.round(photo.blob.size / 1024)} KB</p>
        </>
      )}
      <Problem id="photo" errors={errors} />

      <SlipFields errors={errors} />

      <TextField id="customerName" label="Customer’s name" autoComplete="off" errors={errors} />
      <TextField id="customerPhone" label="Customer’s phone" type="tel" autoComplete="off" errors={errors} />
      <TextField id="carModel" label="Car model" autoComplete="off" errors={errors} />
      <TextField id="carYear" label="Car year" inputMode="numeric" autoComplete="off" errors={errors} />

      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy || photoBusy}>{busy ? 'Saving…' : 'Save and get the link'}</button>
    </form>
  )
}

function Made({ link, jobId }: { link: string; jobId: string }) {
  const [copied, setCopied] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied('Copied. Send it to the customer.')
    } catch {
      setCopied('Press and hold the link to copy it.')
    }
  }
  return (
    <>
      <h1>The link is ready</h1>
      <p>Send this only to the customer. Anyone who has it can answer. It works for 30 days.</p>
      <label htmlFor="link">Private link</label>
      <input id="link" readOnly value={link} onFocus={(event) => event.target.select()} />
      <button onClick={copy}>Copy the link</button>
      <p role="status">{copied}</p>
      <p className="soft">Copy it now. For the customer’s privacy, we can’t show it again.</p>
      <a href={`/workshop/jobs/${jobId}`}>See the answer or change this slip</a>
    </>
  )
}

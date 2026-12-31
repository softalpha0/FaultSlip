'use client'
import type { ItemType } from '@faultslip/core'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Problem, SlipFields } from '@/components/fields'
import { useVoice, VoiceField } from '@/components/voice-recorder'
import { post } from '@/lib/post'
import { shrinkPhoto } from '@/lib/shrink-photo'
import { useForm } from '@/lib/use-form'

type Photo = { blob: Blob; url: string }

export function AddSlip({ jobId, item, open: startOpen }: { jobId: string; item: ItemType; open: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(startOpen)
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [photoState, setPhotoState] = useState<'' | 'busy' | 'bad'>('')
  const voice = useVoice()
  const { busy, blocked, errors, error, onSubmit } = useForm(async (form) => {
    form.delete('camera')
    if (photo) form.set('photo', photo.blob, 'fault.jpg')
    voice.addTo(form)
    return post(`/api/workshop/jobs/${jobId}/slips`, form)
  }, () => router.refresh())

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  async function choosePhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setPhotoState('busy')
    try {
      const blob = await shrinkPhoto(file)
      setPhoto({ blob, url: URL.createObjectURL(blob) })
      setPhotoState('')
    } catch {
      setPhoto(null)
      setPhotoState('bad')
    }
  }

  if (!open) return <button className="plain" onClick={() => setOpen(true)}>Add another fault</button>
  return (
    <form className="card" method="post" onSubmit={onSubmit} noValidate>
      <h2>Add a fault</h2>
      <label htmlFor="camera">Photo of the fault</label>
      <input id="camera" name="camera" type="file" accept="image/*" capture="environment" onChange={choosePhoto} />
      {photoState === 'busy' && <p role="status">Making the photo smaller…</p>}
      {photoState === 'bad' && <p className="error" role="alert">This photo could not be used. Take it again.</p>}
      {photo && (
        <>
          <img className="photo" src={photo.url} alt="The photo you took" />
          <p className="soft">Ready to send: {Math.round(photo.blob.size / 1024)} KB</p>
        </>
      )}
      {!photo && <Problem id="photo" errors={errors} />}
      <VoiceField voice={voice} errors={errors} />
      <SlipFields errors={errors} item={item} />
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={blocked || photoState === 'busy' || voice.busy}>{busy ? 'Saving…' : 'Save this fault'}</button>
      <p className="soft">The customer sees nothing until you send it.</p>
    </form>
  )
}

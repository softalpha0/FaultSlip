'use client'
import { useState } from 'react'
import type { PostResult } from './post'

/** One place for what every form does: send, show errors, and stop double taps. */
export function useForm(send: (form: FormData) => Promise<PostResult>, onDone: (data: PostResult['data']) => void) {
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const { ok, data } = await send(new FormData(event.currentTarget))
    setBusy(false)
    setErrors(data.errors ?? {})
    if (ok) onDone(data)
    else setError(data.error ?? 'Please try again.')
  }
  return { busy, errors, error, onSubmit }
}

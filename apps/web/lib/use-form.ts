'use client'
import { useState, useSyncExternalStore, useTransition } from 'react'
import type { PostResult } from './post'

const never = () => () => {}

/**
 * One place for what every form does: send, show errors, and stop early and double taps.
 * After a save it stays busy until the next page, or the refreshed one, is on the screen: a tap before that would save twice.
 * Every form also needs method="post", so that a browser sending it by itself never puts what was typed in the address.
 */
export function useForm(send: (form: FormData) => Promise<PostResult>, onDone: (data: PostResult['data']) => void) {
  // False in the page the server sends, true once this code runs in the browser.
  const ready = useSyncExternalStore(never, () => true, () => false)
  const [sending, setSending] = useState(false)
  const [finishing, startFinishing] = useTransition()
  const busy = sending || finishing
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSending(true)
    setError('')
    const { ok, data } = await send(new FormData(event.currentTarget))
    setSending(false)
    setErrors(data.errors ?? {})
    if (ok) startFinishing(() => onDone(data))
    else setError(data.error ?? 'Please try again.')
  }
  return { busy, blocked: busy || !ready, errors, error, onSubmit }
}

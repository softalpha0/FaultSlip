'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { post } from '@/lib/post'

export function CodeForm() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const code = String(new FormData(event.currentTarget).get('code'))
    setBusy(true)
    setError('')
    const result = await post('/api/workshop/session', { code })
    setBusy(false)
    if (result.ok) router.refresh()
    else setError(result.data.error ?? 'Please try again.')
  }

  return (
    <form onSubmit={submit}>
      <h1>Workshop</h1>
      <label htmlFor="code">Workshop code</label>
      <input id="code" name="code" type="password" autoComplete="current-password" required />
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Checking…' : 'Continue'}</button>
    </form>
  )
}

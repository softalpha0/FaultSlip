'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { post } from '@/lib/post'

export function TryIt() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function start() {
    setBusy(true)
    const { ok, data } = await post('/api/sample', {}, 12_000)
    // No database, no problem: the saved copy needs none.
    router.push(ok ? `/s/${data.token}` : '/sample')
  }
  return <button onClick={start} disabled={busy}>{busy ? 'Opening your sample…' : 'Try it'}</button>
}

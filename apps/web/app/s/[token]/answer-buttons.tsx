'use client'
import { type Answer, formatNaira } from '@faultslip/core'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { post } from '@/lib/post'

interface Props {
  token: string
  slipId: string
  fingerprint: string
  totalKobo: number
  warning: { level: string; label: string; text: string }
}

export function AnswerButtons({ token, slipId, fingerprint, totalKobo, warning }: Props) {
  const router = useRouter()
  const [refusing, setRefusing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [changed, setChanged] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => { if (refusing) heading.current?.focus() }, [refusing])

  async function send(answer: Answer) {
    setBusy(true)
    setError('')
    const result = await post(`/api/answer/${token}`, { slipId, fingerprint, answer, understood: answer === 'declined' })
    if (result.ok) return router.refresh()
    setBusy(false)
    setChanged(result.status === 409)
    setError(result.data.error ?? 'Please try again.')
  }

  if (changed) {
    return (
      <div className="card" role="alert">
        <p>{error}</p>
        <button onClick={() => { router.refresh(); scrollTo(0, 0) }}>Show the new details</button>
      </div>
    )
  }

  return (
    <>
      {refusing ? (
        <div className="card">
          <h2 ref={heading} tabIndex={-1}>Before you refuse</h2>
          <div className={`warning ${warning.level}`}>
            <strong>{warning.label}</strong>
            <p>{warning.text}</p>
          </div>
          <button className="stop" disabled={busy} onClick={() => send('declined')}>
            {busy ? 'Saving…' : 'I understand, don’t fix it'}
          </button>
          <button className="plain" disabled={busy} onClick={() => setRefusing(false)}>Go back</button>
        </div>
      ) : (
        <>
          <button disabled={busy} onClick={() => send('approved')}>{busy ? 'Saving…' : `Approve ${formatNaira(totalKobo)}`}</button>
          <button className="plain" disabled={busy} onClick={() => setRefusing(true)}>Don’t fix it</button>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}

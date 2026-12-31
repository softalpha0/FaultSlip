'use client'
import type { Answer, FaultView, ItemType } from '@faultslip/core'
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { Faults, type Outcome } from '@/components/faults'
import { post } from '@/lib/post'

interface Props {
  token: string
  item: ItemType
  faults: FaultView[]
  photoAlt: string
  /** What each card showed, so the server can refuse an answer to anything else. */
  fingerprints: Record<string, string>
}

export function LiveFaults({ token, fingerprints, ...props }: Props) {
  const router = useRouter()
  const [reloading, startReload] = useTransition()

  async function answer(slipId: string, choice: Answer): Promise<Outcome> {
    const { ok, status, data } = await post(`/api/answer/${token}`, {
      slipId, fingerprint: fingerprints[slipId], answer: choice, understood: choice === 'declined',
    })
    if (ok && data.status === 'already') return { status: 'already', answer: data.answer as Answer }
    if (ok) return { status: 'saved' }
    if (status === 409) return { status: 'changed' }
    return { status: 'failed', message: data.error ?? 'Your answer was not saved. Please try again.' }
  }

  return (
    <Faults
      {...props}
      answer={answer}
      reload={() => startReload(() => router.refresh())}
      reloading={reloading}
      photoUrl={(id) => `/s/${token}/photo/${id}`}
      voiceUrl={(id) => `/s/${token}/voice/${id}`}
    />
  )
}

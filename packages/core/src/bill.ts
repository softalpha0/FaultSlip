import type { SlipContent } from './slip'

export type SlipState = 'draft' | 'sent' | 'approved' | 'declined' | 'replaced'

export interface Decision {
  answer: 'approved' | 'declined'
  agreedTotalKobo: number
  warningLabel: string
  warningShown: string
  decidedAt: string
}

export interface SlipRecord extends SlipContent {
  id: string
  faultId: string
  version: number
  photoId: string
  /** The optional voice message. */
  voiceId?: string | null
  state: SlipState
  notDoneAt: string | null
  decision: Decision | null
}

export interface Bill {
  approved: { slip: SlipRecord; decision: Decision }[]
  notDone: { slip: SlipRecord; decision: Decision }[]
  refused: { slip: SlipRecord; decision: Decision }[]
  unanswered: SlipRecord[]
  totalKobo: number
}

/**
 * Works out the final bill from saved records.
 * - Only the approved version of a fault counts, at the price the customer agreed.
 * - A refusal stays listed until the customer approves a later version of that fault.
 * - A slip nobody answered is "not answered", never "refused".
 */
export function makeBill(slips: SlipRecord[]): Bill {
  const answered = slips.flatMap((slip) => (slip.decision ? [{ slip, decision: slip.decision }] : []))
  const standing = answered.filter(({ slip }) => slip.state === 'approved')
  const approved = standing.filter(({ slip }) => !slip.notDoneAt)
  const refused = answered.filter(
    ({ slip, decision }) =>
      decision.answer === 'declined' &&
      !answered.some((later) =>
        later.slip.faultId === slip.faultId && later.slip.version > slip.version && later.decision.answer === 'approved'),
  )
  return {
    approved,
    notDone: standing.filter(({ slip }) => slip.notDoneAt),
    refused,
    unanswered: slips.filter((slip) => slip.state === 'sent'),
    totalKobo: approved.reduce((sum, { decision }) => sum + decision.agreedTotalKobo, 0),
  }
}

export interface FaultView {
  /** The newest version the customer can see. */
  slip: SlipRecord
  /** An earlier approval that still stands, if the newest version isn't approved. */
  standing: SlipRecord | null
}

/** One entry for each fault, as the customer sees it. Drafts and old versions stay out. */
export function customerFaults(slips: SlipRecord[]): FaultView[] {
  const faults = new Map<string, SlipRecord[]>()
  for (const slip of slips) {
    if (slip.state !== 'draft') faults.set(slip.faultId, [...(faults.get(slip.faultId) ?? []), slip])
  }
  return [...faults.values()].map((versions) => {
    const slip = versions.reduce((a, b) => (b.version > a.version ? b : a))
    return { slip, standing: versions.find((v) => v.state === 'approved' && v.id !== slip.id) ?? null }
  })
}

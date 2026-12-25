'use client'
import { type Answer, customerFaults, ITEMS, makeBill, type SlipRecord, warningWords } from '@faultslip/core'
import { useState } from 'react'
import { BillView } from '@/components/bill-view'
import { ApprovedBar, Faults } from '@/components/faults'
import { SAMPLE_JOB, SAMPLE_PHOTOS, SAMPLE_SLIPS, SAMPLE_WORKSHOP } from '@/lib/sample'

const start: SlipRecord[] = SAMPLE_SLIPS.map((slip, index) => ({
  ...slip, id: `sample-${index}`, faultId: `sample-${index}`, version: 1, photoId: String(index),
  state: 'sent', notDoneAt: null, decision: null,
}))

export function SavedSample() {
  const [slips, setSlips] = useState(start)
  const [showBill, setShowBill] = useState(false)
  const bill = makeBill(slips)
  const { itemType, itemName } = SAMPLE_JOB

  async function answer(id: string, choice: Answer) {
    setSlips((all) => all.map((slip) => {
      if (slip.id !== id) return slip
      const { label, text } = warningWords(slip.warning, itemType)
      return {
        ...slip, state: choice,
        decision: {
          answer: choice, agreedTotalKobo: slip.partKobo + slip.labourKobo, warningLabel: label, warningShown: text,
          decidedAt: new Date().toISOString(),
        },
      }
    }))
    return { status: 'saved' } as const
  }
  function open(next: boolean) {
    setShowBill(next)
    scrollTo(0, 0)
  }

  return (
    <>
      <p className="sample"><strong>Sample only.</strong> This is a saved copy. Your answers stay on this page and are not saved.</p>
      {showBill ? (
        <>
          <h1>Final bill for your {ITEMS[itemType].noun}</h1>
          <p>From <strong>{SAMPLE_WORKSHOP}</strong></p>
          <BillView bill={bill} itemName={itemName} />
          <button className="plain" onClick={() => open(false)}>Back to the faults</button>
        </>
      ) : (
        <>
          <h1>What the workshop found on your {ITEMS[itemType].noun}</h1>
          <p className="soft">{itemName}</p>
          <p>From <strong>{SAMPLE_WORKSHOP}</strong></p>
          <Faults
            item={itemType} faults={customerFaults(slips)} answer={answer} reload={() => {}}
            photoAlt="Sample drawing of the fault" photoUrl={(id) => `data:image/jpeg;base64,${SAMPLE_PHOTOS[Number(id)]}`}
          />
          <ApprovedBar totalKobo={bill.totalKobo}><button className="small" onClick={() => open(true)}>See the bill</button></ApprovedBar>
        </>
      )}
    </>
  )
}

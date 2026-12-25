'use client'
import { type Answer, customerFaults, formatNaira, type ItemType, makeBill, type SlipContent, type SlipRecord, warningWords } from '@faultslip/core'
import type { ReactNode } from 'react'
import { BillView } from '@/components/bill-view'
import { Faults } from '@/components/faults'
import { SlipFields } from '@/components/fields'
import { SAMPLE_JOB, SAMPLE_SLIPS } from '@/lib/sample'
import css from './home.module.css'

// Pictures of the app: the same components customers and repairers use, filled with made-up jobs and switched off.

const [chain, camshaft] = SAMPLE_SLIPS as [SlipContent, SlipContent]
const laptop: SlipContent = {
  note: 'The left hinge is broken. If it stays like this, the screen can crack.',
  warning: 'fix_soon', condition: 'new', partKobo: 1_200_000, labourKobo: 600_000,
}
const generator: SlipContent = {
  note: 'The fuel pipe is cracked and petrol drips near the exhaust.',
  warning: 'not_safe', condition: 'new', partKobo: 400_000, labourKobo: 300_000,
}
const PHOTOS = { chain: '/sample/photo/0.jpg', camshaft: '/sample/photo/1.jpg', laptop: '/samples/laptop.svg', generator: '/samples/generator.svg' }

function record(photo: keyof typeof PHOTOS, slip: SlipContent, item: ItemType, answer?: Answer, more: Partial<SlipRecord> = {}): SlipRecord {
  const { label, text } = warningWords(slip.warning, item)
  return {
    ...slip, id: photo, faultId: photo, version: 1, photoId: photo, state: answer ?? 'sent', notDoneAt: null,
    decision: answer ? {
      answer, agreedTotalKobo: slip.partKobo + slip.labourKobo, warningLabel: label, warningShown: text, decidedAt: '2026-12-10T09:24:00Z',
    } : null,
    ...more,
  }
}

const slips = (item: ItemType, ...records: SlipRecord[]) => (
  <Faults
    item={item} faults={customerFaults(records)} photoAlt="" photoUrl={(id) => PHOTOS[id as keyof typeof PHOTOS]}
    answer={async () => ({ status: 'saved' })} reload={() => {}}
  />
)
const price = (slip: SlipContent) => formatNaira(slip.partKobo + slip.labourKobo)

const SCREENS = {
  slip: {
    says: `A slip for a car: a drawing of a loose timing chain, the warning “Not safe to drive”, the price ${price(chain)}, and the choices “Approve” and “Don’t fix it”.`,
    show: slips('car', record('chain', chain, 'car')),
  },
  form: {
    says: 'The repairer’s form for a laptop: a photo, what the fault is, and the warning level “Fix soon”.',
    show: (
      <div className="card">
        <h2>Add a fault</h2>
        <img className="photo" src={PHOTOS.laptop} alt="" />
        <SlipFields errors={{}} item="laptop" slip={laptop} />
      </div>
    ),
  },
  choose: {
    says: `The customer’s page for the same laptop: the price ${price(laptop)}, and the choices “Approve” and “Don’t fix it”.`,
    show: slips('laptop', record('laptop', laptop, 'laptop')),
  },
  approved: {
    says: `The same page after the answer: “You approved ${price(laptop)}”, with the time and “This answer is locked”.`,
    show: slips('laptop', record('laptop', laptop, 'laptop', 'approved')),
  },
  warning: {
    says: 'A slip for a generator: a drawing of a leaking fuel pipe and the warning “Not safe to use”.',
    show: slips('generator', record('generator', generator, 'generator')),
  },
  choices: {
    says: `The end of a slip: the part, the labour, the total ${price(camshaft)}, and the choices “Approve” and “Don’t fix it”.`,
    show: slips('car', record('camshaft', camshaft, 'car')),
  },
  newPrice: {
    says: `A second version of a slip. It says: “You approved an earlier version for ${price(laptop)}. That approval stands unless you approve this one.”`,
    show: slips('laptop',
      record('laptop', laptop, 'laptop', 'approved'),
      record('laptop', { ...laptop, note: 'The right hinge is broken too. Both need changing.', partKobo: 2_000_000 }, 'laptop', undefined, { id: 'laptop-2', version: 2 })),
  },
  bill: {
    says: `A final bill: approved work of ${price(chain)}, the total to pay, and one refused warning that is not charged.`,
    show: <BillView itemName={SAMPLE_JOB.itemName} bill={makeBill([record('chain', chain, 'car', 'approved'), record('camshaft', camshaft, 'car', 'declined')])} />,
  },
  refused: {
    says: 'A refused slip: “You chose not to fix this”, with the time, “This answer is locked”, and the warning the customer saw.',
    show: slips('car', record('chain', chain, 'car', 'declined')),
  },
} satisfies Record<string, { says: string; show: ReactNode }>

/** `end` shows the bottom of the screen instead of the top. */
export function Screen({ name, frame, end = false }: { name: keyof typeof SCREENS; frame: 'phone' | 'pane'; end?: boolean }) {
  const { says, show } = SCREENS[name]
  return (
    <div className={`${css.frame} ${css[frame]}`} role="img" aria-label={`Sample screen. ${says}`}>
      <p className={css.sampleLabel} aria-hidden="true">Sample</p>
      <div className={end ? `${css.window} ${css.fromBottom}` : css.window} inert>
        <div className={css.screen}>{show}</div>
      </div>
    </div>
  )
}

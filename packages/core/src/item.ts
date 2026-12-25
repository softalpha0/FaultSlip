/** What is being repaired. `noun` fits into "your ___". */
export const ITEMS = {
  car: { label: 'Car', noun: 'car', example: 'Saloon car, 2012' },
  phone: { label: 'Phone', noun: 'phone', example: 'Phone, 6 inch, black' },
  laptop: { label: 'Laptop', noun: 'laptop', example: 'Laptop, 14 inch' },
  generator: { label: 'Generator', noun: 'generator', example: 'Generator, 3.5 kVA' },
  ac: { label: 'AC', noun: 'AC', example: 'Split AC, 1.5 HP' },
  appliance: { label: 'Appliance', noun: 'appliance', example: 'Fridge, two doors' },
  other: { label: 'Other', noun: 'item', example: 'Water pump, 1 HP' },
} as const
export type ItemType = keyof typeof ITEMS

export const WARNINGS = ['can_wait', 'fix_soon', 'not_safe'] as const
export type Warning = (typeof WARNINGS)[number]

/** One level in the database. The words follow the type of item. */
export function warningWords(warning: Warning, item: ItemType) {
  const car = item === 'car'
  switch (warning) {
    case 'can_wait':
      return { icon: '🕒', label: 'Can wait', text: `You can ${car ? 'drive' : 'keep using it'}. Plan to fix this later.` }
    case 'fix_soon':
      return { icon: '⚠️', label: 'Fix soon', text: 'Fix this soon. It can get worse.' }
    case 'not_safe':
      return car
        ? { icon: '⛔', label: 'Not safe to drive', text: 'The workshop says this car is not safe to drive until this is fixed.' }
        : { icon: '⛔', label: 'Not safe to use', text: 'The workshop says this is not safe to use until it is fixed.' }
  }
}

/** Most serious first. */
export const bySeriousness = (a: { warning: Warning }, b: { warning: Warning }) =>
  WARNINGS.indexOf(b.warning) - WARNINGS.indexOf(a.warning)

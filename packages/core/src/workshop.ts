import { ITEMS, type ItemType } from './item'

/** Tidies a workshop's name. Null means it can't be used. */
export function readWorkshopName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.replace(/[\s\p{C}]+/gu, ' ').trim()
  return name.length >= 2 && name.length <= 60 ? name : null
}

interface MessageDetails { customerName: string; workshopName: string; itemType: ItemType }

const hello = ({ customerName, workshopName }: MessageDetails) => `Hello ${customerName}. This is ${workshopName}.`

/** The private link goes after the colon. */
export const faultsMessage = (job: MessageDetails) =>
  `${hello(job)} We checked your ${ITEMS[job.itemType].noun}. ${LINK_DESCRIPTION.slice(0, -1)}:`
export const billMessage = (job: MessageDetails) =>
  `${hello(job)} Here is the final bill for your ${ITEMS[job.itemType].noun}:`

/** All a link preview may say: nothing about the customer, the fault or the price. */
export const LINK_DESCRIPTION = 'See the photo, the warning and the price, then choose what to do.'

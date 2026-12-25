import { LINK_DESCRIPTION } from '@faultslip/core'
import type { Metadata } from 'next'

/** What WhatsApp and others may show for a private link. No picture, and nothing about the customer, fault or price. */
export const linkMetadata = (title: string): Metadata => ({
  title: `${title} | FaultSlip`,
  description: LINK_DESCRIPTION,
  openGraph: { title, description: LINK_DESCRIPTION, siteName: 'FaultSlip', type: 'website' },
  robots: { index: false, follow: false },
})

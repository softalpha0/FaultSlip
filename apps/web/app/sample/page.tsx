import type { Metadata } from 'next'
import { SavedSample } from './saved-sample'

export const metadata: Metadata = { title: 'Sample only | FaultSlip', robots: { index: false } }

// Built ahead of time. It never calls the database or the server.
export const dynamic = 'force-static'

export default function SamplePage() {
  return <SavedSample />
}

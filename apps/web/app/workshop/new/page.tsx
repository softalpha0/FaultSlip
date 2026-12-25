import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { currentStaff } from '@/lib/session'
import { NewJob } from './new-job'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'New job | FaultSlip' }

export default async function NewJobPage() {
  if (!(await currentStaff())) redirect('/workshop')
  return <NewJob />
}

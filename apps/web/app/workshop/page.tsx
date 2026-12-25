import type { Metadata } from 'next'
import { currentStaff } from '@/lib/session'
import { getWorkshopName, listJobs } from '@/lib/store'
import { SignIn, SignOut } from './sign-in'
import { WorkshopName } from './workshop-name'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Workshop | FaultSlip' }

export default async function Workshop() {
  const staff = await currentStaff()
  if (!staff) return <SignIn />
  const [jobs, name] = await Promise.all([listJobs(staff.workshopId), getWorkshopName(staff.workshopId)])
  const waiting = jobs.reduce((sum, job) => sum + job.waiting, 0)
  return (
    <>
      <div className="top"><h1>Jobs</h1><SignOut /></div>
      {name ? <WorkshopName name={name} /> : <div className="card"><WorkshopName name={null} /></div>}
      <a className="button" href="/workshop/new">New job</a>
      <p role="status">{waiting ? `${waiting} ${waiting === 1 ? 'fault is' : 'faults are'} waiting for an answer.` : 'No faults are waiting for an answer.'}</p>
      {jobs.length === 0 && <p className="card">No jobs yet. Tap “New job” to add the first one.</p>}
      {jobs.map((job) => (
        <a className="card job" key={job.id} href={`/workshop/jobs/${job.id}`}>
          <strong>{job.itemName}</strong>
          <span className="soft">{job.customerName}</span><br />
          {job.waiting > 0 && <span className="tag waiting">{job.waiting} not answered</span>}
          {job.drafts > 0 && <span className="tag">{job.drafts} not sent</span>}
          {job.approved > 0 && <span className="tag approved">{job.approved} approved</span>}
          {job.refused > 0 && <span className="tag declined">{job.refused} refused</span>}
          {job.waiting + job.drafts + job.approved + job.refused === 0 && <span className="tag">No faults added</span>}
        </a>
      ))}
    </>
  )
}

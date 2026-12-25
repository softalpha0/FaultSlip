import { readJob } from '@faultslip/core'
import { withinLimit } from '@/lib/db'
import { badFields, readJson, reply, staffRoute } from '@/lib/http'
import { createJob } from '@/lib/store'

export const POST = (request: Request) =>
  staffRoute('create job', request, async (staff) => {
    const job = readJob((await readJson(request)) ?? {})
    if (!job.ok) return badFields(job.errors)
    if (!(await withinLimit('new-jobs', 200, 24 * 60))) return reply(429, { error: 'Too many jobs today.' })
    return reply(201, { id: await createJob(staff.workshopId, job.value) })
  })

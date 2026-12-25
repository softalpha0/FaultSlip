import { readJson, reply, staffRoute, UUID } from '@/lib/http'
import { getWorkshopName, sendJob } from '@/lib/store'

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  staffRoute('send job', request, async (staff) => {
    const { id } = await params
    if (!(await getWorkshopName(staff.workshopId))) return reply(409, { error: 'Set your workshop’s name first. Reload the page.' })
    const body = await readJson(request)
    const sent = UUID.test(id) ? await sendJob(staff.workshopId, id, body?.what === 'bill' ? 'bill' : 'faults') : null
    return sent ? reply(200, { token: sent.token }) : reply(409, { error: 'Add a fault first.' })
  })

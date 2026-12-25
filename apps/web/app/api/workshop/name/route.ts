import { readWorkshopName } from '@faultslip/core'
import { badFields, readJson, reply, staffRoute } from '@/lib/http'
import { setWorkshopName } from '@/lib/store'

export const POST = (request: Request) =>
  staffRoute('set workshop name', request, async (staff) => {
    const name = readWorkshopName((await readJson(request))?.workshopName)
    if (!name) return badFields({ workshopName: 'Use 2 to 60 letters.' })
    await setWorkshopName(staff.workshopId, name)
    return reply(200, { ok: true })
  })

import { withinLimit } from '@/lib/db'
import { guarded, isOtherSite, readJson, reply } from '@/lib/http'
import { isWorkshopReady, openWorkshop } from '@/lib/workshop'

export const POST = (request: Request) =>
  guarded('workshop sign-in', async () => {
    if (isOtherSite(request)) return reply(403, { error: 'Not allowed.' })
    if (!isWorkshopReady()) return reply(503, { error: 'The workshop code is not set up yet.' })
    // Counted for everyone together: a visitor's address can be faked, this cannot.
    if (!(await withinLimit('workshop-code', 30, 15))) {
      return reply(429, { error: 'Too many tries. Wait 15 minutes.' })
    }
    const body = await readJson(request)
    return typeof body?.code === 'string' && (await openWorkshop(body.code))
      ? reply(200, { ok: true })
      : reply(401, { error: 'That code is not right.' })
  })

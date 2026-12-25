import { withinLimit } from '@/lib/db'
import { guarded, isOtherSite, reply } from '@/lib/http'
import { createSample } from '@/lib/store'

export const POST = (request: Request) =>
  guarded('create sample', async () => {
    if (isOtherSite(request)) return reply(403, { error: 'Not allowed.' })
    // Past the limit, the page opens the saved copy instead.
    if (!(await withinLimit('samples', 120, 60))) return reply(429, { error: 'Many people are trying this now.' })
    return reply(201, { token: await createSample() })
  })

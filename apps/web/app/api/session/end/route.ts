import { guarded, isOtherSite, reply } from '@/lib/http'
import { signOut } from '@/lib/session'

export const POST = (request: Request) =>
  guarded('sign out', async () => {
    if (isOtherSite(request)) return reply(403, { error: 'Not allowed.' })
    await signOut()
    return reply(200, { ok: true })
  })

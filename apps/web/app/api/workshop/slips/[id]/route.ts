import { readSlip } from '@faultslip/core'
import { badFields, readJson, reply, staffRoute, UUID } from '@/lib/http'
import { discardDraft, markNotDone, saveSlip } from '@/lib/store'

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  staffRoute('change slip', request, async ({ workshopId }) => {
    const { id } = await params
    const body = (await readJson(request)) ?? {}
    const done = async (work: Promise<boolean>) =>
      (await work) ? reply(200, { ok: true }) : reply(409, { error: 'This slip was changed or answered. Reload the page.' })
    if (!UUID.test(id)) return reply(404, { error: 'This slip was not found.' })
    if (body.action === 'discard') return done(discardDraft(workshopId, id))
    if (body.action === 'not-done') return done(markNotDone(workshopId, id))
    const slip = readSlip(body)
    return slip.ok ? done(saveSlip(workshopId, id, slip.value)) : badFields(slip.errors)
  })

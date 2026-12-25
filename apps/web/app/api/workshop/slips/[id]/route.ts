import { readSlip } from '@faultslip/core'
import { guarded, isOtherSite, readJson, reply, UUID } from '@/lib/http'
import { replaceSlip } from '@/lib/store'
import { isWorkshop } from '@/lib/workshop'

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  guarded('change slip', async () => {
    if (isOtherSite(request) || !(await isWorkshop())) return reply(401, { error: 'Enter the workshop code again.' })
    const { id } = await params
    const slip = readSlip((await readJson(request)) ?? {})
    if (!slip.ok) return reply(400, { error: 'Check the marked boxes.', errors: slip.errors })
    return UUID.test(id) && (await replaceSlip(id, slip.value))
      ? reply(200, { ok: true })
      : reply(409, { error: 'The customer has already answered, or this slip was changed. Reload the page.' })
  })

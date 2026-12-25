import { readSlip } from '@faultslip/core'
import { cleanJpeg } from '@faultslip/core/server'
import { withinLimit } from '@/lib/db'
import { badFields, readBody, reply, staffRoute, UUID } from '@/lib/http'
import { addSlip } from '@/lib/store'

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  staffRoute('add slip', request, async (staff) => {
    const { id } = await params
    const form = await (await readBody(request, 300_000))?.formData().catch(() => null)
    if (!form) return reply(400, { error: 'The photo or form could not be read. Try again.' })
    const slip = readSlip(Object.fromEntries(form))
    const upload = form.get('photo')
    const photo = upload instanceof File ? cleanJpeg(new Uint8Array(await upload.arrayBuffer())) : null
    if (!slip.ok || !photo) {
      return badFields({ ...(slip.ok ? {} : slip.errors), ...(photo ? {} : { photo: 'Take or choose a photo.' }) })
    }
    // Protects the free plan's 1 GB of storage.
    if (!(await withinLimit('new-slips', 200, 24 * 60))) return reply(429, { error: 'Too many slips today.' })
    return UUID.test(id) && (await addSlip(staff.workshopId, id, slip.value, photo))
      ? reply(201, { ok: true })
      : reply(404, { error: 'This job was not found, or it has too many slips.' })
  })

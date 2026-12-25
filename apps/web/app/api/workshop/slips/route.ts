import { readJob, readSlip } from '@faultslip/core'
import { cleanJpeg } from '@faultslip/core/server'
import { withinLimit } from '@/lib/db'
import { guarded, isOtherSite, readBody, reply } from '@/lib/http'
import { createSlip } from '@/lib/store'
import { isWorkshop } from '@/lib/workshop'

export const POST = (request: Request) =>
  guarded('create slip', async () => {
    if (isOtherSite(request) || !(await isWorkshop())) return reply(401, { error: 'Enter the workshop code again.' })
    const body = await readBody(request, 300_000)
    const form = await body?.formData().catch(() => null)
    if (!form) return reply(400, { error: 'The photo or form could not be read. Try again.' })

    const fields = Object.fromEntries(form)
    const job = readJob(fields)
    const slip = readSlip(fields)
    const upload = form.get('photo')
    const photo = upload instanceof File ? cleanJpeg(new Uint8Array(await upload.arrayBuffer())) : null
    if (!job.ok || !slip.ok || !photo) {
      return reply(400, {
        error: 'Check the marked boxes.',
        errors: {
          ...(job.ok ? {} : job.errors), ...(slip.ok ? {} : slip.errors),
          ...(photo ? {} : { photo: 'Take or choose a photo.' }),
        },
      })
    }
    // Protects the free plan's 1 GB of storage.
    if (!(await withinLimit('new-slips', 100, 24 * 60))) return reply(429, { error: 'Too many slips today.' })
    return reply(201, await createSlip(job.value, slip.value, photo))
  })

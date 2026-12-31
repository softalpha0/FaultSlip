import { readSlip } from '@faultslip/core'
import { withinLimit } from '@/lib/db'
import { badFields, readBody, readJson, reply, staffRoute, UUID } from '@/lib/http'
import { discardDraft, markNotDone, saveSlip } from '@/lib/store'
import { FORM_MAX_BYTES, readVoice } from '@/lib/voice'

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  staffRoute('change slip', request, async ({ workshopId }) => {
    const { id } = await params
    const isForm = request.headers.get('content-type')?.startsWith('multipart/form-data')
    const form = isForm ? await (await readBody(request, FORM_MAX_BYTES))?.formData().catch(() => null) : null
    if (isForm && !form) return reply(400, { error: 'The form could not be read, or it is too big. Try again.' })
    const body: Record<string, unknown> = form ? Object.fromEntries(form) : ((await readJson(request)) ?? {})
    const done = async (work: Promise<boolean>) =>
      (await work) ? reply(200, { ok: true }) : reply(409, { error: 'This slip was changed or answered. Reload the page.' })
    if (!UUID.test(id)) return reply(404, { error: 'This slip was not found.' })
    if (body.action === 'discard') return done(discardDraft(workshopId, id))
    if (body.action === 'not-done') return done(markNotDone(workshopId, id))
    const slip = readSlip(body)
    const { voice, error: badVoice } = await readVoice(body.voice)
    if (!slip.ok || badVoice) return badFields({ ...(slip.ok ? {} : slip.errors), ...(badVoice && { voice: badVoice }) })
    // Protects the free plan's 1 GB of storage, like the limit on new slips.
    if (voice && !(await withinLimit('changed-voices', 200, 24 * 60))) return reply(429, { error: 'Too many voice messages today.' })
    return done(saveSlip(workshopId, id, slip.value, voice))
  })

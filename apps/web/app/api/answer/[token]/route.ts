import { readAnswer } from '@faultslip/core'
import { guarded, isOtherSite, readJson, reply } from '@/lib/http'
import { saveAnswer } from '@/lib/store'

// Only a button press sends this. There is no GET here, so a link preview cannot answer.
export const POST = (request: Request, { params }: { params: Promise<{ token: string }> }) =>
  guarded('answer', async () => {
    if (isOtherSite(request)) return reply(403, { error: 'Not allowed.' })
    const answer = readAnswer(await readJson(request))
    if (!answer) return reply(400, { error: 'Your answer was not saved. Reload the page and try again.' })
    const result = await saveAnswer((await params).token, answer)
    if (result.status === 'not_found') return reply(404, { error: 'This link has expired or is not right.' })
    if (result.status === 'changed') {
      return reply(409, { error: 'The workshop changed this. Nothing was saved. Read the new details, then choose.' })
    }
    return reply(200, result)
  })

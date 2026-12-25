import { withinLimit } from '@/lib/db'
import { badFields, guarded, isOtherSite, readJson, reply } from '@/lib/http'
import { createStaff, isCodeReady, isWorkshopCode, joinWorkshop, signIn } from '@/lib/session'

export const POST = (request: Request) =>
  guarded('create staff login', async () => {
    if (isOtherSite(request)) return reply(403, { error: 'Not allowed.' })
    if (!isCodeReady()) return reply(503, { error: 'The workshop code is not set up yet.' })
    // Counted for everyone together: a visitor's address can be faked, this cannot.
    if (!(await withinLimit('workshop-code', 30, 15))) return reply(429, { error: 'Too many tries. Wait 15 minutes.' })
    const body = (await readJson(request)) ?? {}
    const code = String(body.code ?? '')
    const email = String(body.email ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')
    if (!isWorkshopCode(code)) return reply(401, { error: 'That workshop code is not right.' })
    const errors: Record<string, string> = {}
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) errors.email = 'Check your email address.'
    if (password.length < 10 || password.length > 128) errors.password = 'Use at least 10 characters.'
    if (Object.keys(errors).length) return badFields(errors)
    const made = await createStaff(email, password)
    if (made === 'refused') return reply(400, { error: 'That email or password was not accepted. Try another.' })
    const signedIn = await signIn(email, password)
    if (made === 'exists') {
      // The right password finishes a set-up that was cut off halfway.
      if (!signedIn) return reply(409, { error: 'That email already has a login. Sign in instead.' })
      await joinWorkshop(email)
    }
    return reply(201, { ok: true })
  })

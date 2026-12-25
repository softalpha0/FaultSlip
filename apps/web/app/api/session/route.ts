import { withinLimit } from '@/lib/db'
import { guarded, isOtherSite, readJson, reply } from '@/lib/http'
import { emailKey, signIn } from '@/lib/session'

export const POST = (request: Request) =>
  guarded('sign in', async () => {
    if (isOtherSite(request)) return reply(403, { error: 'Not allowed.' })
    const body = await readJson(request)
    const { email, password } = body ?? {}
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      return reply(400, { error: 'Enter your email and password.' })
    }
    if (!(await withinLimit(`sign-in:${emailKey(email)}`, 10, 15)) || !(await withinLimit('sign-in', 200, 15))) {
      return reply(429, { error: 'Too many tries. Wait 15 minutes.' })
    }
    return (await signIn(email.trim(), password))
      ? reply(200, { ok: true })
      : reply(401, { error: 'That email or password is not right.' })
  })

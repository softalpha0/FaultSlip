import 'server-only'
import { createHash } from 'node:crypto'
import { sameSecret } from '@faultslip/core/server'
import { createServerAdmin } from '@aws-amplifygen3/auth-js/server'
import { cookies } from 'next/headers'
import { cache } from 'react'
import { query } from './db'

const COOKIE_SUFFIX = 'amplifygen3.session_token'
const MIN_CODE_LENGTH = 10

const backendUrl = () => {
  const url = process.env.AMPLIFY_BACKEND_URL
  if (!url) throw new Error('AMPLIFY_BACKEND_URL is not set')
  return url
}

function callAuth(path: string, init: { method?: string; body?: object; cookie?: string } = {}) {
  return fetch(`${backendUrl()}/auth/${path}`, {
    method: init.method ?? 'GET',
    headers: {
      apikey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? '',
      'content-type': 'application/json',
      origin: new URL(backendUrl()).origin,
      ...(init.cookie ? { cookie: init.cookie } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  })
}

async function sessionCookie() {
  const found = (await cookies()).getAll().find(({ name, value }) => name.endsWith(COOKIE_SUFFIX) && value)
  return found ? { name: found.name, header: `${found.name}=${encodeURIComponent(found.value)}` } : null
}

export interface Staff { userId: string; workshopId: string }

/** The signed-in member of staff, or null. Being signed in is not enough: they must belong to a workshop. */
export const currentStaff = cache(async (): Promise<Staff | null> => {
  const cookie = await sessionCookie()
  if (!cookie) return null
  const answer = await callAuth('get-session', { cookie: cookie.header })
  if (answer.status >= 500) throw new Error(`auth service answered ${answer.status}`)
  const session = answer.ok ? ((await answer.json()) as { user?: { id?: string } } | null) : null
  const userId = session?.user?.id
  if (!userId) return null
  const [row] = await query<{ workshop_id: string }>('select workshop_id from staff where user_id = $1', [userId])
  return row ? { userId, workshopId: row.workshop_id } : null
})

/** Signs in and puts the backend's session cookie on this site. */
export async function signIn(email: string, password: string) {
  const answer = await callAuth('sign-in/email', { method: 'POST', body: { email, password } })
  if (answer.status >= 500) throw new Error(`auth service answered ${answer.status}`)
  if (!answer.ok) return false
  for (const line of answer.headers.getSetCookie()) {
    const [pair = '', ...attributes] = line.split(';')
    const name = pair.slice(0, pair.indexOf('=')).trim()
    const value = pair.slice(pair.indexOf('=') + 1)
    if (!name.endsWith(COOKIE_SUFFIX) || !value) continue // an old cookie the backend is clearing
    const maxAge = attributes.find((a) => a.trim().toLowerCase().startsWith('max-age='))?.split('=')[1]
    ;(await cookies()).set(name, decodeURIComponent(value), {
      httpOnly: true, secure: name.startsWith('__'), sameSite: 'lax', path: '/', maxAge: Number(maxAge) || undefined,
    })
    return true
  }
  throw new Error('the auth service sent no session cookie')
}

export async function signOut() {
  const cookie = await sessionCookie()
  if (!cookie) return
  await callAuth('sign-out', { method: 'POST', body: {}, cookie: cookie.header }).catch(() => {})
  ;(await cookies()).set(cookie.name, '', {
    httpOnly: true, secure: cookie.name.startsWith('__'), sameSite: 'lax', path: '/', maxAge: 0,
  })
}

export const isCodeReady = () => (process.env.WORKSHOP_CODE ?? '').length >= MIN_CODE_LENGTH
export const isWorkshopCode = (entered: string) => isCodeReady() && sameSecret(entered, process.env.WORKSHOP_CODE!)

/** Makes a staff login. Public sign-up is off: only this server can create an account. */
export async function createStaff(email: string, password: string): Promise<'ok' | 'exists' | 'refused'> {
  const admin = createServerAdmin({ baseUrl: `${backendUrl()}/auth` })
  const { error } = await admin.createUser({ email, password, name: email.split('@')[0] ?? 'Staff' })
  if (error) {
    if (/exist/i.test(`${error.code} ${error.message}`)) return 'exists'
    console.error('create staff refused', error.code ?? '', error.status ?? '')
    if ((error.status ?? 500) >= 500) throw new Error('the auth service could not create the account')
    return 'refused'
  }
  await joinWorkshop(email)
  return 'ok'
}

/** Gives a login access to the workshop. Only call this after checking the workshop code and the password. */
export const joinWorkshop = (email: string) =>
  query(
    `insert into staff (user_id, workshop_id)
     select u.id, (select id from workshops order by created_at limit 1) from auth."user" u where u.email = $1
     on conflict do nothing`, [email],
  )

/** Names a limit for one email address without storing the address. */
export const emailKey = (email: string) =>
  createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 24)

import 'server-only'
import { isWorkshopSession, newWorkshopSession, sameSecret } from '@faultslip/core/server'
import { cookies } from 'next/headers'

const COOKIE = 'workshop'
const DAYS = 30
const MIN_CODE_LENGTH = 10

function workshopCode() {
  const code = process.env.WORKSHOP_CODE ?? ''
  return code.length >= MIN_CODE_LENGTH ? code : null
}

export const isWorkshopReady = () => workshopCode() !== null

export async function isWorkshop() {
  const code = workshopCode()
  return code !== null && isWorkshopSession(code, (await cookies()).get(COOKIE)?.value)
}

export async function openWorkshop(entered: string) {
  const code = workshopCode()
  if (code === null || !sameSecret(entered, code)) return false
  const expires = Date.now() + DAYS * 86_400_000
  ;(await cookies()).set(COOKIE, newWorkshopSession(code, expires), {
    httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/', expires,
  })
  return true
}

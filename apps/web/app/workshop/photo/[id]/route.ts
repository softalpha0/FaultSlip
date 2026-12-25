import { UUID } from '@/lib/http'
import { currentStaff } from '@/lib/session'
import { workshopPhoto } from '@/lib/store'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, staff] = await Promise.all([params, currentStaff()])
  const image = staff && UUID.test(id) ? await workshopPhoto(staff.workshopId, id) : null
  if (!image) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
  return new Response(new Uint8Array(image), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' },
  })
}

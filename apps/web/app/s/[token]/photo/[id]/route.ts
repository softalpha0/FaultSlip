import { UUID } from '@/lib/http'
import { linkPhoto } from '@/lib/store'

export async function GET(_: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params
  const image = UUID.test(id) ? await linkPhoto(token, id) : null
  if (!image) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
  return new Response(new Uint8Array(image), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' },
  })
}

import { SAMPLE_PHOTOS } from '@/lib/sample'

// The sample drawings as plain files, made when the site is built. They need no database.
export const dynamic = 'force-static'
export const dynamicParams = false
export const generateStaticParams = () => SAMPLE_PHOTOS.map((_, index) => ({ name: `${index}.jpg` }))

export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const photo = SAMPLE_PHOTOS[parseInt((await params).name)]!
  return new Response(Buffer.from(photo, 'base64'), { headers: { 'content-type': 'image/jpeg' } })
}

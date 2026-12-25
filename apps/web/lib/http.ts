import 'server-only'

export const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

export const reply = (status: number, body: object) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export const isOtherSite = (request: Request) => {
  const site = request.headers.get('sec-fetch-site')
  return site !== null && site !== 'same-origin'
}

/** Reads a small body. Null means too big, or not what was expected. */
export async function readBody(request: Request, maxBytes: number) {
  if (!request.body) return null
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength
    // Too big: read on without keeping it. Stopping halfway would break the phone's next request.
    if (size <= maxBytes) chunks.push(chunk)
  }
  if (size > maxBytes) return null
  return new Response(Buffer.concat(chunks), {
    headers: { 'content-type': request.headers.get('content-type') ?? '' },
  })
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const body = await readBody(request, 10_000)
  const value: unknown = await body?.json().catch(() => null)
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

/** Runs a handler. A failure is logged without customer details and answered calmly. */
export async function guarded(name: string, work: () => Promise<Response>) {
  try {
    return await work()
  } catch (error) {
    const { message, code } = error as Error & { code?: string }
    console.error(`${name} failed`, code ?? '', message)
    return reply(503, { error: 'We could not reach the database. Nothing was saved. Please try again.' })
  }
}

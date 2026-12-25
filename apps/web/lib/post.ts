export type PostResult = { ok: boolean; status: number; data: Record<string, unknown> & { error?: string; errors?: Record<string, string> } }

export async function post(url: string, body: object | FormData): Promise<PostResult> {
  try {
    const isForm = body instanceof FormData
    const response = await fetch(url, {
      method: 'POST',
      body: isForm ? body : JSON.stringify(body),
      headers: isForm ? undefined : { 'Content-Type': 'application/json' },
    })
    const data = await response.json().catch(() => ({ error: 'Something went wrong. Please try again.' }))
    return { ok: response.ok, status: response.status, data }
  } catch {
    return { ok: false, status: 0, data: { error: 'No connection. Check your data and try again.' } }
  }
}

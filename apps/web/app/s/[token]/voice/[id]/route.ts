import { UUID } from '@/lib/http'
import { linkVoice } from '@/lib/store'
import { voiceReply } from '@/lib/voice'

export async function GET(request: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params
  return voiceReply(request, UUID.test(id) ? await linkVoice(token, id) : null)
}

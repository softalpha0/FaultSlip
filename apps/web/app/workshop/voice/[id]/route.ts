import { UUID } from '@/lib/http'
import { currentStaff } from '@/lib/session'
import { workshopVoice } from '@/lib/store'
import { voiceReply } from '@/lib/voice'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, staff] = await Promise.all([params, currentStaff()])
  return voiceReply(request, staff && UUID.test(id) ? await workshopVoice(staff.workshopId, id) : null)
}

import { isWorkshop } from '@/lib/workshop'
import { CodeForm } from './code-form'
import { NewSlip } from './new-slip'

export const dynamic = 'force-dynamic'

export default async function Workshop() {
  return (await isWorkshop()) ? <NewSlip /> : <CodeForm />
}

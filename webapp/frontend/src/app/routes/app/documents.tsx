import DashboardLayout from '@/components/layouts/DashboardLayout'
import { DocumentsList } from '@/features/documents'

export default function DocumentsRoute() {
  return (
    <DashboardLayout>
      <DocumentsList />
    </DashboardLayout>
  )
}

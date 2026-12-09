import type { Metadata } from 'next'
import { CustomerPortalDashboard } from '@/components/customer-portal/customer-portal'

export const metadata: Metadata = { title: 'Customer Portal Dashboard' }

export default function CustomerPortalDashboardPage() {
  return <CustomerPortalDashboard />
}

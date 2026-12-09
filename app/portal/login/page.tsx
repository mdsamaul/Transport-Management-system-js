import type { Metadata } from 'next'
import { CustomerPortalLogin } from '@/components/customer-portal/customer-portal'

export const metadata: Metadata = { title: 'Customer Portal Sign in' }

export default function CustomerPortalLoginPage() {
  return <CustomerPortalLogin />
}

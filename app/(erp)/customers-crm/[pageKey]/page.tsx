import type { Metadata } from 'next'
import { CustomerCrmPages } from '@/components/customer-crm/customer-crm-pages'

export const metadata: Metadata = { title: 'Customers & CRM' }

export default async function CustomerCrmPage({
  params,
  searchParams,
}: {
  params: Promise<{ pageKey: string }>
  searchParams: Promise<{ customer?: string }>
}) {
  const [{ pageKey }, query] = await Promise.all([params, searchParams])
  return <CustomerCrmPages pageKey={pageKey} initialCustomerId={query.customer ?? ''} />
}

import type { Metadata } from 'next'
import { SalesQuotationPages } from '@/components/sales-quotation/sales-quotation-pages'

export const metadata: Metadata = { title: 'Sales & Quotation' }

export default async function SalesQuotationPage({
  params,
  searchParams,
}: {
  params: Promise<{ pageKey: string }>
  searchParams: Promise<{ enquiry?: string }>
}) {
  const [{ pageKey }, query] = await Promise.all([params, searchParams])
  return <SalesQuotationPages pageKey={pageKey} initialEnquiryId={query.enquiry ?? ''} />
}

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ProcurementPages, type ProcurementPageKey } from '@/components/procurement/procurement-pages'

export const metadata: Metadata = { title: 'Procurement' }

const pageKeys: ProcurementPageKey[] = [
  'procurement-dashboard',
  'purchase-requisition',
  'quotation-comparison',
  'purchase-orders',
  'goods-receipt',
]

function isProcurementPageKey(value: string): value is ProcurementPageKey {
  return pageKeys.includes(value as ProcurementPageKey)
}

export default async function ProcurementPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isProcurementPageKey(pageKey)) notFound()
  return <ProcurementPages pageKey={pageKey} />
}

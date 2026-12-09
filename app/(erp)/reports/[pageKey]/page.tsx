import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ReportsPages, type ReportsPageKey } from '@/components/reports/reports-pages'

export const metadata: Metadata = { title: 'Reports' }

const pageKeys: ReportsPageKey[] = [
  'report-center',
  'executive-reports',
  'operations-reports',
  'finance-reports',
]

function isReportsPageKey(value: string): value is ReportsPageKey {
  return pageKeys.includes(value as ReportsPageKey)
}

export default async function ReportsPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isReportsPageKey(pageKey)) notFound()
  return <ReportsPages pageKey={pageKey} />
}

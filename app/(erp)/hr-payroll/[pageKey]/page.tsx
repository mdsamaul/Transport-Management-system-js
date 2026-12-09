import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { HrPages, type HrPageKey } from '@/components/hr-payroll/hr-pages'

export const metadata: Metadata = { title: 'HR & Payroll' }

const pageKeys: HrPageKey[] = [
  'hr-dashboard',
  'employee-register',
  'attendance',
  'leave-management',
  'payroll-processing',
  'payslips',
]

function isHrPageKey(value: string): value is HrPageKey {
  return pageKeys.includes(value as HrPageKey)
}

export default async function HrPayrollPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isHrPageKey(pageKey)) notFound()
  return <HrPages pageKey={pageKey} />
}

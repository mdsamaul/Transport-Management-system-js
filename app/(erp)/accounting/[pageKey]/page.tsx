import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { AccountingPages, type AccountingPageKey } from '@/components/accounting/accounting-pages'

export const metadata: Metadata = { title: 'Accounting & Finance' }

const pageKeys: AccountingPageKey[] = [
  'chart-of-accounts',
  'vouchers',
  'general-ledger',
  'trial-balance',
  'receivables',
  'payables',
  'profit-loss',
  'balance-sheet',
]

function isAccountingPageKey(value: string): value is AccountingPageKey {
  return pageKeys.includes(value as AccountingPageKey)
}

export default async function AccountingPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isAccountingPageKey(pageKey)) notFound()
  return <AccountingPages pageKey={pageKey} />
}

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BudgetPages, type BudgetPageKey } from '@/components/budget/budget-pages'

export const metadata: Metadata = { title: 'Budget' }

const pageKeys: BudgetPageKey[] = ['budget-dashboard', 'annual-budget', 'budget-vs-actual', 'forecasting']

function isBudgetPageKey(value: string): value is BudgetPageKey {
  return pageKeys.includes(value as BudgetPageKey)
}

export default async function BudgetPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isBudgetPageKey(pageKey)) notFound()
  return <BudgetPages pageKey={pageKey} />
}

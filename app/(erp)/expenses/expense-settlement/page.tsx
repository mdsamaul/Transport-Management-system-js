import type { Metadata } from 'next'
import { ExpenseSettlementPage } from '@/components/expenses/expense-pages'

export const metadata: Metadata = { title: 'Expense Settlement' }

export default function ExpenseSettlementRoute() {
  return <ExpenseSettlementPage />
}

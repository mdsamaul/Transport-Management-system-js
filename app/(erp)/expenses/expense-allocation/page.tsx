import type { Metadata } from 'next'
import { ExpenseAllocationPage } from '@/components/expenses/expense-pages'

export const metadata: Metadata = { title: 'Expense Allocation' }

export default function ExpenseAllocationRoute() {
  return <ExpenseAllocationPage />
}

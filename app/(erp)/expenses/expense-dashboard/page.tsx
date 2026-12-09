import type { Metadata } from 'next'
import { ExpensesDashboard } from '@/components/expenses/expense-pages'

export const metadata: Metadata = { title: 'Expense Dashboard' }

export default function ExpenseDashboardPage() {
  return <ExpensesDashboard />
}

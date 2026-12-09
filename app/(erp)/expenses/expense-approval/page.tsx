import type { Metadata } from 'next'
import { ExpenseApprovalPage } from '@/components/expenses/expense-pages'

export const metadata: Metadata = { title: 'Expense Approval' }

export default function ExpenseApprovalRoute() {
  return <ExpenseApprovalPage />
}

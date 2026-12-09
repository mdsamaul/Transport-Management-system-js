import type { Metadata } from 'next'
import { TripExpensesPage } from '@/components/expenses/expense-pages'

export const metadata: Metadata = { title: 'Trip Expenses' }

export default function TripExpensesRoute() {
  return <TripExpensesPage />
}

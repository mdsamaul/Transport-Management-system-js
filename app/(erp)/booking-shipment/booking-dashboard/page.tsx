import type { Metadata } from 'next'
import { BookingDashboard } from '@/components/booking/booking-pages'

export const metadata: Metadata = { title: 'Booking Dashboard' }

export default function BookingDashboardPage() {
  return <BookingDashboard />
}

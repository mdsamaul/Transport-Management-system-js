import type { Metadata } from 'next'
import { BookingWizard } from '@/components/booking/booking-pages'

export const metadata: Metadata = { title: 'New Booking' }

export default function NewBookingPage() {
  return <BookingWizard />
}

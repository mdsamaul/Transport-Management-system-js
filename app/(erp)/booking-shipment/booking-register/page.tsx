import type { Metadata } from 'next'
import { BookingRegister } from '@/components/booking/booking-pages'

export const metadata: Metadata = { title: 'Booking Register' }

export default function BookingRegisterPage() {
  return <BookingRegister />
}

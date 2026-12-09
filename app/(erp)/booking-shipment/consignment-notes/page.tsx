import type { Metadata } from 'next'
import { ConsignmentNotesPage } from '@/components/booking/shipment-pages'

export const metadata: Metadata = { title: 'Consignment Notes' }

export default function ConsignmentNotesRoute() {
  return <ConsignmentNotesPage />
}

import type { Metadata } from 'next'
import { CargoClaimsPage } from '@/components/booking/shipment-pages'

export const metadata: Metadata = { title: 'Cargo Claims' }

export default function CargoClaimsRoute() {
  return <CargoClaimsPage />
}

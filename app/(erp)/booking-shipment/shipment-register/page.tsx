import type { Metadata } from 'next'
import { ShipmentRegister } from '@/components/booking/shipment-pages'

export const metadata: Metadata = { title: 'Shipment Register' }

export default function ShipmentRegisterPage() {
  return <ShipmentRegister />
}

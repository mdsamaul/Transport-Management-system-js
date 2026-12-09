import type { Metadata } from 'next'
import { GPSTrackingPages } from '@/components/gps-tracking/gps-tracking-pages'

export const metadata: Metadata = { title: 'GPS Tracking' }

export default async function GPSTrackingPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  return <GPSTrackingPages pageKey={pageKey} />
}

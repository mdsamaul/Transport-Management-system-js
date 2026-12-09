import type { Metadata } from 'next'
import { RoutesTripsPages } from '@/components/routes-trips/routes-trips-pages'

export const metadata: Metadata = { title: 'Routes & Trips' }

export default async function RoutesTripsPage({
  params,
  searchParams,
}: {
  params: Promise<{ pageKey: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const [{ pageKey }, query] = await Promise.all([params, searchParams])
  const initialTripId = typeof query.trip === 'string' ? query.trip : undefined
  return <RoutesTripsPages pageKey={pageKey} initialTripId={initialTripId} />
}

import type { Metadata } from 'next'
import { DriversCrewPages } from '@/components/drivers-crew/drivers-crew-pages'

export const metadata: Metadata = { title: 'Drivers & Crew' }

export default async function DriversCrewPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  return <DriversCrewPages pageKey={pageKey} />
}

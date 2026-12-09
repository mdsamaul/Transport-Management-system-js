import type { Metadata } from 'next'
import { FleetPages } from '@/components/fleet/fleet-pages'

export const metadata: Metadata = { title: 'Fleet' }

export default async function FleetPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  return <FleetPages pageKey={pageKey} />
}

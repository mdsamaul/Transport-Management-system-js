import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { MaintenancePages, type MaintenancePageKey } from '@/components/maintenance/maintenance-pages'

export const metadata: Metadata = { title: 'Maintenance' }

const pageKeys: MaintenancePageKey[] = [
  'maintenance-dashboard',
  'maintenance-schedule',
  'job-cards',
  'tyre-management',
  'vehicle-downtime',
]

function isMaintenancePageKey(value: string): value is MaintenancePageKey {
  return pageKeys.includes(value as MaintenancePageKey)
}

export default async function MaintenancePage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isMaintenancePageKey(pageKey)) notFound()
  return <MaintenancePages pageKey={pageKey} />
}

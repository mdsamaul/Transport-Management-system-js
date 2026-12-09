import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import {
  PortalAdminPages,
  type PortalAdminPageKey,
} from '@/components/customer-portal/portal-admin-pages'

export const metadata: Metadata = { title: 'Customer Portal' }

const pageKeys: PortalAdminPageKey[] = [
  'portal-users',
  'portal-requests',
  'portal-settings',
]

function isPortalAdminPageKey(value: string): value is PortalAdminPageKey {
  return pageKeys.includes(value as PortalAdminPageKey)
}

export default async function CustomerPortalAdminPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isPortalAdminPageKey(pageKey)) notFound()
  return <PortalAdminPages pageKey={pageKey} />
}

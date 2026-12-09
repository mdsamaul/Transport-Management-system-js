import type { Metadata } from 'next'
import { OrganizationPages } from '@/components/organization/organization-pages'

export const metadata: Metadata = { title: 'Organization' }

export default async function OrganizationPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  return <OrganizationPages pageKey={pageKey} />
}

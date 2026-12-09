import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { AuditSecurityPages, type AuditSecurityPageKey } from '@/components/audit-security/audit-security-pages'

export const metadata: Metadata = { title: 'Audit & Security' }

const pageKeys: AuditSecurityPageKey[] = [
  'audit-dashboard',
  'data-change-history',
  'period-lock',
  'security-settings',
]

function isAuditSecurityPageKey(value: string): value is AuditSecurityPageKey {
  return pageKeys.includes(value as AuditSecurityPageKey)
}

export default async function AuditSecurityPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isAuditSecurityPageKey(pageKey)) notFound()
  return <AuditSecurityPages pageKey={pageKey} />
}

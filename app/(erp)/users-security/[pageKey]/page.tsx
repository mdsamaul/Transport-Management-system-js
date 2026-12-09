import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { UsersSecurityPages, type UsersSecurityPageKey } from '@/components/users-security/users-security-pages'

export const metadata: Metadata = { title: 'Users & Security' }

const pageKeys: UsersSecurityPageKey[] = [
  'user-list',
  'role-list',
  'permission-matrix',
  'branch-access',
  'login-history',
  'activity-logs',
]

function isUsersSecurityPageKey(value: string): value is UsersSecurityPageKey {
  return pageKeys.includes(value as UsersSecurityPageKey)
}

export default async function UsersSecurityPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isUsersSecurityPageKey(pageKey)) notFound()
  return <UsersSecurityPages pageKey={pageKey} />
}

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ApprovalPages, type ApprovalPageKey } from '@/components/approvals/approval-pages'

export const metadata: Metadata = { title: 'Approvals' }

const pageKeys: ApprovalPageKey[] = [
  'approval-dashboard',
  'my-approvals',
  'approval-matrix',
  'approval-history',
]

function isApprovalPageKey(value: string): value is ApprovalPageKey {
  return pageKeys.includes(value as ApprovalPageKey)
}

export default async function ApprovalsPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isApprovalPageKey(pageKey)) notFound()
  return <ApprovalPages pageKey={pageKey} />
}

import type { Metadata } from 'next'
import { MasterDataPages } from '@/components/master-data/master-data-pages'

export const metadata: Metadata = { title: 'Master Data' }

export default async function MasterDataPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  return <MasterDataPages pageKey={pageKey} />
}

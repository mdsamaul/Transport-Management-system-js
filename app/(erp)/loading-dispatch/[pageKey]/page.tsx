import type { Metadata } from 'next'
import { LoadingDispatchPages } from '@/components/loading-dispatch/loading-dispatch-pages'

export const metadata: Metadata = { title: 'Loading, Dispatch & Delivery' }

export default async function LoadingDispatchPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  return <LoadingDispatchPages pageKey={pageKey} />
}

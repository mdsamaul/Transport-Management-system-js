import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { GPAnalysisPages, type GPAnalysisPageKey } from '@/components/gp-analysis/gp-analysis-pages'

export const metadata: Metadata = { title: 'GP Analysis' }

const pageKeys: GPAnalysisPageKey[] = [
  'gp-dashboard',
  'trip-gp',
  'vehicle-gp',
  'customer-gp',
  'route-gp',
  'branch-gp',
]

function isGPAnalysisPageKey(value: string): value is GPAnalysisPageKey {
  return pageKeys.includes(value as GPAnalysisPageKey)
}

export default async function GPAnalysisPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isGPAnalysisPageKey(pageKey)) notFound()
  return <GPAnalysisPages pageKey={pageKey} />
}

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { FuelPages, type FuelPageKey } from '@/components/fuel/fuel-pages'

export const metadata: Metadata = { title: 'Fuel' }

const pageKeys: FuelPageKey[] = [
  'fuel-dashboard',
  'fuel-purchase',
  'fuel-issue',
  'fuel-consumption',
  'fuel-variance',
]

function isFuelPageKey(value: string): value is FuelPageKey {
  return pageKeys.includes(value as FuelPageKey)
}

export default async function FuelPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isFuelPageKey(pageKey)) notFound()
  return <FuelPages pageKey={pageKey} />
}

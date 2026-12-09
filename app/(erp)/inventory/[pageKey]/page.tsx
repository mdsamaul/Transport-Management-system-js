import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { InventoryPages, type InventoryPageKey } from '@/components/inventory/inventory-pages'

export const metadata: Metadata = { title: 'Inventory' }

const pageKeys: InventoryPageKey[] = [
  'inventory-dashboard',
  'item-master',
  'stock-in',
  'stock-out',
  'stock-ledger',
  'low-stock',
]

function isInventoryPageKey(value: string): value is InventoryPageKey {
  return pageKeys.includes(value as InventoryPageKey)
}

export default async function InventoryPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isInventoryPageKey(pageKey)) notFound()
  return <InventoryPages pageKey={pageKey} />
}

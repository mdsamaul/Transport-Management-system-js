import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SettingsPages, type SettingsPageKey } from '@/components/settings/settings-pages'

export const metadata: Metadata = { title: 'Settings & Integrations' }

const pageKeys: SettingsPageKey[] = [
  'general-settings',
  'numbering-settings',
  'integrations',
  'data-import',
  'reset-demo-data',
]

function isSettingsPageKey(value: string): value is SettingsPageKey {
  return pageKeys.includes(value as SettingsPageKey)
}

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isSettingsPageKey(pageKey)) notFound()
  return <SettingsPages pageKey={pageKey} />
}

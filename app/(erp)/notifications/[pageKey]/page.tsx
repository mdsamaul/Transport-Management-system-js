import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import {
  NotificationPages,
  type NotificationPageKey,
} from '@/components/notifications/notification-pages'

export const metadata: Metadata = { title: 'Notifications' }

const pageKeys: NotificationPageKey[] = [
  'notification-center',
  'notification-preferences',
  'email-settings',
  'sms-settings',
]

function isNotificationPageKey(value: string): value is NotificationPageKey {
  return pageKeys.includes(value as NotificationPageKey)
}

export default async function NotificationsPage({
  params,
}: {
  params: Promise<{ pageKey: string }>
}) {
  const { pageKey } = await params
  if (!isNotificationPageKey(pageKey)) notFound()
  return <NotificationPages pageKey={pageKey} />
}

'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import { AlertTriangleIcon, BellIcon, CheckCircle2Icon, InfoIcon, SirenIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia } from '@/components/ui/empty'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { repositories, useEntityList } from '@/lib/data/repository'
import { useCurrentUser } from '@/lib/auth/permissions'
import type { NotificationType } from '@/lib/data/types'
import { formatDateTime } from '@/lib/format'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { useActiveContext } from './context-switcher'

const typeIcon: Record<NotificationType, typeof InfoIcon> = {
  info: InfoIcon,
  success: CheckCircle2Icon,
  warning: AlertTriangleIcon,
  alert: SirenIcon,
}

const typeTone: Record<NotificationType, string> = {
  info: 'text-primary',
  success: 'text-success',
  warning: 'text-warning',
  alert: 'text-destructive',
}

export function NotificationsPopover() {
  const t = useT()
  const all = useEntityList('notifications')
  const preferences = useEntityList('notificationPreferences')
  const { user } = useCurrentUser()
  const { company } = useActiveContext()
  const preference = preferences.find((item) => item.userId === user?.id)

  const items = useMemo(
    () =>
      all
        .filter((n) =>
          n.isActive &&
          (!n.companyId || n.companyId === company?.id) &&
          preference?.inAppEnabled !== false &&
          (preference ? {
            info: preference.infoEnabled,
            success: preference.successEnabled,
            warning: preference.warningEnabled,
            alert: preference.alertEnabled,
          }[n.type] : true),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [all, company, preference],
  )
  const unread = items.filter((n) => !n.read).length

  const markAllRead = () => {
    for (const n of items) if (!n.read) repositories.notifications.update(n.id, { read: true })
  }

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={unread ? `${t('shell.notifications')} (${unread} unread)` : t('shell.notifications')}
          />
        }
      >
        <BellIcon />
        {unread > 0 && (
          <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[0.625rem] leading-4 font-semibold text-destructive-foreground">
            {unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-1.5rem))] gap-0 p-0">
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <p className="text-sm font-semibold">{t('shell.notifications')}</p>
          <Button variant="ghost" size="xs" onClick={markAllRead} disabled={!unread}>
            {t('shell.markAllRead')}
          </Button>
        </div>
        <Separator />
        {items.length === 0 ? (
          <Empty className="py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BellIcon />
              </EmptyMedia>
              <EmptyDescription>{t('shell.noNotifications')}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ScrollArea className="max-h-80">
            <ul className="flex flex-col">
              {items.slice(0, 8).map((n) => {
                const Icon = typeIcon[n.type]
                return (
                  <li key={n.id}>
                    <Link
                      href={n.href ?? '/notifications/notification-center'}
                      onClick={() => !n.read && repositories.notifications.update(n.id, { read: true })}
                      className={cn(
                        'flex gap-3 px-4 py-3 text-left transition-colors outline-none hover:bg-muted focus-visible:bg-muted',
                        !n.read && 'bg-primary/5',
                      )}
                    >
                      <Icon className={cn('mt-0.5 size-4 shrink-0', typeTone[n.type])} aria-hidden="true" />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <p className="text-sm leading-snug font-medium">
                          {n.title}
                          {!n.read && <span className="sr-only"> (unread)</span>}
                        </p>
                        <p className="text-xs leading-relaxed text-muted-foreground">{n.message}</p>
                        <p className="text-xs text-muted-foreground/80">{formatDateTime(n.createdAt)}</p>
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </ScrollArea>
        )}
        <Separator />
        <div className="p-2">
          <Button nativeButton={false} variant="ghost" size="sm" className="w-full" render={<Link href="/notifications/notification-center" />}>
            {t('shell.viewAll')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

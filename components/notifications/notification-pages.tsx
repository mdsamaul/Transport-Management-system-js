'use client'

import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'
import {
  AlertTriangleIcon,
  BellIcon,
  CheckCheckIcon,
  CheckCircle2Icon,
  InfoIcon,
  MailIcon,
  MessageSquareTextIcon,
  RotateCcwIcon,
  SendIcon,
  Settings2Icon,
  SirenIcon,
  Trash2Icon,
} from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column } from '@/components/erp/data-table'
import { PageHeader } from '@/components/erp/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useCurrentUser, usePermission } from '@/lib/auth/permissions'
import { repositories, useEntityList } from '@/lib/data/repository'
import type {
  AppNotification,
  BaseRecord,
  NotificationChannelSettings,
  NotificationDigestFrequency,
  NotificationPreference,
  NotificationType,
} from '@/lib/data/types'
import { formatDateTime } from '@/lib/format'

export type NotificationPageKey =
  | 'notification-center'
  | 'notification-preferences'
  | 'email-settings'
  | 'sms-settings'

const pageLinks: { key: NotificationPageKey; title: string }[] = [
  { key: 'notification-center', title: 'Notification Center' },
  { key: 'notification-preferences', title: 'Preferences' },
  { key: 'email-settings', title: 'Email Settings' },
  { key: 'sms-settings', title: 'SMS Settings' },
]

const titles: Record<NotificationPageKey, string> = {
  'notification-center': 'Notification Center',
  'notification-preferences': 'Notification Preferences',
  'email-settings': 'Email Settings',
  'sms-settings': 'SMS Settings',
}

const descriptions: Record<NotificationPageKey, string> = {
  'notification-center': 'Review, filter and manage company notifications.',
  'notification-preferences': 'Set your personal notification categories, channels and quiet hours.',
  'email-settings': 'Configure demo email sender details for your company.',
  'sms-settings': 'Configure demo SMS sender details for your company.',
}

const notificationTypes: NotificationType[] = ['info', 'success', 'warning', 'alert']

const typeDetails: Record<NotificationType, { label: string; icon: typeof InfoIcon; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  info: { label: 'Information', icon: InfoIcon, variant: 'secondary' },
  success: { label: 'Success', icon: CheckCircle2Icon, variant: 'default' },
  warning: { label: 'Warning', icon: AlertTriangleIcon, variant: 'outline' },
  alert: { label: 'Alert', icon: SirenIcon, variant: 'destructive' },
}

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]'

function NotificationLayout({ pageKey, children }: { pageKey: NotificationPageKey; children: React.ReactNode }) {
  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title={titles[pageKey]}
        description={descriptions[pageKey]}
        breadcrumbs={[{ label: 'Notifications', href: '/notifications/notification-center' }, { label: titles[pageKey] }]}
      />
      <nav aria-label="Notification pages" className="flex flex-wrap gap-2">
        {pageLinks.map((item) => (
          <Button
            key={item.key}
            nativeButton={false}
            size="sm"
            variant={item.key === pageKey ? 'default' : 'outline'}
            aria-current={item.key === pageKey ? 'page' : undefined}
            render={<Link href={`/notifications/${item.key}`} />}
          >
            {item.title}
          </Button>
        ))}
      </nav>
      {children}
    </div>
  )
}

function AccessDenied() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Access restricted</CardTitle>
        <CardDescription>Your role does not have permission to view this Notifications page.</CardDescription>
      </CardHeader>
    </Card>
  )
}

function TypeBadge({ type }: { type: NotificationType }) {
  const { label, icon: Icon, variant } = typeDetails[type]
  return <Badge variant={variant}><Icon data-icon="inline-start" />{label}</Badge>
}

function NotificationCenter() {
  const { user } = useCurrentUser()
  const allNotifications = useEntityList('notifications')
  const companies = useEntityList('companies').filter(
    (company) => company.isActive && (!user?.companyIds?.length || user.companyIds.includes(company.id)),
  )
  const canView = usePermission('notifications.notification-center.view')
  const canCreate = usePermission('notifications.notification-center.create')
  const canEdit = usePermission('notifications.notification-center.edit')
  const canArchive = usePermission('notifications.notification-center.delete')
  const [companyId, setCompanyId] = useState('all')
  const [readFilter, setReadFilter] = useState<'all' | 'unread' | 'read' | 'archived'>('all')
  const [typeFilter, setTypeFilter] = useState<'all' | NotificationType>('all')
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [notificationType, setNotificationType] = useState<NotificationType>('info')
  const [targetCompanyId, setTargetCompanyId] = useState('')
  const [href, setHref] = useState('')

  const notifications = allNotifications.filter((item) =>
    (!item.companyId || !user?.companyIds?.length || user.companyIds.includes(item.companyId)) &&
    (companyId === 'all' || !item.companyId || item.companyId === companyId),
  )
  const filtered = notifications.filter((item) => {
    const stateMatches = readFilter === 'archived'
      ? !item.isActive
      : item.isActive && (readFilter === 'all' || (readFilter === 'unread' ? !item.read : item.read))
    return stateMatches && (typeFilter === 'all' || item.type === typeFilter)
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const activeFiltered = filtered.filter((item) => item.isActive)
  const unreadCount = notifications.filter((item) => item.isActive && !item.read).length
  const companyNames = new Map(companies.map((company) => [company.id, company.name]))

  function markRead(notification: AppNotification, read: boolean) {
    if (!canEdit) {
      toast.error('You do not have permission to update notifications.')
      return
    }
    const updated = repositories.notifications.update(notification.id, { read })
    if (!updated) {
      toast.error('This notification could not be updated.')
      return
    }
    toast.success(read ? 'Notification marked as read.' : 'Notification marked as unread.')
  }

  function markFilteredRead() {
    if (!canEdit) {
      toast.error('You do not have permission to update notifications.')
      return
    }
    const unreadItems = activeFiltered.filter((item) => !item.read)
    unreadItems.forEach((item) => repositories.notifications.update(item.id, { read: true }))
    toast.success(`${unreadItems.length} notification${unreadItems.length === 1 ? '' : 's'} marked as read.`)
  }

  function archive(notification: AppNotification) {
    if (!canArchive) {
      toast.error('You do not have permission to archive notifications.')
      return
    }
    repositories.notifications.deactivate(notification.id)
    toast.success('Notification archived.')
  }

  function restore(notification: AppNotification) {
    if (!canArchive) {
      toast.error('You do not have permission to restore notifications.')
      return
    }
    repositories.notifications.activate(notification.id)
    toast.success('Notification restored.')
  }

  function createNotification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanTitle = title.trim()
    const cleanMessage = message.trim()
    const cleanHref = href.trim()
    if (!cleanTitle || !cleanMessage) {
      toast.error('Enter both a title and message.')
      return
    }
    if (cleanHref && (!cleanHref.startsWith('/') || cleanHref.startsWith('//'))) {
      toast.error('Notification links must be an internal path beginning with one slash.')
      return
    }
    if (targetCompanyId && !companies.some((company) => company.id === targetCompanyId)) {
      toast.error('Choose a company you are allowed to access.')
      return
    }
    const created = repositories.notifications.create({
      title: cleanTitle,
      message: cleanMessage,
      type: notificationType,
      read: false,
      ...(targetCompanyId ? { companyId: targetCompanyId } : {}),
      ...(cleanHref ? { href: cleanHref } : {}),
    })
    if (!created) {
      toast.error('Could not create the notification.')
      return
    }
    setTitle('')
    setMessage('')
    setHref('')
    toast.success(`Notification ${created.code} created.`)
  }

  const columns: Column<AppNotification>[] = [
    { key: 'date', header: 'Created', value: (row) => row.createdAt, sortable: true, cell: (row) => formatDateTime(row.createdAt) },
    { key: 'title', header: 'Notification', value: (row) => `${row.title} ${row.message}`, sortable: true, cell: (row) => <div className="max-w-xl"><div className="flex flex-wrap items-center gap-2"><span className="font-medium">{row.title}</span>{!row.read && <Badge variant="outline">Unread</Badge>}</div><p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{row.message}</p>{row.href && <p className="mt-1 font-mono text-xs text-muted-foreground">{row.href}</p>}</div> },
    { key: 'type', header: 'Type', value: (row) => row.type, sortable: true, cell: (row) => <TypeBadge type={row.type} /> },
    { key: 'company', header: 'Company', value: (row) => row.companyId ? companyNames.get(row.companyId) ?? '' : 'All companies', cell: (row) => row.companyId ? companyNames.get(row.companyId) ?? 'Unavailable company' : 'All companies' },
    {
      key: 'actions',
      header: 'Actions',
      value: (row) => row.isActive ? (row.read ? 'read' : 'unread') : 'archived',
      cell: (row) => (
        <div className="flex min-w-32 flex-wrap gap-2">
          {row.isActive && canEdit && <Button size="sm" variant="outline" onClick={() => markRead(row, !row.read)}>{row.read ? 'Mark unread' : 'Mark read'}</Button>}
          {row.isActive && canArchive && <Button size="sm" variant="destructive" onClick={() => archive(row)}><Trash2Icon data-icon="inline-start" />Archive</Button>}
          {!row.isActive && canArchive && <Button size="sm" variant="outline" onClick={() => restore(row)}><RotateCcwIcon data-icon="inline-start" />Restore</Button>}
        </div>
      ),
    },
  ]

  if (!canView) return <NotificationLayout pageKey="notification-center"><AccessDenied /></NotificationLayout>
  return (
    <NotificationLayout pageKey="notification-center">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardHeader className="flex flex-row items-center gap-3"><BellIcon className="size-5 text-primary" /><div><CardDescription>Active notifications</CardDescription><CardTitle className="text-2xl">{notifications.filter((item) => item.isActive).length}</CardTitle></div></CardHeader></Card>
        <Card><CardHeader className="flex flex-row items-center gap-3"><MailIcon className="size-5 text-primary" /><div><CardDescription>Unread</CardDescription><CardTitle className="text-2xl">{unreadCount}</CardTitle></div></CardHeader></Card>
        <Card><CardHeader className="flex flex-row items-center gap-3"><Trash2Icon className="size-5 text-primary" /><div><CardDescription>Archived</CardDescription><CardTitle className="text-2xl">{notifications.filter((item) => !item.isActive).length}</CardTitle></div></CardHeader></Card>
      </div>
      {canCreate && (
        <Card>
          <CardHeader><CardTitle>Create notification</CardTitle><CardDescription>Create an in-app notification for all accessible companies or one selected company.</CardDescription></CardHeader>
          <CardContent>
            <form onSubmit={createNotification} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="notification-title">Title</Label><Input id="notification-title" required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="notification-type">Type</Label><select id="notification-type" className={selectClassName} value={notificationType} onChange={(event) => setNotificationType(event.target.value as NotificationType)}>{notificationTypes.map((type) => <option key={type} value={type}>{typeDetails[type].label}</option>)}</select></div>
                <div className="space-y-1.5"><Label htmlFor="notification-company">Target company</Label><select id="notification-company" className={selectClassName} value={targetCompanyId} onChange={(event) => setTargetCompanyId(event.target.value)}><option value="">All accessible companies</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>
                <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="notification-message">Message</Label><Input id="notification-message" required maxLength={500} value={message} onChange={(event) => setMessage(event.target.value)} /></div>
                <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="notification-href">Internal link (optional)</Label><Input id="notification-href" value={href} onChange={(event) => setHref(event.target.value)} placeholder="/reports/report-center" /></div>
              </div>
              <Button type="submit"><SendIcon data-icon="inline-start" />Create notification</Button>
            </form>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader><CardTitle>Notification register</CardTitle><CardDescription>Mark items as read or unread, archive obsolete messages and restore archived notifications.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="notifications-company-filter">Company</Label><select id="notifications-company-filter" className={selectClassName} value={companyId} onChange={(event) => setCompanyId(event.target.value)}><option value="all">All accessible companies</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>
            <div className="space-y-1.5"><Label htmlFor="notifications-status-filter">Status</Label><select id="notifications-status-filter" className={selectClassName} value={readFilter} onChange={(event) => setReadFilter(event.target.value as typeof readFilter)}><option value="all">All active</option><option value="unread">Unread</option><option value="read">Read</option><option value="archived">Archived</option></select></div>
            <div className="space-y-1.5"><Label htmlFor="notifications-type-filter">Type</Label><select id="notifications-type-filter" className={selectClassName} value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as typeof typeFilter)}><option value="all">All types</option>{notificationTypes.map((type) => <option key={type} value={type}>{typeDetails[type].label}</option>)}</select></div>
          </div>
          <DataTable
            rows={filtered}
            columns={columns}
            exportName="notifications"
            searchPlaceholder="Search title, message or company…"
            emptyTitle={readFilter === 'archived' ? 'No archived notifications' : 'No notifications'}
            emptyDescription="Notifications matching these filters will appear here."
            toolbar={<Button variant="outline" size="sm" onClick={markFilteredRead} disabled={!canEdit || activeFiltered.every((item) => item.read)}><CheckCheckIcon data-icon="inline-start" />Mark filtered unread as read</Button>}
          />
        </CardContent>
      </Card>
    </NotificationLayout>
  )
}

const defaultPreference = (userId: string): Omit<NotificationPreference, keyof BaseRecord> => ({
  userId,
  inAppEnabled: true,
  emailEnabled: false,
  smsEnabled: false,
  infoEnabled: true,
  successEnabled: true,
  warningEnabled: true,
  alertEnabled: true,
  digestFrequency: 'instant',
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
})

function NotificationPreferencesPage() {
  const { user } = useCurrentUser()
  const records = useEntityList('notificationPreferences')
  const canView = usePermission('notifications.notification-preferences.view')
  const canEdit = usePermission('notifications.notification-preferences.edit')
  const record = records.find((item) => item.userId === user?.id)
  const [draft, setDraft] = useState<Omit<NotificationPreference, keyof BaseRecord>>(
    defaultPreference(user?.id ?? ''),
  )

  useEffect(() => {
    if (user?.id) setDraft(record ? {
      userId: record.userId,
      inAppEnabled: record.inAppEnabled,
      emailEnabled: record.emailEnabled,
      smsEnabled: record.smsEnabled,
      infoEnabled: record.infoEnabled,
      successEnabled: record.successEnabled,
      warningEnabled: record.warningEnabled,
      alertEnabled: record.alertEnabled,
      digestFrequency: record.digestFrequency,
      quietHoursEnabled: record.quietHoursEnabled,
      quietHoursStart: record.quietHoursStart,
      quietHoursEnd: record.quietHoursEnd,
    } : defaultPreference(user.id))
  }, [user?.id, record?.id, record?.updatedAt])

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user?.id || !canEdit) {
      toast.error('You do not have permission to change notification preferences.')
      return
    }
    const payload = { ...draft, userId: user.id }
    const saved = record
      ? repositories.notificationPreferences.update(record.id, payload)
      : repositories.notificationPreferences.create(payload)
    if (!saved) {
      toast.error('Could not save your notification preferences.')
      return
    }
    toast.success('Notification preferences saved.')
  }

  if (!canView) return <NotificationLayout pageKey="notification-preferences"><AccessDenied /></NotificationLayout>
  const categoryToggles: { key: keyof typeof draft; label: string }[] = [
    { key: 'infoEnabled', label: 'Information' },
    { key: 'successEnabled', label: 'Success and confirmations' },
    { key: 'warningEnabled', label: 'Warnings' },
    { key: 'alertEnabled', label: 'Urgent alerts' },
  ]
  return (
    <NotificationLayout pageKey="notification-preferences">
      <Card>
        <CardHeader><CardTitle>Personal notification preferences</CardTitle><CardDescription>These preferences are saved to this browser’s demo data and apply to your signed-in ERP account.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={save} className="space-y-6">
            <section className="space-y-3">
              <h2 className="text-sm font-semibold">Channels</h2>
              <div className="grid gap-3 sm:grid-cols-3">
                {([
                  ['inAppEnabled', 'In-app notifications'],
                  ['emailEnabled', 'Email notifications'],
                  ['smsEnabled', 'SMS notifications'],
                ] as const).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
                    <input type="checkbox" checked={draft[key]} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.checked }))} className="size-4 accent-primary" disabled={!canEdit} />
                    {label}
                  </label>
                ))}
              </div>
            </section>
            <section className="space-y-3">
              <h2 className="text-sm font-semibold">Notification types</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {categoryToggles.map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
                    <input type="checkbox" checked={draft[key] as boolean} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.checked }))} className="size-4 accent-primary" disabled={!canEdit} />
                    {label}
                  </label>
                ))}
              </div>
            </section>
            <section className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5"><Label htmlFor="notification-digest">Email/SMS digest frequency</Label><select id="notification-digest" className={selectClassName} value={draft.digestFrequency} onChange={(event) => setDraft((current) => ({ ...current, digestFrequency: event.target.value as NotificationDigestFrequency }))} disabled={!canEdit}><option value="instant">Instant</option><option value="daily">Daily</option><option value="weekly">Weekly</option></select></div>
              <label className="flex items-center gap-3 rounded-lg border p-3 text-sm sm:mt-6"><input type="checkbox" checked={draft.quietHoursEnabled} onChange={(event) => setDraft((current) => ({ ...current, quietHoursEnabled: event.target.checked }))} className="size-4 accent-primary" disabled={!canEdit} />Enable quiet hours</label>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label htmlFor="quiet-hours-start">From</Label><Input id="quiet-hours-start" type="time" value={draft.quietHoursStart} onChange={(event) => setDraft((current) => ({ ...current, quietHoursStart: event.target.value }))} disabled={!canEdit || !draft.quietHoursEnabled} /></div>
                <div className="space-y-1.5"><Label htmlFor="quiet-hours-end">Until</Label><Input id="quiet-hours-end" type="time" value={draft.quietHoursEnd} onChange={(event) => setDraft((current) => ({ ...current, quietHoursEnd: event.target.value }))} disabled={!canEdit || !draft.quietHoursEnabled} /></div>
              </div>
            </section>
            <p className="text-xs text-muted-foreground">Email, SMS, digest delivery and quiet-hour enforcement are preference records only; this demo has no background delivery service.</p>
            {canEdit && <Button type="submit"><Settings2Icon data-icon="inline-start" />Save preferences</Button>}
          </form>
        </CardContent>
      </Card>
    </NotificationLayout>
  )
}

type ChannelDraft = Omit<NotificationChannelSettings, keyof BaseRecord>

function ChannelSettingsPage({ channel }: { channel: 'email' | 'sms' }) {
  const { user } = useCurrentUser()
  const companies = useEntityList('companies').filter(
    (company) => company.isActive && (!user?.companyIds?.length || user.companyIds.includes(company.id)),
  )
  const settings = useEntityList('notificationChannelSettings')
  const pageKey = channel === 'email' ? 'email-settings' : 'sms-settings'
  const canView = usePermission(`notifications.${pageKey}.view`)
  const canCreate = usePermission(`notifications.${pageKey}.create`)
  const canEdit = usePermission(`notifications.${pageKey}.edit`)
  const [companyId, setCompanyId] = useState(user?.defaultCompanyId && companies.some((item) => item.id === user.defaultCompanyId) ? user.defaultCompanyId : companies[0]?.id ?? '')
  const record = settings.find((item) => item.companyId === companyId)
  const [draft, setDraft] = useState<ChannelDraft>({
    companyId,
    emailEnabled: false,
    emailFromName: '',
    emailFromAddress: '',
    emailReplyTo: '',
    smsEnabled: false,
    smsSenderId: '',
    smsProvider: '',
  })

  useEffect(() => {
    setDraft(record ? {
      companyId: record.companyId,
      emailEnabled: record.emailEnabled,
      emailFromName: record.emailFromName,
      emailFromAddress: record.emailFromAddress,
      emailReplyTo: record.emailReplyTo,
      smsEnabled: record.smsEnabled,
      smsSenderId: record.smsSenderId,
      smsProvider: record.smsProvider,
    } : {
      companyId,
      emailEnabled: false,
      emailFromName: '',
      emailFromAddress: '',
      emailReplyTo: '',
      smsEnabled: false,
      smsSenderId: '',
      smsProvider: '',
    })
  }, [companyId, record?.id, record?.updatedAt])

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!companyId || !companies.some((company) => company.id === companyId)) {
      toast.error('Select a company you are allowed to manage.')
      return
    }
    if (channel === 'email' && draft.emailEnabled && !draft.emailFromAddress.trim()) {
      toast.error('Enter a sender email address before enabling email notifications.')
      return
    }
    if (channel === 'sms' && draft.smsEnabled && !draft.smsSenderId.trim()) {
      toast.error('Enter a sender ID before enabling SMS notifications.')
      return
    }
    if (!canCreate && !record) {
      toast.error('You do not have permission to create notification channel settings.')
      return
    }
    if (record && !canEdit) {
      toast.error('You do not have permission to edit notification channel settings.')
      return
    }
    const payload = {
      ...draft,
      companyId,
      emailFromName: draft.emailFromName.trim(),
      emailFromAddress: draft.emailFromAddress.trim(),
      emailReplyTo: draft.emailReplyTo.trim(),
      smsSenderId: draft.smsSenderId.trim(),
      smsProvider: draft.smsProvider.trim(),
    }
    const saved = record
      ? repositories.notificationChannelSettings.update(record.id, payload)
      : repositories.notificationChannelSettings.create(payload)
    if (!saved) {
      toast.error('Could not save channel settings.')
      return
    }
    toast.success(`${channel === 'email' ? 'Email' : 'SMS'} settings saved.`)
  }

  if (!canView) return <NotificationLayout pageKey={pageKey}><AccessDenied /></NotificationLayout>
  const emailMode = channel === 'email'
  return (
    <NotificationLayout pageKey={pageKey}>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{emailMode ? <MailIcon className="size-5" /> : <MessageSquareTextIcon className="size-5" />}{emailMode ? 'Company email notifications' : 'Company SMS notifications'}</CardTitle>
          <CardDescription>Select a company and edit its demo sender configuration. This app does not connect to an email or SMS gateway.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-1.5"><Label htmlFor={`${channel}-company`}>Company</Label><select id={`${channel}-company`} className={selectClassName} value={companyId} onChange={(event) => setCompanyId(event.target.value)}>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>
          <form onSubmit={save} className="space-y-5">
            <label className="flex items-center gap-3 rounded-lg border p-3 text-sm">
              <input
                type="checkbox"
                checked={emailMode ? draft.emailEnabled : draft.smsEnabled}
                onChange={(event) => setDraft((current) => ({ ...current, [emailMode ? 'emailEnabled' : 'smsEnabled']: event.target.checked }))}
                className="size-4 accent-primary"
                disabled={!canEdit && !!record || !canCreate && !record}
              />
              Enable {emailMode ? 'email' : 'SMS'} notifications for this company
            </label>
            {emailMode ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5"><Label htmlFor="email-from-name">Sender name</Label><Input id="email-from-name" value={draft.emailFromName} onChange={(event) => setDraft((current) => ({ ...current, emailFromName: event.target.value }))} disabled={!canEdit && !!record || !canCreate && !record} /></div>
                <div className="space-y-1.5"><Label htmlFor="email-from-address">Sender email</Label><Input id="email-from-address" type="email" value={draft.emailFromAddress} onChange={(event) => setDraft((current) => ({ ...current, emailFromAddress: event.target.value }))} disabled={!canEdit && !!record || !canCreate && !record} /></div>
                <div className="space-y-1.5"><Label htmlFor="email-reply-to">Reply-to email</Label><Input id="email-reply-to" type="email" value={draft.emailReplyTo} onChange={(event) => setDraft((current) => ({ ...current, emailReplyTo: event.target.value }))} disabled={!canEdit && !!record || !canCreate && !record} /></div>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5"><Label htmlFor="sms-sender-id">Sender ID</Label><Input id="sms-sender-id" value={draft.smsSenderId} onChange={(event) => setDraft((current) => ({ ...current, smsSenderId: event.target.value }))} disabled={!canEdit && !!record || !canCreate && !record} /></div>
                <div className="space-y-1.5"><Label htmlFor="sms-provider">Provider / gateway name</Label><Input id="sms-provider" value={draft.smsProvider} onChange={(event) => setDraft((current) => ({ ...current, smsProvider: event.target.value }))} disabled={!canEdit && !!record || !canCreate && !record} placeholder="Example: Local SMS Gateway" /></div>
              </div>
            )}
            {canEdit || (canCreate && !record) ? <Button type="submit"><Settings2Icon data-icon="inline-start" />Save {emailMode ? 'email' : 'SMS'} settings</Button> : null}
          </form>
          <div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
            This stores configuration for demo display only. No messages are sent, no provider credentials are stored, and enabling this option does not start delivery.
          </div>
        </CardContent>
      </Card>
    </NotificationLayout>
  )
}

export function NotificationPages({ pageKey }: { pageKey: NotificationPageKey }) {
  if (pageKey === 'notification-center') return <NotificationCenter />
  if (pageKey === 'notification-preferences') return <NotificationPreferencesPage />
  if (pageKey === 'email-settings') return <ChannelSettingsPage channel="email" />
  return <ChannelSettingsPage channel="sms" />
}

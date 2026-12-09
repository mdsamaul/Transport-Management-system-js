'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import {
  ActivityIcon,
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  Clock3Icon,
  FileClockIcon,
  LockKeyholeIcon,
  ShieldCheckIcon,
  UnlockKeyholeIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column } from '@/components/erp/data-table'
import { PageHeader } from '@/components/erp/page-header'
import { useSession } from '@/lib/auth/session'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { useCurrentUser, usePermission } from '@/lib/auth/permissions'
import { sanitizeAuditChanges } from '@/lib/data/audit'
import { repositories, useEntityList } from '@/lib/data/repository'
import { useDb } from '@/lib/data/store'
import type { AuditAction, AuditEvent, BaseRecord, EntityData, EntityKey, OrganizationSetup, SecuritySettings } from '@/lib/data/types'
import { formatDateTime } from '@/lib/format'

export type AuditSecurityPageKey =
  | 'audit-dashboard'
  | 'data-change-history'
  | 'period-lock'
  | 'security-settings'

const pageLinks: { key: AuditSecurityPageKey; title: string }[] = [
  { key: 'audit-dashboard', title: 'Audit Dashboard' },
  { key: 'data-change-history', title: 'Data Change History' },
  { key: 'period-lock', title: 'Financial Period Lock' },
  { key: 'security-settings', title: 'Security Settings' },
]

const titles: Record<AuditSecurityPageKey, string> = {
  'audit-dashboard': 'Audit Dashboard',
  'data-change-history': 'Data Change History',
  'period-lock': 'Financial Period Lock',
  'security-settings': 'Security Settings',
}

const descriptions: Record<AuditSecurityPageKey, string> = {
  'audit-dashboard': 'Monitor recorded changes, sign-in activity and accounting period controls.',
  'data-change-history': 'Search and export auditable changes and authentication events.',
  'period-lock': 'Close reconciled accounting periods and prevent new postings to closed dates.',
  'security-settings': 'Configure demo sign-in lockout and automatic session expiry.',
}

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]'

const auditActions: AuditAction[] = [
  'create',
  'update',
  'activate',
  'deactivate',
  'login',
  'logout',
  'login-failed',
  'login-locked',
  'reset',
]

const actionLabels: Record<AuditAction, string> = {
  create: 'Created',
  update: 'Updated',
  activate: 'Activated',
  deactivate: 'Deactivated',
  login: 'Signed in',
  logout: 'Signed out',
  'login-failed': 'Sign-in failed',
  'login-locked': 'Lockout started',
  reset: 'Reset',
}

function AuditLayout({ pageKey, children }: { pageKey: AuditSecurityPageKey; children: React.ReactNode }) {
  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title={titles[pageKey]}
        description={descriptions[pageKey]}
        breadcrumbs={[{ label: 'Audit & Security', href: '/audit-security/audit-dashboard' }, { label: titles[pageKey] }]}
      />
      <nav aria-label="Audit and security pages" className="flex flex-wrap gap-2">
        {pageLinks.map((item) => (
          <Button
            key={item.key}
            nativeButton={false}
            size="sm"
            variant={item.key === pageKey ? 'default' : 'outline'}
            aria-current={item.key === pageKey ? 'page' : undefined}
            render={<Link href={`/audit-security/${item.key}`} />}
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
        <CardDescription>Your role does not have permission to view this Audit &amp; Security page.</CardDescription>
      </CardHeader>
    </Card>
  )
}

function visibleAuditEvents(events: AuditEvent[], data: EntityData, user: ReturnType<typeof useCurrentUser>['user']) {
  if (!user?.companyIds.length) return events
  const branchesById = new Map(data.branches.map((branch) => [branch.id, branch.companyId]))

  return events.filter((event) => {
    if (event.entity === 'authentication') {
      const subject = data.users.find((record) => record.id === event.recordId)
      return subject
        ? subject.companyIds.some((companyId) => user.companyIds.includes(companyId))
        : user.roleId === 'role_super_admin'
    }
    if (!Object.prototype.hasOwnProperty.call(data, event.entity)) return user.roleId === 'role_super_admin'

    const records = data[event.entity as EntityKey] as BaseRecord[]
    const record = records.find((item) => item.id === event.recordId) as
      | (BaseRecord & { branchId?: string; companyId?: string; companyIds?: string[] })
      | undefined
    if (!record) return user.roleId === 'role_super_admin'
    if (event.entity === 'companies') return user.companyIds.includes(record.id)
    if (record.companyId) return user.companyIds.includes(record.companyId)
    if (record.companyIds) return record.companyIds.some((companyId) => user.companyIds.includes(companyId))
    if (record.branchId) return user.companyIds.includes(branchesById.get(record.branchId) ?? '')
    return user.roleId === 'role_super_admin'
  })
}

function eventValue(value: unknown): string {
  if (value === undefined) return '—'
  if (value === null) return 'null'
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value)
}

function eventChangesSummary(event: AuditEvent): string {
  const changes = sanitizeAuditChanges(event.changes)
  if (!changes || !Object.keys(changes).length) return 'No field-level values recorded'
  return Object.entries(changes)
    .map(([field, change]) => `${field}: ${eventValue(change.before)} → ${eventValue(change.after)}`)
    .join('; ')
}

function AuditDashboard() {
  const { user } = useCurrentUser()
  const canView = usePermission('audit-security.audit-dashboard.view')
  const data = useDb((state) => state.data)
  const allEvents = useDb((state) => state.audit)
  const events = useMemo(() => visibleAuditEvents(allEvents, data, user), [allEvents, data, user])
  const periods = data.organizationSetups.filter(
    (period) => period.kind === 'accounting-period'
      && (!user?.companyIds.length || user.companyIds.includes(period.companyId)),
  )
  const recent = [...events].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8)
  const today = new Date().toISOString().slice(0, 10)
  const todayEvents = events.filter((event) => event.at.startsWith(today)).length
  const loginEvents = events.filter((event) => ['login', 'logout'].includes(event.action)).length
  const securityEvents = events.filter((event) => ['login-failed', 'login-locked'].includes(event.action)).length
  const writeEvents = events.filter((event) => ['create', 'update', 'activate', 'deactivate', 'reset'].includes(event.action)).length
  const lockedPeriods = periods.filter((period) => period.status === 'closed').length

  const columns: Column<AuditEvent>[] = [
    { key: 'at', header: 'Time', value: (row) => row.at, sortable: true, cell: (row) => formatDateTime(row.at) },
    { key: 'actor', header: 'Actor', value: (row) => row.actor, sortable: true, cell: (row) => row.actor },
    { key: 'action', header: 'Action', value: (row) => actionLabels[row.action], cell: (row) => <Badge variant={row.action === 'login-failed' || row.action === 'login-locked' ? 'destructive' : 'outline'}>{actionLabels[row.action]}</Badge> },
    { key: 'entity', header: 'Area', value: (row) => row.entity, cell: (row) => row.entity },
    { key: 'record', header: 'Record', value: (row) => row.recordId, cell: (row) => <span className="font-mono text-xs">{row.recordId}</span> },
  ]

  if (!canView) return <AuditLayout pageKey="audit-dashboard"><AccessDenied /></AuditLayout>
  return (
    <AuditLayout pageKey="audit-dashboard">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Recorded events" value={events.length} note="Available audit history" icon={<ActivityIcon />} />
        <MetricCard label="Events today" value={todayEvents} note={today} icon={<Clock3Icon />} />
        <MetricCard label="Data changes" value={writeEvents} note="Create, update and status changes" icon={<FileClockIcon />} />
        <MetricCard label="Sign-in activity" value={loginEvents} note="Successful sign-ins and sign-outs" icon={<ShieldCheckIcon />} />
        <MetricCard label="Security events" value={securityEvents} note="Failed sign-ins and lockouts" icon={<AlertTriangleIcon />} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.6fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            <CardDescription>The latest events visible to your assigned companies.</CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              rows={recent}
              columns={columns}
              pageSize={8}
              searchPlaceholder="Search recent activity"
              emptyTitle="No audit events recorded"
              emptyDescription="Sign-ins and data changes will appear here as they occur."
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Control status</CardTitle>
            <CardDescription>Accounting periods use the same closure state as voucher posting.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between gap-3 rounded-md border p-3">
              <span className="text-sm">Configured periods</span>
              <Badge variant="outline">{periods.length}</Badge>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-md border p-3">
              <span className="text-sm">Closed periods</span>
              <Badge variant={lockedPeriods ? 'secondary' : 'outline'}>{lockedPeriods}</Badge>
            </div>
            <Button nativeButton={false} variant="outline" className="w-full" render={<Link href="/audit-security/period-lock" />}>
              Review period locks <ArrowUpRightIcon data-icon="inline-end" />
            </Button>
            <Button nativeButton={false} variant="outline" className="w-full" render={<Link href="/audit-security/data-change-history" />}>
              Search audit history <ArrowUpRightIcon data-icon="inline-end" />
            </Button>
          </CardContent>
        </Card>
      </div>
    </AuditLayout>
  )
}

function MetricCard({ label, value, note, icon }: { label: string; value: number; note: string; icon: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="space-y-1">
          <CardDescription>{label}</CardDescription>
          <CardTitle className="text-2xl tabular-nums">{value}</CardTitle>
        </div>
        <span className="text-primary">{icon}</span>
      </CardHeader>
      <CardContent className="pt-0 text-xs text-muted-foreground">{note}</CardContent>
    </Card>
  )
}

function DataChangeHistory() {
  const { user } = useCurrentUser()
  const canView = usePermission('audit-security.data-change-history.view')
  const data = useDb((state) => state.data)
  const allEvents = useDb((state) => state.audit)
  const events = useMemo(
    () => visibleAuditEvents(allEvents, data, user).sort((a, b) => b.at.localeCompare(a.at)),
    [allEvents, data, user],
  )
  const [actionFilter, setActionFilter] = useState('all')
  const [entityFilter, setEntityFilter] = useState('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const entityNames = [...new Set(events.map((event) => event.entity))].sort()
  const filtered = events.filter((event) =>
    (actionFilter === 'all' || event.action === actionFilter)
    && (entityFilter === 'all' || event.entity === entityFilter)
    && (!fromDate || event.at.slice(0, 10) >= fromDate)
    && (!toDate || event.at.slice(0, 10) <= toDate),
  )

  const columns: Column<AuditEvent>[] = [
    { key: 'at', header: 'Time', value: (row) => row.at, sortable: true, cell: (row) => formatDateTime(row.at) },
    { key: 'actor', header: 'Actor', value: (row) => row.actor, sortable: true, cell: (row) => row.actor },
    { key: 'action', header: 'Action', value: (row) => actionLabels[row.action], cell: (row) => <Badge variant={row.action === 'login-failed' || row.action === 'login-locked' ? 'destructive' : 'outline'}>{actionLabels[row.action]}</Badge> },
    { key: 'entity', header: 'Area', value: (row) => row.entity, sortable: true, cell: (row) => row.entity },
    { key: 'recordId', header: 'Record ID', value: (row) => row.recordId, cell: (row) => <span className="font-mono text-xs">{row.recordId}</span> },
    {
      key: 'changes',
      header: 'Changes',
      value: eventChangesSummary,
      cell: (row) => {
        const changes = sanitizeAuditChanges(row.changes)
        if (!changes || !Object.keys(changes).length) return <span className="text-muted-foreground">—</span>
        return (
          <details className="max-w-md">
            <summary className="cursor-pointer text-sm">{Object.keys(changes).length} field(s)</summary>
            <dl className="mt-2 space-y-1 text-xs">
              {Object.entries(changes).map(([field, change]) => (
                <div key={field} className="grid grid-cols-[minmax(80px,0.5fr)_minmax(0,1fr)] gap-2">
                  <dt className="font-medium">{field}</dt>
                  <dd className="break-all text-muted-foreground">{eventValue(change.before)} → {eventValue(change.after)}</dd>
                </div>
              ))}
            </dl>
          </details>
        )
      },
    },
  ]

  if (!canView) return <AuditLayout pageKey="data-change-history"><AccessDenied /></AuditLayout>
  return (
    <AuditLayout pageKey="data-change-history">
      <Card>
        <CardHeader>
          <CardTitle>Filter audit events</CardTitle>
          <CardDescription>Filters apply to the currently accessible audit history; CSV export contains the filtered rows.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="audit-action-filter">Action</Label>
            <select id="audit-action-filter" className={selectClassName} value={actionFilter} onChange={(event) => setActionFilter(event.target.value)}>
              <option value="all">All actions</option>
              {auditActions.map((action) => <option key={action} value={action}>{actionLabels[action]}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-entity-filter">Area</Label>
            <select id="audit-entity-filter" className={selectClassName} value={entityFilter} onChange={(event) => setEntityFilter(event.target.value)}>
              <option value="all">All areas</option>
              {entityNames.map((entity) => <option key={entity} value={entity}>{entity}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-from-date">From</Label>
            <input id="audit-from-date" className={selectClassName} type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-to-date">To</Label>
            <input id="audit-to-date" className={selectClassName} type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Audit event register</CardTitle>
          <CardDescription>{filtered.length} event(s) match the selected filters. Sensitive field values are masked.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={filtered}
            columns={columns}
            pageSize={15}
            exportName="audit-history"
            searchPlaceholder="Search actor, record or changes"
            emptyTitle="No matching audit events"
            emptyDescription="Adjust the filters or make changes in another module."
          />
        </CardContent>
      </Card>
    </AuditLayout>
  )
}

function PeriodLock() {
  const { user } = useCurrentUser()
  const canView = usePermission('audit-security.period-lock.view')
  const canEdit = usePermission('audit-security.period-lock.edit')
  const companies = useEntityList('companies')
  const periods = useEntityList('organizationSetups').filter(
    (period) => period.kind === 'accounting-period'
      && (!user?.companyIds.length || user.companyIds.includes(period.companyId)),
  )
  const vouchers = useEntityList('journalVouchers').filter(
    (voucher) => !user?.companyIds.length || user.companyIds.includes(voucher.companyId),
  )
  const companiesById = new Map(companies.map((company) => [company.id, company.name]))
  const sortedPeriods = [...periods].sort((a, b) =>
    (b.startDate ?? '').localeCompare(a.startDate ?? '') || a.name.localeCompare(b.name),
  )

  function draftCount(period: OrganizationSetup) {
    return vouchers.filter((voucher) =>
      voucher.isActive
      && voucher.companyId === period.companyId
      && voucher.voucherStatus === 'draft'
      && voucher.voucherDate >= (period.startDate ?? '')
      && voucher.voucherDate <= (period.endDate ?? ''),
    ).length
  }

  function setPeriodLocked(period: OrganizationSetup, locked: boolean) {
    if (!canEdit) {
      toast.error('You do not have permission to change accounting period locks.')
      return
    }
    if (!period.isActive) {
      toast.error('Inactive accounting periods cannot be locked or reopened.')
      return
    }
    if (locked && (!period.startDate || !period.endDate)) {
      toast.error('A period must have a start date and end date before it can be locked.')
      return
    }
    if (locked && draftCount(period) > 0) {
      toast.error('Post or void all draft vouchers in this period before locking it.')
      return
    }
    const updated = repositories.organizationSetups.update(period.id, { status: locked ? 'closed' : 'active' })
    if (!updated) {
      toast.error('The accounting period could not be updated.')
      return
    }
    toast.success(locked ? `${period.name} locked.` : `${period.name} reopened.`)
  }

  const columns: Column<OrganizationSetup>[] = [
    { key: 'name', header: 'Accounting period', value: (row) => row.name, sortable: true, cell: (row) => <div><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{row.startDate || 'No start date'} – {row.endDate || 'No end date'}</p></div> },
    { key: 'company', header: 'Company', value: (row) => companiesById.get(row.companyId) ?? 'Unknown company', sortable: true, cell: (row) => companiesById.get(row.companyId) ?? 'Unknown company' },
    { key: 'drafts', header: 'Draft vouchers', value: draftCount, align: 'right', sortable: true, cell: (row) => draftCount(row) },
    {
      key: 'status',
      header: 'Status',
      value: (row) => !row.isActive ? 'inactive' : row.status === 'closed' ? 'locked' : 'open',
      cell: (row) => <Badge variant={!row.isActive ? 'secondary' : row.status === 'closed' ? 'destructive' : 'outline'}>{!row.isActive ? 'Inactive' : row.status === 'closed' ? 'Locked' : 'Open'}</Badge>,
    },
    {
      key: 'action',
      header: 'Action',
      cell: (row) => row.isActive ? (
        row.status === 'closed'
          ? <Button size="sm" variant="outline" onClick={() => setPeriodLocked(row, false)} disabled={!canEdit}><UnlockKeyholeIcon data-icon="inline-start" />Reopen</Button>
          : <Button size="sm" variant="outline" onClick={() => setPeriodLocked(row, true)} disabled={!canEdit}><LockKeyholeIcon data-icon="inline-start" />Lock period</Button>
      ) : <span className="text-xs text-muted-foreground">Activate period first</span>,
    },
  ]

  if (!canView) return <AuditLayout pageKey="period-lock"><AccessDenied /></AuditLayout>
  return (
    <AuditLayout pageKey="period-lock">
      <Card>
        <CardHeader>
          <CardTitle>Posting control</CardTitle>
          <CardDescription>Closing a configured period blocks posting new vouchers dated within it. Draft vouchers must be posted or voided first.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">{periods.filter((period) => period.status === 'closed').length} locked of {periods.length} configured periods.</p>
          <Button nativeButton={false} variant="outline" render={<Link href="/organization/accounting-periods" />}>
            Configure accounting periods <ArrowUpRightIcon data-icon="inline-end" />
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Accounting period register</CardTitle><CardDescription>Lock and reopen actions are recorded in Data Change History.</CardDescription></CardHeader>
        <CardContent>
          <DataTable
            rows={sortedPeriods}
            columns={columns}
            exportName="accounting-period-locks"
            searchPlaceholder="Search periods or companies"
            emptyTitle="No accounting periods configured"
            emptyDescription="Configure financial periods before using period locks."
          />
        </CardContent>
      </Card>
    </AuditLayout>
  )
}

function SecuritySettingsPage() {
  const { user } = useCurrentUser()
  const canView = usePermission('audit-security.security-settings.view')
  const canEdit = usePermission('audit-security.security-settings.edit') && user?.roleId === 'role_super_admin'
  const settings = useDb((state) => state.securitySettings)
  const loginAttempts = useSession((state) => state.failedLoginAttempts)
  const failedLoginAttempts = Object.values(loginAttempts).filter((attempt) => (attempt.lockedUntil ?? 0) > Date.now()).length
  const [draft, setDraft] = useState<SecuritySettings>(settings)

  useEffect(() => setDraft(settings), [settings])

  function saveSettings() {
    if (!canEdit) {
      toast.error('Only a Super Administrator can change system-wide security settings.')
      return
    }
    const allowed = {
      maxFailedLoginAttempts: [3, 5, 10],
      loginLockoutMinutes: [5, 15, 30],
      sessionTimeoutMinutes: [15, 30, 60, 120],
    }
    if (
      !allowed.maxFailedLoginAttempts.includes(draft.maxFailedLoginAttempts)
      || !allowed.loginLockoutMinutes.includes(draft.loginLockoutMinutes)
      || !allowed.sessionTimeoutMinutes.includes(draft.sessionTimeoutMinutes)
    ) {
      toast.error('Choose values from the available security policy options.')
      return
    }
    const changes = Object.fromEntries(
      Object.keys(draft).map((key) => [
        key,
        {
          before: settings[key as keyof SecuritySettings],
          after: draft[key as keyof SecuritySettings],
        },
      ]),
    )
    const state = useDb.getState()
    state.setSecuritySettings(draft)
    state.logAudit({
      entity: 'securitySettings',
      recordId: 'global',
      action: 'update',
      actor: user?.name ?? 'Unknown administrator',
      changes,
    })
    toast.success('Security settings saved.')
  }

  if (!canView) return <AuditLayout pageKey="security-settings"><AccessDenied /></AuditLayout>
  return (
    <AuditLayout pageKey="security-settings">
      <Card className="border-warning/40">
        <CardHeader className="flex flex-row items-start gap-3">
          <AlertTriangleIcon className="mt-0.5 size-5 shrink-0 text-warning" />
          <div className="space-y-1">
            <CardTitle>Demo-mode security controls</CardTitle>
            <CardDescription>
              These controls apply to this browser-based demo only. Authentication and audit data are stored locally;
              production systems require server-side identity, access checks and tamper-resistant logs.
            </CardDescription>
          </div>
        </CardHeader>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(280px,0.7fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Sign-in and session policy</CardTitle>
            <CardDescription>Failed sign-ins are rate-limited per active demo account. Idle staff sessions are signed out automatically.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="max-login-attempts">Failed attempts before lockout</Label>
                <select
                  id="max-login-attempts"
                  className={selectClassName}
                  value={draft.maxFailedLoginAttempts}
                  onChange={(event) => setDraft((current) => ({ ...current, maxFailedLoginAttempts: Number(event.target.value) }))}
                  disabled={!canEdit}
                >
                  {[3, 5, 10].map((value) => <option key={value} value={value}>{value} attempts</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="login-lockout-minutes">Temporary lockout</Label>
                <select
                  id="login-lockout-minutes"
                  className={selectClassName}
                  value={draft.loginLockoutMinutes}
                  onChange={(event) => setDraft((current) => ({ ...current, loginLockoutMinutes: Number(event.target.value) }))}
                  disabled={!canEdit}
                >
                  {[5, 15, 30].map((value) => <option key={value} value={value}>{value} minutes</option>)}
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="session-timeout-minutes">Inactive session timeout</Label>
                <select
                  id="session-timeout-minutes"
                  className={selectClassName}
                  value={draft.sessionTimeoutMinutes}
                  onChange={(event) => setDraft((current) => ({ ...current, sessionTimeoutMinutes: Number(event.target.value) }))}
                  disabled={!canEdit}
                >
                  {[15, 30, 60, 120].map((value) => <option key={value} value={value}>{value} minutes</option>)}
                </select>
              </div>
            </div>
            <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">
                {failedLoginAttempts} active temporary lockout(s). Lockout attempts are recorded in audit history.
              </p>
              {canEdit && <Button onClick={saveSettings}><CheckCircle2Icon data-icon="inline-start" />Save security settings</Button>}
            </div>
            {!canEdit && <p className="text-xs text-muted-foreground">System-wide policy changes are restricted to the Super Administrator.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Active controls</CardTitle>
            <CardDescription>Applied by the demo sign-in flow and ERP shell.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <ControlStatus label="Failed sign-in lockout" value={`${settings.maxFailedLoginAttempts} attempts / ${settings.loginLockoutMinutes} min`} />
            <ControlStatus label="Idle session expiry" value={`${settings.sessionTimeoutMinutes} min`} />
            <ControlStatus label="Sign-in and data-change audit" value="Enabled" />
            <ControlStatus label="Sensitive audit values" value="Redacted" />
            <p className="pt-2 text-xs leading-relaxed text-muted-foreground">
              Demo passwords and browser storage are not suitable for real accounts or production security.
            </p>
          </CardContent>
        </Card>
      </div>
    </AuditLayout>
  )
}

function ControlStatus({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border p-3">
      <span className="text-sm">{label}</span>
      <Badge variant="outline">{value}</Badge>
    </div>
  )
}

export function AuditSecurityPages({ pageKey }: { pageKey: AuditSecurityPageKey }) {
  if (pageKey === 'audit-dashboard') return <AuditDashboard />
  if (pageKey === 'data-change-history') return <DataChangeHistory />
  if (pageKey === 'period-lock') return <PeriodLock />
  return <SecuritySettingsPage />
}

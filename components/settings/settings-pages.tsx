'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState, type ChangeEvent } from 'react'
import {
  ArrowUpRightIcon,
  CheckCircle2Icon,
  DownloadIcon,
  FileInputIcon,
  GlobeIcon,
  PlugZapIcon,
  RotateCcwIcon,
  ShieldAlertIcon,
  Trash2Icon,
} from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column } from '@/components/erp/data-table'
import { PageHeader } from '@/components/erp/page-header'
import { OrganizationPages } from '@/components/organization/organization-pages'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useCurrentUser, usePermission } from '@/lib/auth/permissions'
import { useSession } from '@/lib/auth/session'
import { sanitizeAuditChanges } from '@/lib/data/audit'
import { replaceLocalDatabase } from '@/lib/data/local-database-sync'
import { repositories, useEntityList } from '@/lib/data/repository'
import { useDb } from '@/lib/data/store'
import type {
  AuditEvent,
  BaseRecord,
  EntityData,
  MasterDataKind,
  MasterDataRecord,
  MonthlyMetric,
  OrganizationSetup,
  SecuritySettings,
  TripStatusSnapshot,
} from '@/lib/data/types'
import { usePreferences } from '@/lib/preferences'
import { formatDateTime, type NumberGrouping } from '@/lib/format'

export type SettingsPageKey =
  | 'general-settings'
  | 'numbering-settings'
  | 'integrations'
  | 'data-import'
  | 'reset-demo-data'

const pageLinks: { key: SettingsPageKey; title: string }[] = [
  { key: 'general-settings', title: 'General Settings' },
  { key: 'numbering-settings', title: 'Numbering Settings' },
  { key: 'integrations', title: 'Integrations' },
  { key: 'data-import', title: 'Data Import' },
  { key: 'reset-demo-data', title: 'Reset Demo Data' },
]

const titles: Record<SettingsPageKey, string> = {
  'general-settings': 'General Settings',
  'numbering-settings': 'Numbering Settings',
  integrations: 'Integrations',
  'data-import': 'Data Import',
  'reset-demo-data': 'Reset Demo Data',
}

const descriptions: Record<SettingsPageKey, string> = {
  'general-settings': 'Set your display preferences and active company context.',
  'numbering-settings': 'Review document-number rules shared with Organization settings.',
  integrations: 'Review configured demo channels and internal module connections.',
  'data-import': 'Back up the local JSON database or import master-data rows from a validated CSV file.',
  'reset-demo-data': 'Add sample data without removing existing records or restore the seeded demo workspace.',
}

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]'

function SettingsLayout({ pageKey, children }: { pageKey: SettingsPageKey; children: React.ReactNode }) {
  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title={titles[pageKey]}
        description={descriptions[pageKey]}
        breadcrumbs={[{ label: 'Settings & Integrations', href: '/settings/general-settings' }, { label: titles[pageKey] }]}
      />
      <nav aria-label="Settings pages" className="flex flex-wrap gap-2">
        {pageLinks.map((item) => (
          <Button
            key={item.key}
            nativeButton={false}
            size="sm"
            variant={item.key === pageKey ? 'default' : 'outline'}
            aria-current={item.key === pageKey ? 'page' : undefined}
            render={<Link href={`/settings/${item.key}`} />}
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
        <CardDescription>Your role does not have permission to view this Settings page.</CardDescription>
      </CardHeader>
    </Card>
  )
}

function GeneralSettings() {
  const { user } = useCurrentUser()
  const canView = usePermission('settings.general-settings.view')
  const companies = useEntityList('companies').filter(
    (company) => company.isActive && (!user?.companyIds.length || user.companyIds.includes(company.id)),
  )
  const activeCompanyId = useSession((state) => state.activeCompanyId)
  const setCompany = useSession((state) => state.setCompany)
  const language = usePreferences((state) => state.language)
  const setLanguage = usePreferences((state) => state.setLanguage)
  const numberGrouping = usePreferences((state) => state.numberGrouping)
  const setNumberGrouping = usePreferences((state) => state.setNumberGrouping)
  const selectedCompany = companies.find((company) => company.id === activeCompanyId)

  if (!canView) return <SettingsLayout pageKey="general-settings"><AccessDenied /></SettingsLayout>
  return (
    <SettingsLayout pageKey="general-settings">
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Workspace preferences</CardTitle>
            <CardDescription>These preferences are saved in this browser and apply to your current workspace.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settings-language">Language</Label>
              <select
                id="settings-language"
                className={selectClassName}
                value={language}
                onChange={(event) => {
                  setLanguage(event.target.value as 'en' | 'bn')
                  toast.success('Language preference updated.')
                }}
              >
                <option value="en">English</option>
                <option value="bn">বাংলা</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="settings-number-grouping">Number grouping</Label>
              <select
                id="settings-number-grouping"
                className={selectClassName}
                value={numberGrouping}
                onChange={(event) => {
                  setNumberGrouping(event.target.value as NumberGrouping)
                  toast.success('Number format preference updated.')
                }}
              >
                <option value="international">International (1,234,567)</option>
                <option value="lakh">South Asian (12,34,567)</option>
              </select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="settings-active-company">Active company</Label>
              <select
                id="settings-active-company"
                className={selectClassName}
                value={activeCompanyId ?? ''}
                onChange={(event) => {
                  if (!companies.some((company) => company.id === event.target.value)) {
                    toast.error('Choose a company assigned to your account.')
                    return
                  }
                  setCompany(event.target.value)
                  toast.success('Active company updated.')
                }}
              >
                {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
              </select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Company profile</CardTitle>
            <CardDescription>Legal entity and accounting identity for the active company.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {selectedCompany ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <ReadOnlyField label="Company" value={selectedCompany.name} />
                <ReadOnlyField label="Legal name" value={selectedCompany.legalName} />
                <ReadOnlyField label="Base currency" value={selectedCompany.baseCurrency} />
                <ReadOnlyField label="City" value={selectedCompany.city} />
                <ReadOnlyField label="Email" value={selectedCompany.email} />
                <ReadOnlyField label="Phone" value={selectedCompany.phone} />
              </div>
            ) : <p className="text-sm text-muted-foreground">No active company is available for this account.</p>}
            <Button nativeButton={false} variant="outline" render={<Link href="/organization/company-list" />}>
              Manage company records <ArrowUpRightIcon data-icon="inline-end" />
            </Button>
          </CardContent>
        </Card>
      </div>
    </SettingsLayout>
  )
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 break-words text-sm font-medium">{value || '—'}</p>
    </div>
  )
}

function NumberingSettings() {
  const canView = usePermission('settings.numbering-settings.view')
  const { user } = useCurrentUser()
  const companies = useEntityList('companies')
  const rules = useEntityList('organizationSetups').filter(
    (record) => record.kind === 'document-numbering'
      && (!user?.companyIds.length || user.companyIds.includes(record.companyId)),
  )
  const companyNames = new Map(companies.map((company) => [company.id, company.name]))

  const columns: Column<OrganizationSetup>[] = [
    { key: 'name', header: 'Rule', value: (row) => `${row.name} ${row.prefix ?? ''}`, sortable: true, cell: (row) => <div><p className="font-medium">{row.name}</p><p className="font-mono text-xs text-muted-foreground">{row.documentType || 'Document'} · {row.prefix}</p></div> },
    { key: 'company', header: 'Company', value: (row) => companyNames.get(row.companyId) ?? 'Unknown company', sortable: true, cell: (row) => companyNames.get(row.companyId) ?? 'Unknown company' },
    { key: 'format', header: 'Next format', value: (row) => `${row.prefix ?? ''} ${row.padding ?? ''} ${row.nextNumber ?? ''}`, cell: (row) => <span className="font-mono">{row.prefix}-{String(row.nextNumber ?? '1').padStart(Number(row.padding ?? '5'), '0')}</span> },
    { key: 'resetFrequency', header: 'Reset frequency', value: (row) => row.resetFrequency ?? 'Annually', cell: (row) => row.resetFrequency ?? 'Annually' },
    { key: 'status', header: 'Status', value: (row) => row.isActive ? 'Active' : 'Inactive', cell: (row) => <Badge variant={row.isActive ? 'default' : 'secondary'}>{row.isActive ? 'Active' : 'Inactive'}</Badge> },
  ]

  if (!canView) return <SettingsLayout pageKey="numbering-settings"><AccessDenied /></SettingsLayout>
  return (
    <SettingsLayout pageKey="numbering-settings">
      <Card>
        <CardHeader>
          <CardTitle>Document number rules</CardTitle>
          <CardDescription>These are the same rules used by bookings, vouchers, expenses and other document workflows.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">The Organization module is the single source of truth for rule validation and editing.</p>
          <Button nativeButton={false} render={<Link href="/organization/document-numbering" />}>
            Configure numbering rules <ArrowUpRightIcon data-icon="inline-end" />
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Current rules</CardTitle><CardDescription>{rules.length} rule(s) available to your assigned companies.</CardDescription></CardHeader>
        <CardContent>
          <DataTable
            rows={rules}
            columns={columns}
            exportName="document-numbering-settings"
            searchPlaceholder="Search rule, company or prefix"
            emptyTitle="No numbering rules configured"
            emptyDescription="Add a rule in Organization → Document Numbering."
          />
        </CardContent>
      </Card>
    </SettingsLayout>
  )
}

interface IntegrationRow {
  id: string
  name: string
  companyName: string
  status: string
  details: string
  href: string
}

function Integrations() {
  const canView = usePermission('settings.integrations.view')
  const { user } = useCurrentUser()
  const companies = useEntityList('companies').filter(
    (company) => company.isActive && (!user?.companyIds.length || user.companyIds.includes(company.id)),
  )
  const channelSettings = useEntityList('notificationChannelSettings')
  const portalSettings = useEntityList('portalSettings')

  const rows: IntegrationRow[] = companies.flatMap((company) => {
    const channel = channelSettings.find((item) => item.companyId === company.id && item.isActive)
    const portal = portalSettings.find((item) => item.companyId === company.id && item.isActive)
    return [
      {
        id: `${company.id}-email`,
        name: 'Email notifications',
        companyName: company.name,
        status: channel?.emailEnabled && channel.emailFromAddress ? 'Configured (demo)' : 'Not configured',
        details: channel?.emailFromAddress ? `Sender: ${channel.emailFromAddress}` : 'No sender address configured',
        href: '/notifications/email-settings',
      },
      {
        id: `${company.id}-sms`,
        name: 'SMS notifications',
        companyName: company.name,
        status: channel?.smsEnabled && channel.smsSenderId ? 'Configured (demo)' : 'Not configured',
        details: channel?.smsSenderId ? `Sender ID: ${channel.smsSenderId} · ${channel.smsProvider || 'Provider not set'}` : 'No SMS sender configured',
        href: '/notifications/sms-settings',
      },
      {
        id: `${company.id}-portal`,
        name: 'Customer Portal',
        companyName: company.name,
        status: portal?.portalEnabled ? 'Enabled (demo)' : 'Disabled',
        details: portal ? 'Portal requests and tracking are handled by local demo data' : 'Portal settings have not been created',
        href: '/customer-portal/portal-settings',
      },
      {
        id: `${company.id}-accounting`,
        name: 'Accounting ledger',
        companyName: company.name,
        status: 'Local module',
        details: 'Journal vouchers and reports use the local ERP store; external posting is not configured',
        href: '/accounting/general-ledger',
      },
      {
        id: `${company.id}-gps`,
        name: 'GPS tracking feed',
        companyName: company.name,
        status: 'Local demo feed',
        details: 'Vehicle positions and geofences use seeded/browser-local data; no external telematics provider is connected',
        href: '/gps-tracking/tracking-dashboard',
      },
    ]
  })

  const columns: Column<IntegrationRow>[] = [
    { key: 'name', header: 'Integration', value: (row) => row.name, sortable: true, cell: (row) => <span className="font-medium">{row.name}</span> },
    { key: 'company', header: 'Company', value: (row) => row.companyName, sortable: true, cell: (row) => row.companyName },
    { key: 'status', header: 'Status', value: (row) => row.status, cell: (row) => <Badge variant={row.status.includes('Not configured') || row.status === 'Disabled' ? 'secondary' : 'outline'}>{row.status}</Badge> },
    { key: 'details', header: 'Details', value: (row) => row.details, cell: (row) => <span className="text-sm text-muted-foreground">{row.details}</span> },
    { key: 'action', header: 'Configuration', cell: (row) => <Button size="sm" variant="outline" nativeButton={false} render={<Link href={row.href} />}>Open</Button> },
  ]

  if (!canView) return <SettingsLayout pageKey="integrations"><AccessDenied /></SettingsLayout>
  return (
    <SettingsLayout pageKey="integrations">
      <Card className="border-warning/40">
        <CardHeader className="flex flex-row items-start gap-3">
          <PlugZapIcon className="mt-0.5 size-5 shrink-0 text-warning" />
          <div className="space-y-1">
            <CardTitle>Demo integration status</CardTitle>
            <CardDescription>Email and SMS settings are configuration-only: this app sends no messages and makes no external provider calls. GPS locations and ledger data are local demo records.</CardDescription>
          </div>
        </CardHeader>
      </Card>
      <Card>
        <CardHeader><CardTitle>Connected services</CardTitle><CardDescription>Open each module to configure its existing local settings.</CardDescription></CardHeader>
        <CardContent>
          <DataTable
            rows={rows}
            columns={columns}
            searchPlaceholder="Search integrations or companies"
            emptyTitle="No company integrations available"
            emptyDescription="Your user account has no accessible active companies."
          />
        </CardContent>
      </Card>
    </SettingsLayout>
  )
}

const masterDataKinds: MasterDataKind[] = [
  'customers',
  'suppliers',
  'vehicle-types',
  'locations',
  'routes',
  'payment-methods',
  'expense-categories',
]

const csvColumns = [
  'kind',
  'name',
  'companyId',
  'description',
  'recordType',
  'contactPerson',
  'phone',
  'email',
  'address',
  'city',
  'region',
  'postalCode',
  'taxId',
  'creditLimit',
  'creditDays',
  'paymentTerm',
  'bodyType',
  'capacityKg',
  'capacityVolume',
  'originLocationId',
  'destinationLocationId',
  'distanceKm',
  'estimatedHours',
  'tollCost',
  'methodType',
  'accountCode',
  'taxType',
  'isDirectCost',
  'isDefault',
] as const

type MasterDataImport = Omit<MasterDataRecord, keyof BaseRecord>

interface ImportPreviewRow {
  id: string
  line: number
  record: MasterDataImport | null
  errors: string[]
}

const workspaceBackupFormat = 'transport-erp-workspace-backup'
const maxWorkspaceBackupBytes = 50 * 1024 * 1024

interface WorkspaceBackup {
  format: typeof workspaceBackupFormat
  version: 1
  exportedAt: string
  data: EntityData
  metrics: MonthlyMetric[]
  tripStatus: TripStatusSnapshot[]
  counters: Record<string, number>
  audit: AuditEvent[]
  securitySettings: SecuritySettings
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasStringFields(record: Record<string, unknown>, fields: string[]) {
  return fields.every((field) => typeof record[field] === 'string')
}

function isWorkspaceBackup(value: unknown, expectedEntityKeys: string[]): value is WorkspaceBackup {
  if (
    !isObjectRecord(value) ||
    value.format !== workspaceBackupFormat ||
    value.version !== 1 ||
    typeof value.exportedAt !== 'string' ||
    !isObjectRecord(value.data) ||
    !Array.isArray(value.metrics) ||
    !Array.isArray(value.tripStatus) ||
    !isObjectRecord(value.counters) ||
    !Array.isArray(value.audit) ||
    !isObjectRecord(value.securitySettings)
  ) return false

  const data = value.data
  const dataKeys = Object.keys(data)
  if (
    dataKeys.length !== expectedEntityKeys.length ||
    expectedEntityKeys.some((key) => !Object.prototype.hasOwnProperty.call(data, key))
  ) return false

  const validEntityData = expectedEntityKeys.every((key) => {
    const records = data[key]
    if (!Array.isArray(records)) return false
    const ids = new Set<string>()
    return records.every((record) => {
      if (!isObjectRecord(record) || typeof record.id !== 'string' || !record.id.trim() || ids.has(record.id)) return false
      ids.add(record.id)
      return true
    })
  })
  const validMetrics = value.metrics.every((metric) =>
    isObjectRecord(metric) &&
    hasStringFields(metric, ['branchId', 'month', 'revenue', 'directCost', 'indirectCost']) &&
    ['trips', 'bookings', 'deliveries', 'onTimeDeliveries'].every((field) =>
      typeof metric[field] === 'number' && Number.isFinite(metric[field]),
    ),
  )
  const validTripStatus = value.tripStatus.every((snapshot) =>
    isObjectRecord(snapshot) &&
    typeof snapshot.branchId === 'string' &&
    ['planned', 'dispatched', 'inTransit', 'delayed', 'delivered'].every((field) =>
      typeof snapshot[field] === 'number' && Number.isFinite(snapshot[field]),
    ),
  )
  const validCounters = Object.values(value.counters).every((count) =>
    typeof count === 'number' && Number.isInteger(count) && count >= 0,
  )
  const auditActions = ['create', 'update', 'activate', 'deactivate', 'login', 'logout', 'login-failed', 'login-locked', 'reset']
  const validAudit = value.audit.every((event) =>
    isObjectRecord(event) &&
    hasStringFields(event, ['id', 'entity', 'recordId', 'actor', 'at']) &&
    typeof event.action === 'string' &&
    auditActions.includes(event.action),
  )
  const settings = value.securitySettings
  const validSecuritySettings = ['maxFailedLoginAttempts', 'loginLockoutMinutes', 'sessionTimeoutMinutes'].every((field) =>
    typeof settings[field] === 'number' && Number.isFinite(settings[field]) && settings[field] >= 0,
  )

  return validEntityData && validMetrics && validTripStatus && validCounters && validAudit && validSecuritySettings
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"'
        index += 1
      } else if (character === '"') {
        const nextCharacter = text[index + 1]
        if (nextCharacter && nextCharacter !== ',' && nextCharacter !== '\n' && nextCharacter !== '\r') {
          throw new Error('CSV has unexpected text after a quoted field.')
        }
        quoted = false
      } else {
        field += character
      }
      continue
    }

    if (character === '"') {
      if (field) throw new Error('CSV contains a quote inside an unquoted field.')
      quoted = true
    } else if (character === ',') {
      row.push(field)
      field = ''
    } else if (character === '\n' || character === '\r') {
      row.push(field)
      if (row.some((cell) => cell.trim())) rows.push(row)
      row = []
      field = ''
      if (character === '\r' && text[index + 1] === '\n') index += 1
    } else {
      field += character
    }
  }
  if (quoted) throw new Error('CSV has an unclosed quoted field.')
  if (field || row.length) {
    row.push(field)
    if (row.some((cell) => cell.trim())) rows.push(row)
  }
  return rows
}

function parseMasterDataImport(
  text: string,
  companies: { id: string; isActive: boolean }[],
  existingRecords: MasterDataRecord[],
): ImportPreviewRow[] {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''))
  if (rows.length < 2) throw new Error('The CSV must include a header and at least one data row.')

  const knownColumns = new Map(csvColumns.map((column) => [column.toLowerCase(), column]))
  const headers = rows[0].map((header) => knownColumns.get(header.trim().toLowerCase()) ?? '')
  if (headers.some((header) => !header)) throw new Error('CSV contains an unsupported column name.')
  if (new Set(headers).size !== headers.length) throw new Error('CSV contains duplicate column names.')
  if (!headers.includes('kind') || !headers.includes('name')) {
    throw new Error('CSV must include the required kind and name columns.')
  }

  const companyIds = new Set(companies.filter((company) => company.isActive).map((company) => company.id))
  const seen = new Set<string>()
  const preview: ImportPreviewRow[] = []
  rows.slice(1).forEach((cells, index) => {
    if (!cells.some((cell) => cell.trim())) return
    const values = Object.fromEntries(headers.map((header, cellIndex) => [header, cells[cellIndex]?.trim() ?? '']))
    const value = (key: string) => String(values[key] ?? '')
    const kind = value('kind') as MasterDataKind
    const name = value('name')
    const companyId = value('companyId')
    const errors: string[] = []
    if (cells.length > headers.length) errors.push('row has more values than the CSV header')
    if (!masterDataKinds.includes(kind)) errors.push(`kind must be one of: ${masterDataKinds.join(', ')}`)
    if (!name) errors.push('name is required')
    if (companyId && !companyIds.has(companyId)) errors.push('companyId must be an active company you can access')
    const email = value('email')
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('email is invalid')

    const numericFields = ['creditLimit', 'creditDays', 'capacityKg', 'capacityVolume', 'distanceKm', 'estimatedHours', 'tollCost']
    numericFields.forEach((field) => {
      const input = value(field)
      if (input && (!Number.isFinite(Number(input)) || Number(input) < 0)) errors.push(`${field} must be a non-negative number`)
    })
    const parseBoolean = (field: 'isDirectCost' | 'isDefault'): boolean | undefined => {
      const input = value(field).toLowerCase()
      if (!input) return undefined
      if (['true', 'yes', '1'].includes(input)) return true
      if (['false', 'no', '0'].includes(input)) return false
      errors.push(`${field} must be true/false, yes/no or 1/0`)
      return undefined
    }
    const isDirectCost = parseBoolean('isDirectCost')
    const isDefault = parseBoolean('isDefault')
    const duplicateKey = `${kind}:${companyId}:${name.toLowerCase()}`
    if (name && (seen.has(duplicateKey) || existingRecords.some((record) =>
      record.isActive
      && record.kind === kind
      && record.name.trim().toLowerCase() === name.toLowerCase()
      && (record.companyId ?? '') === companyId,
    ))) errors.push('an active record with this kind, company and name already exists')
    if (name && !errors.length) seen.add(duplicateKey)

    const record: MasterDataImport = {
      kind,
      name,
      ...(companyId ? { companyId } : {}),
      ...(value('description') ? { description: value('description') } : {}),
      ...(value('recordType') ? { recordType: value('recordType') } : {}),
      ...(value('contactPerson') ? { contactPerson: value('contactPerson') } : {}),
      ...(value('phone') ? { phone: value('phone') } : {}),
      ...(email ? { email } : {}),
      ...(value('address') ? { address: value('address') } : {}),
      ...(value('city') ? { city: value('city') } : {}),
      ...(value('region') ? { region: value('region') } : {}),
      ...(value('postalCode') ? { postalCode: value('postalCode') } : {}),
      ...(value('taxId') ? { taxId: value('taxId') } : {}),
      ...(value('creditLimit') ? { creditLimit: value('creditLimit') } : {}),
      ...(value('creditDays') ? { creditDays: value('creditDays') } : {}),
      ...(value('paymentTerm') ? { paymentTerm: value('paymentTerm') } : {}),
      ...(value('bodyType') ? { bodyType: value('bodyType') } : {}),
      ...(value('capacityKg') ? { capacityKg: value('capacityKg') } : {}),
      ...(value('capacityVolume') ? { capacityVolume: value('capacityVolume') } : {}),
      ...(value('originLocationId') ? { originLocationId: value('originLocationId') } : {}),
      ...(value('destinationLocationId') ? { destinationLocationId: value('destinationLocationId') } : {}),
      ...(value('distanceKm') ? { distanceKm: value('distanceKm') } : {}),
      ...(value('estimatedHours') ? { estimatedHours: value('estimatedHours') } : {}),
      ...(value('tollCost') ? { tollCost: value('tollCost') } : {}),
      ...(value('methodType') ? { methodType: value('methodType') } : {}),
      ...(value('accountCode') ? { accountCode: value('accountCode') } : {}),
      ...(value('taxType') ? { taxType: value('taxType') } : {}),
      ...(isDirectCost !== undefined ? { isDirectCost } : {}),
      ...(isDefault !== undefined ? { isDefault } : {}),
    }

    preview.push({ id: `csv-row-${index + 2}`, line: index + 2, record, errors })
  })
  if (!preview.length) throw new Error('The CSV contains no non-empty data rows.')
  return preview
}

function DataImport() {
  const { user } = useCurrentUser()
  const router = useRouter()
  const canView = usePermission('settings.data-import.view')
  const canCreate = usePermission('settings.data-import.create')
  const canExport = usePermission('settings.data-import.export')
  const canRestore = canCreate && user?.roleId === 'role_super_admin'
  const companies = useEntityList('companies').filter(
    (company) => company.isActive && (!user?.companyIds.length || user.companyIds.includes(company.id)),
  )
  const masterData = useEntityList('masterData')
  const [preview, setPreview] = useState<ImportPreviewRow[]>([])
  const [fileName, setFileName] = useState('')
  const [fileError, setFileError] = useState('')
  const [workspaceBackup, setWorkspaceBackup] = useState<{ fileName: string; backup: WorkspaceBackup } | null>(null)
  const [workspaceBackupError, setWorkspaceBackupError] = useState('')
  const [restoreConfirmation, setRestoreConfirmation] = useState('')
  const validCount = preview.filter((row) => row.record && !row.errors.length).length
  const invalidCount = preview.length - validCount

  function downloadWorkspaceBackup() {
    if (!canExport) {
      toast.error('You do not have permission to export workspace data.')
      return
    }
    const state = useDb.getState()
    const backup: WorkspaceBackup = {
      format: workspaceBackupFormat,
      version: 1,
      exportedAt: new Date().toISOString(),
      data: state.data,
      metrics: state.metrics,
      tripStatus: state.tripStatus,
      counters: state.counters,
      audit: state.audit,
      securitySettings: state.securitySettings,
    }
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `transport-erp-backup-${new Date().toISOString().slice(0, 10)}.json`
    anchor.click()
    URL.revokeObjectURL(url)
    toast.success('Full workspace backup downloaded.')
  }

  async function readWorkspaceBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    setWorkspaceBackup(null)
    setWorkspaceBackupError('')
    setRestoreConfirmation('')
    if (!file) return
    if (file.size > maxWorkspaceBackupBytes) {
      setWorkspaceBackupError('Backup file is too large. The maximum supported size is 50 MB.')
      return
    }
    if (!file.name.toLowerCase().endsWith('.json')) {
      setWorkspaceBackupError('Choose a .json workspace backup file.')
      return
    }
    try {
      const parsed: unknown = JSON.parse(await file.text())
      const expectedEntityKeys = Object.keys(useDb.getState().data)
      if (!isWorkspaceBackup(parsed, expectedEntityKeys)) {
        throw new Error('This file is not a valid or supported Transport ERP workspace backup.')
      }
      setWorkspaceBackup({ fileName: file.name, backup: parsed })
    } catch (error) {
      setWorkspaceBackupError(error instanceof Error ? error.message : 'The backup file could not be read.')
    }
  }

  async function restoreWorkspaceBackup() {
    if (!canRestore) {
      toast.error('Only a Super Administrator with import permission can restore a full workspace backup.')
      return
    }
    if (!workspaceBackup || restoreConfirmation !== 'RESTORE WORKSPACE') {
      toast.error('Choose a valid backup and type RESTORE WORKSPACE to confirm.')
      return
    }

    const backup = workspaceBackup.backup
    useDb.setState({
      data: backup.data,
      metrics: backup.metrics,
      tripStatus: backup.tripStatus,
      counters: backup.counters,
      audit: backup.audit.map((event) => ({
        ...event,
        changes: sanitizeAuditChanges(event.changes),
      })),
      securitySettings: backup.securitySettings,
    })
    useDb.getState().logAudit({
      entity: 'system',
      recordId: 'workspace-backup',
      action: 'update',
      actor: user.name,
    })
    try {
      await replaceLocalDatabase()
    } catch (error) {
      toast.error(
        `Backup was loaded in this browser but could not be saved to this PC's JSON database: ${
          error instanceof Error ? error.message : 'An unexpected storage error occurred.'
        }`,
      )
      return
    }
    useSession.getState().logout()
    useSession.setState({ portalEmail: null, portalUserId: null, failedLoginAttempts: {} })
    toast.success('Workspace backup restored. Sign in again to continue.')
    router.replace('/login')
  }

  async function readCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    setPreview([])
    setFileError('')
    setFileName(file?.name ?? '')
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setFileError('Choose a .csv file.')
      return
    }
    try {
      const parsed = parseMasterDataImport(await file.text(), companies, masterData)
      setPreview(parsed)
    } catch (error) {
      setFileError(error instanceof Error ? error.message : 'The CSV file could not be read.')
    }
  }

  function downloadTemplate() {
    const example = [
      csvColumns.join(','),
      'customers,Example Customer,cmp_001,Sample customer row,Company,Accounts Team,01700000000,accounts@example.test,1 Example Road,Dhaka,Dhaka,1200,TAX-001,0,0,Cash,,,,,,,,,,,,',
    ].join('\r\n')
    const blob = new Blob([`\uFEFF${example}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'master-data-import-template.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  function importValidRows() {
    if (!canCreate) {
      toast.error('You do not have permission to import master data.')
      return
    }
    if (!validCount) {
      toast.error('There are no valid rows ready to import.')
      return
    }
    let imported = 0
    let skipped = 0
    try {
      for (const row of preview) {
        if (!row.record || row.errors.length) {
          skipped += 1
          continue
        }
        const duplicate = repositories.masterData.list().some((record) =>
          record.isActive
          && record.kind === row.record?.kind
          && record.name.trim().toLowerCase() === row.record?.name.toLowerCase()
          && (record.companyId ?? '') === (row.record?.companyId ?? ''),
        )
        if (duplicate) {
          skipped += 1
          continue
        }
        repositories.masterData.create(row.record)
        imported += 1
      }
    } catch (error) {
      toast.error(
        `Import stopped after ${imported} record(s): ${
          error instanceof Error ? error.message : 'An unexpected storage error occurred.'
        }`,
      )
      setPreview([])
      setFileName('')
      return
    }
    setPreview([])
    setFileName('')
    toast.success(`${imported} master-data record(s) imported; ${skipped} row(s) skipped.`)
  }

  const columns: Column<ImportPreviewRow>[] = [
    { key: 'line', header: 'CSV row', value: (row) => row.line, sortable: true, cell: (row) => row.line },
    { key: 'kind', header: 'Kind', value: (row) => row.record?.kind ?? '', cell: (row) => row.record?.kind ?? '—' },
    { key: 'name', header: 'Name', value: (row) => row.record?.name ?? '', cell: (row) => row.record?.name ?? '—' },
    { key: 'company', header: 'Company ID', value: (row) => row.record?.companyId ?? '', cell: (row) => row.record?.companyId ?? '—' },
    { key: 'status', header: 'Validation', value: (row) => row.errors.join('; '), cell: (row) => row.errors.length ? <span className="text-sm text-destructive">{row.errors.join('; ')}</span> : <Badge variant="outline">Ready</Badge> },
  ]

  if (!canView) return <SettingsLayout pageKey="data-import"><AccessDenied /></SettingsLayout>
  return (
    <SettingsLayout pageKey="data-import">
      <Card className="border-primary/30">
        <CardHeader>
          <CardTitle>Full workspace backup</CardTitle>
          <CardDescription>
            The app saves ERP records and settings to <code>.local-data/transport-erp-db.json</code> on this PC, shared by every browser using this local app. You can also download a backup file.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm">
            The local database and backups are plain JSON, not encrypted. Anyone with access to the project folder can read them. Restoring replaces all ERP data on this PC for every browser using this local app, including users, roles, bookings, finance records and audit history.
          </div>
          <Button type="button" variant="outline" onClick={downloadWorkspaceBackup} disabled={!canExport}>
            <DownloadIcon data-icon="inline-start" />Download full JSON backup
          </Button>
          {!canExport && <p className="text-xs text-muted-foreground">Your role cannot export workspace data.</p>}
          {canRestore ? (
            <div className="space-y-3 rounded-md border p-4">
              <div className="space-y-1.5">
                <Label htmlFor="workspace-backup-json">Workspace backup file</Label>
                <Input id="workspace-backup-json" type="file" accept=".json,application/json" onChange={readWorkspaceBackup} />
              </div>
              {workspaceBackupError && <p role="alert" className="text-sm text-destructive">{workspaceBackupError}</p>}
              {workspaceBackup && (
                <div className="space-y-3">
                  <p className="text-sm">
                    Ready: <strong>{workspaceBackup.fileName}</strong> · {Object.values(workspaceBackup.backup.data).reduce((total, records) => total + records.length, 0).toLocaleString()} records · exported {formatDateTime(workspaceBackup.backup.exportedAt)}
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="workspace-restore-confirmation">Type RESTORE WORKSPACE to replace this browser&apos;s data</Label>
                    <Input
                      id="workspace-restore-confirmation"
                      value={restoreConfirmation}
                      onChange={(event) => setRestoreConfirmation(event.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={restoreWorkspaceBackup}
                    disabled={restoreConfirmation !== 'RESTORE WORKSPACE'}
                  >
                    <FileInputIcon data-icon="inline-start" />Restore full workspace
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Only a Super Administrator with import permission can restore a full workspace backup.</p>
          )}
          <p className="text-xs text-muted-foreground">
            The backup does not transfer your signed-in session. After restore, sign in again using an account included in the backup.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Master-data CSV import</CardTitle>
          <CardDescription>Imports customers, suppliers, routes, locations, vehicle types, payment methods and expense categories.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={downloadTemplate}><DownloadIcon data-icon="inline-start" />Download CSV template</Button>
            <Button type="button" variant="outline" nativeButton={false} render={<Link href="/master-data/master-hub" />}>Open Master Data</Button>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="master-data-csv">CSV file</Label>
            <Input id="master-data-csv" type="file" accept=".csv,text/csv" onChange={readCsv} />
            {fileName && <p className="text-xs text-muted-foreground">Selected: {fileName}</p>}
          </div>
          {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
          <p className="text-xs leading-relaxed text-muted-foreground">
            Required columns: <code>kind</code> and <code>name</code>. Optional company IDs must belong to an active company you can access.
            Rows are previewed and checked for malformed values and duplicates before any import occurs.
          </p>
        </CardContent>
      </Card>

      {preview.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Import preview</CardTitle>
            <CardDescription>{validCount} ready · {invalidCount} invalid or duplicate. Invalid rows are skipped; ready rows are rechecked before creation.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <DataTable
              rows={preview}
              columns={columns}
              pageSize={10}
              searchPlaceholder="Search import preview"
              emptyTitle="No import rows"
              emptyDescription="Select another CSV file."
            />
            <Button onClick={importValidRows} disabled={!canCreate || !validCount}>
              <FileInputIcon data-icon="inline-start" />Import {validCount} valid row(s)
            </Button>
            {!canCreate && <p className="text-xs text-muted-foreground">Your role can view the preview but cannot import records.</p>}
          </CardContent>
        </Card>
      )}
    </SettingsLayout>
  )
}

function ResetDemoData() {
  const { user } = useCurrentUser()
  const router = useRouter()
  const canView = usePermission('settings.reset-demo-data.view')
  const canReset = usePermission('settings.reset-demo-data.delete') && user?.roleId === 'role_super_admin'
  const mergeDemoData = useDb((state) => state.mergeDemoData)
  const data = useDb((state) => state.data)
  const [confirmation, setConfirmation] = useState('')
  const recordCount = useMemo(
    () => Object.values(data).reduce((total, records) => total + records.length, 0),
    [data],
  )

  function loadSampleData() {
    if (!canReset || !user) {
      toast.error('Only the Super Administrator can load demo sample data.')
      return
    }
    const added = mergeDemoData()
    if (added === 0) {
      toast.info('The sample records are already loaded.')
      return
    }
    useDb.getState().logAudit({
      entity: 'system',
      recordId: 'demo-sample-data',
      action: 'create',
      actor: user.name,
    })
    toast.success(`${added} sample records added. Your existing records were kept; saving locally...`)
  }

  async function reset() {
    if (!canReset) {
      toast.error('Only the Super Administrator can reset the complete demo workspace.')
      return
    }
    if (confirmation !== 'RESET DEMO DATA') {
      toast.error('Type RESET DEMO DATA exactly to confirm.')
      return
    }
    useDb.getState().resetDemoData()
    useDb.getState().logAudit({
      entity: 'system',
      recordId: 'demo-workspace',
      action: 'reset',
      actor: user.name,
    })
    try {
      await replaceLocalDatabase()
    } catch (error) {
      toast.error(
        `Demo data was reset in this browser but could not be saved to this PC's JSON database: ${
          error instanceof Error ? error.message : 'An unexpected storage error occurred.'
        }`,
      )
      return
    }
    useSession.getState().logout()
    useSession.setState({ portalEmail: null, portalUserId: null, failedLoginAttempts: {} })
    toast.success('Demo data restored. Sign in again to continue.')
    router.replace('/login')
  }

  if (!canView) return <SettingsLayout pageKey="reset-demo-data"><AccessDenied /></SettingsLayout>
  return (
    <SettingsLayout pageKey="reset-demo-data">
      <Card className="border-destructive/40">
        <CardHeader className="flex flex-row items-start gap-3">
          <ShieldAlertIcon className="mt-0.5 size-5 shrink-0 text-destructive" />
          <div className="space-y-1">
            <CardTitle>Destructive workspace reset</CardTitle>
            <CardDescription>
              This replaces the JSON database on this PC, clearing demo records, audit history, imported data and security settings before restoring the seeded workspace.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <ResetSummary label="Stored records" value={recordCount} />
            <ResetSummary label="Audit events" value={useDb.getState().audit.length} />
            <ResetSummary label="Active companies" value={useEntityList('companies').filter((company) => company.isActive).length} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reset-confirmation">Type RESET DEMO DATA to continue</Label>
            <Input
              id="reset-confirmation"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              disabled={!canReset}
            />
          </div>
          {canReset ? (
            <Button variant="destructive" onClick={reset} disabled={confirmation !== 'RESET DEMO DATA'}>
              <Trash2Icon data-icon="inline-start" />Reset demo workspace
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">Only the Super Administrator can reset the complete demo workspace.</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Bangladesh sample data</CardTitle>
          <CardDescription>
            Add linked customer, sales, booking, fleet, accounting, procurement, HR and operations examples. Existing records are preserved.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {canReset ? (
            <Button variant="outline" onClick={loadSampleData}>
              <FileInputIcon data-icon="inline-start" />Load sample data
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">Only the Super Administrator can load demo sample data.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline"><RotateCcwIcon data-icon="inline-start" />Seeded company and branch records</Badge>
            <Badge variant="outline"><CheckCircle2Icon data-icon="inline-start" />Sales, bookings and delivery workflows</Badge>
            <Badge variant="outline"><GlobeIcon data-icon="inline-start" />Bangladesh locations and BDT amounts</Badge>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>After reset</CardTitle><CardDescription>The seeded demo accounts and sample companies are restored.</CardDescription></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge variant="outline"><RotateCcwIcon data-icon="inline-start" />Seeded company and branch records</Badge>
          <Badge variant="outline"><CheckCircle2Icon data-icon="inline-start" />Default policies and numbering counters</Badge>
          <Badge variant="outline"><GlobeIcon data-icon="inline-start" />Demo portal and notification settings</Badge>
        </CardContent>
      </Card>
    </SettingsLayout>
  )
}

function ResetSummary({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
    </div>
  )
}

export function SettingsPages({ pageKey }: { pageKey: SettingsPageKey }) {
  if (pageKey === 'general-settings') return <GeneralSettings />
  if (pageKey === 'numbering-settings') return <NumberingSettings />
  if (pageKey === 'integrations') return <Integrations />
  if (pageKey === 'data-import') return <DataImport />
  return <ResetDemoData />
}

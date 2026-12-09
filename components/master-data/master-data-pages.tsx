'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import {
  ArrowUpRightIcon,
  CheckCircle2Icon,
  DatabaseIcon,
  EditIcon,
  SaveIcon,
  XIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column } from '@/components/erp/data-table'
import { PageHeader } from '@/components/erp/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/lib/auth/permissions'
import { repositories, useEntityList } from '@/lib/data/repository'
import type { MasterDataKind, MasterDataRecord } from '@/lib/data/types'

type MasterDataPageKey =
  | 'master-hub'
  | 'customers'
  | 'suppliers'
  | 'vehicle-types'
  | 'locations'
  | 'routes'
  | 'payment-methods'
  | 'expense-categories'

type Draft = {
  name: string
  companyId: string
  description: string
  recordType: string
  contactPerson: string
  phone: string
  email: string
  address: string
  city: string
  region: string
  postalCode: string
  taxId: string
  creditLimit: string
  creditDays: string
  paymentTerm: string
  bodyType: string
  capacityKg: string
  capacityVolume: string
  originLocationId: string
  destinationLocationId: string
  distanceKm: string
  estimatedHours: string
  tollCost: string
  methodType: string
  accountCode: string
  taxType: string
  isDirectCost: boolean
  isDefault: boolean
}

type FieldKey = Exclude<keyof Draft, 'companyId'>
type FieldOption = string | { value: string; label: string }
type MasterDataField = {
  key: FieldKey
  label: string
  type?: 'text' | 'email' | 'number' | 'textarea' | 'select' | 'checkbox'
  options?: FieldOption[]
  required?: boolean
  min?: string
  step?: string
  placeholder?: string
}

type MasterDataConfig = {
  kind: MasterDataKind
  title: string
  description: string
  fields: MasterDataField[]
  detail: (record: MasterDataRecord, locations: MasterDataRecord[]) => string
}

const configs: Partial<Record<MasterDataPageKey, MasterDataConfig>> = {
  customers: {
    kind: 'customers',
    title: 'Customers',
    description: 'Manage customer identity, contacts, credit terms and tax references.',
    fields: [
      { key: 'name', label: 'Customer name', required: true, placeholder: 'Company or customer name' },
      { key: 'recordType', label: 'Customer type', type: 'select', required: true, options: ['Company', 'Individual'] },
      { key: 'contactPerson', label: 'Contact person', placeholder: 'Primary contact name' },
      { key: 'phone', label: 'Phone' },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'taxId', label: 'Tax ID / TIN' },
      { key: 'creditLimit', label: 'Credit limit', type: 'number', min: '0', step: '0.01' },
      { key: 'paymentTerm', label: 'Payment term', type: 'select', options: ['Prepaid', 'Collect', 'Credit'] },
      { key: 'creditDays', label: 'Credit days', type: 'number', min: '0', step: '1', placeholder: 'Default: 30 days' },
      { key: 'address', label: 'Address', type: 'textarea' },
      { key: 'city', label: 'City' },
    ],
    detail: (r) => [r.contactPerson, r.phone, r.email].filter(Boolean).join(' · ') || r.recordType || '—',
  },
  suppliers: {
    kind: 'suppliers',
    title: 'Suppliers',
    description: 'Maintain supplier contacts, locations and tax details for purchasing and operations.',
    fields: [
      { key: 'name', label: 'Supplier name', required: true, placeholder: 'Supplier or service provider' },
      { key: 'recordType', label: 'Supplier type', type: 'select', required: true, options: ['Transport', 'Fuel', 'Maintenance', 'Warehouse', 'Other'] },
      { key: 'contactPerson', label: 'Contact person' },
      { key: 'phone', label: 'Phone' },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'taxId', label: 'Tax ID / TIN' },
      { key: 'paymentTerm', label: 'Payment term', type: 'select', options: ['Immediate', '7 days', '15 days', '30 days', 'Other'] },
      { key: 'address', label: 'Address', type: 'textarea' },
      { key: 'city', label: 'City' },
    ],
    detail: (r) => [r.contactPerson, r.phone, r.email].filter(Boolean).join(' · ') || r.recordType || '—',
  },
  'vehicle-types': {
    kind: 'vehicle-types',
    title: 'Vehicle Types',
    description: 'Set up vehicle classes, body styles and load capacities for transport planning.',
    fields: [
      { key: 'name', label: 'Vehicle type', required: true, placeholder: 'e.g. 10-Wheeler Truck' },
      { key: 'bodyType', label: 'Body type', type: 'select', required: true, options: ['Covered', 'Open', 'Container', 'Flatbed', 'Refrigerated', 'Mini truck', 'Other'] },
      { key: 'capacityKg', label: 'Payload capacity (kg)', type: 'number', min: '0', step: '0.01' },
      { key: 'capacityVolume', label: 'Cargo volume (m³)', type: 'number', min: '0', step: '0.01' },
      { key: 'description', label: 'Notes', type: 'textarea' },
    ],
    detail: (r) => [r.bodyType, r.capacityKg ? `${r.capacityKg} kg` : '', r.capacityVolume ? `${r.capacityVolume} m³` : ''].filter(Boolean).join(' · ') || '—',
  },
  locations: {
    kind: 'locations',
    title: 'Locations',
    description: 'Maintain reusable city, depot, warehouse, port and customer-site addresses.',
    fields: [
      { key: 'name', label: 'Location name', required: true, placeholder: 'e.g. Dhaka Head Office' },
      { key: 'recordType', label: 'Location type', type: 'select', required: true, options: ['City', 'Depot', 'Warehouse', 'Port', 'Border', 'Customer site', 'Supplier site', 'Other'] },
      { key: 'city', label: 'City', required: true },
      { key: 'region', label: 'District / region' },
      { key: 'postalCode', label: 'Postal code' },
      { key: 'address', label: 'Street address', type: 'textarea' },
      { key: 'description', label: 'Notes', type: 'textarea' },
    ],
    detail: (r) => [r.recordType, r.city, r.region].filter(Boolean).join(' · ') || '—',
  },
  routes: {
    kind: 'routes',
    title: 'Routes',
    description: 'Define standard transport lanes using saved locations and estimated distance and costs.',
    fields: [
      { key: 'name', label: 'Route name', required: true, placeholder: 'e.g. Dhaka to Chattogram' },
      { key: 'originLocationId', label: 'Origin', type: 'select', required: true, options: [] },
      { key: 'destinationLocationId', label: 'Destination', type: 'select', required: true, options: [] },
      { key: 'distanceKm', label: 'Distance (km)', type: 'number', min: '0.01', step: '0.01' },
      { key: 'estimatedHours', label: 'Estimated duration (hours)', type: 'number', min: '0.01', step: '0.01' },
      { key: 'tollCost', label: 'Typical toll / road fee', type: 'number', min: '0', step: '0.01' },
      { key: 'description', label: 'Notes', type: 'textarea' },
    ],
    detail: (r, locations) => {
      const origin = locations.find((location) => location.id === r.originLocationId)?.name
      const destination = locations.find((location) => location.id === r.destinationLocationId)?.name
      return [origin && destination ? `${origin} → ${destination}` : '', r.distanceKm ? `${r.distanceKm} km` : '', r.estimatedHours ? `${r.estimatedHours} h` : ''].filter(Boolean).join(' · ') || '—'
    },
  },
  'payment-methods': {
    kind: 'payment-methods',
    title: 'Payment Methods',
    description: 'Configure payment options available to booking, expense and settlement workflows.',
    fields: [
      { key: 'name', label: 'Payment method', required: true, placeholder: 'e.g. Bank transfer' },
      { key: 'methodType', label: 'Method type', type: 'select', required: true, options: ['Cash', 'Bank transfer', 'Mobile banking', 'Card', 'Credit', 'Other'] },
      { key: 'accountCode', label: 'Account code' },
      { key: 'isDefault', label: 'Default payment method', type: 'checkbox' },
      { key: 'description', label: 'Notes', type: 'textarea' },
    ],
    detail: (r) => [r.methodType, r.accountCode ? `Account ${r.accountCode}` : '', r.isDefault ? 'Default' : ''].filter(Boolean).join(' · ') || '—',
  },
  'expense-categories': {
    kind: 'expense-categories',
    title: 'Expense Categories',
    description: 'Create expense classifications and accounting references used by expense entry.',
    fields: [
      { key: 'name', label: 'Category name', required: true, placeholder: 'e.g. Fuel' },
      { key: 'accountCode', label: 'Expense code / account code' },
      { key: 'recordType', label: 'Cost classification', type: 'select', required: true, options: ['Direct', 'Indirect', 'Overhead'] },
      { key: 'taxType', label: 'Tax treatment', type: 'select', options: ['No tax', 'VAT', 'Withholding tax', 'Other'] },
      { key: 'isDirectCost', label: 'Direct trip cost', type: 'checkbox' },
      { key: 'description', label: 'Notes', type: 'textarea' },
    ],
    detail: (r) => [r.recordType, r.accountCode ? `Code ${r.accountCode}` : '', r.taxType, r.isDirectCost ? 'Direct cost' : ''].filter(Boolean).join(' · ') || '—',
  },
}

const links: Array<{ key: MasterDataPageKey; description: string }> = [
  { key: 'customers', description: 'Customer profiles, contacts, tax and credit terms' },
  { key: 'suppliers', description: 'Transport and service provider contacts and terms' },
  { key: 'vehicle-types', description: 'Vehicle body styles and carrying capacity' },
  { key: 'locations', description: 'Reusable cities, depots, ports and service addresses' },
  { key: 'routes', description: 'Origin-to-destination lanes, time and road costs' },
  { key: 'payment-methods', description: 'Payment options and account mapping' },
  { key: 'expense-categories', description: 'Expense classifications and accounting codes' },
]

const pageTitles: Record<MasterDataPageKey, string> = {
  'master-hub': 'Master Data Hub',
  customers: 'Customers',
  suppliers: 'Suppliers',
  'vehicle-types': 'Vehicle Types',
  locations: 'Locations',
  routes: 'Routes',
  'payment-methods': 'Payment Methods',
  'expense-categories': 'Expense Categories',
}

function emptyDraft(companyId = ''): Draft {
  return {
    name: '',
    companyId,
    description: '',
    recordType: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    region: '',
    postalCode: '',
    taxId: '',
    creditLimit: '',
    creditDays: '',
    paymentTerm: '',
    bodyType: '',
    capacityKg: '',
    capacityVolume: '',
    originLocationId: '',
    destinationLocationId: '',
    distanceKm: '',
    estimatedHours: '',
    tollCost: '',
    methodType: '',
    accountCode: '',
    taxType: '',
    isDirectCost: false,
    isDefault: false,
  }
}

function draftFromRecord(record: MasterDataRecord): Draft {
  return {
    name: record.name,
    companyId: record.companyId ?? '',
    description: record.description ?? '',
    recordType: record.recordType ?? '',
    contactPerson: record.contactPerson ?? '',
    phone: record.phone ?? '',
    email: record.email ?? '',
    address: record.address ?? '',
    city: record.city ?? '',
    region: record.region ?? '',
    postalCode: record.postalCode ?? '',
    taxId: record.taxId ?? '',
    creditLimit: record.creditLimit ?? '',
    creditDays: record.creditDays ?? '',
    paymentTerm: record.paymentTerm ?? '',
    bodyType: record.bodyType ?? '',
    capacityKg: record.capacityKg ?? '',
    capacityVolume: record.capacityVolume ?? '',
    originLocationId: record.originLocationId ?? '',
    destinationLocationId: record.destinationLocationId ?? '',
    distanceKm: record.distanceKm ?? '',
    estimatedHours: record.estimatedHours ?? '',
    tollCost: record.tollCost ?? '',
    methodType: record.methodType ?? '',
    accountCode: record.accountCode ?? '',
    taxType: record.taxType ?? '',
    isDirectCost: record.isDirectCost ?? false,
    isDefault: record.isDefault ?? false,
  }
}

function MasterDataHub() {
  const records = useEntityList('masterData')
  const { user } = useCurrentUser()
  const visibleRecords = records.filter((record) => !record.companyId || !user || user.companyIds.includes(record.companyId))
  const activeCount = visibleRecords.filter((record) => record.isActive).length
  const inactiveCount = visibleRecords.length - activeCount

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Master Data Hub"
        description="Set up the shared records used throughout transport operations."
        breadcrumbs={[{ label: 'Master Data' }, { label: 'Overview' }]}
        actions={<Badge variant="outline">{activeCount} active records</Badge>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader className="pb-2"><CardDescription>Active master records</CardDescription><CardTitle className="text-3xl">{activeCount}</CardTitle></CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardDescription>Inactive records</CardDescription><CardTitle className="text-3xl">{inactiveCount}</CardTitle></CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardDescription>Master data sections</CardDescription><CardTitle className="text-3xl">{links.length}</CardTitle></CardHeader>
        </Card>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {links.map(({ key, description }) => {
          const count = visibleRecords.filter((record) => record.kind === configs[key]?.kind).length
          return (
            <Card key={key} className="transition-colors hover:border-primary/40">
              <CardHeader>
                <CardTitle className="flex items-center justify-between gap-3">
                  {pageTitles[key]}
                  <Badge variant="secondary">{count}</Badge>
                </CardTitle>
                <CardDescription>{description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button nativeButton={false} variant="outline" render={<Link href={`/master-data/${key}`} />}>
                  Manage {pageTitles[key].toLowerCase()} <ArrowUpRightIcon data-icon="inline-end" />
                </Button>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}

function MasterDataRegister({ pageKey, config }: { pageKey: MasterDataPageKey; config: MasterDataConfig }) {
  const allRecords = useEntityList('masterData')
  const companies = useEntityList('companies')
  const { user } = useCurrentUser()
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(user?.defaultCompanyId ?? ''))
  const [editingId, setEditingId] = useState<string | null>(null)

  const canSeeCompany = (companyId?: string) => !companyId || !user || user.companyIds.includes(companyId)
  const visibleCompanies = companies.filter((company) => canSeeCompany(company.id) && company.isActive)
  const locations = allRecords.filter((record) => record.kind === 'locations' && canSeeCompany(record.companyId))
  const records = allRecords.filter((record) => record.kind === config.kind && canSeeCompany(record.companyId))
  const locationOptions = locations
    .filter((location) => location.isActive || location.id === draft.originLocationId || location.id === draft.destinationLocationId)
    .map((location) => ({
      value: location.id,
      label: `${location.name}${location.isActive ? '' : ' (Inactive)'} — ${location.city ?? ''}`,
    }))
  const fields = config.fields.map((field) =>
    field.key === 'originLocationId' || field.key === 'destinationLocationId'
      ? { ...field, options: locationOptions }
      : field,
  )

  const resetForm = () => {
    setEditingId(null)
    setDraft(emptyDraft(user?.defaultCompanyId ?? ''))
  }

  const saveRecord = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = draft.name.trim()
    const duplicate = records.some(
      (record) => record.id !== editingId && record.isActive && record.name.trim().toLowerCase() === name.toLowerCase(),
    )
    if (duplicate) {
      toast.error(`An active ${config.title.toLowerCase()} record with this name already exists.`)
      return
    }
    if (config.kind === 'routes' && draft.originLocationId === draft.destinationLocationId) {
      toast.error('Choose different origin and destination locations.')
      return
    }

    const payload: Omit<MasterDataRecord, 'id' | 'code' | 'status' | 'isActive' | 'createdBy' | 'createdAt' | 'updatedAt' | 'updatedBy'> = {
      kind: config.kind,
      name,
      ...(draft.companyId ? { companyId: draft.companyId } : {}),
    }
    for (const field of fields) {
      if (field.key === 'name') continue
      const value = draft[field.key]
      Object.assign(payload, {
        [field.key]: typeof value === 'string' ? value.trim() || undefined : value,
      })
    }

    if (config.kind === 'payment-methods' && draft.isDefault) {
      records.filter((record) => record.isDefault && record.id !== editingId).forEach((record) => {
        repositories.masterData.update(record.id, { isDefault: false })
      })
    }
    const saved = editingId
      ? repositories.masterData.update(editingId, payload)
      : repositories.masterData.create(payload)
    if (!saved) {
      toast.error(`The ${config.title.toLowerCase()} record could not be saved.`)
      return
    }
    toast.success(`Master data record ${editingId ? 'updated' : 'created'}.`)
    resetForm()
  }

  const editRecord = (record: MasterDataRecord) => {
    setEditingId(record.id)
    setDraft(draftFromRecord(record))
    document.getElementById('master-data-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const columns: Column<MasterDataRecord>[] = [
    { key: 'code', header: 'Code', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    {
      key: 'name',
      header: 'Name',
      value: (row) => row.name,
      sortable: true,
      cell: (row) => <div><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{config.detail(row, locations)}</p></div>,
    },
    {
      key: 'company',
      header: 'Company',
      value: (row) => companies.find((company) => company.id === row.companyId)?.name ?? '',
      cell: (row) => companies.find((company) => company.id === row.companyId)?.name ?? 'All companies',
    },
    {
      key: 'status',
      header: 'Status',
      value: (row) => row.isActive ? 'Active' : 'Inactive',
      cell: (row) => <Badge variant={row.isActive ? 'default' : 'secondary'}>{row.isActive ? 'Active' : 'Inactive'}</Badge>,
    },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          <Button type="button" size="sm" variant="outline" onClick={() => editRecord(row)}>
            <EditIcon data-icon="inline-start" />Edit
          </Button>
          {row.isActive ? (
            <Button type="button" size="sm" variant="outline" onClick={() => repositories.masterData.deactivate(row.id)}>
              <XIcon data-icon="inline-start" />Deactivate
            </Button>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={() => repositories.masterData.activate(row.id)}>
              <CheckCircle2Icon data-icon="inline-start" />Activate
            </Button>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title={config.title}
        description={config.description}
        breadcrumbs={[{ label: 'Master Data', href: '/master-data/master-hub' }, { label: config.title }]}
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/master-data/master-hub" />}><DatabaseIcon data-icon="inline-start" />Master Data Hub</Button>}
      />
      <Card id="master-data-form">
        <CardHeader>
          <CardTitle>{editingId ? `Edit ${config.title.toLowerCase()} record` : `Add ${config.title.toLowerCase()} record`}</CardTitle>
          <CardDescription>Records are saved locally in this browser and shared with connected ERP workflows.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveRecord} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {config.kind === 'routes' && locations.filter((location) => location.isActive).length < 2 ? (
              <p className="text-sm text-muted-foreground sm:col-span-2 xl:col-span-4">
                Add at least two active locations before creating a route.
              </p>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="master-company">Company</Label>
              <select
                id="master-company"
                value={draft.companyId}
                onChange={(event) => setDraft((current) => ({ ...current, companyId: event.target.value }))}
                className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
              >
                <option value="">All companies</option>
                {visibleCompanies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
              </select>
            </div>
            {fields.map((field) => {
              const id = `master-${field.key}`
              const value = draft[field.key]
              if (field.type === 'checkbox') {
                return (
                  <label key={field.key} htmlFor={id} className="flex min-h-9 items-center gap-2 self-end rounded-md border px-3 py-2 text-sm">
                    <input
                      id={id}
                      type="checkbox"
                      checked={Boolean(value)}
                      onChange={(event) => setDraft((current) => ({ ...current, [field.key]: event.target.checked }))}
                      className="size-4 accent-primary"
                    />
                    {field.label}
                  </label>
                )
              }
              return (
                <div key={field.key} className={`space-y-2 ${field.type === 'textarea' ? 'sm:col-span-2 xl:col-span-2' : ''}`}>
                  <Label htmlFor={id}>{field.label}{field.required ? ' *' : ''}</Label>
                  {field.type === 'textarea' ? (
                    <Textarea
                      id={id}
                      value={String(value)}
                      required={field.required}
                      onChange={(event) => setDraft((current) => ({ ...current, [field.key]: event.target.value }))}
                      placeholder={field.placeholder}
                    />
                  ) : field.type === 'select' ? (
                    <select
                      id={id}
                      value={String(value)}
                      required={field.required}
                      onChange={(event) => setDraft((current) => ({ ...current, [field.key]: event.target.value }))}
                      className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
                    >
                      <option value="">Select…</option>
                      {field.options?.map((option) => {
                        const optionValue = typeof option === 'string' ? option : option.value
                        const optionLabel = typeof option === 'string' ? option : option.label
                        return <option key={optionValue} value={optionValue}>{optionLabel}</option>
                      })}
                    </select>
                  ) : (
                    <Input
                      id={id}
                      type={field.type ?? 'text'}
                      value={String(value)}
                      required={field.required}
                      min={field.min}
                      step={field.step}
                      onChange={(event) => setDraft((current) => ({ ...current, [field.key]: event.target.value }))}
                      placeholder={field.placeholder}
                    />
                  )}
                </div>
              )
            })}
            <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-4">
              <Button type="submit"><SaveIcon data-icon="inline-start" />{editingId ? 'Save changes' : 'Add record'}</Button>
              {editingId ? <Button type="button" variant="outline" onClick={resetForm}><XIcon data-icon="inline-start" />Cancel edit</Button> : null}
            </div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{config.title} register</CardTitle>
          <CardDescription>Search, export, edit and deactivate records. Deactivated entries remain available for historical references.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={records}
            columns={columns}
            searchPlaceholder={`Search ${config.title.toLowerCase()}…`}
            exportName={pageKey}
            emptyTitle={`No ${config.title.toLowerCase()} set up`}
            emptyDescription="Create the first record using the form above."
          />
        </CardContent>
      </Card>
    </div>
  )
}

export function MasterDataPages({ pageKey }: { pageKey: string }) {
  if (!Object.prototype.hasOwnProperty.call(pageTitles, pageKey)) {
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <PageHeader title="Master Data page not found" description="Choose a section from the Master Data Hub." breadcrumbs={[{ label: 'Master Data' }]} />
        <Button nativeButton={false} render={<Link href="/master-data/master-hub" />}>Open Master Data Hub</Button>
      </div>
    )
  }

  const key = pageKey as MasterDataPageKey
  if (key === 'master-hub') return <MasterDataHub />
  const config = configs[key]
  if (config) return <MasterDataRegister pageKey={key} config={config} />
  return null
}

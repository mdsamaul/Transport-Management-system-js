'use client'

import Link from 'next/link'
import { useState } from 'react'
import {
  ArrowUpRightIcon,
  Building2Icon,
  CalendarDaysIcon,
  CheckCircle2Icon,
  ClipboardListIcon,
  EditIcon,
  LandmarkIcon,
  MapPinIcon,
  PlusIcon,
  SaveIcon,
  WarehouseIcon,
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
import type {
  Branch,
  BranchType,
  Company,
  OrganizationSetup,
  OrganizationSetupKind,
} from '@/lib/data/types'

type OrganizationPageKey =
  | 'org-dashboard'
  | 'company-list'
  | 'branch-list'
  | 'departments'
  | 'business-units'
  | 'warehouses'
  | 'financial-year'
  | 'accounting-periods'
  | 'document-numbering'
  | 'tax-configuration'

const pageTitles: Record<OrganizationPageKey, string> = {
  'org-dashboard': 'Organization Dashboard',
  'company-list': 'Companies',
  'branch-list': 'Branches',
  departments: 'Departments',
  'business-units': 'Business Units',
  warehouses: 'Warehouses',
  'financial-year': 'Financial Years',
  'accounting-periods': 'Accounting Periods',
  'document-numbering': 'Document Numbering',
  'tax-configuration': 'Tax Configuration',
}

const organizationLinks: Array<{ key: OrganizationPageKey; description: string }> = [
  { key: 'company-list', description: 'Legal entities, tax details and base currency' },
  { key: 'branch-list', description: 'Offices, hubs, branches and local managers' },
  { key: 'departments', description: 'Company departments and branch assignments' },
  { key: 'business-units', description: 'Operational and reporting business units' },
  { key: 'warehouses', description: 'Warehouse locations and branch ownership' },
  { key: 'financial-year', description: 'Company fiscal year start and end dates' },
  { key: 'accounting-periods', description: 'Monthly, quarterly or annual accounting periods' },
  { key: 'document-numbering', description: 'Document prefixes, sequence and reset rules' },
  { key: 'tax-configuration', description: 'Tax types, rates and effective dates' },
]

const setupKinds: Partial<Record<OrganizationPageKey, OrganizationSetupKind>> = {
  departments: 'department',
  'business-units': 'business-unit',
  warehouses: 'warehouse',
  'financial-year': 'financial-year',
  'accounting-periods': 'accounting-period',
  'document-numbering': 'document-numbering',
  'tax-configuration': 'tax-configuration',
}

type CompanyDraft = Pick<
  Company,
  'name' | 'legalName' | 'tin' | 'bin' | 'phone' | 'email' | 'address' | 'city' | 'baseCurrency'
>

type BranchDraft = Pick<
  Branch,
  'companyId' | 'name' | 'branchType' | 'city' | 'address' | 'phone' | 'managerName'
>

type SetupDraft = {
  companyId: string
  branchId: string
  name: string
  description: string
  address: string
  city: string
  managerName: string
  parentId: string
  startDate: string
  endDate: string
  periodType: string
  documentType: string
  prefix: string
  padding: string
  nextNumber: string
  resetFrequency: string
  taxType: string
  rate: string
  registrationCode: string
}

type SetupField = {
  key: keyof SetupDraft
  label: string
  type?: 'text' | 'date' | 'number' | 'textarea' | 'select'
  placeholder?: string
  options?: string[]
  required?: boolean
  min?: string
  step?: string
}

type SetupPageConfig = {
  kind: OrganizationSetupKind
  description: string
  fields: SetupField[]
  useBranch?: boolean
  useFinancialYear?: boolean
}

const setupPages: Partial<Record<OrganizationPageKey, SetupPageConfig>> = {
  departments: {
    kind: 'department',
    description: 'Create departments and assign them to a company or branch.',
    useBranch: true,
    fields: [
      { key: 'name', label: 'Department name', required: true, placeholder: 'e.g. Operations' },
      { key: 'managerName', label: 'Department head', placeholder: 'Optional' },
      { key: 'description', label: 'Description', type: 'textarea', placeholder: 'Department responsibilities' },
    ],
  },
  'business-units': {
    kind: 'business-unit',
    description: 'Manage company business units used for operations and reporting.',
    fields: [
      { key: 'name', label: 'Business unit name', required: true, placeholder: 'e.g. Freight Services' },
      { key: 'managerName', label: 'Business unit lead', placeholder: 'Optional' },
      { key: 'description', label: 'Description', type: 'textarea', placeholder: 'Business unit scope' },
    ],
  },
  warehouses: {
    kind: 'warehouse',
    description: 'Register warehouse locations and assign them to company branches.',
    useBranch: true,
    fields: [
      { key: 'name', label: 'Warehouse name', required: true, placeholder: 'e.g. Tejgaon Distribution Hub' },
      { key: 'city', label: 'City', required: true },
      { key: 'address', label: 'Street address', required: true },
      { key: 'managerName', label: 'Warehouse manager', placeholder: 'Optional' },
      { key: 'description', label: 'Notes', type: 'textarea', placeholder: 'Capacity, access, or operating notes' },
    ],
  },
  'financial-year': {
    kind: 'financial-year',
    description: 'Set the fiscal calendar used by company accounting and financial reports.',
    fields: [
      { key: 'name', label: 'Financial year name', required: true, placeholder: 'e.g. FY 2026–27' },
      { key: 'startDate', label: 'Start date', type: 'date', required: true },
      { key: 'endDate', label: 'End date', type: 'date', required: true },
      { key: 'description', label: 'Notes', type: 'textarea', placeholder: 'Optional notes' },
    ],
  },
  'accounting-periods': {
    kind: 'accounting-period',
    description: 'Define bookable monthly, quarterly, or annual periods within a financial year.',
    useFinancialYear: true,
    fields: [
      { key: 'name', label: 'Period name', required: true, placeholder: 'e.g. December 2026' },
      { key: 'periodType', label: 'Period length', type: 'select', required: true, options: ['Monthly', 'Quarterly', 'Annual'] },
      { key: 'startDate', label: 'Start date', type: 'date', required: true },
      { key: 'endDate', label: 'End date', type: 'date', required: true },
      { key: 'description', label: 'Notes', type: 'textarea', placeholder: 'Optional accounting notes' },
    ],
  },
  'document-numbering': {
    kind: 'document-numbering',
    description: 'Configure document types, prefixes, sequence padding and reset frequency.',
    fields: [
      { key: 'name', label: 'Numbering rule name', required: true, placeholder: 'e.g. Booking reference' },
      { key: 'documentType', label: 'Document type', required: true, placeholder: 'e.g. Booking' },
      { key: 'prefix', label: 'Prefix', required: true, placeholder: 'e.g. BKG' },
      { key: 'padding', label: 'Sequence digits', type: 'number', required: true, min: '1', step: '1' },
      { key: 'nextNumber', label: 'Starting sequence number', type: 'number', required: true, min: '1', step: '1' },
      { key: 'resetFrequency', label: 'Reset frequency', type: 'select', required: true, options: ['Never', 'Annually', 'Monthly'] },
      { key: 'description', label: 'Notes', type: 'textarea', placeholder: 'Optional numbering notes' },
    ],
  },
  'tax-configuration': {
    kind: 'tax-configuration',
    description: 'Maintain company tax types, rates, registration references and effective dates.',
    fields: [
      { key: 'name', label: 'Tax rule name', required: true, placeholder: 'e.g. Standard VAT' },
      { key: 'taxType', label: 'Tax type', type: 'select', required: true, options: ['VAT', 'Withholding tax', 'Supplementary duty', 'Other'] },
      { key: 'rate', label: 'Rate (%)', type: 'number', required: true, min: '0', step: '0.01' },
      { key: 'registrationCode', label: 'Registration / reference', placeholder: 'Optional' },
      { key: 'startDate', label: 'Effective from', type: 'date' },
      { key: 'endDate', label: 'Effective until', type: 'date' },
      { key: 'description', label: 'Notes', type: 'textarea', placeholder: 'Optional tax rule notes' },
    ],
  },
}

function emptyCompany(): CompanyDraft {
  return {
    name: '',
    legalName: '',
    tin: '',
    bin: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    baseCurrency: 'BDT',
  }
}

function emptyBranch(companyId: string): BranchDraft {
  return {
    companyId,
    name: '',
    branchType: 'Branch',
    city: '',
    address: '',
    phone: '',
    managerName: '',
  }
}

function emptySetup(companyId: string): SetupDraft {
  return {
    companyId,
    branchId: '',
    name: '',
    description: '',
    address: '',
    city: '',
    managerName: '',
    parentId: '',
    startDate: '',
    endDate: '',
    periodType: 'Monthly',
    documentType: '',
    prefix: '',
    padding: '5',
    nextNumber: '1',
    resetFrequency: 'Annually',
    taxType: 'VAT',
    rate: '',
    registrationCode: '',
  }
}

function OrganizationField({
  id,
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  min,
  step,
  required = false,
  error,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  type?: 'text' | 'date' | 'number' | 'textarea'
  placeholder?: string
  min?: string
  step?: string
  required?: boolean
  error?: string
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      {type === 'textarea' ? (
        <Textarea
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          aria-invalid={Boolean(error)}
          className="min-h-10 bg-background"
        />
      ) : (
        <Input
          id={id}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          min={min}
          step={step}
          aria-invalid={Boolean(error)}
          className="bg-background"
        />
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

function OrganizationSelect({
  id,
  label,
  value,
  onChange,
  options,
  required = false,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
  required?: boolean
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

function RecordStatus({ active }: { active: boolean }) {
  return (
    <Badge variant={active ? 'outline' : 'secondary'} className={active ? 'border-success/30 bg-success/10 text-success' : ''}>
      {active ? 'Active' : 'Inactive'}
    </Badge>
  )
}

function SummaryCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="flex items-center justify-between gap-3 py-4">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-1 truncate text-xl font-semibold tabular-nums">{value}</p>
        </div>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">{icon}</span>
      </CardContent>
    </Card>
  )
}

function toggleRecord(entity: 'companies' | 'branches' | 'organizationSetups', id: string, active: boolean) {
  const repository = repositories[entity]
  const result = active ? repository.deactivate(id) : repository.activate(id)
  toast.success(active ? 'Record deactivated.' : 'Record activated.')
  return result
}

function OrganizationDashboard() {
  const companies = useEntityList('companies')
  const branches = useEntityList('branches')
  const setupRecords = useEntityList('organizationSetups')
  const cards = [
    { label: 'Active companies', value: String(companies.filter((company) => company.isActive).length), icon: <Building2Icon /> },
    { label: 'Active branches', value: String(branches.filter((branch) => branch.isActive).length), icon: <MapPinIcon /> },
    { label: 'Departments', value: String(setupRecords.filter((record) => record.kind === 'department' && record.isActive).length), icon: <ClipboardListIcon /> },
    { label: 'Business units', value: String(setupRecords.filter((record) => record.kind === 'business-unit' && record.isActive).length), icon: <LandmarkIcon /> },
    { label: 'Warehouses', value: String(setupRecords.filter((record) => record.kind === 'warehouse' && record.isActive).length), icon: <WarehouseIcon /> },
    { label: 'Finance setup records', value: String(setupRecords.filter((record) => record.isActive && ['financial-year', 'accounting-period', 'document-numbering', 'tax-configuration'].includes(record.kind)).length), icon: <CalendarDaysIcon /> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Organization dashboard"
        description="Manage companies, branches and the core structure and finance settings for your transport business."
        breadcrumbs={[{ label: 'Organization' }, { label: 'Organization Dashboard' }]}
        actions={<Button nativeButton={false} render={<Link href="/organization/company-list" />}><PlusIcon data-icon="inline-start" />Manage companies</Button>}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {cards.map((card) => <SummaryCard key={card.label} {...card} />)}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Organization setup</CardTitle>
          <CardDescription>Open a section to maintain records. Changes are saved in this browser demo.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {organizationLinks.map((item) => (
            <Link
              key={item.key}
              href={`/organization/${item.key}`}
              className="group flex min-h-24 items-start justify-between gap-3 rounded-lg border bg-card p-4 outline-none transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="grid gap-1">
                <span className="font-medium">{pageTitles[item.key]}</span>
                <span className="text-sm text-muted-foreground">{item.description}</span>
              </span>
              <ArrowUpRightIcon className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
            </Link>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function CompanyListPage() {
  const companies = useEntityList('companies')
  const branches = useEntityList('branches')
  const [draft, setDraft] = useState<CompanyDraft>(emptyCompany)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  const reset = () => {
    setDraft(emptyCompany())
    setEditingId(null)
    setError('')
  }

  const edit = (company: Company) => {
    const { name, legalName, tin, bin, phone, email, address, city, baseCurrency } = company
    setDraft({ name, legalName, tin, bin, phone, email, address, city, baseCurrency })
    setEditingId(company.id)
    setError('')
    document.getElementById('company-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const save = () => {
    if (!draft.name.trim() || !draft.legalName.trim() || !draft.city.trim() || !draft.phone.trim()) {
      setError('Company name, legal name, city, and phone are required.')
      return
    }
    if (draft.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email)) {
      setError('Enter a valid contact email.')
      return
    }
    const payload = {
      ...draft,
      name: draft.name.trim(),
      legalName: draft.legalName.trim(),
      tin: draft.tin.trim(),
      bin: draft.bin.trim(),
      phone: draft.phone.trim(),
      email: draft.email.trim(),
      address: draft.address.trim(),
      city: draft.city.trim(),
      baseCurrency: draft.baseCurrency.trim().toUpperCase(),
    }
    const saved = editingId
      ? repositories.companies.update(editingId, payload)
      : repositories.companies.create(payload)
    if (!saved) {
      toast.error('The company could not be saved.')
      return
    }
    toast.success(editingId ? 'Company updated.' : `Company ${saved.code} created.`)
    reset()
  }

  const columns: Column<Company>[] = [
    { key: 'code', header: 'Code', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'name', header: 'Company', value: (row) => `${row.name} ${row.legalName}`, sortable: true, cell: (row) => <div><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{row.legalName}</p></div> },
    { key: 'location', header: 'Location', value: (row) => `${row.city} ${row.address}`, cell: (row) => <div>{row.city}<p className="max-w-sm truncate text-xs text-muted-foreground">{row.address}</p></div> },
    { key: 'contact', header: 'Contact', value: (row) => `${row.phone} ${row.email}`, cell: (row) => <div>{row.phone}<p className="text-xs text-muted-foreground">{row.email || '—'}</p></div> },
    { key: 'tax', header: 'TIN / BIN', value: (row) => `${row.tin} ${row.bin}`, cell: (row) => <span className="text-xs">{row.tin || '—'} / {row.bin || '—'}</span> },
    { key: 'branches', header: 'Branches', value: (row) => branches.filter((branch) => branch.companyId === row.id && branch.isActive).length, sortable: true, align: 'right', cell: (row) => String(branches.filter((branch) => branch.companyId === row.id && branch.isActive).length) },
    { key: 'status', header: 'Status', value: (row) => row.isActive ? 'Active' : 'Inactive', cell: (row) => <RecordStatus active={row.isActive} /> },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex items-center gap-1">
          <Button size="xs" variant="outline" onClick={() => edit(row)} aria-label={`Edit ${row.name}`}><EditIcon />Edit</Button>
          <Button size="xs" variant="ghost" onClick={() => toggleRecord('companies', row.id, row.isActive)}>{row.isActive ? 'Deactivate' : 'Activate'}</Button>
        </div>
      ),
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Companies"
        description="Maintain legal entities, contact details, tax registrations, and base currencies."
        breadcrumbs={[{ label: 'Organization', href: '/organization/org-dashboard' }, { label: 'Companies' }]}
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/organization/branch-list" />}><MapPinIcon data-icon="inline-start" />Branches</Button>}
      />
      <Card id="company-form">
        <CardHeader>
          <CardTitle>{editingId ? 'Edit company' : 'Add a company'}</CardTitle>
          <CardDescription>Company records are shared with bookings, expenses, users and branch settings.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <OrganizationField id="company-name" label="Display name" required value={draft.name} onChange={(value) => setDraft((current) => ({ ...current, name: value }))} placeholder="Company name" />
          <OrganizationField id="company-legal-name" label="Legal name" required value={draft.legalName} onChange={(value) => setDraft((current) => ({ ...current, legalName: value }))} placeholder="Registered legal name" />
          <OrganizationField id="company-city" label="City" required value={draft.city} onChange={(value) => setDraft((current) => ({ ...current, city: value }))} />
          <OrganizationField id="company-phone" label="Phone" required value={draft.phone} onChange={(value) => setDraft((current) => ({ ...current, phone: value }))} />
          <OrganizationField id="company-email" label="Email" value={draft.email} onChange={(value) => setDraft((current) => ({ ...current, email: value }))} placeholder="accounts@example.com" />
          <OrganizationField id="company-currency" label="Base currency" required value={draft.baseCurrency} onChange={(value) => setDraft((current) => ({ ...current, baseCurrency: value }))} placeholder="BDT" />
          <OrganizationField id="company-tin" label="TIN" value={draft.tin} onChange={(value) => setDraft((current) => ({ ...current, tin: value }))} />
          <OrganizationField id="company-bin" label="BIN" value={draft.bin} onChange={(value) => setDraft((current) => ({ ...current, bin: value }))} />
          <div className="sm:col-span-2 xl:col-span-3">
            <OrganizationField id="company-address" label="Registered address" value={draft.address} onChange={(value) => setDraft((current) => ({ ...current, address: value }))} placeholder="Street address" />
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Button onClick={save}><SaveIcon data-icon="inline-start" />{editingId ? 'Save changes' : 'Create company'}</Button>
            {editingId && <Button variant="outline" onClick={reset}><XIcon data-icon="inline-start" />Cancel</Button>}
          </div>
          {error && <p role="alert" className="text-sm text-destructive sm:col-span-2 xl:col-span-4">{error}</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Company register</CardTitle><CardDescription>Search, edit or deactivate company records. Deactivation keeps historical links intact.</CardDescription></CardHeader>
        <CardContent><DataTable rows={companies} columns={columns} searchPlaceholder="Search company, legal name, city, TIN or BIN…" exportName="companies" emptyTitle="No companies" emptyDescription="Add a company using the form above." /></CardContent>
      </Card>
    </div>
  )
}

function BranchListPage() {
  const companies = useEntityList('companies')
  const branches = useEntityList('branches')
  const [draft, setDraft] = useState<BranchDraft>(() => emptyBranch(companies[0]?.id ?? ''))
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  const reset = () => {
    setDraft(emptyBranch(companies[0]?.id ?? ''))
    setEditingId(null)
    setError('')
  }

  const edit = (branch: Branch) => {
    const { companyId, name, branchType, city, address, phone, managerName } = branch
    setDraft({ companyId, name, branchType, city, address, phone, managerName })
    setEditingId(branch.id)
    setError('')
    document.getElementById('branch-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const save = () => {
    if (!draft.companyId || !draft.name.trim() || !draft.city.trim()) {
      setError('Company, branch name, and city are required.')
      return
    }
    const payload = {
      ...draft,
      name: draft.name.trim(),
      city: draft.city.trim(),
      address: draft.address.trim(),
      phone: draft.phone.trim(),
      managerName: draft.managerName.trim(),
    }
    const saved = editingId
      ? repositories.branches.update(editingId, payload)
      : repositories.branches.create(payload)
    if (!saved) {
      toast.error('The branch could not be saved.')
      return
    }
    toast.success(editingId ? 'Branch updated.' : `Branch ${saved.code} created.`)
    reset()
  }

  const columns: Column<Branch>[] = [
    { key: 'code', header: 'Code', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'name', header: 'Branch', value: (row) => row.name, sortable: true, cell: (row) => <div><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{companies.find((company) => company.id === row.companyId)?.name ?? 'Unknown company'}</p></div> },
    { key: 'type', header: 'Type', value: (row) => row.branchType, cell: (row) => row.branchType },
    { key: 'location', header: 'Location', value: (row) => `${row.city} ${row.address}`, cell: (row) => <div>{row.city}<p className="max-w-sm truncate text-xs text-muted-foreground">{row.address || '—'}</p></div> },
    { key: 'manager', header: 'Manager', value: (row) => `${row.managerName} ${row.phone}`, cell: (row) => <div>{row.managerName || '—'}<p className="text-xs text-muted-foreground">{row.phone || '—'}</p></div> },
    { key: 'status', header: 'Status', value: (row) => row.isActive ? 'Active' : 'Inactive', cell: (row) => <RecordStatus active={row.isActive} /> },
    { key: 'actions', header: 'Actions', cell: (row) => <div className="flex items-center gap-1"><Button size="xs" variant="outline" onClick={() => edit(row)} aria-label={`Edit ${row.name}`}><EditIcon />Edit</Button><Button size="xs" variant="ghost" onClick={() => toggleRecord('branches', row.id, row.isActive)}>{row.isActive ? 'Deactivate' : 'Activate'}</Button></div> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Branches"
        description="Create company branches, offices, hubs and border locations."
        breadcrumbs={[{ label: 'Organization', href: '/organization/org-dashboard' }, { label: 'Branches' }]}
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/organization/company-list" />}><Building2Icon data-icon="inline-start" />Companies</Button>}
      />
      <Card id="branch-form">
        <CardHeader><CardTitle>{editingId ? 'Edit branch' : 'Add a branch'}</CardTitle><CardDescription>Assign every branch to a company and identify its location and manager.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <OrganizationSelect id="branch-company" label="Company" required value={draft.companyId} onChange={(value) => setDraft((current) => ({ ...current, companyId: value }))} options={companies.filter((company) => company.isActive).map((company) => ({ value: company.id, label: company.name }))} />
          <OrganizationField id="branch-name" label="Branch name" required value={draft.name} onChange={(value) => setDraft((current) => ({ ...current, name: value }))} placeholder="e.g. Sylhet Branch" />
          <OrganizationSelect id="branch-type" label="Branch type" value={draft.branchType} onChange={(value) => setDraft((current) => ({ ...current, branchType: value as BranchType }))} options={(['Head Office', 'Branch', 'Hub', 'Border Office'] as BranchType[]).map((type) => ({ value: type, label: type }))} />
          <OrganizationField id="branch-city" label="City" required value={draft.city} onChange={(value) => setDraft((current) => ({ ...current, city: value }))} />
          <OrganizationField id="branch-manager" label="Branch manager" value={draft.managerName} onChange={(value) => setDraft((current) => ({ ...current, managerName: value }))} />
          <OrganizationField id="branch-phone" label="Phone" value={draft.phone} onChange={(value) => setDraft((current) => ({ ...current, phone: value }))} />
          <div className="sm:col-span-2">
            <OrganizationField id="branch-address" label="Address" value={draft.address} onChange={(value) => setDraft((current) => ({ ...current, address: value }))} />
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Button onClick={save}><SaveIcon data-icon="inline-start" />{editingId ? 'Save changes' : 'Create branch'}</Button>
            {editingId && <Button variant="outline" onClick={reset}><XIcon data-icon="inline-start" />Cancel</Button>}
          </div>
          {error && <p role="alert" className="text-sm text-destructive sm:col-span-2 xl:col-span-4">{error}</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Branch register</CardTitle><CardDescription>Search, edit or deactivate branches. Existing bookings and expenses remain linked.</CardDescription></CardHeader>
        <CardContent><DataTable rows={branches} columns={columns} searchPlaceholder="Search branch, company, city or manager…" exportName="branches" emptyTitle="No branches" emptyDescription="Add a branch using the form above." /></CardContent>
      </Card>
    </div>
  )
}

function setupDraftFromRecord(record: OrganizationSetup): SetupDraft {
  return {
    companyId: record.companyId,
    branchId: record.branchId ?? '',
    name: record.name,
    description: record.description,
    address: record.address ?? '',
    city: record.city ?? '',
    managerName: record.managerName ?? '',
    parentId: record.parentId ?? '',
    startDate: record.startDate ?? '',
    endDate: record.endDate ?? '',
    periodType: record.periodType ?? 'Monthly',
    documentType: record.documentType ?? '',
    prefix: record.prefix ?? '',
    padding: record.padding ?? '5',
    nextNumber: record.nextNumber ?? '1',
    resetFrequency: record.resetFrequency ?? 'Annually',
    taxType: record.taxType ?? 'VAT',
    rate: record.rate ?? '',
    registrationCode: record.registrationCode ?? '',
  }
}

function SetupPage({ pageKey, config }: { pageKey: OrganizationPageKey; config: SetupPageConfig }) {
  const companies = useEntityList('companies')
  const branches = useEntityList('branches')
  const allSetups = useEntityList('organizationSetups')
  const records = allSetups.filter((record) => record.kind === config.kind)
  const financialYears = allSetups.filter((record) => record.kind === 'financial-year' && record.isActive)
  const [draft, setDraft] = useState<SetupDraft>(() => emptySetup(companies[0]?.id ?? ''))
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  const companyBranches = branches.filter((branch) => branch.companyId === draft.companyId && branch.isActive)
  const reset = () => {
    setDraft(emptySetup(companies[0]?.id ?? ''))
    setEditingId(null)
    setError('')
  }
  const update = (key: keyof SetupDraft, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setError('')
  }
  const edit = (record: OrganizationSetup) => {
    setDraft(setupDraftFromRecord(record))
    setEditingId(record.id)
    setError('')
    document.getElementById('organization-setup-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const save = () => {
    const errors: string[] = []
    if (!draft.companyId) errors.push('Select a company')
    for (const field of config.fields.filter((item) => item.required)) {
      if (!draft[field.key].trim()) errors.push(field.label)
    }
    if (config.fields.some((field) => field.key === 'startDate' && field.required)) {
      if (!draft.startDate || !draft.endDate) errors.push('Start and end dates are required')
      else if (draft.endDate < draft.startDate) errors.push('End date must be on or after start date')
    }
    if (config.kind === 'document-numbering') {
      if (!Number.isInteger(Number(draft.padding)) || Number(draft.padding) < 1 || Number(draft.padding) > 12) {
        errors.push('Sequence digits must be between 1 and 12')
      }
      if (!Number.isInteger(Number(draft.nextNumber)) || Number(draft.nextNumber) < 1) {
        errors.push('Next sequence number must be a positive whole number')
      }
      const duplicatePrefix = allSetups.some(
        (record) =>
          record.kind === 'document-numbering' &&
          record.isActive &&
          record.companyId === draft.companyId &&
          record.prefix?.toUpperCase() === draft.prefix.trim().toUpperCase() &&
          record.id !== editingId,
      )
      if (duplicatePrefix) errors.push('This company already has an active rule using that prefix')
    }
    if (config.kind === 'tax-configuration' && (!Number.isFinite(Number(draft.rate)) || Number(draft.rate) < 0 || Number(draft.rate) > 100)) {
      errors.push('Tax rate must be between 0 and 100 percent')
    }
    if (errors.length) {
      setError(errors.join('. ') + '.')
      return
    }

    const payload = {
      kind: config.kind,
      companyId: draft.companyId,
      branchId: config.useBranch ? draft.branchId || undefined : undefined,
      name: draft.name.trim(),
      description: draft.description.trim(),
      address: draft.address.trim(),
      city: draft.city.trim(),
      managerName: draft.managerName.trim(),
      parentId: config.useFinancialYear ? draft.parentId || undefined : undefined,
      startDate: draft.startDate || undefined,
      endDate: draft.endDate || undefined,
      periodType: draft.periodType,
      documentType: draft.documentType.trim(),
      prefix: draft.prefix.trim().toUpperCase(),
      padding: draft.padding,
      nextNumber: draft.nextNumber,
      resetFrequency: draft.resetFrequency,
      taxType: draft.taxType,
      rate: draft.rate,
      registrationCode: draft.registrationCode.trim(),
    }
    const saved = editingId
      ? repositories.organizationSetups.update(editingId, payload)
      : repositories.organizationSetups.create(payload)
    if (!saved) {
      toast.error('The organization record could not be saved.')
      return
    }
    toast.success(editingId ? 'Organization record updated.' : `${saved.code} created.`)
    reset()
  }

  const columns: Column<OrganizationSetup>[] = [
    { key: 'code', header: 'Code', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'name', header: pageKey === 'document-numbering' ? 'Rule' : pageKey === 'tax-configuration' ? 'Tax rule' : 'Name', value: (row) => `${row.name} ${row.documentType ?? ''} ${row.prefix ?? ''}`, sortable: true, cell: (row) => <div><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{row.description || row.documentType || row.taxType || '—'}</p></div> },
    { key: 'company', header: 'Company', value: (row) => companies.find((company) => company.id === row.companyId)?.name ?? '', sortable: true, cell: (row) => companies.find((company) => company.id === row.companyId)?.name ?? '—' },
    ...(config.useBranch ? [{ key: 'branch', header: 'Branch', value: (row: OrganizationSetup) => branches.find((branch) => branch.id === row.branchId)?.name ?? '', cell: (row: OrganizationSetup) => branches.find((branch) => branch.id === row.branchId)?.name ?? 'Company-wide' }] : []),
    ...(config.kind === 'warehouse' ? [{ key: 'location', header: 'Location', value: (row: OrganizationSetup) => `${row.city ?? ''} ${row.address ?? ''}`, cell: (row: OrganizationSetup) => <div>{row.city || '—'}<p className="max-w-sm truncate text-xs text-muted-foreground">{row.address || ''}</p></div> }] : []),
    ...(config.kind === 'financial-year' || config.kind === 'accounting-period' ? [{ key: 'date-range', header: 'Date range', value: (row: OrganizationSetup) => `${row.startDate ?? ''} ${row.endDate ?? ''}`, cell: (row: OrganizationSetup) => <span>{row.startDate || '—'} → {row.endDate || '—'}</span> }] : []),
    ...(config.kind === 'accounting-period' ? [{ key: 'parent', header: 'Financial year', value: (row: OrganizationSetup) => allSetups.find((item) => item.id === row.parentId)?.name ?? '', cell: (row: OrganizationSetup) => allSetups.find((item) => item.id === row.parentId)?.name ?? '—' }] : []),
    ...(config.kind === 'document-numbering' ? [{ key: 'numbering', header: 'Format / next', value: (row: OrganizationSetup) => `${row.prefix ?? ''} ${row.padding ?? ''} ${row.nextNumber ?? ''}`, cell: (row: OrganizationSetup) => <span className="font-mono">{row.prefix}-{String(row.nextNumber ?? '1').padStart(Number(row.padding ?? '5'), '0')}</span> }] : []),
    ...(config.kind === 'tax-configuration' ? [{ key: 'tax', header: 'Type / rate', value: (row: OrganizationSetup) => `${row.taxType ?? ''} ${row.rate ?? ''}`, cell: (row: OrganizationSetup) => `${row.taxType ?? '—'} · ${row.rate ?? 0}%` }] : []),
    {
      key: 'status',
      header: 'Status',
      value: (row) => config.kind === 'accounting-period' && row.status === 'closed' ? 'Closed' : row.isActive ? 'Active' : 'Inactive',
      cell: (row) => config.kind === 'accounting-period' && row.status === 'closed'
        ? <Badge variant="destructive">Closed</Badge>
        : <RecordStatus active={row.isActive} />,
    },
    { key: 'actions', header: 'Actions', cell: (row) => <div className="flex items-center gap-1"><Button size="xs" variant="outline" onClick={() => edit(row)} aria-label={`Edit ${row.name}`}><EditIcon />Edit</Button><Button size="xs" variant="ghost" onClick={() => toggleRecord('organizationSetups', row.id, row.isActive)}>{row.isActive ? 'Deactivate' : 'Activate'}</Button></div> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title={pageTitles[pageKey]}
        description={config.description}
        breadcrumbs={[{ label: 'Organization', href: '/organization/org-dashboard' }, { label: pageTitles[pageKey] }]}
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/organization/org-dashboard" />}><Building2Icon data-icon="inline-start" />Organization overview</Button>}
      />
      <Card id="organization-setup-form">
        <CardHeader>
          <CardTitle>{editingId ? `Edit ${pageTitles[pageKey].toLowerCase()} record` : `Add ${pageTitles[pageKey].toLowerCase()} record`}</CardTitle>
          <CardDescription>Choose the owning company; setup records are saved to this browser and included in the register below.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <OrganizationSelect
            id="setup-company"
            label="Company"
            required
            value={draft.companyId}
            onChange={(value) => setDraft((current) => ({ ...current, companyId: value, branchId: '' }))}
            options={companies.filter((company) => company.isActive).map((company) => ({ value: company.id, label: company.name }))}
          />
          {config.useBranch && (
            <OrganizationSelect
              id="setup-branch"
              label="Branch (optional)"
              value={draft.branchId}
              onChange={(value) => update('branchId', value)}
              options={[{ value: '', label: 'Company-wide' }, ...companyBranches.map((branch) => ({ value: branch.id, label: branch.name }))]}
            />
          )}
          {config.useFinancialYear && (
            <OrganizationSelect
              id="setup-financial-year"
              label="Financial year"
              value={draft.parentId}
              onChange={(value) => update('parentId', value)}
              options={[{ value: '', label: 'Not linked' }, ...financialYears.filter((year) => year.companyId === draft.companyId).map((year) => ({ value: year.id, label: year.name }))]}
            />
          )}
          {config.fields.map((field) => field.type === 'select' ? (
            <OrganizationSelect
              key={field.key}
              id={`setup-${field.key}`}
              label={field.label}
              required={field.required}
              value={draft[field.key]}
              onChange={(value) => update(field.key, value)}
              options={(field.options ?? []).map((option) => ({ value: option, label: option }))}
            />
          ) : (
            <div key={field.key} className={field.type === 'textarea' ? 'sm:col-span-2 xl:col-span-3' : ''}>
              <OrganizationField
                id={`setup-${field.key}`}
                label={field.label}
                required={field.required}
                type={field.type === 'textarea' ? 'textarea' : field.type ?? 'text'}
                value={draft[field.key]}
                onChange={(value) => update(field.key, value)}
                placeholder={field.placeholder}
                min={field.min}
                step={field.step}
              />
            </div>
          ))}
          <div className="flex flex-wrap items-end gap-2">
            <Button onClick={save}><SaveIcon data-icon="inline-start" />{editingId ? 'Save changes' : 'Create record'}</Button>
            {editingId && <Button variant="outline" onClick={reset}><XIcon data-icon="inline-start" />Cancel</Button>}
          </div>
          {error && <p role="alert" className="text-sm text-destructive sm:col-span-2 xl:col-span-4">{error}</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{pageTitles[pageKey]} register</CardTitle><CardDescription>Search, export, edit or deactivate records. Inactive records remain available for historical references.</CardDescription></CardHeader>
        <CardContent><DataTable rows={records} columns={columns} searchPlaceholder={`Search ${pageTitles[pageKey].toLowerCase()}…`} exportName={pageKey} emptyTitle={`No ${pageTitles[pageKey].toLowerCase()} set up`} emptyDescription="Create the first record using the form above." /></CardContent>
      </Card>
    </div>
  )
}

export function OrganizationPages({ pageKey }: { pageKey: string }) {
  const { user } = useCurrentUser()
  const visibleCompanies = useEntityList('companies').filter((company) => user?.companyIds.includes(company.id))
  const companies = useEntityList('companies')
  const branches = useEntityList('branches')
  const setups = useEntityList('organizationSetups')

  if (!Object.prototype.hasOwnProperty.call(pageTitles, pageKey)) {
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <PageHeader title="Organization page not found" description="Choose a section from the Organization dashboard." breadcrumbs={[{ label: 'Organization' }]} />
        <Button nativeButton={false} render={<Link href="/organization/org-dashboard" />}>Open organization dashboard</Button>
      </div>
    )
  }

  const key = pageKey as OrganizationPageKey
  if (key === 'org-dashboard') return <OrganizationDashboard />
  if (key === 'company-list') return <CompanyListPage />
  if (key === 'branch-list') return <BranchListPage />
  const config = setupPages[key]
  if (config) return <SetupPage pageKey={key} config={config} />

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader title={pageTitles[key]} breadcrumbs={[{ label: 'Organization' }]} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Companies" value={String(companies.length)} icon={<Building2Icon />} />
        <SummaryCard label="Branches" value={String(branches.length)} icon={<MapPinIcon />} />
        <SummaryCard label="Setup records" value={String(setups.length)} icon={<CheckCircle2Icon />} />
        <SummaryCard label="Your companies" value={String(visibleCompanies.length)} icon={<LandmarkIcon />} />
      </div>
    </div>
  )
}

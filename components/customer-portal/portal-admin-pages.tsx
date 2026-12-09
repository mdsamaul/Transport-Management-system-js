'use client'

import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowUpRightIcon,
  GlobeIcon,
  KeyRoundIcon,
  MailIcon,
  MessageSquareTextIcon,
  SaveIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  UsersIcon,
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
import { useCurrentUser, usePermission } from '@/lib/auth/permissions'
import { DEMO_PORTAL_ACCOUNT } from '@/lib/auth/session'
import { nextDocumentNumber, repositories, useEntityList } from '@/lib/data/repository'
import { DEMO_TODAY } from '@/lib/data/seed'
import type {
  BookingService,
  CustomerPortalRequest,
  MasterDataRecord,
  PortalRequestStatus,
  PortalSettings,
  PortalUser,
  PortalUserStatus,
  SalesEnquiry,
} from '@/lib/data/types'
import { formatDate } from '@/lib/format'

export type PortalAdminPageKey = 'portal-users' | 'portal-requests' | 'portal-settings'

const pageLinks: { key: PortalAdminPageKey; title: string }[] = [
  { key: 'portal-users', title: 'Portal Users' },
  { key: 'portal-requests', title: 'Portal Requests' },
  { key: 'portal-settings', title: 'Portal Settings' },
]

const pageTitles: Record<PortalAdminPageKey, string> = {
  'portal-users': 'Portal Users',
  'portal-requests': 'Portal Requests',
  'portal-settings': 'Portal Settings',
}

const serviceOptions: { value: BookingService; label: string }[] = [
  { value: 'FTL', label: 'Full truckload' },
  { value: 'LTL', label: 'Less than truckload' },
  { value: 'Parcel', label: 'Parcel' },
  { value: 'Container', label: 'Container' },
]

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]'

type PortalUserDraft = Pick<
  PortalUser,
  'companyId' | 'customerId' | 'contactName' | 'email' | 'phone' | 'portalPassword' | 'portalStatus' | 'notes'
>

type PortalSettingsDraft = Pick<
  PortalSettings,
  | 'companyId'
  | 'branchId'
  | 'portalEnabled'
  | 'trackingEnabled'
  | 'quoteRequestsEnabled'
  | 'supportRequestsEnabled'
  | 'supportContactEmail'
  | 'supportContactPhone'
  | 'welcomeMessage'
>

function visibleCompanyRecords<T extends { companyId?: string }>(records: T[], userCompanyIds?: string[]) {
  if (!userCompanyIds?.length) return records
  return records.filter((record) => !record.companyId || userCompanyIds.includes(record.companyId))
}

function usePortalAdminData() {
  const { user } = useCurrentUser()
  const companies = useEntityList('companies').filter(
    (company) => company.isActive && (!user?.companyIds?.length || user.companyIds.includes(company.id)),
  )
  const branches = visibleCompanyRecords(useEntityList('branches'), user?.companyIds)
  const customers = visibleCompanyRecords(useEntityList('masterData'), user?.companyIds)
    .filter((record) => record.kind === 'customers')
  const portalUsers = visibleCompanyRecords(useEntityList('portalUsers'), user?.companyIds)
  const portalSettings = visibleCompanyRecords(useEntityList('portalSettings'), user?.companyIds)
  const portalRequests = visibleCompanyRecords(useEntityList('customerPortalRequests'), user?.companyIds)
  const salesEnquiries = visibleCompanyRecords(useEntityList('salesEnquiries'), user?.companyIds)
  return { user, companies, branches, customers, portalUsers, portalSettings, portalRequests, salesEnquiries }
}

function SelectField({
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
  options: { value: string; label: string }[]
  required?: boolean
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}{required ? ' *' : ''}</Label>
      <select id={id} className={selectClassName} value={value} onChange={(event) => onChange(event.target.value)} required={required}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  )
}

function TextField({
  id,
  label,
  value,
  onChange,
  type = 'text',
  required = false,
  placeholder,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  required?: boolean
  placeholder?: string
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}{required ? ' *' : ''}</Label>
      <Input id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} required={required} placeholder={placeholder} />
    </div>
  )
}

function AdminShell({ pageKey, children }: { pageKey: PortalAdminPageKey; children: React.ReactNode }) {
  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title={pageTitles[pageKey]}
        description="Manage customer access and service requests for the Customer Portal."
        breadcrumbs={[{ label: 'Customer Portal', href: '/customer-portal/portal-users' }, { label: pageTitles[pageKey] }]}
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/portal/login" target="_blank" />}><ArrowUpRightIcon data-icon="inline-start" />Open portal</Button>}
      />
      <nav aria-label="Customer Portal administration pages" className="flex flex-wrap gap-2">
        {pageLinks.map((item) => (
          <Button
            key={item.key}
            nativeButton={false}
            size="sm"
            variant={item.key === pageKey ? 'default' : 'outline'}
            aria-current={item.key === pageKey ? 'page' : undefined}
            render={<Link href={`/customer-portal/${item.key}`} />}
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
      <CardHeader><CardTitle>Access restricted</CardTitle><CardDescription>Your role does not have permission to view this Customer Portal page.</CardDescription></CardHeader>
    </Card>
  )
}

function portalUserStatusBadge(status: PortalUserStatus) {
  const variant = status === 'active' ? 'default' : status === 'suspended' ? 'destructive' : 'secondary'
  return <Badge variant={variant}>{status}</Badge>
}

function requestStatusBadge(status: PortalRequestStatus) {
  const variant = status === 'converted' || status === 'resolved'
    ? 'default'
    : status === 'declined'
      ? 'destructive'
      : status === 'submitted'
        ? 'secondary'
        : 'outline'
  return <Badge variant={variant}>{status.replaceAll('-', ' ')}</Badge>
}

function PortalUsersPage() {
  const { user, companies, branches, customers, portalUsers } = usePortalAdminData()
  const canView = usePermission('customer-portal.portal-users.view')
  const canCreate = usePermission('customer-portal.portal-users.create')
  const canEdit = usePermission('customer-portal.portal-users.edit')
  const initialCompany = user?.defaultCompanyId && companies.some((company) => company.id === user.defaultCompanyId)
    ? user.defaultCompanyId
    : companies[0]?.id ?? ''
  const [companyId, setCompanyId] = useState(initialCompany)
  const [editingId, setEditingId] = useState('')
  const [draft, setDraft] = useState<PortalUserDraft>({
    companyId: initialCompany,
    customerId: '',
    contactName: '',
    email: '',
    phone: '',
    portalPassword: '',
    portalStatus: 'active',
    notes: '',
  })
  const filteredUsers = portalUsers.filter((portalUser) => portalUser.companyId === companyId)
  const availableCustomers = customers.filter((customer) => customer.companyId === draft.companyId && (customer.isActive || customer.id === draft.customerId))

  function reset(nextCompany = companyId) {
    setEditingId('')
    setDraft({
      companyId: nextCompany,
      customerId: '',
      contactName: '',
      email: '',
      phone: '',
      portalPassword: '',
      portalStatus: 'active',
      notes: '',
    })
  }

  function edit(portalUser: PortalUser) {
    setEditingId(portalUser.id)
    setDraft({
      companyId: portalUser.companyId,
      customerId: portalUser.customerId,
      contactName: portalUser.contactName,
      email: portalUser.email,
      phone: portalUser.phone,
      portalPassword: '',
      portalStatus: portalUser.portalStatus,
      notes: portalUser.notes,
    })
    setCompanyId(portalUser.companyId)
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const email = draft.email.trim().toLowerCase()
    const contactName = draft.contactName.trim()
    const customer = customers.find((record) => record.id === draft.customerId && record.companyId === draft.companyId)
    if (!companies.some((company) => company.id === draft.companyId) || !customer || !contactName || !email) {
      toast.error('Choose a company and customer, then enter the portal contact name and email.')
      return
    }
    if (email === DEMO_PORTAL_ACCOUNT.email) {
      toast.error('The built-in demo portal email is reserved.')
      return
    }
    const duplicate = portalUsers.some((record) => record.email.toLowerCase() === email && record.id !== editingId)
    if (duplicate) {
      toast.error('That email address already has a portal account.')
      return
    }
    if (!editingId && draft.portalPassword.length < 8) {
      toast.error('Set an initial demo password with at least 8 characters.')
      return
    }
    if (draft.portalPassword && draft.portalPassword.length < 8) {
      toast.error('A replacement demo password must contain at least 8 characters.')
      return
    }
    if (editingId) {
      const current = portalUsers.find((record) => record.id === editingId)
      if (!current) {
        toast.error('The portal user no longer exists.')
        return
      }
      const updated = repositories.portalUsers.update(editingId, {
        companyId: draft.companyId,
        customerId: draft.customerId,
        contactName,
        email,
        phone: draft.phone.trim(),
        ...(draft.portalPassword ? { portalPassword: draft.portalPassword } : {}),
        portalStatus: draft.portalStatus,
        notes: draft.notes.trim(),
      })
      if (!updated) {
        toast.error('Could not update the portal user.')
        return
      }
      toast.success(`${updated.contactName}'s portal account was updated.`)
    } else {
      const created = repositories.portalUsers.create({
        ...draft,
        contactName,
        email,
        phone: draft.phone.trim(),
        notes: draft.notes.trim(),
      })
      if (!created) {
        toast.error('Could not create the portal user.')
        return
      }
      toast.success(`Portal account created for ${contactName}.`)
    }
    setCompanyId(draft.companyId)
    reset(draft.companyId)
  }

  const customerNames = new Map(customers.map((customer) => [customer.id, customer.name]))
  const companyNames = new Map(companies.map((company) => [company.id, company.name]))
  const branchCounts = branches.reduce((counts, branch) => counts.set(branch.companyId, (counts.get(branch.companyId) ?? 0) + 1), new Map<string, number>())
  const columns: Column<PortalUser>[] = [
    { key: 'contact', header: 'Portal contact', value: (row) => row.contactName, sortable: true, cell: (row) => <div><p className="font-medium">{row.contactName}</p><p className="text-xs text-muted-foreground">{row.email}</p></div> },
    { key: 'customer', header: 'Customer', value: (row) => customerNames.get(row.customerId) ?? '', sortable: true, cell: (row) => customerNames.get(row.customerId) ?? 'Customer unavailable' },
    { key: 'company', header: 'Company', value: (row) => companyNames.get(row.companyId) ?? '', cell: (row) => companyNames.get(row.companyId) ?? 'Company unavailable' },
    { key: 'phone', header: 'Phone', value: (row) => row.phone, cell: (row) => row.phone || '—' },
    { key: 'status', header: 'Access', value: (row) => row.portalStatus, cell: (row) => portalUserStatusBadge(row.portalStatus) },
    { key: 'lastLogin', header: 'Last sign in', value: (row) => row.lastLoginAt ?? '', cell: (row) => row.lastLoginAt ? formatDate(row.lastLoginAt.slice(0, 10)) : 'Never' },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex flex-wrap gap-2">
          {canEdit && <Button size="sm" variant="outline" onClick={() => edit(row)}>Edit</Button>}
          {canEdit && <Button size="sm" variant={row.portalStatus === 'active' ? 'destructive' : 'outline'} onClick={() => {
            const nextStatus: PortalUserStatus = row.portalStatus === 'active' ? 'suspended' : 'active'
            repositories.portalUsers.update(row.id, { portalStatus: nextStatus })
            toast.success(nextStatus === 'active' ? 'Portal access enabled.' : 'Portal access suspended.')
          }}>{row.portalStatus === 'active' ? 'Suspend' : 'Activate'}</Button>}
        </div>
      ),
      value: (row) => row.portalStatus,
    },
  ]

  if (!canView) return <AdminShell pageKey="portal-users"><AccessDenied /></AdminShell>
  return (
    <AdminShell pageKey="portal-users">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card><CardHeader className="flex flex-row items-center gap-3"><UsersIcon className="size-5 text-primary" /><div><CardDescription>Portal accounts</CardDescription><CardTitle className="text-2xl">{filteredUsers.length}</CardTitle></div></CardHeader></Card>
        <Card><CardHeader className="flex flex-row items-center gap-3"><ShieldCheckIcon className="size-5 text-primary" /><div><CardDescription>Active access</CardDescription><CardTitle className="text-2xl">{filteredUsers.filter((portalUser) => portalUser.portalStatus === 'active' && portalUser.isActive).length}</CardTitle></div></CardHeader></Card>
        <Card><CardHeader className="flex flex-row items-center gap-3"><GlobeIcon className="size-5 text-primary" /><div><CardDescription>Branches</CardDescription><CardTitle className="text-2xl">{branchCounts.get(companyId) ?? 0}</CardTitle></div></CardHeader></Card>
      </div>
      <Card>
        <CardHeader><CardTitle>{editingId ? 'Edit portal account' : 'Create portal account'}</CardTitle><CardDescription>Portal access is linked to a customer master record in the selected company. The initial password is a browser-local demo credential.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={save} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <SelectField id="portal-user-company" label="Company" value={draft.companyId} onChange={(value) => {
                const nextCustomer = customers.find((customer) => customer.companyId === value && customer.isActive)
                setDraft((current) => ({ ...current, companyId: value, customerId: nextCustomer?.id ?? '' }))
              }} required options={[{ value: '', label: 'Select company' }, ...companies.map((company) => ({ value: company.id, label: company.name }))]} />
              <SelectField id="portal-user-customer" label="Customer" value={draft.customerId} onChange={(value) => setDraft((current) => ({ ...current, customerId: value }))} required options={[{ value: '', label: 'Select customer' }, ...availableCustomers.map((customer) => ({ value: customer.id, label: customer.name }))]} />
              <TextField id="portal-user-contact" label="Contact name" value={draft.contactName} onChange={(value) => setDraft((current) => ({ ...current, contactName: value }))} required />
              <TextField id="portal-user-email" label="Email" type="email" value={draft.email} onChange={(value) => setDraft((current) => ({ ...current, email: value }))} required />
              <TextField id="portal-user-phone" label="Phone" value={draft.phone} onChange={(value) => setDraft((current) => ({ ...current, phone: value }))} />
              <TextField id="portal-user-password" label={editingId ? 'Reset demo password (optional)' : 'Initial demo password'} type="password" value={draft.portalPassword} onChange={(value) => setDraft((current) => ({ ...current, portalPassword: value }))} required={!editingId} placeholder={editingId ? 'Leave blank to keep current password' : 'At least 8 characters'} />
              {editingId && <SelectField id="portal-user-status" label="Access status" value={draft.portalStatus} onChange={(value) => setDraft((current) => ({ ...current, portalStatus: value as PortalUserStatus }))} options={['invited', 'active', 'suspended'].map((status) => ({ value: status, label: status }))} />}
            </div>
            <div className="space-y-1.5"><Label htmlFor="portal-user-notes">Notes</Label><Textarea id="portal-user-notes" value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} /></div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={editingId ? !canEdit : !canCreate}>{editingId ? <><SaveIcon data-icon="inline-start" />Save portal user</> : <><UserPlusIcon data-icon="inline-start" />Create portal user</>}</Button>
              {editingId && <Button type="button" variant="outline" onClick={() => reset()}>Cancel edit</Button>}
            </div>
          </form>
          <div className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm">
            <p className="font-medium">Demo authentication only</p>
            <p className="mt-1 text-muted-foreground">Portal passwords are stored in this browser's demo data. Do not use real customer credentials; production access requires server-side authentication and encrypted credential storage.</p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Portal user register</CardTitle><CardDescription>Suspended accounts cannot sign in. Existing sessions are revalidated on portal navigation.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <SelectField id="portal-users-filter-company" label="Filter company" value={companyId} onChange={(value) => { setCompanyId(value); reset(value) }} options={companies.map((company) => ({ value: company.id, label: company.name }))} />
          <DataTable rows={filteredUsers} columns={columns} exportName="customer-portal-users" searchPlaceholder="Search contact, email, customer…" emptyTitle="No portal users" emptyDescription="Add a customer master record before creating its portal account." />
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Demo portal sign-in</CardTitle><CardDescription>Use the built-in demo account to preview the customer-facing workspace.</CardDescription></CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm"><p className="font-medium">{DEMO_PORTAL_ACCOUNT.email}</p><p className="text-muted-foreground">Password: {DEMO_PORTAL_ACCOUNT.password}</p></div>
          <Button nativeButton={false} variant="outline" render={<Link href="/portal/login" target="_blank" />}><ArrowUpRightIcon data-icon="inline-start" />Open customer login</Button>
        </CardContent>
      </Card>
    </AdminShell>
  )
}

function PortalRequestsPage() {
  const { user, companies, branches, customers, portalUsers, portalRequests, salesEnquiries } = usePortalAdminData()
  const canView = usePermission('customer-portal.portal-requests.view')
  const canReview = usePermission('customer-portal.portal-requests.approve')
  const canConvert = usePermission('customer-portal.portal-requests.edit')
  const [companyId, setCompanyId] = useState(user?.defaultCompanyId ?? companies[0]?.id ?? '')
  const [branchId, setBranchId] = useState('all')
  const [reviewingId, setReviewingId] = useState('')
  const [reviewNote, setReviewNote] = useState('')
  const visible = portalRequests.filter((request) =>
    (!companyId || request.companyId === companyId) &&
    (branchId === 'all' || request.branchId === branchId),
  ).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const customerNames = new Map(customers.map((customer) => [customer.id, customer.name]))
  const contactNames = new Map(portalUsers.map((portalUser) => [portalUser.id, portalUser.contactName]))
  const branchOptions = branches.filter((branch) => !companyId || branch.companyId === companyId)

  function review(request: CustomerPortalRequest, status: 'in-review' | 'declined' | 'resolved') {
    if (!canReview) {
      toast.error('You do not have permission to review portal requests.')
      return
    }
    if (status === 'declined' && !reviewNote.trim()) {
      toast.error('Add a reason before declining a customer request.')
      return
    }
    const updated = repositories.customerPortalRequests.update(request.id, {
      requestStatus: status,
      reviewedAt: new Date().toISOString(),
      reviewedBy: user?.name ?? 'Portal reviewer',
      reviewNote: reviewNote.trim(),
    })
    if (!updated) {
      toast.error('The request could not be updated.')
      return
    }
    setReviewingId('')
    setReviewNote('')
    toast.success(status === 'in-review' ? 'Request moved to review.' : status === 'resolved' ? 'Support request resolved.' : 'Request declined.')
  }

  function convertToEnquiry(request: CustomerPortalRequest) {
    if (!canConvert || request.requestType !== 'quote' || !request.customerId) {
      toast.error('A quote request with a linked customer record and conversion permission is required.')
      return
    }
    if (request.salesEnquiryId || salesEnquiries.some((enquiry) => enquiry.notes.includes(`Portal request ${request.code}`))) {
      toast.error('This request has already been converted.')
      return
    }
    const enquiry = repositories.salesEnquiries.create({
      companyId: request.companyId,
      branchId: request.branchId,
      customerId: request.customerId,
      title: request.title,
      source: 'Customer portal',
      service: request.service,
      originCity: request.originCity,
      destinationCity: request.destinationCity,
      cargoDescription: request.cargoDescription,
      expectedValue: request.expectedValue,
      requestedPickupDate: request.requestedPickupDate,
      followUpDate: DEMO_TODAY,
      assignedTo: user?.name ?? 'Sales team',
      notes: [`Portal request ${request.code}`, request.message].filter(Boolean).join(' · '),
      status: 'New',
    })
    if (!enquiry) {
      toast.error('Could not create a sales enquiry from this request.')
      return
    }
    repositories.customerPortalRequests.update(request.id, {
      requestStatus: 'converted',
      salesEnquiryId: enquiry.id,
      reviewedAt: new Date().toISOString(),
      reviewedBy: user?.name ?? 'Portal reviewer',
      reviewNote: 'Converted to sales enquiry.',
    })
    toast.success(`${request.code} converted to enquiry ${enquiry.code}.`)
  }

  const columns: Column<CustomerPortalRequest>[] = [
    { key: 'date', header: 'Received', value: (row) => row.createdAt, sortable: true, cell: (row) => formatDate(row.createdAt.slice(0, 10)) },
    { key: 'code', header: 'Request', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono">{row.code}</span> },
    { key: 'type', header: 'Type', value: (row) => row.requestType, cell: (row) => row.requestType === 'quote' ? 'Quote / shipment' : 'Support' },
    { key: 'customer', header: 'Customer', value: (row) => row.customerName, sortable: true, cell: (row) => <div><p className="font-medium">{customerNames.get(row.customerId ?? '') ?? row.customerName}</p><p className="text-xs text-muted-foreground">{contactNames.get(row.portalUserId ?? '') ?? row.contactName} · {row.portalEmail}</p></div> },
    { key: 'request', header: 'Request details', value: (row) => `${row.title} ${row.originCity} ${row.destinationCity} ${row.message}`, cell: (row) => <div><p className="font-medium">{row.title}</p><p className="text-xs text-muted-foreground">{row.requestType === 'quote' ? `${row.originCity} → ${row.destinationCity} · ${row.service} · ${formatDate(row.requestedPickupDate)}` : row.message}</p>{row.reviewNote && <p className="mt-1 text-xs text-muted-foreground">{row.reviewNote}</p>}</div> },
    { key: 'status', header: 'Status', value: (row) => row.requestStatus, cell: (row) => requestStatusBadge(row.requestStatus) },
    { key: 'enquiry', header: 'Enquiry', value: (row) => row.salesEnquiryId ?? '', cell: (row) => row.salesEnquiryId ? salesEnquiries.find((enquiry) => enquiry.id === row.salesEnquiryId)?.code ?? 'Converted' : '—' },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex min-w-48 flex-col gap-2">
          {row.requestStatus === 'submitted' && canReview && <Button size="sm" variant="outline" onClick={() => review(row, 'in-review')}>Start review</Button>}
          {row.requestType === 'quote' && ['submitted', 'in-review'].includes(row.requestStatus) && canConvert && <Button size="sm" onClick={() => convertToEnquiry(row)} disabled={!row.customerId}>Convert to enquiry</Button>}
          {row.requestType === 'support' && ['submitted', 'in-review'].includes(row.requestStatus) && canReview && <Button size="sm" onClick={() => review(row, 'resolved')}>Resolve support</Button>}
          {['submitted', 'in-review'].includes(row.requestStatus) && canReview && (
            reviewingId === row.id ? (
              <div className="space-y-2">
                <Input value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Reason / resolution note" aria-label="Reason or resolution note" />
                <div className="flex gap-2"><Button size="sm" variant="destructive" onClick={() => review(row, 'declined')}>Confirm decline</Button><Button size="sm" variant="outline" onClick={() => { setReviewingId(''); setReviewNote('') }}>Cancel</Button></div>
              </div>
            ) : <Button size="sm" variant="destructive" onClick={() => setReviewingId(row.id)}>Decline</Button>
          )}
        </div>
      ),
      value: (row) => row.requestStatus,
    },
  ]
  const openCount = visible.filter((request) => ['submitted', 'in-review'].includes(request.requestStatus)).length
  const convertedCount = visible.filter((request) => request.requestStatus === 'converted').length

  if (!canView) return <AdminShell pageKey="portal-requests"><AccessDenied /></AdminShell>
  return (
    <AdminShell pageKey="portal-requests">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardHeader><CardDescription>Requests</CardDescription><CardTitle>{visible.length}</CardTitle></CardHeader></Card>
        <Card><CardHeader><CardDescription>Awaiting action</CardDescription><CardTitle>{openCount}</CardTitle></CardHeader></Card>
        <Card><CardHeader><CardDescription>Converted to enquiries</CardDescription><CardTitle>{convertedCount}</CardTitle></CardHeader></Card>
      </div>
      <Card>
        <CardHeader><CardTitle>Customer request register</CardTitle><CardDescription>Quote requests can be converted to sales enquiries; support requests can be resolved or declined with a note.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField id="portal-request-company" label="Company" value={companyId} onChange={(value) => { setCompanyId(value); setBranchId('all') }} options={companies.map((company) => ({ value: company.id, label: company.name }))} />
            <SelectField id="portal-request-branch" label="Branch" value={branchId} onChange={setBranchId} options={[{ value: 'all', label: 'All branches' }, ...branchOptions.map((branch) => ({ value: branch.id, label: branch.name }))]} />
          </div>
          <DataTable rows={visible} columns={columns} exportName="customer-portal-requests" searchPlaceholder="Search request, customer, route…" emptyTitle="No customer portal requests" emptyDescription="Customer quote and support requests will appear here." />
        </CardContent>
      </Card>
    </AdminShell>
  )
}

function PortalSettingsPage() {
  const { user, companies, branches, portalSettings } = usePortalAdminData()
  const canView = usePermission('customer-portal.portal-settings.view')
  const canCreate = usePermission('customer-portal.portal-settings.create')
  const canEdit = usePermission('customer-portal.portal-settings.edit')
  const initialCompany = user?.defaultCompanyId && companies.some((company) => company.id === user.defaultCompanyId)
    ? user.defaultCompanyId
    : companies[0]?.id ?? ''
  const [companyId, setCompanyId] = useState(initialCompany)
  const [editingId, setEditingId] = useState('')
  const [draft, setDraft] = useState<PortalSettingsDraft>({
    companyId: initialCompany,
    branchId: branches.find((branch) => branch.companyId === initialCompany && branch.isActive)?.id ?? '',
    portalEnabled: true,
    trackingEnabled: true,
    quoteRequestsEnabled: true,
    supportRequestsEnabled: true,
    supportContactEmail: '',
    supportContactPhone: '',
    welcomeMessage: 'Welcome to our customer portal. Track shipments and send service requests from one place.',
  })
  const companyBranches = branches.filter((branch) => branch.companyId === companyId && branch.isActive)
  const selectedSetting = portalSettings.find((setting) => setting.companyId === companyId && setting.isActive)

  useEffect(() => {
    if (selectedSetting) {
      setEditingId(selectedSetting.id)
      setDraft({
        companyId: selectedSetting.companyId,
        branchId: selectedSetting.branchId,
        portalEnabled: selectedSetting.portalEnabled,
        trackingEnabled: selectedSetting.trackingEnabled,
        quoteRequestsEnabled: selectedSetting.quoteRequestsEnabled,
        supportRequestsEnabled: selectedSetting.supportRequestsEnabled,
        supportContactEmail: selectedSetting.supportContactEmail,
        supportContactPhone: selectedSetting.supportContactPhone,
        welcomeMessage: selectedSetting.welcomeMessage,
      })
    } else {
      setEditingId('')
      setDraft({
        companyId,
        branchId: companyBranches[0]?.id ?? '',
        portalEnabled: true,
        trackingEnabled: true,
        quoteRequestsEnabled: true,
        supportRequestsEnabled: true,
        supportContactEmail: '',
        supportContactPhone: '',
        welcomeMessage: 'Welcome to our customer portal. Track shipments and send service requests from one place.',
      })
    }
  }, [companyId, selectedSetting?.id, selectedSetting?.updatedAt])

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!companies.some((company) => company.id === draft.companyId)) {
      toast.error('Select a company.')
      return
    }
    if (!companyBranches.some((branch) => branch.id === draft.branchId)) {
      toast.error('Select an active default branch for this company.')
      return
    }
    const payload = {
      ...draft,
      supportContactEmail: draft.supportContactEmail.trim(),
      supportContactPhone: draft.supportContactPhone.trim(),
      welcomeMessage: draft.welcomeMessage.trim(),
    }
    if (editingId) {
      const updated = repositories.portalSettings.update(editingId, payload)
      if (!updated) {
        toast.error('Could not save Customer Portal settings.')
        return
      }
      toast.success('Customer Portal settings saved.')
    } else {
      const duplicate = portalSettings.find((setting) => setting.companyId === draft.companyId)
      if (duplicate) {
        toast.error('Settings already exist for this company. Select that company to edit them.')
        return
      }
      const created = repositories.portalSettings.create(payload)
      if (!created) {
        toast.error('Could not create Customer Portal settings.')
        return
      }
      setEditingId(created.id)
      toast.success('Customer Portal settings created.')
    }
  }

  if (!canView) return <AdminShell pageKey="portal-settings"><AccessDenied /></AdminShell>
  return (
    <AdminShell pageKey="portal-settings">
      <Card>
        <CardHeader><CardTitle>Company portal settings</CardTitle><CardDescription>Choose what customer accounts can access. New companies default to enabled portal access until settings are explicitly changed.</CardDescription></CardHeader>
        <CardContent className="space-y-5">
          <SelectField id="portal-settings-company" label="Company" value={companyId} onChange={setCompanyId} options={companies.map((company) => ({ value: company.id, label: company.name }))} />
          <form onSubmit={save} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField id="portal-settings-branch" label="Default request branch" value={draft.branchId} onChange={(value) => setDraft((current) => ({ ...current, branchId: value }))} options={companyBranches.map((branch) => ({ value: branch.id, label: branch.name }))} />
              <TextField id="portal-settings-email" label="Support email" type="email" value={draft.supportContactEmail} onChange={(value) => setDraft((current) => ({ ...current, supportContactEmail: value }))} />
              <TextField id="portal-settings-phone" label="Support phone" value={draft.supportContactPhone} onChange={(value) => setDraft((current) => ({ ...current, supportContactPhone: value }))} />
            </div>
            <div className="space-y-1.5"><Label htmlFor="portal-settings-welcome">Welcome message</Label><Textarea id="portal-settings-welcome" value={draft.welcomeMessage} onChange={(event) => setDraft((current) => ({ ...current, welcomeMessage: event.target.value }))} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ['portalEnabled', 'Enable customer portal sign-in'],
                ['trackingEnabled', 'Allow customers to track shipments'],
                ['quoteRequestsEnabled', 'Accept quote / shipment requests'],
                ['supportRequestsEnabled', 'Accept support requests'],
              ].map(([key, title]) => (
                <label key={key} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
                  <input
                    type="checkbox"
                    checked={draft[key as keyof PortalSettingsDraft] as boolean}
                    onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.checked }))}
                    className="size-4 accent-primary"
                  />
                  {title}
                </label>
              ))}
            </div>
            <Button type="submit" disabled={editingId ? !canEdit : !canCreate}><SaveIcon data-icon="inline-start" />Save portal settings</Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Access and data protection</CardTitle><CardDescription>Portal access is customer-scoped and separate from the ERP login.</CardDescription></CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>Customers can only see bookings linked to their customer master record and requests created from their portal account.</p>
          <p>Demo portal passwords are stored in browser-local data. A production rollout needs server-side identity, secure password hashing, access recovery and rate limiting.</p>
        </CardContent>
      </Card>
    </AdminShell>
  )
}

export function PortalAdminPages({ pageKey }: { pageKey: PortalAdminPageKey }) {
  if (pageKey === 'portal-users') return <PortalUsersPage />
  if (pageKey === 'portal-requests') return <PortalRequestsPage />
  return <PortalSettingsPage />
}

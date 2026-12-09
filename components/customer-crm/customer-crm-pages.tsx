'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import Decimal from 'decimal.js'
import {
  ArrowUpRightIcon,
  CheckCircle2Icon,
  CircleAlertIcon,
  CreditCardIcon,
  EditIcon,
  FileTextIcon,
  SaveIcon,
  UsersIcon,
  WalletIcon,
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
import { nextDocumentNumber, repositories, useEntityList } from '@/lib/data/repository'
import type { Booking, CustomerComplaint, CustomerPayment, ExpensePaymentMethod, MasterDataRecord } from '@/lib/data/types'

type CrmPageKey =
  | 'customer-dashboard'
  | 'customer-list'
  | 'credit-limits'
  | 'customer-ledger'
  | 'customer-aging'
  | 'complaints'

type CustomerDraft = {
  name: string
  companyId: string
  recordType: string
  contactPerson: string
  phone: string
  email: string
  city: string
  creditLimit: string
  creditDays: string
  paymentTerm: string
}

type ComplaintDraft = {
  customerId: string
  bookingId: string
  complaintDate: string
  subject: string
  category: string
  priority: string
  description: string
  assignedTo: string
  resolutionNote: string
  status: string
}

type LedgerRow = {
  id: string
  date: string
  reference: string
  type: string
  description: string
  debit: number
  credit: number
  balance: number
}

type AgingRow = {
  id: string
  customer: string
  company: string
  invoiceCount: number
  current: number
  days1to30: number
  days31to60: number
  days61to90: number
  days90plus: number
  total: number
}

const pageTitles: Record<CrmPageKey, string> = {
  'customer-dashboard': 'Customer Dashboard',
  'customer-list': 'Customer List',
  'credit-limits': 'Credit Limits',
  'customer-ledger': 'Customer Ledger',
  'customer-aging': 'Customer Aging',
  complaints: 'Complaints',
}

const crmLinks: Array<{ key: CrmPageKey; description: string }> = [
  { key: 'customer-list', description: 'Customer profiles, contacts and account status' },
  { key: 'credit-limits', description: 'Credit limits, exposure and available credit' },
  { key: 'customer-ledger', description: 'Booking invoices, advances and customer receipts' },
  { key: 'customer-aging', description: 'Outstanding receivables grouped by due date' },
  { key: 'complaints', description: 'Log customer issues and track resolution' },
]

const fallbackPaymentMethods: ExpensePaymentMethod[] = ['Cash', 'Bank transfer', 'Mobile banking', 'Card']
const complaintCategories = ['Service quality', 'Delay', 'Cargo damage', 'Billing', 'Communication', 'Other']
const complaintPriorities = ['Low', 'Medium', 'High', 'Critical']
const complaintStatuses = ['Open', 'Investigating', 'Resolved', 'Closed']

function today() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function formatMoney(value: Decimal | string | number) {
  const amount = value instanceof Decimal ? value.toNumber() : Number(value)
  return `৳${amount.toLocaleString('en-BD', { maximumFractionDigits: 2 })}`
}

function formatDate(value: string) {
  if (!value) return '—'
  const date = new Date(`${value.slice(0, 10)}T00:00:00`)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium' }).format(date)
}

function dayNumber(value: string) {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

function addDays(value: string, days: number) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`)
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function daysPastDue(dueDate: string, asOf = today()) {
  return Math.max(0, Math.floor((dayNumber(asOf) - dayNumber(dueDate)) / 86400000))
}

function getCustomerBookings(customer: MasterDataRecord, bookings: Booking[]) {
  const normalizedName = customer.name.trim().toLowerCase()
  return bookings.filter((booking) => {
    if (booking.customerId) return booking.customerId === customer.id
    return (
      booking.customerName.trim().toLowerCase() === normalizedName &&
      (!customer.companyId || customer.companyId === booking.companyId)
    )
  })
}

function getBookingOutstanding(booking: Booking, payments: CustomerPayment[]) {
  const receipts = payments
    .filter((payment) => payment.bookingId === booking.id)
    .reduce((total, payment) => total.plus(payment.amount), new Decimal(0))
  const balance = new Decimal(booking.freightCharge || 0)
    .minus(booking.advanceAmount || 0)
    .minus(receipts)
  return balance.greaterThan(0) ? balance : new Decimal(0)
}

function getCustomerOutstanding(customer: MasterDataRecord, bookings: Booking[], payments: CustomerPayment[]) {
  return getCustomerBookings(customer, bookings).reduce(
    (total, booking) => total.plus(getBookingOutstanding(booking, payments)),
    new Decimal(0),
  )
}

function getBookingDueDate(booking: Booking, customer: MasterDataRecord) {
  const baseDate = booking.paymentTerm === 'Prepaid' ? booking.pickupDate : booking.deliveryDate
  if (booking.paymentTerm !== 'Credit') return baseDate
  const configuredDays = Number(customer.creditDays ?? '30')
  const creditDays = Number.isFinite(configuredDays) ? Math.max(0, Math.trunc(configuredDays)) : 30
  return addDays(baseDate, creditDays)
}

function getCustomerLedger(
  customer: MasterDataRecord,
  bookings: Booking[],
  payments: CustomerPayment[],
): LedgerRow[] {
  const entries: Array<Omit<LedgerRow, 'balance'> & { order: number }> = []
  for (const booking of getCustomerBookings(customer, bookings)) {
    const date = booking.createdAt.slice(0, 10)
    entries.push({
      id: `${booking.id}-invoice`,
      date,
      reference: booking.code,
      type: 'Invoice',
      description: `${booking.originCity} → ${booking.destinationCity}`,
      debit: Number(booking.freightCharge),
      credit: 0,
      order: 0,
    })
    if (Number(booking.advanceAmount) > 0) {
      entries.push({
        id: `${booking.id}-advance`,
        date,
        reference: booking.code,
        type: 'Advance',
        description: 'Booking advance received',
        debit: 0,
        credit: Number(booking.advanceAmount),
        order: 1,
      })
    }
  }
  const bookingIds = new Set(getCustomerBookings(customer, bookings).map((booking) => booking.id))
  for (const payment of payments.filter((item) => item.customerId === customer.id && bookingIds.has(item.bookingId))) {
    entries.push({
      id: payment.id,
      date: payment.paymentDate,
      reference: payment.reference || payment.code,
      type: 'Receipt',
      description: payment.paymentMethod,
      debit: 0,
      credit: Number(payment.amount),
      order: 2,
    })
  }
  entries.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.reference.localeCompare(b.reference))
  let balance = new Decimal(0)
  return entries.map(({ order: _order, ...entry }) => {
    balance = balance.plus(entry.debit).minus(entry.credit)
    return { ...entry, balance: balance.toNumber() }
  })
}

function getCustomerAging(
  customers: MasterDataRecord[],
  bookings: Booking[],
  payments: CustomerPayment[],
  companyNames: Map<string, string>,
): AgingRow[] {
  return customers.map((customer) => {
    const row: AgingRow = {
      id: customer.id,
      customer: customer.name,
      company: customer.companyId ? companyNames.get(customer.companyId) ?? '—' : 'All companies',
      invoiceCount: 0,
      current: 0,
      days1to30: 0,
      days31to60: 0,
      days61to90: 0,
      days90plus: 0,
      total: 0,
    }
    for (const booking of getCustomerBookings(customer, bookings)) {
      const outstanding = getBookingOutstanding(booking, payments)
      if (!outstanding.greaterThan(0)) continue
      const overdue = daysPastDue(getBookingDueDate(booking, customer))
      const bucket =
        overdue === 0 ? 'current'
          : overdue <= 30 ? 'days1to30'
            : overdue <= 60 ? 'days31to60'
              : overdue <= 90 ? 'days61to90'
                : 'days90plus'
      row[bucket] += outstanding.toNumber()
      row.total += outstanding.toNumber()
      row.invoiceCount += 1
    }
    return row
  }).filter((row) => row.total > 0)
}

function emptyCustomerDraft(companyId = ''): CustomerDraft {
  return {
    name: '',
    companyId,
    recordType: 'Company',
    contactPerson: '',
    phone: '',
    email: '',
    city: '',
    creditLimit: '',
    creditDays: '',
    paymentTerm: 'Credit',
  }
}

function customerDraftFromRecord(customer: MasterDataRecord): CustomerDraft {
  return {
    name: customer.name,
    companyId: customer.companyId ?? '',
    recordType: customer.recordType ?? 'Company',
    contactPerson: customer.contactPerson ?? '',
    phone: customer.phone ?? '',
    email: customer.email ?? '',
    city: customer.city ?? '',
    creditLimit: customer.creditLimit ?? '',
    creditDays: customer.creditDays ?? '',
    paymentTerm: customer.paymentTerm ?? 'Credit',
  }
}

function emptyComplaintDraft(customerId = ''): ComplaintDraft {
  return {
    customerId,
    bookingId: '',
    complaintDate: today(),
    subject: '',
    category: complaintCategories[0],
    priority: 'Medium',
    description: '',
    assignedTo: '',
    resolutionNote: '',
    status: 'Open',
  }
}

function MetricCard({ label, value, note, icon }: { label: string; value: string; note: string; icon: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-2">
        <div><CardDescription>{label}</CardDescription><CardTitle className="mt-1 text-2xl tabular-nums">{value}</CardTitle></div>
        <span className="rounded-md bg-muted p-2 text-muted-foreground">{icon}</span>
      </CardHeader>
      <CardContent><p className="text-xs text-muted-foreground">{note}</p></CardContent>
    </Card>
  )
}

function CrmNavigationCard({ page, description }: { page: CrmPageKey; description: string }) {
  return (
    <Card>
      <CardHeader><CardTitle>{pageTitles[page]}</CardTitle><CardDescription>{description}</CardDescription></CardHeader>
      <CardContent>
        <Button nativeButton={false} variant="outline" render={<Link href={`/customers-crm/${page}`} />}>
          Open {pageTitles[page].toLowerCase()} <ArrowUpRightIcon data-icon="inline-end" />
        </Button>
      </CardContent>
    </Card>
  )
}

function CustomerDashboard({
  customers,
  bookings,
  payments,
  complaints,
  companyNames,
}: {
  customers: MasterDataRecord[]
  bookings: Booking[]
  payments: CustomerPayment[]
  complaints: CustomerComplaint[]
  companyNames: Map<string, string>
}) {
  const activeCustomers = customers.filter((customer) => customer.isActive)
  const outstanding = activeCustomers.reduce(
    (total, customer) => total.plus(getCustomerOutstanding(customer, bookings, payments)),
    new Decimal(0),
  )
  const overdueRows = getCustomerAging(activeCustomers, bookings, payments, companyNames)
  const overdueAmount = overdueRows.reduce(
    (total, row) => total.plus(row.days1to30 + row.days31to60 + row.days61to90 + row.days90plus),
    new Decimal(0),
  )
  const openComplaints = complaints.filter((complaint) => complaint.status !== 'Resolved' && complaint.status !== 'Closed')
  const overLimitCount = activeCustomers.filter((customer) => {
    if (customer.creditLimit === undefined || customer.creditLimit === '') return false
    return getCustomerOutstanding(customer, bookings, payments).greaterThan(customer.creditLimit)
  }).length
  const recentComplaints = [...complaints].sort((a, b) => b.complaintDate.localeCompare(a.complaintDate)).slice(0, 5)

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Customer Dashboard"
        description="Monitor customer accounts, credit exposure, receivables and support issues."
        breadcrumbs={[{ label: 'Customers & CRM' }, { label: 'Customer Dashboard' }]}
        actions={<Button nativeButton={false} render={<Link href="/customers-crm/customer-list" />}><UsersIcon data-icon="inline-start" />Customer list</Button>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Active customers" value={String(activeCustomers.length)} note={`${customers.length - activeCustomers.length} inactive accounts`} icon={<UsersIcon className="size-4" />} />
        <MetricCard label="Open receivables" value={formatMoney(outstanding)} note={`${bookings.length} visible bookings`} icon={<WalletIcon className="size-4" />} />
        <MetricCard label="Overdue receivables" value={formatMoney(overdueAmount)} note={`${overdueRows.length} customer accounts overdue`} icon={<CircleAlertIcon className="size-4" />} />
        <MetricCard label="Over credit limit" value={String(overLimitCount)} note="Accounts over configured credit" icon={<CreditCardIcon className="size-4" />} />
        <MetricCard label="Open complaints" value={String(openComplaints.length)} note="Open or being investigated" icon={<FileTextIcon className="size-4" />} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {crmLinks.map((item) => <CrmNavigationCard key={item.key} page={item.key} description={item.description} />)}
      </div>
      <Card>
        <CardHeader><CardTitle>Recent customer complaints</CardTitle><CardDescription>Latest support issues and their current status.</CardDescription></CardHeader>
        <CardContent>
          <DataTable
            rows={recentComplaints}
            columns={[
              { key: 'date', header: 'Date', value: (row) => row.complaintDate, sortable: true, cell: (row) => formatDate(row.complaintDate) },
              { key: 'subject', header: 'Complaint', value: (row) => `${row.subject} ${row.description}`, cell: (row) => <div><p className="font-medium">{row.subject}</p><p className="max-w-md truncate text-xs text-muted-foreground">{row.description}</p></div> },
              { key: 'customer', header: 'Customer', value: (row) => customers.find((customer) => customer.id === row.customerId)?.name ?? '', cell: (row) => customers.find((customer) => customer.id === row.customerId)?.name ?? '—' },
              { key: 'priority', header: 'Priority', value: (row) => row.priority, cell: (row) => <Badge variant={row.priority === 'Critical' || row.priority === 'High' ? 'destructive' : 'outline'}>{row.priority}</Badge> },
              { key: 'status', header: 'Status', value: (row) => row.status, cell: (row) => <Badge variant={row.status === 'Resolved' || row.status === 'Closed' ? 'secondary' : 'default'}>{row.status}</Badge> },
            ]}
            searchPlaceholder="Search complaints…"
            exportName="customer-recent-complaints"
            emptyTitle="No customer complaints"
            emptyDescription="New complaints will appear here."
          />
        </CardContent>
      </Card>
    </div>
  )
}

function CustomerListPage({
  customers,
  bookings,
  payments,
  companies,
  companyNames,
  defaultCompanyId,
}: {
  customers: MasterDataRecord[]
  bookings: Booking[]
  payments: CustomerPayment[]
  companies: Array<{ id: string; name: string; isActive: boolean }>
  companyNames: Map<string, string>
  defaultCompanyId: string
}) {
  const [draft, setDraft] = useState<CustomerDraft>(() => emptyCustomerDraft(defaultCompanyId))
  const [editingId, setEditingId] = useState<string | null>(null)
  const reset = () => {
    setEditingId(null)
    setDraft(emptyCustomerDraft(defaultCompanyId))
  }
  const saveCustomer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = draft.name.trim()
    const duplicate = customers.some(
      (customer) =>
        customer.id !== editingId &&
        customer.isActive &&
        customer.name.trim().toLowerCase() === name.toLowerCase() &&
        (customer.companyId ?? '') === draft.companyId,
    )
    if (duplicate) {
      toast.error('An active customer with this name already exists for the selected company.')
      return
    }
    if (draft.paymentTerm === 'Credit' && draft.creditDays && (!Number.isInteger(Number(draft.creditDays)) || Number(draft.creditDays) < 0)) {
      toast.error('Credit days must be a non-negative whole number.')
      return
    }
    const payload = {
      kind: 'customers' as const,
      name,
      companyId: draft.companyId || undefined,
      recordType: draft.recordType,
      contactPerson: draft.contactPerson.trim() || undefined,
      phone: draft.phone.trim() || undefined,
      email: draft.email.trim() || undefined,
      city: draft.city.trim() || undefined,
      creditLimit: draft.creditLimit.trim() || undefined,
      creditDays: draft.paymentTerm === 'Credit' ? draft.creditDays.trim() || undefined : undefined,
      paymentTerm: draft.paymentTerm,
    }
    const saved = editingId
      ? repositories.masterData.update(editingId, payload)
      : repositories.masterData.create(payload)
    if (!saved) {
      toast.error('The customer record could not be saved.')
      return
    }
    toast.success(`Customer ${editingId ? 'updated' : 'created'}.`)
    reset()
  }

  const customerColumns: Column<MasterDataRecord>[] = [
    { key: 'code', header: 'Customer ID', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'customer', header: 'Customer', value: (row) => row.name, sortable: true, cell: (row) => <div><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{row.contactPerson || row.phone || row.email || '—'}</p></div> },
    { key: 'company', header: 'Company', value: (row) => companyNames.get(row.companyId ?? '') ?? '', cell: (row) => row.companyId ? companyNames.get(row.companyId) ?? '—' : 'All companies' },
    { key: 'payment-term', header: 'Terms', value: (row) => row.paymentTerm ?? '', cell: (row) => row.paymentTerm ?? 'Not set' },
    { key: 'credit-limit', header: 'Credit limit', value: (row) => Number(row.creditLimit ?? 0), align: 'right', cell: (row) => row.creditLimit ? formatMoney(row.creditLimit) : 'Not set' },
    { key: 'balance', header: 'Outstanding', value: (row) => getCustomerOutstanding(row, bookings, payments).toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(getCustomerOutstanding(row, bookings, payments)) },
    { key: 'status', header: 'Status', value: (row) => row.isActive ? 'Active' : 'Inactive', cell: (row) => <Badge variant={row.isActive ? 'default' : 'secondary'}>{row.isActive ? 'Active' : 'Inactive'}</Badge> },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" onClick={() => { setEditingId(row.id); setDraft(customerDraftFromRecord(row)); document.getElementById('customer-profile-form')?.scrollIntoView({ behavior: 'smooth' }) }}>
            <EditIcon data-icon="inline-start" />Edit
          </Button>
          {row.isActive
            ? <Button size="sm" variant="outline" onClick={() => repositories.masterData.deactivate(row.id)}><XIcon data-icon="inline-start" />Deactivate</Button>
            : <Button size="sm" variant="outline" onClick={() => repositories.masterData.activate(row.id)}><CheckCircle2Icon data-icon="inline-start" />Activate</Button>}
          <Button nativeButton={false} size="sm" variant="ghost" render={<Link href={`/customers-crm/customer-ledger?customer=${row.id}`} />}>Ledger</Button>
        </div>
      ),
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader title="Customer List" description="Manage customer accounts, contacts, commercial terms and account activity." breadcrumbs={[{ label: 'Customers & CRM', href: '/customers-crm/customer-dashboard' }, { label: 'Customer List' }]} />
      <Card id="customer-profile-form">
        <CardHeader><CardTitle>{editingId ? 'Edit customer profile' : 'Add customer'}</CardTitle><CardDescription>Customer profiles are shared with Master Data and can be selected in new bookings.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={saveCustomer} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="grid gap-1.5"><Label htmlFor="crm-customer-name">Customer name *</Label><Input id="crm-customer-name" required value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="crm-customer-company">Company</Label><select id="crm-customer-company" value={draft.companyId} onChange={(event) => setDraft((current) => ({ ...current, companyId: event.target.value }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">All companies</option>{companies.filter((company) => company.isActive).map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="crm-customer-type">Customer type</Label><select id="crm-customer-type" value={draft.recordType} onChange={(event) => setDraft((current) => ({ ...current, recordType: event.target.value }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option>Company</option><option>Individual</option></select></div>
            <div className="grid gap-1.5"><Label htmlFor="crm-contact">Contact person</Label><Input id="crm-contact" value={draft.contactPerson} onChange={(event) => setDraft((current) => ({ ...current, contactPerson: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="crm-phone">Phone</Label><Input id="crm-phone" value={draft.phone} onChange={(event) => setDraft((current) => ({ ...current, phone: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="crm-email">Email</Label><Input id="crm-email" type="email" value={draft.email} onChange={(event) => setDraft((current) => ({ ...current, email: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="crm-city">City</Label><Input id="crm-city" value={draft.city} onChange={(event) => setDraft((current) => ({ ...current, city: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="crm-payment-term">Payment term</Label><select id="crm-payment-term" value={draft.paymentTerm} onChange={(event) => setDraft((current) => ({ ...current, paymentTerm: event.target.value }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option>Prepaid</option><option>Collect</option><option>Credit</option></select></div>
            <div className="grid gap-1.5"><Label htmlFor="crm-credit-limit">Credit limit (BDT)</Label><Input id="crm-credit-limit" type="number" min="0" step="0.01" value={draft.creditLimit} onChange={(event) => setDraft((current) => ({ ...current, creditLimit: event.target.value }))} /></div>
            {draft.paymentTerm === 'Credit' ? <div className="grid gap-1.5"><Label htmlFor="crm-credit-days">Credit days</Label><Input id="crm-credit-days" type="number" min="0" step="1" value={draft.creditDays} onChange={(event) => setDraft((current) => ({ ...current, creditDays: event.target.value }))} placeholder="Default 30 days" /></div> : null}
            <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-4">
              <Button type="submit"><SaveIcon data-icon="inline-start" />{editingId ? 'Save customer' : 'Add customer'}</Button>
              {editingId ? <Button type="button" variant="outline" onClick={reset}><XIcon data-icon="inline-start" />Cancel</Button> : null}
              <Button nativeButton={false} variant="outline" render={<Link href="/master-data/customers" />}>Master data customers</Button>
            </div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Customer register</CardTitle><CardDescription>Search and export customer accounts, check balances, and manage active status.</CardDescription></CardHeader>
        <CardContent><DataTable rows={customers} columns={customerColumns} searchPlaceholder="Search customer, contact, company or terms…" exportName="customer-list" emptyTitle="No customers yet" emptyDescription="Add a customer using the form above." /></CardContent>
      </Card>
    </div>
  )
}

function CreditLimitsPage({
  customers,
  bookings,
  payments,
  companyNames,
}: {
  customers: MasterDataRecord[]
  bookings: Booking[]
  payments: CustomerPayment[]
  companyNames: Map<string, string>
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [limit, setLimit] = useState('')
  const saveLimit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (limit.trim() && (!Number.isFinite(Number(limit)) || Number(limit) < 0)) {
      toast.error('Credit limit must be zero or a positive amount.')
      return
    }
    if (!editingId) {
      toast.error('Select a customer account first.')
      return
    }
    const updated = repositories.masterData.update(editingId, { creditLimit: limit.trim() || undefined })
    if (!updated) {
      toast.error('The credit limit could not be updated.')
      return
    }
    toast.success('Customer credit limit updated.')
    setEditingId(null)
    setLimit('')
  }

  const columns: Column<MasterDataRecord>[] = [
    { key: 'customer', header: 'Customer', value: (row) => row.name, sortable: true, cell: (row) => <div><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{companyNames.get(row.companyId ?? '') ?? 'All companies'}</p></div> },
    { key: 'outstanding', header: 'Open balance', value: (row) => getCustomerOutstanding(row, bookings, payments).toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(getCustomerOutstanding(row, bookings, payments)) },
    { key: 'limit', header: 'Credit limit', value: (row) => Number(row.creditLimit ?? 0), sortable: true, align: 'right', cell: (row) => row.creditLimit ? formatMoney(row.creditLimit) : 'Not configured' },
    {
      key: 'available',
      header: 'Available credit',
      value: (row) => row.creditLimit ? Number(row.creditLimit) - getCustomerOutstanding(row, bookings, payments).toNumber() : 0,
      align: 'right',
      cell: (row) => row.creditLimit ? formatMoney(new Decimal(row.creditLimit).minus(getCustomerOutstanding(row, bookings, payments))) : '—',
    },
    {
      key: 'exposure',
      header: 'Exposure',
      value: (row) => row.creditLimit && getCustomerOutstanding(row, bookings, payments).greaterThan(row.creditLimit) ? 'Over limit' : 'Within limit',
      cell: (row) => {
        const balance = getCustomerOutstanding(row, bookings, payments)
        const overLimit = Boolean(row.creditLimit && balance.greaterThan(row.creditLimit))
        const ratio = row.creditLimit && Number(row.creditLimit) > 0 ? Math.min(100, balance.dividedBy(row.creditLimit).times(100).toNumber()) : 0
        return <div className="min-w-28"><Badge variant={overLimit ? 'destructive' : 'secondary'}>{row.creditLimit ? (overLimit ? 'Over limit' : 'Within limit') : 'No limit set'}</Badge>{row.creditLimit ? <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className={`h-full ${overLimit ? 'bg-destructive' : 'bg-primary'}`} style={{ width: `${ratio}%` }} /></div> : null}</div>
      },
    },
    { key: 'action', header: 'Action', cell: (row) => <Button size="sm" variant="outline" onClick={() => { setEditingId(row.id); setLimit(row.creditLimit ?? ''); document.getElementById('credit-limit-form')?.scrollIntoView({ behavior: 'smooth' }) }}><EditIcon data-icon="inline-start" />Set limit</Button> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader title="Credit Limits" description="Set customer credit ceilings and review outstanding exposure against each limit." breadcrumbs={[{ label: 'Customers & CRM', href: '/customers-crm/customer-dashboard' }, { label: 'Credit Limits' }]} />
      <Card id="credit-limit-form">
        <CardHeader><CardTitle>{editingId ? `Update limit for ${customers.find((customer) => customer.id === editingId)?.name ?? 'customer'}` : 'Update a credit limit'}</CardTitle><CardDescription>Leave the amount blank to remove the configured credit limit.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={saveLimit} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="grid gap-1.5"><Label htmlFor="credit-limit-customer">Customer</Label><select id="credit-limit-customer" value={editingId ?? ''} onChange={(event) => { setEditingId(event.target.value || null); setLimit(customers.find((customer) => customer.id === event.target.value)?.creditLimit ?? '') }} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">Select a customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="credit-limit-value">Credit limit (BDT)</Label><Input id="credit-limit-value" type="number" min="0" step="0.01" value={limit} onChange={(event) => setLimit(event.target.value)} placeholder="Leave blank for no limit" /></div>
            <div className="flex items-end gap-2"><Button type="submit" disabled={!editingId}><SaveIcon data-icon="inline-start" />Save limit</Button>{editingId ? <Button type="button" variant="outline" onClick={() => { setEditingId(null); setLimit('') }}>Cancel</Button> : null}</div>
          </form>
        </CardContent>
      </Card>
      <Card><CardHeader><CardTitle>Credit exposure</CardTitle><CardDescription>Balances include booking advances and receipts recorded in the customer ledger.</CardDescription></CardHeader><CardContent><DataTable rows={customers} columns={columns} searchPlaceholder="Search customer or credit status…" exportName="customer-credit-limits" emptyTitle="No customer accounts" emptyDescription="Add customers before setting credit limits." /></CardContent></Card>
    </div>
  )
}

function CustomerLedgerPage({
  customers,
  bookings,
  payments,
  masterData,
  companyNames,
  initialCustomerId,
}: {
  customers: MasterDataRecord[]
  bookings: Booking[]
  payments: CustomerPayment[]
  masterData: MasterDataRecord[]
  companyNames: Map<string, string>
  initialCustomerId: string
}) {
  const [customerId, setCustomerId] = useState(initialCustomerId)
  const customer = customers.find((item) => item.id === customerId) ?? null
  const customerBookings = customer ? getCustomerBookings(customer, bookings) : []
  const openBookings = customerBookings.filter((booking) => getBookingOutstanding(booking, payments).greaterThan(0))
  const [bookingId, setBookingId] = useState('')
  const selectedBooking = openBookings.find((booking) => booking.id === bookingId) ?? openBookings[0] ?? null
  const [paymentDate, setPaymentDate] = useState(today())
  const [amount, setAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('Cash')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const ledgerRows = customer ? getCustomerLedger(customer, bookings, payments) : []
  const currentBalance = ledgerRows[ledgerRows.length - 1]?.balance ?? 0
  const configuredMethods = masterData.filter(
    (record) => record.kind === 'payment-methods' && record.isActive && (!record.companyId || record.companyId === selectedBooking?.companyId),
  )
  const methods = [...new Set([...fallbackPaymentMethods, ...configuredMethods.map((record) => record.name)])]
  const recordPayment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!customer || !selectedBooking) {
      toast.error('Select a customer booking with an outstanding balance.')
      return
    }
    if (!paymentDate || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      toast.error('Enter a valid payment date and amount.')
      return
    }
    const paymentAmount = new Decimal(amount)
    const balance = getBookingOutstanding(selectedBooking, payments)
    if (paymentAmount.greaterThan(balance)) {
      toast.error(`Receipt cannot exceed this booking's outstanding balance of ${formatMoney(balance)}.`)
      return
    }
    repositories.customerPayments.create({
      customerId: customer.id,
      companyId: selectedBooking.companyId,
      bookingId: selectedBooking.id,
      paymentDate,
      amount: paymentAmount.toFixed(2),
      paymentMethod,
      reference: reference.trim(),
      note: note.trim(),
      code: nextDocumentNumber('CRP', new Date(), selectedBooking.companyId),
      status: 'completed',
    })
    toast.success(`${formatMoney(paymentAmount)} received for ${selectedBooking.code}.`)
    setAmount('')
    setReference('')
    setNote('')
  }

  const ledgerColumns: Column<LedgerRow>[] = [
    { key: 'date', header: 'Date', value: (row) => row.date, sortable: true, cell: (row) => formatDate(row.date) },
    { key: 'reference', header: 'Reference', value: (row) => row.reference, sortable: true, cell: (row) => <span className="font-mono">{row.reference}</span> },
    { key: 'type', header: 'Entry', value: (row) => row.type, cell: (row) => <Badge variant={row.type === 'Invoice' ? 'outline' : 'secondary'}>{row.type}</Badge> },
    { key: 'description', header: 'Details', value: (row) => row.description, cell: (row) => row.description || '—' },
    { key: 'debit', header: 'Debit', value: (row) => row.debit, align: 'right', cell: (row) => row.debit ? formatMoney(row.debit) : '—' },
    { key: 'credit', header: 'Credit', value: (row) => row.credit, align: 'right', cell: (row) => row.credit ? formatMoney(row.credit) : '—' },
    { key: 'balance', header: 'Balance', value: (row) => row.balance, align: 'right', cell: (row) => <span className="font-medium">{formatMoney(row.balance)}</span> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader title="Customer Ledger" description="Review booking charges, booking advances and receipts; record full or partial payments against invoices." breadcrumbs={[{ label: 'Customers & CRM', href: '/customers-crm/customer-dashboard' }, { label: 'Customer Ledger' }]} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Customer" value={customer?.name ?? 'Select a customer'} note={customer?.companyId ? companyNames.get(customer.companyId) ?? 'Company account' : 'Account ledger'} icon={<UsersIcon className="size-4" />} />
        <MetricCard label="Current balance" value={formatMoney(currentBalance)} note={`${ledgerRows.length} ledger entries`} icon={<WalletIcon className="size-4" />} />
        <MetricCard label="Unpaid bookings" value={String(openBookings.length)} note={`${formatMoney(openBookings.reduce((total, booking) => total.plus(getBookingOutstanding(booking, payments)), new Decimal(0)))} remaining`} icon={<CreditCardIcon className="size-4" />} />
      </div>
      <Card>
        <CardHeader><CardTitle>Record customer receipt</CardTitle><CardDescription>Receipts are linked to a specific booking to keep invoice balances and aging accurate.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={recordPayment} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="grid gap-1.5"><Label htmlFor="ledger-customer">Customer</Label><select id="ledger-customer" value={customer?.id ?? ''} onChange={(event) => { setCustomerId(event.target.value); setBookingId(''); setAmount('') }} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">Select customer</option>{customers.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="ledger-booking">Outstanding booking</Label><select id="ledger-booking" value={selectedBooking?.id ?? ''} onChange={(event) => { setBookingId(event.target.value); setAmount('') }} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">Select booking</option>{openBookings.map((booking) => <option key={booking.id} value={booking.id}>{booking.code} · {formatMoney(getBookingOutstanding(booking, payments))} due</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="ledger-date">Receipt date</Label><Input id="ledger-date" type="date" required value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} /></div>
            <div className="grid gap-1.5"><Label htmlFor="ledger-amount">Amount (BDT)</Label><Input id="ledger-amount" type="number" min="0.01" step="0.01" max={selectedBooking ? getBookingOutstanding(selectedBooking, payments).toFixed(2) : undefined} required value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></div>
            <div className="grid gap-1.5"><Label htmlFor="ledger-method">Payment method</Label><select id="ledger-method" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm">{methods.map((method) => <option key={method} value={method}>{method}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="ledger-reference">Receipt / transaction reference</Label><Input id="ledger-reference" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Optional" /></div>
            <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="ledger-note">Note</Label><Textarea id="ledger-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional receipt note" /></div>
            <div className="flex items-end"><Button type="submit" disabled={!customer || !selectedBooking}><WalletIcon data-icon="inline-start" />Record receipt</Button></div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{customer ? `${customer.name} ledger` : 'Customer ledger'}</CardTitle><CardDescription>Invoices are booking freight charges; advances and receipts are credits.</CardDescription></CardHeader>
        <CardContent><DataTable rows={ledgerRows} columns={ledgerColumns} searchPlaceholder="Search ledger reference or details…" exportName={`${customer?.code ?? 'customer'}-ledger`} emptyTitle="No ledger activity" emptyDescription="Confirmed bookings will appear here as customer invoices." /></CardContent>
      </Card>
    </div>
  )
}

function CustomerAgingPage({
  customers,
  bookings,
  payments,
  companyNames,
}: {
  customers: MasterDataRecord[]
  bookings: Booking[]
  payments: CustomerPayment[]
  companyNames: Map<string, string>
}) {
  const rows = getCustomerAging(customers, bookings, payments, companyNames)
  const totals = rows.reduce(
    (sum, row) => ({
      current: sum.current + row.current,
      days1to30: sum.days1to30 + row.days1to30,
      days31to60: sum.days31to60 + row.days31to60,
      days61to90: sum.days61to90 + row.days61to90,
      days90plus: sum.days90plus + row.days90plus,
      total: sum.total + row.total,
    }),
    { current: 0, days1to30: 0, days31to60: 0, days61to90: 0, days90plus: 0, total: 0 },
  )
  const columns: Column<AgingRow>[] = [
    { key: 'customer', header: 'Customer', value: (row) => row.customer, sortable: true, cell: (row) => <div><p className="font-medium">{row.customer}</p><p className="text-xs text-muted-foreground">{row.company}</p></div> },
    { key: 'invoice-count', header: 'Invoices', value: (row) => row.invoiceCount, align: 'right', cell: (row) => row.invoiceCount },
    { key: 'current', header: 'Current', value: (row) => row.current, align: 'right', cell: (row) => row.current ? formatMoney(row.current) : '—' },
    { key: 'days1to30', header: '1–30 days', value: (row) => row.days1to30, align: 'right', cell: (row) => row.days1to30 ? formatMoney(row.days1to30) : '—' },
    { key: 'days31to60', header: '31–60 days', value: (row) => row.days31to60, align: 'right', cell: (row) => row.days31to60 ? formatMoney(row.days31to60) : '—' },
    { key: 'days61to90', header: '61–90 days', value: (row) => row.days61to90, align: 'right', cell: (row) => row.days61to90 ? formatMoney(row.days61to90) : '—' },
    { key: 'days90plus', header: '90+ days', value: (row) => row.days90plus, align: 'right', cell: (row) => row.days90plus ? formatMoney(row.days90plus) : '—' },
    { key: 'total', header: 'Total outstanding', value: (row) => row.total, sortable: true, align: 'right', cell: (row) => <span className="font-semibold">{formatMoney(row.total)}</span> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader title="Customer Aging" description="Review outstanding booking invoices by days past due. Credit terms determine the invoice due date." breadcrumbs={[{ label: 'Customers & CRM', href: '/customers-crm/customer-dashboard' }, { label: 'Customer Aging' }]} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Current" value={formatMoney(totals.current)} note="Not yet overdue" icon={<WalletIcon className="size-4" />} />
        <MetricCard label="1–30 days" value={formatMoney(totals.days1to30)} note="Recently overdue" icon={<CircleAlertIcon className="size-4" />} />
        <MetricCard label="31–60 days" value={formatMoney(totals.days31to60)} note="Requires follow-up" icon={<CircleAlertIcon className="size-4" />} />
        <MetricCard label="61–90 days" value={formatMoney(totals.days61to90)} note="High-risk receivable" icon={<CircleAlertIcon className="size-4" />} />
        <MetricCard label="90+ days" value={formatMoney(totals.days90plus)} note="Severely overdue" icon={<CreditCardIcon className="size-4" />} />
      </div>
      <Card><CardHeader><CardTitle>Receivables aging</CardTitle><CardDescription>Open balance is calculated from freight charges less booking advances and customer receipts.</CardDescription></CardHeader><CardContent><DataTable rows={rows} columns={columns} searchPlaceholder="Search customer or aging amount…" exportName="customer-aging" emptyTitle="No outstanding receivables" emptyDescription="Unpaid bookings appear here after you add customer records." /></CardContent></Card>
    </div>
  )
}

function ComplaintsPage({
  customers,
  bookings,
  complaints,
  companyNames,
  defaultCompanyId,
}: {
  customers: MasterDataRecord[]
  bookings: Booking[]
  complaints: CustomerComplaint[]
  companyNames: Map<string, string>
  defaultCompanyId: string
}) {
  const [draft, setDraft] = useState<ComplaintDraft>(() => emptyComplaintDraft(customers.find((customer) => customer.isActive)?.id ?? ''))
  const [editingId, setEditingId] = useState<string | null>(null)
  const selectedCustomer = customers.find((customer) => customer.id === draft.customerId)
  const availableBookings = selectedCustomer ? getCustomerBookings(selectedCustomer, bookings) : []
  const reset = () => {
    setEditingId(null)
    setDraft(emptyComplaintDraft(customers.find((customer) => customer.isActive)?.id ?? ''))
  }
  const saveComplaint = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!draft.customerId || !draft.complaintDate || !draft.subject.trim() || !draft.description.trim()) {
      toast.error('Select a customer and complete the complaint subject, date and description.')
      return
    }
    const customer = customers.find((item) => item.id === draft.customerId)
    if (!customer) {
      toast.error('The selected customer account could not be found.')
      return
    }
    const booking = availableBookings.find((item) => item.id === draft.bookingId)
    const companyId = customer.companyId ?? booking?.companyId ?? defaultCompanyId
    const resolvedAt = draft.status === 'Resolved' || draft.status === 'Closed' ? today() : undefined
    const payload = {
      customerId: customer.id,
      companyId,
      bookingId: booking?.id || undefined,
      complaintDate: draft.complaintDate,
      subject: draft.subject.trim(),
      category: draft.category,
      priority: draft.priority,
      description: draft.description.trim(),
      assignedTo: draft.assignedTo.trim(),
      resolutionNote: draft.resolutionNote.trim(),
      status: draft.status,
      resolvedAt,
    }
    const saved = editingId
      ? repositories.customerComplaints.update(editingId, payload)
      : repositories.customerComplaints.create(payload)
    if (!saved) {
      toast.error('The customer complaint could not be saved.')
      return
    }
    toast.success(`Complaint ${editingId ? 'updated' : 'created'}.`)
    reset()
  }

  const columns: Column<CustomerComplaint>[] = [
    { key: 'date', header: 'Date', value: (row) => row.complaintDate, sortable: true, cell: (row) => formatDate(row.complaintDate) },
    { key: 'subject', header: 'Complaint', value: (row) => `${row.subject} ${row.description} ${row.category}`, sortable: true, cell: (row) => <div><p className="font-medium">{row.subject}</p><p className="text-xs text-muted-foreground">{row.category} · {row.description}</p></div> },
    { key: 'customer', header: 'Customer', value: (row) => customers.find((customer) => customer.id === row.customerId)?.name ?? '', sortable: true, cell: (row) => <div>{customers.find((customer) => customer.id === row.customerId)?.name ?? '—'}<p className="text-xs text-muted-foreground">{companyNames.get(row.companyId) ?? '—'}</p></div> },
    { key: 'priority', header: 'Priority', value: (row) => row.priority, sortable: true, cell: (row) => <Badge variant={row.priority === 'Critical' || row.priority === 'High' ? 'destructive' : 'outline'}>{row.priority}</Badge> },
    { key: 'status', header: 'Status', value: (row) => row.status, sortable: true, cell: (row) => <Badge variant={row.status === 'Resolved' || row.status === 'Closed' ? 'secondary' : 'default'}>{row.status}</Badge> },
    { key: 'assigned', header: 'Assigned to', value: (row) => row.assignedTo, cell: (row) => row.assignedTo || 'Unassigned' },
    {
      key: 'action',
      header: 'Action',
      cell: (row) => <Button size="sm" variant="outline" onClick={() => {
        setEditingId(row.id)
        setDraft({
          customerId: row.customerId,
          bookingId: row.bookingId ?? '',
          complaintDate: row.complaintDate,
          subject: row.subject,
          category: row.category,
          priority: row.priority,
          description: row.description,
          assignedTo: row.assignedTo,
          resolutionNote: row.resolutionNote,
          status: row.status,
        })
        document.getElementById('complaint-form')?.scrollIntoView({ behavior: 'smooth' })
      }}><EditIcon data-icon="inline-start" />Update</Button>,
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader title="Customer Complaints" description="Register customer issues, assign ownership and track resolution through a clear status lifecycle." breadcrumbs={[{ label: 'Customers & CRM', href: '/customers-crm/customer-dashboard' }, { label: 'Complaints' }]} />
      <Card id="complaint-form">
        <CardHeader><CardTitle>{editingId ? 'Update complaint' : 'Register a complaint'}</CardTitle><CardDescription>Link a complaint to a customer and optionally to one of their bookings.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={saveComplaint} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="grid gap-1.5"><Label htmlFor="complaint-customer">Customer *</Label><select id="complaint-customer" required value={draft.customerId} onChange={(event) => setDraft((current) => ({ ...current, customerId: event.target.value, bookingId: '' }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">Select customer</option>{customers.filter((customer) => customer.isActive || customer.id === draft.customerId).map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="complaint-booking">Related booking</Label><select id="complaint-booking" value={draft.bookingId} onChange={(event) => setDraft((current) => ({ ...current, bookingId: event.target.value }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">No booking selected</option>{availableBookings.map((booking) => <option key={booking.id} value={booking.id}>{booking.code} · {booking.originCity} → {booking.destinationCity}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="complaint-date">Complaint date *</Label><Input id="complaint-date" type="date" required value={draft.complaintDate} onChange={(event) => setDraft((current) => ({ ...current, complaintDate: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="complaint-subject">Subject *</Label><Input id="complaint-subject" required value={draft.subject} onChange={(event) => setDraft((current) => ({ ...current, subject: event.target.value }))} placeholder="Short issue summary" /></div>
            <div className="grid gap-1.5"><Label htmlFor="complaint-category">Category</Label><select id="complaint-category" value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm">{complaintCategories.map((category) => <option key={category}>{category}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="complaint-priority">Priority</Label><select id="complaint-priority" value={draft.priority} onChange={(event) => setDraft((current) => ({ ...current, priority: event.target.value }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm">{complaintPriorities.map((priority) => <option key={priority}>{priority}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="complaint-status">Status</Label><select id="complaint-status" value={draft.status} onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm">{complaintStatuses.map((status) => <option key={status}>{status}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="complaint-assigned">Assigned to</Label><Input id="complaint-assigned" value={draft.assignedTo} onChange={(event) => setDraft((current) => ({ ...current, assignedTo: event.target.value }))} placeholder="Team member" /></div>
            <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="complaint-description">Description *</Label><Textarea id="complaint-description" required value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} placeholder="Describe the issue and customer impact" /></div>
            <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="complaint-resolution">Resolution / follow-up note</Label><Textarea id="complaint-resolution" value={draft.resolutionNote} onChange={(event) => setDraft((current) => ({ ...current, resolutionNote: event.target.value }))} placeholder="Record actions taken or resolution details" /></div>
            <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-4"><Button type="submit"><SaveIcon data-icon="inline-start" />{editingId ? 'Save complaint' : 'Create complaint'}</Button>{editingId ? <Button type="button" variant="outline" onClick={reset}><XIcon data-icon="inline-start" />Cancel</Button> : null}</div>
          </form>
        </CardContent>
      </Card>
      <Card><CardHeader><CardTitle>Complaint register</CardTitle><CardDescription>Update status, priority, ownership and resolution notes as issues progress.</CardDescription></CardHeader><CardContent><DataTable rows={complaints} columns={columns} searchPlaceholder="Search complaints, customers or status…" exportName="customer-complaints" emptyTitle="No complaints logged" emptyDescription="Create a complaint using the form above." /></CardContent></Card>
    </div>
  )
}

export function CustomerCrmPages({ pageKey, initialCustomerId }: { pageKey: string; initialCustomerId: string }) {
  const { user } = useCurrentUser()
  const allMasterData = useEntityList('masterData')
  const allBookings = useEntityList('bookings')
  const allPayments = useEntityList('customerPayments')
  const allComplaints = useEntityList('customerComplaints')
  const companies = useEntityList('companies')
  const canAccessCompany = (companyId: string) => !user || user.companyIds.includes(companyId)
  const masterData = allMasterData.filter((record) => !record.companyId || canAccessCompany(record.companyId))
  const customers = masterData.filter(
    (record) => record.kind === 'customers' && (!record.companyId || canAccessCompany(record.companyId)),
  )
  const bookings = allBookings.filter((booking) => canAccessCompany(booking.companyId))
  const payments = allPayments.filter((payment) => canAccessCompany(payment.companyId))
  const complaints = allComplaints.filter((complaint) => canAccessCompany(complaint.companyId))
  const companyNames = new Map(companies.map((company) => [company.id, company.name]))
  const defaultCompanyId = companies.find((company) => company.id === user?.defaultCompanyId && company.isActive)?.id ?? ''

  if (!Object.prototype.hasOwnProperty.call(pageTitles, pageKey)) {
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <PageHeader title="Customer CRM page not found" description="Choose a section from the Customer Dashboard." breadcrumbs={[{ label: 'Customers & CRM' }]} />
        <Button nativeButton={false} render={<Link href="/customers-crm/customer-dashboard" />}>Open Customer Dashboard</Button>
      </div>
    )
  }

  const key = pageKey as CrmPageKey
  if (key === 'customer-dashboard') return <CustomerDashboard customers={customers} bookings={bookings} payments={payments} complaints={complaints} companyNames={companyNames} />
  if (key === 'customer-list') return <CustomerListPage customers={customers} bookings={bookings} payments={payments} companies={companies.filter((company) => canAccessCompany(company.id))} companyNames={companyNames} defaultCompanyId={defaultCompanyId} />
  if (key === 'credit-limits') return <CreditLimitsPage customers={customers} bookings={bookings} payments={payments} companyNames={companyNames} />
  if (key === 'customer-aging') return <CustomerAgingPage customers={customers} bookings={bookings} payments={payments} companyNames={companyNames} />
  if (key === 'complaints') return <ComplaintsPage customers={customers} bookings={bookings} complaints={complaints} companyNames={companyNames} defaultCompanyId={defaultCompanyId} />
  return <CustomerLedgerPage customers={customers} bookings={bookings} payments={payments} masterData={masterData} companyNames={companyNames} initialCustomerId={initialCustomerId || customers.find((customer) => customer.isActive)?.id || ''} />
}

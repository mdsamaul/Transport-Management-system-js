'use client'

import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'
import Decimal from 'decimal.js'
import {
  ArrowUpRightIcon,
  CheckCircle2Icon,
  ClipboardListIcon,
  EditIcon,
  FileTextIcon,
  PlusIcon,
  SaveIcon,
  SendIcon,
  TagIcon,
  TruckIcon,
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
import type {
  Booking,
  BookingPaymentTerm,
  BookingService,
  MasterDataRecord,
  SalesEnquiry,
  SalesOrder,
  SalesQuotation,
  SalesRate,
} from '@/lib/data/types'

type SalesPageKey = 'sales-dashboard' | 'enquiries' | 'quotations' | 'rate-management' | 'sales-orders'

type EnquiryDraft = {
  companyId: string
  branchId: string
  customerId: string
  title: string
  source: string
  service: BookingService
  originCity: string
  destinationCity: string
  cargoDescription: string
  expectedValue: string
  requestedPickupDate: string
  followUpDate: string
  assignedTo: string
  notes: string
  status: string
}

type QuoteDraft = {
  companyId: string
  branchId: string
  customerId: string
  enquiryId: string
  quoteDate: string
  validUntil: string
  pickupDate: string
  deliveryDate: string
  service: BookingService
  originCity: string
  destinationCity: string
  distanceKm: string
  cargoDescription: string
  packageCount: string
  weightKg: string
  vehicleType: string
  baseFreight: string
  discountAmount: string
  taxRate: string
  paymentTerm: BookingPaymentTerm
  notes: string
}

type RateDraft = {
  companyId: string
  name: string
  service: BookingService
  vehicleType: string
  originCity: string
  destinationCity: string
  rateType: 'Fixed' | 'Per km'
  baseRate: string
  perKmRate: string
  minimumCharge: string
  effectiveFrom: string
  effectiveUntil: string
  notes: string
}

const pageTitles: Record<SalesPageKey, string> = {
  'sales-dashboard': 'Sales Dashboard',
  enquiries: 'Sales Enquiries',
  quotations: 'Quotations',
  'rate-management': 'Rate Management',
  'sales-orders': 'Sales Orders',
}

const serviceOptions: Array<{ value: BookingService; label: string }> = [
  { value: 'FTL', label: 'Full truckload (FTL)' },
  { value: 'LTL', label: 'Part truckload (LTL)' },
  { value: 'Parcel', label: 'Parcel / courier' },
  { value: 'Container', label: 'Container movement' },
]

const paymentTerms: BookingPaymentTerm[] = ['Prepaid', 'Collect', 'Credit']
const enquiryStatuses = ['New', 'Contacted', 'Qualified', 'Quoted', 'Converted', 'Lost']
const enquirySources = ['Phone', 'Email', 'Website', 'Referral', 'Sales representative', 'Other']

function today() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function addDays(dateString: string, days: number) {
  const date = new Date(`${dateString.slice(0, 10)}T00:00:00`)
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function formatDate(value: string) {
  if (!value) return '—'
  const date = new Date(`${value.slice(0, 10)}T00:00:00`)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium' }).format(date)
}

function formatMoney(value: Decimal | string | number) {
  const amount = value instanceof Decimal ? value.toNumber() : Number(value)
  return `৳${amount.toLocaleString('en-BD', { maximumFractionDigits: 2 })}`
}

function decimal(value: string | number | undefined) {
  if (value === undefined || value === '' || !Number.isFinite(Number(value))) return new Decimal(0)
  return new Decimal(value)
}

function quoteTotal(baseFreight: string, discountAmount: string, taxRate: string) {
  const net = decimal(baseFreight).minus(decimal(discountAmount))
  if (!net.greaterThan(0)) return new Decimal(0)
  return net.plus(net.times(decimal(taxRate)).dividedBy(100))
}

function customerForCompany(customers: MasterDataRecord[], companyId: string, customerId?: string) {
  return customers.find((customer) =>
    customer.id === customerId &&
    customer.isActive &&
    (!customer.companyId || customer.companyId === companyId),
  )
}

function findMatchingRate(
  rates: SalesRate[],
  input: { companyId: string; service: BookingService; vehicleType: string; originCity: string; destinationCity: string; date: string },
) {
  const origin = input.originCity.trim().toLowerCase()
  const destination = input.destinationCity.trim().toLowerCase()
  const vehicleType = input.vehicleType.trim().toLowerCase()
  return rates
    .filter((rate) =>
      rate.isActive &&
      rate.service === input.service &&
      (!rate.companyId || rate.companyId === input.companyId) &&
      (!rate.vehicleType || rate.vehicleType.trim().toLowerCase() === vehicleType) &&
      (!rate.originCity || rate.originCity.trim().toLowerCase() === origin) &&
      (!rate.destinationCity || rate.destinationCity.trim().toLowerCase() === destination) &&
      (!rate.effectiveFrom || rate.effectiveFrom <= input.date) &&
      (!rate.effectiveUntil || rate.effectiveUntil >= input.date),
    )
    .sort((a, b) => {
      const score = (rate: SalesRate) =>
        Number(Boolean(rate.companyId)) * 4 +
        Number(Boolean(rate.vehicleType)) * 2 +
        Number(Boolean(rate.originCity)) +
        Number(Boolean(rate.destinationCity))
      return score(b) - score(a) || b.effectiveFrom.localeCompare(a.effectiveFrom)
    })[0]
}

function calculateRate(rate: SalesRate, distanceKm: string) {
  const fixed = decimal(rate.baseRate)
  const perKm = decimal(rate.perKmRate)
  const distance = decimal(distanceKm)
  const calculated = rate.rateType === 'Per km' ? fixed.plus(perKm.times(distance)) : fixed
  const minimum = decimal(rate.minimumCharge)
  return (calculated.greaterThan(minimum) ? calculated : minimum).toFixed(2)
}

function serviceName(service: BookingService) {
  return serviceOptions.find((option) => option.value === service)?.label ?? service
}

function statusBadge(status: string) {
  const positive = ['Accepted', 'Confirmed', 'Booked', 'Converted', 'Won']
  const negative = ['Rejected', 'Lost', 'Cancelled', 'Expired']
  return <Badge variant={positive.includes(status) ? 'default' : negative.includes(status) ? 'destructive' : 'secondary'}>{status}</Badge>
}

function emptyEnquiryDraft(companyId = '', branchId = '', assignedTo = ''): EnquiryDraft {
  return {
    companyId,
    branchId,
    customerId: '',
    title: '',
    source: 'Phone',
    service: 'FTL',
    originCity: '',
    destinationCity: '',
    cargoDescription: '',
    expectedValue: '',
    requestedPickupDate: addDays(today(), 3),
    followUpDate: addDays(today(), 1),
    assignedTo,
    notes: '',
    status: 'New',
  }
}

function enquiryDraftFromRecord(enquiry: SalesEnquiry): EnquiryDraft {
  return {
    companyId: enquiry.companyId,
    branchId: enquiry.branchId,
    customerId: enquiry.customerId,
    title: enquiry.title,
    source: enquiry.source,
    service: enquiry.service,
    originCity: enquiry.originCity,
    destinationCity: enquiry.destinationCity,
    cargoDescription: enquiry.cargoDescription,
    expectedValue: enquiry.expectedValue,
    requestedPickupDate: enquiry.requestedPickupDate,
    followUpDate: enquiry.followUpDate,
    assignedTo: enquiry.assignedTo,
    notes: enquiry.notes,
    status: enquiry.status,
  }
}

function emptyQuoteDraft(companyId = '', branchId = ''): QuoteDraft {
  return {
    companyId,
    branchId,
    customerId: '',
    enquiryId: '',
    quoteDate: today(),
    validUntil: addDays(today(), 14),
    pickupDate: addDays(today(), 3),
    deliveryDate: addDays(today(), 4),
    service: 'FTL',
    originCity: '',
    destinationCity: '',
    distanceKm: '',
    cargoDescription: '',
    packageCount: '1',
    weightKg: '',
    vehicleType: '',
    baseFreight: '',
    discountAmount: '0',
    taxRate: '0',
    paymentTerm: 'Prepaid',
    notes: '',
  }
}

function quoteDraftFromEnquiry(enquiry: SalesEnquiry, customer?: MasterDataRecord): QuoteDraft {
  return {
    companyId: enquiry.companyId,
    branchId: enquiry.branchId,
    customerId: enquiry.customerId,
    enquiryId: enquiry.id,
    quoteDate: today(),
    validUntil: addDays(today(), 14),
    pickupDate: enquiry.requestedPickupDate || addDays(today(), 3),
    deliveryDate: addDays(enquiry.requestedPickupDate || addDays(today(), 3), 1),
    service: enquiry.service,
    originCity: enquiry.originCity,
    destinationCity: enquiry.destinationCity,
    distanceKm: '',
    cargoDescription: enquiry.cargoDescription,
    packageCount: '1',
    weightKg: '',
    vehicleType: '',
    baseFreight: enquiry.expectedValue || '',
    discountAmount: '0',
    taxRate: '0',
    paymentTerm: customer?.paymentTerm === 'Credit' || customer?.paymentTerm === 'Collect' ? customer.paymentTerm : 'Prepaid',
    notes: enquiry.notes,
  }
}

function quoteDraftFromRecord(quote: SalesQuotation): QuoteDraft {
  return {
    companyId: quote.companyId,
    branchId: quote.branchId,
    customerId: quote.customerId,
    enquiryId: quote.enquiryId ?? '',
    quoteDate: quote.quoteDate,
    validUntil: quote.validUntil,
    pickupDate: quote.pickupDate,
    deliveryDate: quote.deliveryDate,
    service: quote.service,
    originCity: quote.originCity,
    destinationCity: quote.destinationCity,
    distanceKm: quote.distanceKm,
    cargoDescription: quote.cargoDescription,
    packageCount: String(quote.packageCount),
    weightKg: String(quote.weightKg),
    vehicleType: quote.vehicleType,
    baseFreight: quote.baseFreight,
    discountAmount: quote.discountAmount,
    taxRate: quote.taxRate,
    paymentTerm: quote.paymentTerm,
    notes: quote.notes,
  }
}

function emptyRateDraft(companyId = ''): RateDraft {
  return {
    companyId,
    name: '',
    service: 'FTL',
    vehicleType: '',
    originCity: '',
    destinationCity: '',
    rateType: 'Fixed',
    baseRate: '',
    perKmRate: '0',
    minimumCharge: '0',
    effectiveFrom: today(),
    effectiveUntil: '',
    notes: '',
  }
}

function rateDraftFromRecord(rate: SalesRate): RateDraft {
  return {
    companyId: rate.companyId ?? '',
    name: rate.name,
    service: rate.service,
    vehicleType: rate.vehicleType,
    originCity: rate.originCity,
    destinationCity: rate.destinationCity,
    rateType: rate.rateType,
    baseRate: rate.baseRate,
    perKmRate: rate.perKmRate,
    minimumCharge: rate.minimumCharge,
    effectiveFrom: rate.effectiveFrom,
    effectiveUntil: rate.effectiveUntil,
    notes: rate.notes,
  }
}

function PageLinkCard({ page, description }: { page: SalesPageKey; description: string }) {
  return (
    <Card>
      <CardHeader><CardTitle>{pageTitles[page]}</CardTitle><CardDescription>{description}</CardDescription></CardHeader>
      <CardContent><Button nativeButton={false} variant="outline" render={<Link href={`/sales-quotation/${page}`} />}>Open {pageTitles[page].toLowerCase()} <ArrowUpRightIcon data-icon="inline-end" /></Button></CardContent>
    </Card>
  )
}

function SalesDashboard({
  enquiries,
  quotations,
  orders,
  customers,
}: {
  enquiries: SalesEnquiry[]
  quotations: SalesQuotation[]
  orders: SalesOrder[]
  customers: MasterDataRecord[]
}) {
  const activeQuotes = quotations.filter((quote) => !['Rejected', 'Expired'].includes(quote.status))
  const pipelineValue = activeQuotes.reduce((total, quote) => total.plus(quote.totalAmount), new Decimal(0))
  const orderValue = orders.reduce((total, order) => total.plus(order.freightCharge), new Decimal(0))
  const convertedEnquiries = enquiries.filter((enquiry) => enquiry.status === 'Converted').length
  const openEnquiries = enquiries.filter((enquiry) => !['Converted', 'Lost'].includes(enquiry.status)).length
  const recentQuotes = [...quotations].sort((a, b) => b.quoteDate.localeCompare(a.quoteDate)).slice(0, 5)

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Sales Dashboard"
        description="Track enquiries, quotation value, order conversion and booking handoff."
        breadcrumbs={[{ label: 'Sales & Quotation' }, { label: 'Sales Dashboard' }]}
        actions={<Button nativeButton={false} render={<Link href="/sales-quotation/enquiries" />}><PlusIcon data-icon="inline-start" />New enquiry</Button>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Card><CardHeader className="pb-2"><CardDescription>Open enquiries</CardDescription><CardTitle className="text-2xl">{openEnquiries}</CardTitle></CardHeader><CardContent><p className="text-xs text-muted-foreground">Awaiting decision or follow-up</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Active quotations</CardDescription><CardTitle className="text-2xl">{activeQuotes.length}</CardTitle></CardHeader><CardContent><p className="text-xs text-muted-foreground">Draft, sent or accepted</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Quotation pipeline</CardDescription><CardTitle className="text-2xl">{formatMoney(pipelineValue)}</CardTitle></CardHeader><CardContent><p className="text-xs text-muted-foreground">Current non-rejected quote value</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Sales orders</CardDescription><CardTitle className="text-2xl">{orders.length}</CardTitle></CardHeader><CardContent><p className="text-xs text-muted-foreground">{formatMoney(orderValue)} booked value</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Converted enquiries</CardDescription><CardTitle className="text-2xl">{convertedEnquiries}</CardTitle></CardHeader><CardContent><p className="text-xs text-muted-foreground">{customers.filter((customer) => customer.isActive).length} active customer accounts</p></CardContent></Card>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <PageLinkCard page="enquiries" description="Capture, qualify and follow up on sales opportunities." />
        <PageLinkCard page="quotations" description="Price services, send quotes and record acceptance." />
        <PageLinkCard page="rate-management" description="Maintain effective fixed and per-kilometre rates." />
        <PageLinkCard page="sales-orders" description="Convert accepted quotes into orders and transport bookings." />
      </div>
      <Card>
        <CardHeader><CardTitle>Recent quotations</CardTitle><CardDescription>Latest quote activity across your accessible companies.</CardDescription></CardHeader>
        <CardContent>
          <DataTable
            rows={recentQuotes}
            columns={[
              { key: 'code', header: 'Quote', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
              { key: 'customer', header: 'Customer', value: (row) => customers.find((customer) => customer.id === row.customerId)?.name ?? '', cell: (row) => customers.find((customer) => customer.id === row.customerId)?.name ?? '—' },
              { key: 'route', header: 'Route', value: (row) => `${row.originCity} ${row.destinationCity}`, cell: (row) => `${row.originCity} → ${row.destinationCity}` },
              { key: 'date', header: 'Date', value: (row) => row.quoteDate, sortable: true, cell: (row) => formatDate(row.quoteDate) },
              { key: 'amount', header: 'Total', value: (row) => Number(row.totalAmount), sortable: true, align: 'right', cell: (row) => formatMoney(row.totalAmount) },
              { key: 'status', header: 'Status', value: (row) => row.status, cell: (row) => statusBadge(row.status) },
            ]}
            searchPlaceholder="Search recent quotations…"
            exportName="sales-recent-quotations"
            emptyTitle="No quotations yet"
            emptyDescription="Create a quotation from an enquiry or directly from the quotations page."
          />
        </CardContent>
      </Card>
    </div>
  )
}

function EnquiriesPage({
  enquiries,
  customers,
  companies,
  branches,
  defaultCompanyId,
  defaultBranchId,
  userName,
}: {
  enquiries: SalesEnquiry[]
  customers: MasterDataRecord[]
  companies: Array<{ id: string; name: string; isActive: boolean }>
  branches: Array<{ id: string; name: string; companyId: string; isActive: boolean }>
  defaultCompanyId: string
  defaultBranchId: string
  userName: string
}) {
  const [draft, setDraft] = useState<EnquiryDraft>(() => emptyEnquiryDraft(defaultCompanyId, defaultBranchId, userName))
  const [editingId, setEditingId] = useState<string | null>(null)
  const availableBranches = branches.filter((branch) => branch.companyId === draft.companyId && branch.isActive)
  const availableCustomers = customers.filter((customer) => customer.isActive && (!customer.companyId || customer.companyId === draft.companyId))
  const reset = () => {
    setEditingId(null)
    setDraft(emptyEnquiryDraft(defaultCompanyId, defaultBranchId, userName))
  }
  const saveEnquiry = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!draft.companyId || !draft.branchId || !draft.customerId || !draft.title.trim() || !draft.originCity.trim() || !draft.destinationCity.trim()) {
      toast.error('Complete the company, branch, customer, enquiry title and route.')
      return
    }
    if (draft.originCity.trim().toLowerCase() === draft.destinationCity.trim().toLowerCase()) {
      toast.error('Origin and destination must be different.')
      return
    }
    const payload = {
      ...draft,
      title: draft.title.trim(),
      originCity: draft.originCity.trim(),
      destinationCity: draft.destinationCity.trim(),
      cargoDescription: draft.cargoDescription.trim(),
      expectedValue: decimal(draft.expectedValue).toFixed(2),
      assignedTo: draft.assignedTo.trim(),
      notes: draft.notes.trim(),
    }
    const saved = editingId
      ? repositories.salesEnquiries.update(editingId, payload)
      : repositories.salesEnquiries.create({
          ...payload,
          code: nextDocumentNumber('ENQ', new Date(), draft.companyId),
        })
    if (!saved) {
      toast.error('The sales enquiry could not be saved.')
      return
    }
    toast.success(`Sales enquiry ${editingId ? 'updated' : 'created'}.`)
    reset()
  }
  const edit = (enquiry: SalesEnquiry) => {
    setEditingId(enquiry.id)
    setDraft(enquiryDraftFromRecord(enquiry))
    document.getElementById('sales-enquiry-form')?.scrollIntoView({ behavior: 'smooth' })
  }

  const columns: Column<SalesEnquiry>[] = [
    { key: 'code', header: 'Enquiry', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'title', header: 'Opportunity', value: (row) => `${row.title} ${row.cargoDescription}`, sortable: true, cell: (row) => <div><p className="font-medium">{row.title}</p><p className="text-xs text-muted-foreground">{serviceName(row.service)} · {row.originCity} → {row.destinationCity}</p></div> },
    { key: 'customer', header: 'Customer', value: (row) => customers.find((customer) => customer.id === row.customerId)?.name ?? '', sortable: true, cell: (row) => customers.find((customer) => customer.id === row.customerId)?.name ?? '—' },
    { key: 'follow-up', header: 'Follow-up', value: (row) => row.followUpDate, sortable: true, cell: (row) => formatDate(row.followUpDate) },
    { key: 'value', header: 'Expected value', value: (row) => Number(row.expectedValue), sortable: true, align: 'right', cell: (row) => row.expectedValue && Number(row.expectedValue) > 0 ? formatMoney(row.expectedValue) : '—' },
    { key: 'status', header: 'Status', value: (row) => row.status, sortable: true, cell: (row) => statusBadge(row.status) },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" onClick={() => edit(row)}><EditIcon data-icon="inline-start" />Edit</Button>
          {!['Converted', 'Lost'].includes(row.status) ? <Button nativeButton={false} size="sm" render={<Link href={`/sales-quotation/quotations?enquiry=${row.id}`} />}><FileTextIcon data-icon="inline-start" />Quote</Button> : null}
        </div>
      ),
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader title="Sales Enquiries" description="Capture customer opportunities, assign follow-ups and progress qualified enquiries into quotations." breadcrumbs={[{ label: 'Sales & Quotation', href: '/sales-quotation/sales-dashboard' }, { label: 'Sales Enquiries' }]} />
      {customers.length === 0 ? <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6"><p className="text-sm text-muted-foreground">Add a customer before creating a sales enquiry.</p><Button nativeButton={false} variant="outline" render={<Link href="/customers-crm/customer-list" />}>Open customer list</Button></CardContent></Card> : null}
      <Card id="sales-enquiry-form">
        <CardHeader><CardTitle>{editingId ? 'Edit sales enquiry' : 'Create sales enquiry'}</CardTitle><CardDescription>Record the customer need, expected value and next follow-up date.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={saveEnquiry} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="grid gap-1.5"><Label htmlFor="enquiry-company">Company *</Label><select id="enquiry-company" required value={draft.companyId} onChange={(event) => {
              const companyId = event.target.value
              const nextBranch = branches.find((branch) => branch.companyId === companyId && branch.isActive)
              setDraft((current) => {
                const nextCustomers = customers.filter((customer) => customer.isActive && (!customer.companyId || customer.companyId === companyId))
                return {
                  ...current,
                  companyId,
                  branchId: nextBranch?.id ?? '',
                  customerId: nextCustomers.find((customer) => customer.id === current.customerId)?.id ?? nextCustomers[0]?.id ?? '',
                }
              })
            }} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">Select company</option>{companies.filter((company) => company.isActive).map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="enquiry-branch">Branch *</Label><select id="enquiry-branch" required value={draft.branchId} onChange={(event) => setDraft((current) => ({ ...current, branchId: event.target.value }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">Select branch</option>{availableBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="enquiry-customer">Customer *</Label><select id="enquiry-customer" required value={draft.customerId} onChange={(event) => setDraft((current) => ({ ...current, customerId: event.target.value }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">Select customer</option>{availableCustomers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="enquiry-title">Opportunity title *</Label><Input id="enquiry-title" required value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} placeholder="e.g. Garments Dhaka–Chattogram" /></div>
            <div className="grid gap-1.5"><Label htmlFor="enquiry-source">Lead source</Label><select id="enquiry-source" value={draft.source} onChange={(event) => setDraft((current) => ({ ...current, source: event.target.value }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm">{enquirySources.map((source) => <option key={source}>{source}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="enquiry-service">Service</Label><select id="enquiry-service" value={draft.service} onChange={(event) => setDraft((current) => ({ ...current, service: event.target.value as BookingService }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm">{serviceOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="enquiry-origin">Origin *</Label><Input id="enquiry-origin" required value={draft.originCity} onChange={(event) => setDraft((current) => ({ ...current, originCity: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="enquiry-destination">Destination *</Label><Input id="enquiry-destination" required value={draft.destinationCity} onChange={(event) => setDraft((current) => ({ ...current, destinationCity: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="enquiry-cargo">Cargo / requirement</Label><Input id="enquiry-cargo" value={draft.cargoDescription} onChange={(event) => setDraft((current) => ({ ...current, cargoDescription: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="enquiry-value">Expected value (BDT)</Label><Input id="enquiry-value" type="number" min="0" step="0.01" value={draft.expectedValue} onChange={(event) => setDraft((current) => ({ ...current, expectedValue: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="enquiry-pickup">Requested pickup</Label><Input id="enquiry-pickup" type="date" value={draft.requestedPickupDate} onChange={(event) => setDraft((current) => ({ ...current, requestedPickupDate: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="enquiry-follow-up">Follow-up date</Label><Input id="enquiry-follow-up" type="date" value={draft.followUpDate} onChange={(event) => setDraft((current) => ({ ...current, followUpDate: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="enquiry-owner">Assigned to</Label><Input id="enquiry-owner" value={draft.assignedTo} onChange={(event) => setDraft((current) => ({ ...current, assignedTo: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="enquiry-status">Status</Label><select id="enquiry-status" value={draft.status} onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm">{enquiryStatuses.map((status) => <option key={status}>{status}</option>)}</select></div>
            <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="enquiry-notes">Notes</Label><Textarea id="enquiry-notes" value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Customer requirements or follow-up notes" /></div>
            <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-4"><Button type="submit" disabled={customers.length === 0}><SaveIcon data-icon="inline-start" />{editingId ? 'Save enquiry' : 'Add enquiry'}</Button>{editingId ? <Button type="button" variant="outline" onClick={reset}><XIcon data-icon="inline-start" />Cancel</Button> : null}</div>
          </form>
        </CardContent>
      </Card>
      <Card><CardHeader><CardTitle>Enquiry register</CardTitle><CardDescription>Follow the opportunity status, next action and expected commercial value.</CardDescription></CardHeader><CardContent><DataTable rows={enquiries} columns={columns} searchPlaceholder="Search enquiry, customer, route or status…" exportName="sales-enquiries" emptyTitle="No sales enquiries" emptyDescription="Create an enquiry to start a sales opportunity." /></CardContent></Card>
    </div>
  )
}

function QuotationsPage({
  quotations,
  enquiries,
  customers,
  companies,
  branches,
  rates,
  orders,
  defaultCompanyId,
  defaultBranchId,
  initialEnquiryId,
}: {
  quotations: SalesQuotation[]
  enquiries: SalesEnquiry[]
  customers: MasterDataRecord[]
  companies: Array<{ id: string; name: string; isActive: boolean }>
  branches: Array<{ id: string; name: string; companyId: string; isActive: boolean }>
  rates: SalesRate[]
  orders: SalesOrder[]
  defaultCompanyId: string
  defaultBranchId: string
  initialEnquiryId: string
}) {
  const initialEnquiry = enquiries.find((enquiry) => enquiry.id === initialEnquiryId)
  const initialCustomer = initialEnquiry ? customerForCompany(customers, initialEnquiry.companyId, initialEnquiry.customerId) : undefined
  const [draft, setDraft] = useState<QuoteDraft>(() => initialEnquiry ? quoteDraftFromEnquiry(initialEnquiry, initialCustomer) : emptyQuoteDraft(defaultCompanyId, defaultBranchId))
  const [editingId, setEditingId] = useState<string | null>(null)
  const availableBranches = branches.filter((branch) => branch.companyId === draft.companyId && branch.isActive)
  const availableCustomers = customers.filter((customer) => customer.isActive && (!customer.companyId || customer.companyId === draft.companyId))
  const total = quoteTotal(draft.baseFreight, draft.discountAmount, draft.taxRate)
  const selectedRate = findMatchingRate(rates, {
    companyId: draft.companyId,
    service: draft.service,
    vehicleType: draft.vehicleType,
    originCity: draft.originCity,
    destinationCity: draft.destinationCity,
    date: draft.quoteDate,
  })

  useEffect(() => {
    if (!initialEnquiryId || editingId) return
    const enquiry = enquiries.find((item) => item.id === initialEnquiryId)
    if (!enquiry) return
    setDraft((current) => current.enquiryId === enquiry.id
      ? current
      : quoteDraftFromEnquiry(enquiry, customerForCompany(customers, enquiry.companyId, enquiry.customerId)))
  }, [initialEnquiryId, enquiries, customers, editingId])

  const reset = () => {
    setEditingId(null)
    setDraft(emptyQuoteDraft(defaultCompanyId, defaultBranchId))
  }
  const updateQuote = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!draft.companyId || !draft.branchId || !draft.customerId || !draft.validUntil || !draft.originCity.trim() || !draft.destinationCity.trim() || !draft.cargoDescription.trim()) {
      toast.error('Complete the company, branch, customer, route, cargo and validity date.')
      return
    }
    const baseFreight = decimal(draft.baseFreight)
    const discount = decimal(draft.discountAmount)
    const tax = decimal(draft.taxRate)
    const packageCount = Number(draft.packageCount)
    const weightKg = Number(draft.weightKg)
    const quoteValue = quoteTotal(draft.baseFreight, draft.discountAmount, draft.taxRate)
    if (!baseFreight.greaterThan(0) || discount.lessThan(0) || discount.greaterThan(baseFreight) || tax.lessThan(0) || !quoteValue.greaterThan(0)) {
      toast.error('Enter a positive freight amount and valid discount and tax values.')
      return
    }
    if (!Number.isInteger(packageCount) || packageCount < 1 || !Number.isFinite(weightKg) || weightKg <= 0) {
      toast.error('Package count must be at least one and cargo weight must be positive.')
      return
    }
    if (draft.deliveryDate < draft.pickupDate) {
      toast.error('Delivery date cannot be before pickup date.')
      return
    }
    if (draft.validUntil < draft.quoteDate) {
      toast.error('Quotation expiry cannot be before the quote date.')
      return
    }
    const payload = {
      companyId: draft.companyId,
      branchId: draft.branchId,
      customerId: draft.customerId,
      enquiryId: draft.enquiryId || undefined,
      quoteDate: draft.quoteDate,
      validUntil: draft.validUntil,
      pickupDate: draft.pickupDate,
      deliveryDate: draft.deliveryDate,
      service: draft.service,
      originCity: draft.originCity.trim(),
      destinationCity: draft.destinationCity.trim(),
      distanceKm: draft.distanceKm.trim() || '0',
      cargoDescription: draft.cargoDescription.trim(),
      packageCount,
      weightKg,
      vehicleType: draft.vehicleType.trim(),
      baseFreight: baseFreight.toFixed(2),
      discountAmount: discount.toFixed(2),
      taxRate: tax.toFixed(2),
      totalAmount: quoteValue.toFixed(2),
      paymentTerm: draft.paymentTerm,
      notes: draft.notes.trim(),
    }
    const saved = editingId
      ? repositories.salesQuotations.update(editingId, payload)
      : repositories.salesQuotations.create({
          ...payload,
          code: nextDocumentNumber('QUO', new Date(), draft.companyId),
          status: 'Draft',
        })
    if (!saved) {
      toast.error('The quotation could not be saved.')
      return
    }
    if (saved.enquiryId) repositories.salesEnquiries.update(saved.enquiryId, { status: 'Quoted' })
    toast.success(`Quotation ${saved.code} ${editingId ? 'updated' : 'created'}.`)
    reset()
  }
  const edit = (quote: SalesQuotation) => {
    if (quote.status === 'Accepted' || quote.status === 'Rejected') {
      toast.error('Accepted or rejected quotations cannot be edited.')
      return
    }
    setEditingId(quote.id)
    setDraft(quoteDraftFromRecord(quote))
    document.getElementById('quotation-form')?.scrollIntoView({ behavior: 'smooth' })
  }
  const setQuoteStatus = (quote: SalesQuotation, status: string) => {
    if (status === 'Accepted' && quote.validUntil < today()) {
      toast.error('This quotation has expired and cannot be accepted.')
      return
    }
    const updated = repositories.salesQuotations.update(quote.id, {
      status,
      ...(status === 'Sent' ? { sentAt: new Date().toISOString() } : {}),
      ...(status === 'Accepted' ? { acceptedAt: new Date().toISOString() } : {}),
    })
    if (!updated) {
      toast.error(`Quotation ${quote.code} could not be updated.`)
      return
    }
    toast.success(`Quotation ${quote.code} marked ${status.toLowerCase()}.`)
  }
  const createOrder = (quote: SalesQuotation) => {
    if (quote.status !== 'Accepted') {
      toast.error('Only an accepted quotation can become a sales order.')
      return
    }
    if (orders.some((order) => order.quotationId === quote.id)) {
      toast.error('A sales order already exists for this quotation.')
      return
    }
    const order = repositories.salesOrders.create({
      quotationId: quote.id,
      enquiryId: quote.enquiryId,
      customerId: quote.customerId,
      companyId: quote.companyId,
      branchId: quote.branchId,
      orderDate: today(),
      pickupDate: quote.pickupDate,
      deliveryDate: quote.deliveryDate,
      service: quote.service,
      originCity: quote.originCity,
      destinationCity: quote.destinationCity,
      cargoDescription: quote.cargoDescription,
      packageCount: quote.packageCount,
      weightKg: quote.weightKg,
      vehicleType: quote.vehicleType,
      freightCharge: quote.totalAmount,
      advanceAmount: '0.00',
      paymentTerm: quote.paymentTerm,
      notes: quote.notes,
      code: nextDocumentNumber('SO', new Date(), quote.companyId),
      status: 'Confirmed',
    })
    if (quote.enquiryId) repositories.salesEnquiries.update(quote.enquiryId, { status: 'Converted' })
    toast.success(`Sales order ${order.code} created.`)
  }
  const applyRate = () => {
    if (!selectedRate) {
      toast.error('No active rate matches this company, service and route.')
      return
    }
    if (selectedRate.rateType === 'Per km' && (!Number.isFinite(Number(draft.distanceKm)) || Number(draft.distanceKm) <= 0)) {
      toast.error('Enter the route distance to calculate a per-kilometre rate.')
      return
    }
    setDraft((current) => ({ ...current, baseFreight: calculateRate(selectedRate, current.distanceKm) }))
    toast.success(`Applied rate ${selectedRate.name}.`)
  }

  const columns: Column<SalesQuotation>[] = [
    { key: 'code', header: 'Quotation', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'customer', header: 'Customer', value: (row) => customers.find((customer) => customer.id === row.customerId)?.name ?? '', sortable: true, cell: (row) => customers.find((customer) => customer.id === row.customerId)?.name ?? '—' },
    { key: 'route', header: 'Service / route', value: (row) => `${row.service} ${row.originCity} ${row.destinationCity}`, cell: (row) => <div><p>{serviceName(row.service)}</p><p className="text-xs text-muted-foreground">{row.originCity} → {row.destinationCity}</p></div> },
    { key: 'validity', header: 'Valid until', value: (row) => row.validUntil, sortable: true, cell: (row) => formatDate(row.validUntil) },
    { key: 'total', header: 'Total', value: (row) => Number(row.totalAmount), sortable: true, align: 'right', cell: (row) => <span className="font-medium">{formatMoney(row.totalAmount)}</span> },
    { key: 'status', header: 'Status', value: (row) => row.status === 'Sent' && row.validUntil < today() ? 'Expired' : row.status, cell: (row) => statusBadge(row.status === 'Sent' && row.validUntil < today() ? 'Expired' : row.status) },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => {
        const effectiveStatus = row.status === 'Sent' && row.validUntil < today() ? 'Expired' : row.status
        const order = orders.find((item) => item.quotationId === row.id)
        return (
          <div className="flex flex-wrap gap-1">
            {['Draft', 'Sent'].includes(row.status) ? <Button size="sm" variant="outline" onClick={() => edit(row)}><EditIcon data-icon="inline-start" />Edit</Button> : null}
            {row.status === 'Draft' ? <Button size="sm" variant="outline" onClick={() => setQuoteStatus(row, 'Sent')}><SendIcon data-icon="inline-start" />Send</Button> : null}
            {effectiveStatus === 'Sent' ? <Button size="sm" variant="outline" onClick={() => setQuoteStatus(row, 'Accepted')}><CheckCircle2Icon data-icon="inline-start" />Accept</Button> : null}
            {['Draft', 'Sent'].includes(row.status) ? <Button size="sm" variant="ghost" onClick={() => setQuoteStatus(row, 'Rejected')}>Reject</Button> : null}
            {row.status === 'Accepted' && !order ? <Button size="sm" onClick={() => createOrder(row)}><ClipboardListIcon data-icon="inline-start" />Create order</Button> : null}
            {order ? <Button nativeButton={false} size="sm" variant="outline" render={<Link href="/sales-quotation/sales-orders" />}>View order</Button> : null}
          </div>
        )
      },
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader title="Quotations" description="Prepare and price quotes, track validity and acceptance, then convert accepted offers to sales orders." breadcrumbs={[{ label: 'Sales & Quotation', href: '/sales-quotation/sales-dashboard' }, { label: 'Quotations' }]} />
      {customers.length === 0 ? <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6"><p className="text-sm text-muted-foreground">Add a customer before creating a quotation.</p><Button nativeButton={false} variant="outline" render={<Link href="/customers-crm/customer-list" />}>Open customer list</Button></CardContent></Card> : null}
      <Card id="quotation-form">
        <CardHeader><CardTitle>{editingId ? 'Edit quotation' : 'Create quotation'}</CardTitle><CardDescription>Net quote is freight less discount, plus the configured tax rate.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={updateQuote} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="grid gap-1.5"><Label htmlFor="quote-company">Company *</Label><select id="quote-company" required value={draft.companyId} onChange={(event) => {
              const companyId = event.target.value
              const branch = branches.find((item) => item.companyId === companyId && item.isActive)
              const customer = customers.find((item) => item.isActive && item.companyId === companyId) ?? customers.find((item) => item.isActive && !item.companyId)
              setDraft((current) => ({ ...current, companyId, branchId: branch?.id ?? '', customerId: customer?.id ?? '', enquiryId: '' }))
            }} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">Select company</option>{companies.filter((company) => company.isActive).map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-branch">Branch *</Label><select id="quote-branch" required value={draft.branchId} onChange={(event) => setDraft((current) => ({ ...current, branchId: event.target.value }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">Select branch</option>{availableBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-customer">Customer *</Label><select id="quote-customer" required value={draft.customerId} onChange={(event) => {
              const customer = availableCustomers.find((item) => item.id === event.target.value)
              const term: BookingPaymentTerm = customer?.paymentTerm === 'Credit' || customer?.paymentTerm === 'Collect' ? customer.paymentTerm : 'Prepaid'
              setDraft((current) => ({ ...current, customerId: event.target.value, paymentTerm: term }))
            }} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">Select customer</option>{availableCustomers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-enquiry">Source enquiry</Label><select id="quote-enquiry" value={draft.enquiryId} onChange={(event) => {
              const enquiry = enquiries.find((item) => item.id === event.target.value)
              if (!enquiry) {
                setDraft((current) => ({ ...current, enquiryId: '' }))
                return
              }
              const customer = customerForCompany(customers, enquiry.companyId, enquiry.customerId)
              setDraft((current) => ({ ...current, ...quoteDraftFromEnquiry(enquiry, customer) }))
            }} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">Direct quotation</option>{enquiries.filter((enquiry) => !['Converted', 'Lost'].includes(enquiry.status)).map((enquiry) => <option key={enquiry.id} value={enquiry.id}>{enquiry.code} · {enquiry.title}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-date">Quote date *</Label><Input id="quote-date" type="date" required value={draft.quoteDate} onChange={(event) => setDraft((current) => ({ ...current, quoteDate: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-valid-until">Valid until *</Label><Input id="quote-valid-until" type="date" required value={draft.validUntil} onChange={(event) => setDraft((current) => ({ ...current, validUntil: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-pickup-date">Requested pickup *</Label><Input id="quote-pickup-date" type="date" required value={draft.pickupDate} onChange={(event) => setDraft((current) => ({ ...current, pickupDate: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-delivery-date">Expected delivery *</Label><Input id="quote-delivery-date" type="date" required value={draft.deliveryDate} onChange={(event) => setDraft((current) => ({ ...current, deliveryDate: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-service">Service</Label><select id="quote-service" value={draft.service} onChange={(event) => setDraft((current) => ({ ...current, service: event.target.value as BookingService }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm">{serviceOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-origin">Origin *</Label><Input id="quote-origin" required value={draft.originCity} onChange={(event) => setDraft((current) => ({ ...current, originCity: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-destination">Destination *</Label><Input id="quote-destination" required value={draft.destinationCity} onChange={(event) => setDraft((current) => ({ ...current, destinationCity: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-distance">Distance (km)</Label><Input id="quote-distance" type="number" min="0" step="0.01" value={draft.distanceKm} onChange={(event) => setDraft((current) => ({ ...current, distanceKm: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-vehicle">Vehicle type</Label><Input id="quote-vehicle" value={draft.vehicleType} onChange={(event) => setDraft((current) => ({ ...current, vehicleType: event.target.value }))} placeholder="Optional" /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-cargo">Cargo description *</Label><Input id="quote-cargo" required value={draft.cargoDescription} onChange={(event) => setDraft((current) => ({ ...current, cargoDescription: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-packages">Packages</Label><Input id="quote-packages" type="number" min="1" step="1" required value={draft.packageCount} onChange={(event) => setDraft((current) => ({ ...current, packageCount: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-weight">Weight (kg)</Label><Input id="quote-weight" type="number" min="0.01" step="0.01" required value={draft.weightKg} onChange={(event) => setDraft((current) => ({ ...current, weightKg: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-base-freight">Base freight (BDT) *</Label><Input id="quote-base-freight" type="number" min="0.01" step="0.01" required value={draft.baseFreight} onChange={(event) => setDraft((current) => ({ ...current, baseFreight: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-discount">Discount (BDT)</Label><Input id="quote-discount" type="number" min="0" step="0.01" value={draft.discountAmount} onChange={(event) => setDraft((current) => ({ ...current, discountAmount: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-tax">Tax (%)</Label><Input id="quote-tax" type="number" min="0" step="0.01" value={draft.taxRate} onChange={(event) => setDraft((current) => ({ ...current, taxRate: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="quote-payment-term">Payment term</Label><select id="quote-payment-term" value={draft.paymentTerm} onChange={(event) => setDraft((current) => ({ ...current, paymentTerm: event.target.value as BookingPaymentTerm }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm">{paymentTerms.map((term) => <option key={term}>{term}</option>)}</select></div>
            <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-4">
              <Button type="button" variant="outline" onClick={applyRate} disabled={!selectedRate}><TagIcon data-icon="inline-start" />{selectedRate ? `Use rate: ${selectedRate.name}` : 'No matching rate'}</Button>
              <span className="self-center text-sm text-muted-foreground">Quote total: <strong className="text-foreground">{formatMoney(total)}</strong></span>
            </div>
            <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="quote-notes">Notes and exclusions</Label><Textarea id="quote-notes" value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional quote terms, exclusions or customer instructions" /></div>
            <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-4"><Button type="submit" disabled={customers.length === 0}><SaveIcon data-icon="inline-start" />{editingId ? 'Save quotation' : 'Create quotation'}</Button>{editingId ? <Button type="button" variant="outline" onClick={reset}><XIcon data-icon="inline-start" />Cancel</Button> : null}</div>
          </form>
        </CardContent>
      </Card>
      <Card><CardHeader><CardTitle>Quotation register</CardTitle><CardDescription>Send, accept or reject quotes, then convert accepted quotes into sales orders.</CardDescription></CardHeader><CardContent><DataTable rows={quotations} columns={columns} searchPlaceholder="Search quote, customer, route or status…" exportName="sales-quotations" emptyTitle="No quotations yet" emptyDescription="Prepare the first quote using the form above." /></CardContent></Card>
    </div>
  )
}

function RateManagementPage({
  rates,
  companies,
  defaultCompanyId,
}: {
  rates: SalesRate[]
  companies: Array<{ id: string; name: string; isActive: boolean }>
  defaultCompanyId: string
}) {
  const [draft, setDraft] = useState<RateDraft>(() => emptyRateDraft(defaultCompanyId))
  const [editingId, setEditingId] = useState<string | null>(null)
  const reset = () => {
    setEditingId(null)
    setDraft(emptyRateDraft(defaultCompanyId))
  }
  const saveRate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!draft.name.trim() || !draft.baseRate || !draft.effectiveFrom) {
      toast.error('Enter a rate name, base charge and effective start date.')
      return
    }
    if (Number(draft.baseRate) < 0 || !Number.isFinite(Number(draft.baseRate))) {
      toast.error('Base charge must be zero or a positive amount.')
      return
    }
    if (draft.rateType === 'Per km' && (!Number.isFinite(Number(draft.perKmRate)) || Number(draft.perKmRate) <= 0)) {
      toast.error('Enter a positive per-kilometre rate.')
      return
    }
    if (Number(draft.minimumCharge) < 0 || (draft.effectiveUntil && draft.effectiveUntil < draft.effectiveFrom)) {
      toast.error('Minimum charge must be non-negative and the end date cannot precede the start date.')
      return
    }
    const payload = {
      companyId: draft.companyId || undefined,
      name: draft.name.trim(),
      service: draft.service,
      vehicleType: draft.vehicleType.trim(),
      originCity: draft.originCity.trim(),
      destinationCity: draft.destinationCity.trim(),
      rateType: draft.rateType,
      baseRate: decimal(draft.baseRate).toFixed(2),
      perKmRate: decimal(draft.perKmRate).toFixed(2),
      minimumCharge: decimal(draft.minimumCharge).toFixed(2),
      effectiveFrom: draft.effectiveFrom,
      effectiveUntil: draft.effectiveUntil,
      notes: draft.notes.trim(),
    }
    const saved = editingId
      ? repositories.salesRates.update(editingId, payload)
      : repositories.salesRates.create(payload)
    if (!saved) {
      toast.error('The sales rate could not be saved.')
      return
    }
    toast.success(`Sales rate ${editingId ? 'updated' : 'created'}.`)
    reset()
  }

  const columns: Column<SalesRate>[] = [
    { key: 'code', header: 'Rate ID', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono">{row.code}</span> },
    { key: 'name', header: 'Rate rule', value: (row) => `${row.name} ${row.originCity} ${row.destinationCity}`, sortable: true, cell: (row) => <div><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{row.originCity || 'Any origin'} → {row.destinationCity || 'Any destination'}</p></div> },
    { key: 'company', header: 'Company', value: (row) => companies.find((company) => company.id === row.companyId)?.name ?? '', cell: (row) => companies.find((company) => company.id === row.companyId)?.name ?? 'All companies' },
    { key: 'service', header: 'Service', value: (row) => row.service, cell: (row) => serviceName(row.service) },
    { key: 'pricing', header: 'Pricing', value: (row) => `${row.rateType} ${row.baseRate} ${row.perKmRate}`, align: 'right', cell: (row) => row.rateType === 'Per km' ? `${formatMoney(row.baseRate)} + ${formatMoney(row.perKmRate)}/km` : formatMoney(row.baseRate) },
    { key: 'effective', header: 'Effective', value: (row) => `${row.effectiveFrom} ${row.effectiveUntil}`, cell: (row) => `${formatDate(row.effectiveFrom)} – ${row.effectiveUntil ? formatDate(row.effectiveUntil) : 'Open ended'}` },
    { key: 'status', header: 'Status', value: (row) => row.isActive ? 'Active' : 'Inactive', cell: (row) => <Badge variant={row.isActive ? 'default' : 'secondary'}>{row.isActive ? 'Active' : 'Inactive'}</Badge> },
    { key: 'actions', header: 'Actions', cell: (row) => <div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" onClick={() => { setEditingId(row.id); setDraft(rateDraftFromRecord(row)); document.getElementById('sales-rate-form')?.scrollIntoView({ behavior: 'smooth' }) }}><EditIcon data-icon="inline-start" />Edit</Button>{row.isActive ? <Button size="sm" variant="outline" onClick={() => repositories.salesRates.deactivate(row.id)}><XIcon data-icon="inline-start" />Deactivate</Button> : <Button size="sm" variant="outline" onClick={() => repositories.salesRates.activate(row.id)}><CheckCircle2Icon data-icon="inline-start" />Activate</Button>}</div> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader title="Rate Management" description="Maintain fixed and per-kilometre pricing rules by service, route and company." breadcrumbs={[{ label: 'Sales & Quotation', href: '/sales-quotation/sales-dashboard' }, { label: 'Rate Management' }]} />
      <Card id="sales-rate-form">
        <CardHeader><CardTitle>{editingId ? 'Edit rate rule' : 'Add rate rule'}</CardTitle><CardDescription>Blank route fields match any route; company-wide rates are available when no company is selected.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={saveRate} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="grid gap-1.5"><Label htmlFor="rate-name">Rule name *</Label><Input id="rate-name" required value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="rate-company">Company</Label><select id="rate-company" value={draft.companyId} onChange={(event) => setDraft((current) => ({ ...current, companyId: event.target.value }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option value="">All companies</option>{companies.filter((company) => company.isActive).map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="rate-service">Service</Label><select id="rate-service" value={draft.service} onChange={(event) => setDraft((current) => ({ ...current, service: event.target.value as BookingService }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm">{serviceOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
            <div className="grid gap-1.5"><Label htmlFor="rate-vehicle">Vehicle type</Label><Input id="rate-vehicle" value={draft.vehicleType} onChange={(event) => setDraft((current) => ({ ...current, vehicleType: event.target.value }))} placeholder="Any vehicle" /></div>
            <div className="grid gap-1.5"><Label htmlFor="rate-origin">Origin city</Label><Input id="rate-origin" value={draft.originCity} onChange={(event) => setDraft((current) => ({ ...current, originCity: event.target.value }))} placeholder="Any origin" /></div>
            <div className="grid gap-1.5"><Label htmlFor="rate-destination">Destination city</Label><Input id="rate-destination" value={draft.destinationCity} onChange={(event) => setDraft((current) => ({ ...current, destinationCity: event.target.value }))} placeholder="Any destination" /></div>
            <div className="grid gap-1.5"><Label htmlFor="rate-type">Rate calculation</Label><select id="rate-type" value={draft.rateType} onChange={(event) => setDraft((current) => ({ ...current, rateType: event.target.value as RateDraft['rateType'] }))} className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"><option>Fixed</option><option>Per km</option></select></div>
            <div className="grid gap-1.5"><Label htmlFor="rate-base">{draft.rateType === 'Per km' ? 'Base charge (BDT)' : 'Fixed charge (BDT)'}</Label><Input id="rate-base" type="number" min="0" step="0.01" required value={draft.baseRate} onChange={(event) => setDraft((current) => ({ ...current, baseRate: event.target.value }))} /></div>
            {draft.rateType === 'Per km' ? <div className="grid gap-1.5"><Label htmlFor="rate-per-km">Rate per km (BDT)</Label><Input id="rate-per-km" type="number" min="0.01" step="0.01" required value={draft.perKmRate} onChange={(event) => setDraft((current) => ({ ...current, perKmRate: event.target.value }))} /></div> : null}
            <div className="grid gap-1.5"><Label htmlFor="rate-minimum">Minimum charge (BDT)</Label><Input id="rate-minimum" type="number" min="0" step="0.01" value={draft.minimumCharge} onChange={(event) => setDraft((current) => ({ ...current, minimumCharge: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="rate-start">Effective from</Label><Input id="rate-start" type="date" required value={draft.effectiveFrom} onChange={(event) => setDraft((current) => ({ ...current, effectiveFrom: event.target.value }))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="rate-end">Effective until</Label><Input id="rate-end" type="date" value={draft.effectiveUntil} onChange={(event) => setDraft((current) => ({ ...current, effectiveUntil: event.target.value }))} /></div>
            <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="rate-notes">Notes</Label><Textarea id="rate-notes" value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} /></div>
            <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-4"><Button type="submit"><SaveIcon data-icon="inline-start" />{editingId ? 'Save rate' : 'Add rate'}</Button>{editingId ? <Button type="button" variant="outline" onClick={reset}><XIcon data-icon="inline-start" />Cancel</Button> : null}</div>
          </form>
        </CardContent>
      </Card>
      <Card><CardHeader><CardTitle>Rate register</CardTitle><CardDescription>Active rates are available to the quotation calculator until their expiry date.</CardDescription></CardHeader><CardContent><DataTable rows={rates} columns={columns} searchPlaceholder="Search rate, service, route or company…" exportName="sales-rates" emptyTitle="No pricing rules" emptyDescription="Create a rate rule to speed up quotation pricing." /></CardContent></Card>
    </div>
  )
}

function SalesOrdersPage({
  orders,
  quotations,
  customers,
  bookings,
  companies,
  branches,
}: {
  orders: SalesOrder[]
  quotations: SalesQuotation[]
  customers: MasterDataRecord[]
  bookings: Booking[]
  companies: Array<{ id: string; name: string; isActive: boolean }>
  branches: Array<{ id: string; name: string; companyId: string; isActive: boolean }>
}) {
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null)
  const [pickupDate, setPickupDate] = useState('')
  const [deliveryDate, setDeliveryDate] = useState('')
  const editSchedule = (order: SalesOrder) => {
    setEditingOrderId(order.id)
    setPickupDate(order.pickupDate)
    setDeliveryDate(order.deliveryDate)
    document.getElementById('sales-order-schedule-form')?.scrollIntoView({ behavior: 'smooth' })
  }
  const saveSchedule = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!editingOrderId || !pickupDate || !deliveryDate || pickupDate < today() || deliveryDate < pickupDate) {
      toast.error('Set a pickup date for today or later and a delivery date on or after pickup.')
      return
    }
    const updated = repositories.salesOrders.update(editingOrderId, { pickupDate, deliveryDate })
    if (!updated) {
      toast.error('The sales order schedule could not be updated.')
      return
    }
    toast.success(`Schedule updated for ${updated.code}.`)
    setEditingOrderId(null)
  }

  const createBooking = (order: SalesOrder) => {
    if (order.bookingId) {
      toast.error('This sales order is already linked to a booking.')
      return
    }
    const customer = customers.find((item) => item.id === order.customerId)
    const branch = branches.find((item) => item.id === order.branchId)
    if (!customer || !branch) {
      toast.error('The linked customer or branch is unavailable. Check the master records before creating a booking.')
      return
    }
    if (order.pickupDate < today() || order.deliveryDate < order.pickupDate) {
      toast.error('Update the order schedule: pickup must be today or later and delivery cannot precede pickup.')
      return
    }
    const booking = repositories.bookings.create({
      companyId: order.companyId,
      branchId: order.branchId,
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone ?? '',
      customerEmail: customer.email ?? '',
      originCity: order.originCity,
      destinationCity: order.destinationCity,
      pickupAddress: customer.address || customer.city || order.originCity,
      deliveryAddress: order.destinationCity,
      service: order.service,
      cargoDescription: order.cargoDescription,
      packageCount: order.packageCount,
      weightKg: order.weightKg,
      vehicleType: order.vehicleType || 'Any suitable vehicle',
      pickupDate: order.pickupDate,
      deliveryDate: order.deliveryDate,
      freightCharge: order.freightCharge,
      advanceAmount: order.advanceAmount,
      costBreakdown: {
        fuel: '0.00',
        roadFees: '0.00',
        vehicle: '0.00',
        driver: '0.00',
        loadingUnloading: '0.00',
        handling: '0.00',
        insurance: '0.00',
        other: '0.00',
      },
      paymentTerm: order.paymentTerm,
      notes: `Created from sales order ${order.code}. ${order.notes}`.trim(),
      code: nextDocumentNumber('BKG', new Date(), order.companyId),
      status: 'confirmed',
    })
    const updated = repositories.salesOrders.update(order.id, { bookingId: booking.id, status: 'Booked' })
    if (!updated) {
      toast.error(`Booking ${booking.code} was created, but sales order ${order.code} could not be linked. Contact support before retrying.`)
      return
    }
    toast.success(`Booking ${booking.code} created from sales order ${order.code}.`)
  }

  const columns: Column<SalesOrder>[] = [
    { key: 'code', header: 'Sales order', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'quote', header: 'Quotation', value: (row) => quotations.find((quote) => quote.id === row.quotationId)?.code ?? '', cell: (row) => quotations.find((quote) => quote.id === row.quotationId)?.code ?? '—' },
    { key: 'customer', header: 'Customer', value: (row) => customers.find((customer) => customer.id === row.customerId)?.name ?? '', sortable: true, cell: (row) => customers.find((customer) => customer.id === row.customerId)?.name ?? '—' },
    { key: 'route', header: 'Service / route', value: (row) => `${row.service} ${row.originCity} ${row.destinationCity}`, cell: (row) => <div><p>{serviceName(row.service)}</p><p className="text-xs text-muted-foreground">{row.originCity} → {row.destinationCity}</p></div> },
    { key: 'company', header: 'Company / branch', value: (row) => `${companies.find((company) => company.id === row.companyId)?.name ?? ''} ${branches.find((branch) => branch.id === row.branchId)?.name ?? ''}`, cell: (row) => <div>{companies.find((company) => company.id === row.companyId)?.name ?? '—'}<p className="text-xs text-muted-foreground">{branches.find((branch) => branch.id === row.branchId)?.name ?? '—'}</p></div> },
    { key: 'date', header: 'Order date', value: (row) => row.orderDate, sortable: true, cell: (row) => formatDate(row.orderDate) },
    { key: 'value', header: 'Order value', value: (row) => Number(row.freightCharge), sortable: true, align: 'right', cell: (row) => formatMoney(row.freightCharge) },
    { key: 'status', header: 'Status', value: (row) => row.status, cell: (row) => statusBadge(row.status) },
    { key: 'booking', header: 'Booking', value: (row) => bookings.find((booking) => booking.id === row.bookingId)?.code ?? '', cell: (row) => row.bookingId ? <Link className="font-mono text-primary underline-offset-4 hover:underline" href="/booking-shipment/booking-register">{bookings.find((booking) => booking.id === row.bookingId)?.code ?? 'View register'}</Link> : 'Not created' },
    { key: 'actions', header: 'Actions', cell: (row) => row.bookingId ? <Badge variant="secondary">Booking created</Badge> : <Button size="sm" onClick={() => createBooking(row)}><TruckIcon data-icon="inline-start" />Create booking</Button> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader title="Sales Orders" description="Manage orders converted from accepted quotations and create linked transport bookings." breadcrumbs={[{ label: 'Sales & Quotation', href: '/sales-quotation/sales-dashboard' }, { label: 'Sales Orders' }]} actions={<Button nativeButton={false} variant="outline" render={<Link href="/sales-quotation/quotations" />}><FileTextIcon data-icon="inline-start" />Quotations</Button>} />
      {editingOrderId ? (
        <Card id="sales-order-schedule-form">
          <CardHeader><CardTitle>Reschedule {orders.find((order) => order.id === editingOrderId)?.code}</CardTitle><CardDescription>Adjust the delivery schedule before creating the transport booking.</CardDescription></CardHeader>
          <CardContent>
            <form onSubmit={saveSchedule} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="grid gap-1.5"><Label htmlFor="order-pickup-date">Pickup date</Label><Input id="order-pickup-date" type="date" required min={today()} value={pickupDate} onChange={(event) => setPickupDate(event.target.value)} /></div>
              <div className="grid gap-1.5"><Label htmlFor="order-delivery-date">Delivery date</Label><Input id="order-delivery-date" type="date" required min={pickupDate || today()} value={deliveryDate} onChange={(event) => setDeliveryDate(event.target.value)} /></div>
              <div className="flex items-end gap-2"><Button type="submit"><SaveIcon data-icon="inline-start" />Save schedule</Button><Button type="button" variant="outline" onClick={() => setEditingOrderId(null)}>Cancel</Button></div>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader><CardTitle>Order register</CardTitle><CardDescription>Accept a quotation to create a sales order. Create a booking from the order when dates and customer details are ready.</CardDescription></CardHeader>
        <CardContent><DataTable rows={orders} columns={[
          ...columns.slice(0, -1),
          {
            key: 'actions',
            header: 'Actions',
            cell: (row) => row.bookingId
              ? <Badge variant="secondary">Booking created</Badge>
              : <div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" onClick={() => editSchedule(row)}><EditIcon data-icon="inline-start" />Schedule</Button><Button size="sm" onClick={() => createBooking(row)}><TruckIcon data-icon="inline-start" />Create booking</Button></div>,
          },
        ]} searchPlaceholder="Search sales order, quote, customer or route…" exportName="sales-orders" emptyTitle="No sales orders" emptyDescription="Accepted quotations can be converted into sales orders from the quotations page." /></CardContent>
      </Card>
    </div>
  )
}

export function SalesQuotationPages({
  pageKey,
  initialEnquiryId,
}: {
  pageKey: string
  initialEnquiryId: string
}) {
  const { user } = useCurrentUser()
  const allCompanies = useEntityList('companies')
  const allBranches = useEntityList('branches')
  const allMasterData = useEntityList('masterData')
  const allEnquiries = useEntityList('salesEnquiries')
  const allQuotations = useEntityList('salesQuotations')
  const allRates = useEntityList('salesRates')
  const allOrders = useEntityList('salesOrders')
  const bookings = useEntityList('bookings')
  const canAccessCompany = (companyId: string) => !user || user.companyIds.includes(companyId)
  const companies = allCompanies.filter((company) => company.isActive && canAccessCompany(company.id))
  const branches = allBranches.filter((branch) => branch.isActive && canAccessCompany(branch.companyId))
  const customers = allMasterData.filter((record) => record.kind === 'customers' && (!record.companyId || canAccessCompany(record.companyId)))
  const enquiries = allEnquiries.filter((record) => canAccessCompany(record.companyId))
  const quotations = allQuotations.filter((record) => canAccessCompany(record.companyId))
  const rates = allRates.filter((record) => !record.companyId || canAccessCompany(record.companyId))
  const orders = allOrders.filter((record) => canAccessCompany(record.companyId))
  const visibleBookings = bookings.filter((record) => canAccessCompany(record.companyId))
  const defaultCompanyId = companies.find((company) => company.id === user?.defaultCompanyId)?.id ?? companies[0]?.id ?? ''
  const defaultBranchId = branches.find((branch) => branch.id === user?.defaultBranchId && branch.companyId === defaultCompanyId)?.id
    ?? branches.find((branch) => branch.companyId === defaultCompanyId)?.id
    ?? ''
  const companyNames = new Map(allCompanies.map((company) => [company.id, company.name]))

  if (!Object.prototype.hasOwnProperty.call(pageTitles, pageKey)) {
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <PageHeader title="Sales page not found" description="Choose a page from the Sales Dashboard." breadcrumbs={[{ label: 'Sales & Quotation' }]} />
        <Button nativeButton={false} render={<Link href="/sales-quotation/sales-dashboard" />}>Open Sales Dashboard</Button>
      </div>
    )
  }

  const key = pageKey as SalesPageKey
  if (key === 'sales-dashboard') return <SalesDashboard enquiries={enquiries} quotations={quotations} orders={orders} customers={customers} />
  if (key === 'enquiries') return <EnquiriesPage enquiries={enquiries} customers={customers} companies={companies} branches={branches} defaultCompanyId={defaultCompanyId} defaultBranchId={defaultBranchId} userName={user?.name ?? ''} />
  if (key === 'quotations') return <QuotationsPage quotations={quotations} enquiries={enquiries} customers={customers} companies={companies} branches={branches} rates={rates} orders={orders} defaultCompanyId={defaultCompanyId} defaultBranchId={defaultBranchId} initialEnquiryId={initialEnquiryId} />
  if (key === 'rate-management') return <RateManagementPage rates={rates} companies={companies} defaultCompanyId={defaultCompanyId} />
  return <SalesOrdersPage orders={orders} quotations={quotations} customers={customers} bookings={visibleBookings} companies={companies} branches={branches} />
}

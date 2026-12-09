'use client'

import Link from 'next/link'
import { useState, type FormEvent, type ReactNode } from 'react'
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CalendarDaysIcon,
  CheckCircle2Icon,
  ClipboardCheckIcon,
  EditIcon,
  GaugeIcon,
  PlusIcon,
  SaveIcon,
  TruckIcon,
  WrenchIcon,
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
  Booking,
  Branch,
  Company,
  MasterDataRecord,
  Vehicle,
  VehicleDocument,
  VehicleDocumentType,
  VehicleOperationalStatus,
  VehicleOwnershipType,
} from '@/lib/data/types'

type FleetPageKey =
  | 'fleet-dashboard'
  | 'vehicle-register'
  | 'vehicle-documents'
  | 'vehicle-availability'
  | 'vehicle-utilization'
  | 'document-expiry'

const pageTitles: Record<FleetPageKey, string> = {
  'fleet-dashboard': 'Fleet Dashboard',
  'vehicle-register': 'Vehicle Register',
  'vehicle-documents': 'Vehicle Documents',
  'vehicle-availability': 'Vehicle Availability',
  'vehicle-utilization': 'Vehicle Utilization',
  'document-expiry': 'Document Expiry Alerts',
}

const pageLinks: Array<{ key: FleetPageKey; description: string }> = [
  { key: 'vehicle-register', description: 'Register vehicles, capacity, ownership and operating condition.' },
  { key: 'vehicle-documents', description: 'Track registration, fitness, insurance and permit documents.' },
  { key: 'vehicle-availability', description: 'See trip assignments and update vehicle operating status.' },
  { key: 'vehicle-utilization', description: 'Review assigned trips and vehicle-days used over a date range.' },
  { key: 'document-expiry', description: 'Find expired and soon-to-expire fleet documents.' },
]

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50'

const operationalStatuses: Array<{ value: VehicleOperationalStatus; label: string }> = [
  { value: 'available', label: 'Available' },
  { value: 'maintenance', label: 'In maintenance' },
  { value: 'out-of-service', label: 'Out of service' },
]

const ownershipTypes: VehicleOwnershipType[] = ['Owned', 'Leased', 'Contracted']
const documentTypes: VehicleDocumentType[] = [
  'Registration',
  'Fitness',
  'Insurance',
  'Tax token',
  'Route permit',
  'Other',
]

type VehicleDraft = {
  companyId: string
  branchId: string
  registrationNumber: string
  vehicleType: string
  make: string
  model: string
  year: string
  capacityKg: string
  capacityVolume: string
  ownershipType: VehicleOwnershipType
  fuelType: string
  currentOdometerKm: string
  operationalStatus: VehicleOperationalStatus
  notes: string
}

type VehicleDocumentDraft = {
  vehicleId: string
  documentType: VehicleDocumentType
  documentNumber: string
  issueDate: string
  expiryDate: string
  notes: string
}

type ExpiryState = 'Expired' | 'Due soon' | 'Valid'
type AvailabilityState = 'Available' | 'On trip' | 'In maintenance' | 'Out of service' | 'Inactive'

function localDateString(date = new Date()) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 10)
}

function addDays(dateString: string, days: number) {
  const date = new Date(`${dateString}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function dateDifferenceInDays(dateString: string, referenceDate = localDateString()) {
  const date = Date.parse(`${dateString}T00:00:00.000Z`)
  const reference = Date.parse(`${referenceDate}T00:00:00.000Z`)
  if (!Number.isFinite(date) || !Number.isFinite(reference)) return Number.NaN
  return Math.floor((date - reference) / 86_400_000)
}

function formatDate(value: string) {
  if (!value) return '—'
  const date = new Date(`${value.slice(0, 10)}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

function expiryState(expiryDate: string, today = localDateString()): ExpiryState {
  const remainingDays = dateDifferenceInDays(expiryDate, today)
  if (!Number.isFinite(remainingDays)) return 'Expired'
  if (remainingDays < 0) return 'Expired'
  if (remainingDays <= 30) return 'Due soon'
  return 'Valid'
}

function expiryDaysLabel(expiryDate: string, today = localDateString()) {
  const days = dateDifferenceInDays(expiryDate, today)
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} overdue`
  if (days === 0) return 'Expires today'
  return `${days} day${days === 1 ? '' : 's'} remaining`
}

function isAssignedOnDate(bookings: Booking[], registrationNumber: string, date: string) {
  const registration = registrationNumber.trim().toLowerCase()
  return bookings.some((booking) => {
    const assignedRegistration = booking.vehicleRegistration?.trim().toLowerCase()
    const activeTrip = booking.status === 'scheduled' || booking.status === 'in-transit'
    return (
      activeTrip &&
      assignedRegistration === registration &&
      booking.pickupDate <= date &&
      booking.deliveryDate >= date
    )
  })
}

function availabilityFor(
  vehicle: Vehicle,
  bookings: Booking[],
  date: string,
): AvailabilityState {
  if (!vehicle.isActive) return 'Inactive'
  if (vehicle.operationalStatus === 'maintenance') return 'In maintenance'
  if (vehicle.operationalStatus === 'out-of-service') return 'Out of service'
  if (isAssignedOnDate(bookings, vehicle.registrationNumber, date)) return 'On trip'
  return 'Available'
}

function operatingStateFor(vehicle: Vehicle): AvailabilityState {
  if (!vehicle.isActive) return 'Inactive'
  if (vehicle.operationalStatus === 'maintenance') return 'In maintenance'
  if (vehicle.operationalStatus === 'out-of-service') return 'Out of service'
  return 'Available'
}

function bookingsForVehicle(bookings: Booking[], registrationNumber: string) {
  const registration = registrationNumber.trim().toLowerCase()
  return bookings.filter(
    (booking) =>
      booking.vehicleRegistration?.trim().toLowerCase() === registration &&
      booking.status !== 'cancelled',
  )
}

function bookedDaysForRange(bookings: Booking[], startDate: string, endDate: string) {
  const rangeStart = Date.parse(`${startDate}T00:00:00.000Z`)
  const rangeEnd = Date.parse(`${endDate}T00:00:00.000Z`)
  if (!Number.isFinite(rangeStart) || !Number.isFinite(rangeEnd) || rangeEnd < rangeStart) return 0

  const intervals = bookings
    .map((booking) => {
      const start = Date.parse(`${booking.pickupDate}T00:00:00.000Z`)
      const end = Date.parse(`${booking.deliveryDate}T00:00:00.000Z`)
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null
      return { start: Math.max(start, rangeStart), end: Math.min(end, rangeEnd) }
    })
    .filter((interval): interval is { start: number; end: number } => interval !== null && interval.end >= interval.start)
    .sort((a, b) => a.start - b.start)

  let totalDays = 0
  let currentStart: number | null = null
  let currentEnd: number | null = null
  for (const interval of intervals) {
    if (currentStart === null || currentEnd === null) {
      currentStart = interval.start
      currentEnd = interval.end
    } else if (interval.start <= currentEnd + 86_400_000) {
      currentEnd = Math.max(currentEnd, interval.end)
    } else {
      totalDays += Math.floor((currentEnd - currentStart) / 86_400_000) + 1
      currentStart = interval.start
      currentEnd = interval.end
    }
  }
  if (currentStart !== null && currentEnd !== null) {
    totalDays += Math.floor((currentEnd - currentStart) / 86_400_000) + 1
  }
  return totalDays
}

function visibleCompanyRecords<T extends { companyId?: string }>(records: T[], userCompanyIds?: string[]) {
  if (!userCompanyIds?.length) return records
  return records.filter((record) => !record.companyId || userCompanyIds.includes(record.companyId))
}

function useFleetReferenceData() {
  const { user } = useCurrentUser()
  const allCompanies = useEntityList('companies')
  const allBranches = useEntityList('branches')
  const companies = allCompanies.filter(
    (company) => (!user?.companyIds.length || user.companyIds.includes(company.id)) && company.isActive,
  )
  const branches = visibleCompanyRecords(allBranches, user?.companyIds).filter((branch) => branch.isActive)
  return { user, companies, branches }
}

function emptyVehicleDraft(companyId: string, branchId: string): VehicleDraft {
  return {
    companyId,
    branchId,
    registrationNumber: '',
    vehicleType: '',
    make: '',
    model: '',
    year: String(new Date().getFullYear()),
    capacityKg: '',
    capacityVolume: '',
    ownershipType: 'Owned',
    fuelType: '',
    currentOdometerKm: '0',
    operationalStatus: 'available',
    notes: '',
  }
}

function emptyDocumentDraft(vehicleId: string): VehicleDocumentDraft {
  return {
    vehicleId,
    documentType: 'Registration',
    documentNumber: '',
    issueDate: localDateString(),
    expiryDate: '',
    notes: '',
  }
}

function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  required,
  disabled,
  placeholder = 'Select…',
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string; disabled?: boolean }>
  required?: boolean
  disabled?: boolean
  placeholder?: string
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}{required ? ' *' : ''}</Label>
      <select
        id={id}
        value={value}
        required={required}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className={selectClassName}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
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
  required,
  min,
  max,
  step,
  placeholder,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  required?: boolean
  min?: string
  max?: string
  step?: string
  placeholder?: string
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}{required ? ' *' : ''}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        required={required}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

function TextareaField({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) {
  return (
    <div className="space-y-2 sm:col-span-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

function FleetHeader({ pageKey, description, actions }: {
  pageKey: FleetPageKey
  description: string
  actions?: ReactNode
}) {
  return (
    <PageHeader
      title={pageTitles[pageKey]}
      description={description}
      breadcrumbs={[
        { label: 'Fleet', href: '/fleet/fleet-dashboard' },
        { label: pageTitles[pageKey] },
      ]}
      actions={actions}
    />
  )
}

function MetricCard({ label, value, note, icon }: {
  label: string
  value: string | number
  note: string
  icon: ReactNode
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <div className="space-y-1">
          <CardDescription>{label}</CardDescription>
          <CardTitle className="text-2xl">{value}</CardTitle>
        </div>
        <span className="rounded-md bg-primary/10 p-2 text-primary">{icon}</span>
      </CardHeader>
      <CardContent><p className="text-xs text-muted-foreground">{note}</p></CardContent>
    </Card>
  )
}

function StateBadge({ state }: { state: ExpiryState | AvailabilityState }) {
  const urgent = state === 'Expired' || state === 'Out of service' || state === 'Inactive'
  const warning = state === 'Due soon' || state === 'On trip' || state === 'In maintenance'
  return (
    <Badge
      variant={urgent ? 'destructive' : warning ? 'secondary' : 'outline'}
      className={state === 'Available' || state === 'Valid' ? 'text-emerald-700 dark:text-emerald-400' : undefined}
    >
      {state}
    </Badge>
  )
}

function FleetDashboardPage() {
  const { user } = useCurrentUser()
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const documents = visibleCompanyRecords(useEntityList('vehicleDocuments'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const today = localDateString()
  const activeVehicles = vehicles.filter((vehicle) => vehicle.isActive)
  const activeDocuments = documents.filter((document) => document.isActive)
  const expiredDocuments = activeDocuments.filter((document) => expiryState(document.expiryDate, today) === 'Expired')
  const dueSoonDocuments = activeDocuments.filter((document) => expiryState(document.expiryDate, today) === 'Due soon')
  const activeTripCount = bookings.filter(
    (booking) =>
      (booking.status === 'scheduled' || booking.status === 'in-transit') &&
      Boolean(booking.vehicleRegistration),
  ).length
  const availableCount = activeVehicles.filter(
    (vehicle) => availabilityFor(vehicle, bookings, today) === 'Available',
  ).length
  const expiryRows = [...expiredDocuments, ...dueSoonDocuments]
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
    .slice(0, 5)
  const thirtyDaysAgo = addDays(today, -29)
  const daysInWindow = 30
  const usedDays = activeVehicles.reduce(
    (sum, vehicle) =>
      sum + bookedDaysForRange(bookingsForVehicle(bookings, vehicle.registrationNumber), thirtyDaysAgo, today),
    0,
  )
  const utilization = activeVehicles.length
    ? Math.round((usedDays / (activeVehicles.length * daysInWindow)) * 100)
    : 0

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <FleetHeader
        pageKey="fleet-dashboard"
        description="Monitor registered vehicles, current assignments, utilization and document expiry."
        actions={<Button nativeButton={false} render={<Link href="/fleet/vehicle-register" />}><PlusIcon data-icon="inline-start" />Register vehicle</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Active vehicles" value={activeVehicles.length} note="Vehicles in the active register" icon={<TruckIcon className="size-4" />} />
        <MetricCard label="Available today" value={availableCount} note="Not assigned, maintained or out of service" icon={<CheckCircle2Icon className="size-4" />} />
        <MetricCard label="Active trips" value={activeTripCount} note="Scheduled or in-transit vehicle assignments" icon={<ClipboardCheckIcon className="size-4" />} />
        <MetricCard label="Utilization (30 days)" value={`${utilization}%`} note="Unique assigned vehicle-days in the last 30 days" icon={<GaugeIcon className="size-4" />} />
        <MetricCard label="Documents needing attention" value={expiredDocuments.length + dueSoonDocuments.length} note={`${expiredDocuments.length} expired · ${dueSoonDocuments.length} due within 30 days`} icon={<AlertTriangleIcon className="size-4" />} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Fleet workspace</CardTitle>
            <CardDescription>Open a Fleet register or operational view.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {pageLinks.map((item) => (
              <Link
                key={item.key}
                href={`/fleet/${item.key}`}
                className="group rounded-lg border p-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex items-center justify-between gap-3 font-medium">
                  {pageTitles[item.key]}
                  <ArrowUpRightIcon className="size-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </span>
                <span className="mt-1 block text-sm text-muted-foreground">{item.description}</span>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Upcoming document deadlines</CardTitle>
            <CardDescription>Expired documents and those expiring within 30 days.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {expiryRows.length ? expiryRows.map((document) => {
              const vehicle = vehicles.find((item) => item.id === document.vehicleId)
              const state = expiryState(document.expiryDate, today)
              return (
                <div key={document.id} className="flex items-start justify-between gap-3 rounded-lg border p-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{document.documentType} · {vehicle?.registrationNumber ?? 'Unknown vehicle'}</p>
                    <p className="text-sm text-muted-foreground">{formatDate(document.expiryDate)} · {expiryDaysLabel(document.expiryDate, today)}</p>
                  </div>
                  <StateBadge state={state} />
                </div>
              )
            }) : (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                No fleet documents need attention in the next 30 days.
              </p>
            )}
            <Button variant="outline" nativeButton={false} render={<Link href="/fleet/document-expiry" />}>
              View expiry alerts
              <ArrowUpRightIcon data-icon="inline-end" />
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function VehicleRegisterPage() {
  const { user, companies, branches } = useFleetReferenceData()
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const masterData: MasterDataRecord[] = visibleCompanyRecords(useEntityList('masterData'), user?.companyIds)
  const vehicleTypes = masterData
    .filter((record) => record.kind === 'vehicle-types' && record.isActive)
    .map((record) => record.name)
  const initialCompanyId =
    companies.find((company) => company.id === user?.defaultCompanyId)?.id ?? companies[0]?.id ?? ''
  const initialBranchId =
    branches.find((branch) => branch.id === user?.defaultBranchId && branch.companyId === initialCompanyId)?.id ??
    branches.find((branch) => branch.companyId === initialCompanyId)?.id ??
    ''
  const [draft, setDraft] = useState<VehicleDraft>(() => emptyVehicleDraft(initialCompanyId, initialBranchId))
  const [editingId, setEditingId] = useState<string | null>(null)
  const activeBranches = branches.filter((branch) => branch.companyId === draft.companyId)
  const isEditing = editingId !== null

  const saveVehicle = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const registrationNumber = draft.registrationNumber.trim().toUpperCase()
    const duplicate = vehicles.some(
      (vehicle) =>
        vehicle.id !== editingId &&
        vehicle.registrationNumber.trim().toLowerCase() === registrationNumber.toLowerCase(),
    )
    if (duplicate) {
      toast.error('A vehicle with this registration number already exists.')
      return
    }
    const capacityKg = Number(draft.capacityKg)
    const currentOdometerKm = Number(draft.currentOdometerKm)
    const year = Number(draft.year)
    if (!Number.isFinite(capacityKg) || capacityKg <= 0) {
      toast.error('Enter a load capacity greater than zero.')
      return
    }
    if (!Number.isFinite(currentOdometerKm) || currentOdometerKm < 0) {
      toast.error('Enter a valid non-negative odometer reading.')
      return
    }
    if (!Number.isInteger(year) || year < 1886 || year > new Date().getFullYear() + 1) {
      toast.error('Enter a valid model year.')
      return
    }
    const payload = {
      companyId: draft.companyId,
      branchId: draft.branchId,
      registrationNumber,
      vehicleType: draft.vehicleType.trim(),
      make: draft.make.trim(),
      model: draft.model.trim(),
      year,
      capacityKg,
      capacityVolume: draft.capacityVolume.trim(),
      ownershipType: draft.ownershipType,
      fuelType: draft.fuelType.trim(),
      currentOdometerKm,
      operationalStatus: draft.operationalStatus,
      notes: draft.notes.trim(),
    }
    const saved = editingId
      ? repositories.vehicles.update(editingId, payload)
      : repositories.vehicles.create(payload)
    if (!saved) {
      toast.error('The vehicle could not be saved.')
      return
    }
    toast.success(isEditing ? 'Vehicle updated.' : 'Vehicle registered.')
    setEditingId(null)
    const nextBranchId = activeBranches.some((branch) => branch.id === draft.branchId)
      ? draft.branchId
      : activeBranches[0]?.id ?? ''
    setDraft(emptyVehicleDraft(draft.companyId, nextBranchId))
  }

  const beginEdit = (vehicle: Vehicle) => {
    setDraft({
      companyId: vehicle.companyId,
      branchId: vehicle.branchId,
      registrationNumber: vehicle.registrationNumber,
      vehicleType: vehicle.vehicleType,
      make: vehicle.make,
      model: vehicle.model,
      year: String(vehicle.year),
      capacityKg: String(vehicle.capacityKg),
      capacityVolume: vehicle.capacityVolume,
      ownershipType: vehicle.ownershipType,
      fuelType: vehicle.fuelType,
      currentOdometerKm: String(vehicle.currentOdometerKm),
      operationalStatus: vehicle.operationalStatus,
      notes: vehicle.notes,
    })
    setEditingId(vehicle.id)
  }

  const cancelEdit = () => {
    const companyId =
      companies.find((company) => company.id === user?.defaultCompanyId)?.id ?? companies[0]?.id ?? ''
    const branchId =
      branches.find((branch) => branch.id === user?.defaultBranchId && branch.companyId === companyId)?.id ??
      branches.find((branch) => branch.companyId === companyId)?.id ??
      ''
    setDraft(emptyVehicleDraft(companyId, branchId))
    setEditingId(null)
  }

  const changeCompany = (companyId: string) => {
    setDraft((current) => ({
      ...current,
      companyId,
      branchId: branches.find((branch) => branch.companyId === companyId)?.id ?? '',
    }))
  }

  const toggleActive = (vehicle: Vehicle) => {
    if (vehicle.isActive) {
      const hasAssignedTrips = bookings.some(
        (booking) =>
          booking.vehicleRegistration?.trim().toLowerCase() === vehicle.registrationNumber.trim().toLowerCase() &&
          (booking.status === 'scheduled' || booking.status === 'in-transit'),
      )
      if (hasAssignedTrips) {
        toast.error('This vehicle has a scheduled or in-transit booking and cannot be archived yet.')
        return
      }
      repositories.vehicles.deactivate(vehicle.id)
      toast.success('Vehicle archived.')
    } else {
      repositories.vehicles.activate(vehicle.id)
      toast.success('Vehicle restored to the active register.')
    }
  }

  const columns: Column<Vehicle>[] = [
    { key: 'code', header: 'Vehicle ID', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-medium">{row.code}</span> },
    { key: 'registration', header: 'Registration', value: (row) => row.registrationNumber, sortable: true, cell: (row) => <div className="font-medium">{row.registrationNumber}<p className="text-xs font-normal text-muted-foreground">{row.make} {row.model} · {row.year}</p></div> },
    { key: 'type', header: 'Vehicle type', value: (row) => row.vehicleType, sortable: true, cell: (row) => row.vehicleType },
    { key: 'capacity', header: 'Capacity', value: (row) => row.capacityKg, sortable: true, align: 'right', cell: (row) => `${row.capacityKg.toLocaleString()} kg` },
    { key: 'branch', header: 'Branch', value: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '', cell: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? 'Unknown branch' },
    { key: 'condition', header: 'Operating status', value: (row) => operatingStateFor(row), cell: (row) => <StateBadge state={operatingStateFor(row)} /> },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => beginEdit(row)}><EditIcon data-icon="inline-start" />Edit</Button>
          <Button size="sm" variant="outline" onClick={() => toggleActive(row)}>{row.isActive ? 'Archive' : 'Restore'}</Button>
        </div>
      ),
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <FleetHeader
        pageKey="vehicle-register"
        description="Maintain vehicle identity, branch, capacity, ownership and current operating condition."
      />
      <Card>
        <CardHeader>
          <CardTitle>{isEditing ? 'Update vehicle' : 'Register a vehicle'}</CardTitle>
          <CardDescription>Registration numbers are unique across the visible fleet.</CardDescription>
        </CardHeader>
        <CardContent>
          {!companies.length ? (
            <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">Add an active company in Organization before registering fleet assets.</p>
          ) : !activeBranches.length ? (
            <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">Add an active branch for the selected company before registering a vehicle.</p>
          ) : (
            <form onSubmit={saveVehicle} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SelectField id="fleet-company" label="Company" value={draft.companyId} required onChange={changeCompany} options={companies.map((company: Company) => ({ value: company.id, label: company.name }))} />
              <SelectField id="fleet-branch" label="Branch" value={draft.branchId} required onChange={(branchId) => setDraft((current) => ({ ...current, branchId }))} options={activeBranches.map((branch: Branch) => ({ value: branch.id, label: branch.name }))} />
              <TextField id="fleet-registration" label="Registration number" value={draft.registrationNumber} required onChange={(registrationNumber) => setDraft((current) => ({ ...current, registrationNumber }))} placeholder="e.g. DHAKA-METRO-TA-11-1234" />
              <div className="space-y-2">
                <Label htmlFor="fleet-vehicle-type">Vehicle type *</Label>
                <Input
                  id="fleet-vehicle-type"
                  list="fleet-vehicle-types"
                  value={draft.vehicleType}
                  required
                  onChange={(event) => setDraft((current) => ({ ...current, vehicleType: event.target.value }))}
                  placeholder="e.g. 10-Wheeler Truck"
                />
                <datalist id="fleet-vehicle-types">
                  {vehicleTypes.map((vehicleType) => <option key={vehicleType} value={vehicleType} />)}
                </datalist>
              </div>
              <TextField id="fleet-make" label="Make" value={draft.make} required onChange={(make) => setDraft((current) => ({ ...current, make }))} />
              <TextField id="fleet-model" label="Model" value={draft.model} required onChange={(model) => setDraft((current) => ({ ...current, model }))} />
              <TextField id="fleet-year" label="Model year" type="number" min="1886" max={String(new Date().getFullYear() + 1)} step="1" value={draft.year} required onChange={(year) => setDraft((current) => ({ ...current, year }))} />
              <TextField id="fleet-capacity" label="Load capacity (kg)" type="number" min="0.01" step="0.01" value={draft.capacityKg} required onChange={(capacityKg) => setDraft((current) => ({ ...current, capacityKg }))} />
              <TextField id="fleet-volume" label="Cargo volume" value={draft.capacityVolume} onChange={(capacityVolume) => setDraft((current) => ({ ...current, capacityVolume }))} placeholder="e.g. 32 m³" />
              <SelectField id="fleet-ownership" label="Ownership" value={draft.ownershipType} required onChange={(ownershipType) => setDraft((current) => ({ ...current, ownershipType: ownershipType as VehicleOwnershipType }))} options={ownershipTypes.map((ownershipType) => ({ value: ownershipType, label: ownershipType }))} />
              <TextField id="fleet-fuel" label="Fuel type" value={draft.fuelType} onChange={(fuelType) => setDraft((current) => ({ ...current, fuelType }))} placeholder="e.g. Diesel" />
              <TextField id="fleet-odometer" label="Current odometer (km)" type="number" min="0" step="1" value={draft.currentOdometerKm} required onChange={(currentOdometerKm) => setDraft((current) => ({ ...current, currentOdometerKm }))} />
              <SelectField id="fleet-condition" label="Operating status" value={draft.operationalStatus} required onChange={(operationalStatus) => setDraft((current) => ({ ...current, operationalStatus: operationalStatus as VehicleOperationalStatus }))} options={operationalStatuses.map((status) => ({ value: status.value, label: status.label }))} />
              <TextareaField id="fleet-notes" label="Notes" value={draft.notes} onChange={(notes) => setDraft((current) => ({ ...current, notes }))} placeholder="Optional asset notes" />
              <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-4">
                <Button type="submit"><SaveIcon data-icon="inline-start" />{isEditing ? 'Save changes' : 'Register vehicle'}</Button>
                {isEditing && <Button type="button" variant="outline" onClick={cancelEdit}><XIcon data-icon="inline-start" />Cancel</Button>}
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Registered vehicles</CardTitle>
          <CardDescription>{vehicles.filter((vehicle) => vehicle.isActive).length} active · {vehicles.filter((vehicle) => !vehicle.isActive).length} archived</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={vehicles}
            columns={columns}
            searchPlaceholder="Search vehicle register…"
            exportName="vehicle-register"
            emptyTitle="No vehicles registered"
            emptyDescription="Add the first vehicle using the form above."
          />
        </CardContent>
      </Card>
    </div>
  )
}

function VehicleDocumentsPage() {
  const { user } = useCurrentUser()
  const allVehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const documents = visibleCompanyRecords(useEntityList('vehicleDocuments'), user?.companyIds)
  const activeVehicles = allVehicles.filter((vehicle) => vehicle.isActive)
  const firstVehicleId = activeVehicles[0]?.id ?? ''
  const [draft, setDraft] = useState<VehicleDocumentDraft>(() => emptyDocumentDraft(firstVehicleId))
  const [editingId, setEditingId] = useState<string | null>(null)
  const selectedVehicle = allVehicles.find((vehicle) => vehicle.id === draft.vehicleId)
  const isEditing = editingId !== null
  const today = localDateString()

  const saveDocument = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const vehicle = allVehicles.find((item) => item.id === draft.vehicleId)
    if (!vehicle || (!vehicle.isActive && !isEditing)) {
      toast.error('Select an active fleet vehicle.')
      return
    }
    if (draft.expiryDate < draft.issueDate) {
      toast.error('Expiry date must be on or after the issue date.')
      return
    }
    const duplicate = documents.some(
      (document) =>
        document.id !== editingId &&
        document.vehicleId === vehicle.id &&
        document.documentType === draft.documentType &&
        document.documentNumber.trim().toLowerCase() === draft.documentNumber.trim().toLowerCase() &&
        document.isActive,
    )
    if (duplicate) {
      toast.error('An active document with this type and number already exists for the vehicle.')
      return
    }
    const payload = {
      companyId: vehicle.companyId,
      branchId: vehicle.branchId,
      vehicleId: vehicle.id,
      documentType: draft.documentType,
      documentNumber: draft.documentNumber.trim(),
      issueDate: draft.issueDate,
      expiryDate: draft.expiryDate,
      notes: draft.notes.trim(),
    }
    const saved = editingId
      ? repositories.vehicleDocuments.update(editingId, payload)
      : repositories.vehicleDocuments.create(payload)
    if (!saved) {
      toast.error('The vehicle document could not be saved.')
      return
    }
    toast.success(isEditing ? 'Vehicle document updated.' : 'Vehicle document recorded.')
    setEditingId(null)
    setDraft(emptyDocumentDraft(firstVehicleId))
  }

  const editDocument = (document: VehicleDocument) => {
    setDraft({
      vehicleId: document.vehicleId,
      documentType: document.documentType,
      documentNumber: document.documentNumber,
      issueDate: document.issueDate,
      expiryDate: document.expiryDate,
      notes: document.notes,
    })
    setEditingId(document.id)
  }

  const cancelEdit = () => {
    setDraft(emptyDocumentDraft(firstVehicleId))
    setEditingId(null)
  }

  const toggleActive = (document: VehicleDocument) => {
    if (document.isActive) {
      repositories.vehicleDocuments.deactivate(document.id)
      toast.success('Document archived.')
    } else {
      repositories.vehicleDocuments.activate(document.id)
      toast.success('Document restored.')
    }
  }

  const columns: Column<VehicleDocument>[] = [
    { key: 'vehicle', header: 'Vehicle', value: (row) => allVehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? '', sortable: true, cell: (row) => <span className="font-medium">{allVehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? 'Unknown vehicle'}</span> },
    { key: 'type', header: 'Document', value: (row) => row.documentType, sortable: true, cell: (row) => <div>{row.documentType}<p className="text-xs text-muted-foreground">{row.documentNumber}</p></div> },
    { key: 'issued', header: 'Issue date', value: (row) => row.issueDate, sortable: true, cell: (row) => formatDate(row.issueDate) },
    { key: 'expiry', header: 'Expiry date', value: (row) => row.expiryDate, sortable: true, cell: (row) => <div>{formatDate(row.expiryDate)}<p className="text-xs text-muted-foreground">{expiryDaysLabel(row.expiryDate, today)}</p></div> },
    { key: 'state', header: 'Expiry status', value: (row) => expiryState(row.expiryDate, today), cell: (row) => <StateBadge state={expiryState(row.expiryDate, today)} /> },
    { key: 'record', header: 'Record status', value: (row) => row.isActive ? 'Active' : 'Archived', cell: (row) => row.isActive ? 'Active' : 'Archived' },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => editDocument(row)}><EditIcon data-icon="inline-start" />Edit</Button>
          <Button size="sm" variant="outline" onClick={() => toggleActive(row)}>{row.isActive ? 'Archive' : 'Restore'}</Button>
        </div>
      ),
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <FleetHeader
        pageKey="vehicle-documents"
        description="Record expiry dates for fleet registration, fitness, insurance and other vehicle documents."
        actions={<Button variant="outline" nativeButton={false} render={<Link href="/fleet/document-expiry-alerts" />}><CalendarDaysIcon data-icon="inline-start" />Expiry alerts</Button>}
      />
      <Card>
        <CardHeader>
          <CardTitle>{isEditing ? 'Update vehicle document' : 'Record a vehicle document'}</CardTitle>
          <CardDescription>Expiry status is calculated automatically from the recorded expiry date.</CardDescription>
        </CardHeader>
        <CardContent>
          {!activeVehicles.length && !isEditing ? (
            <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
              Register an active vehicle before adding its documents.
              {' '}<Link href="/fleet/vehicle-register" className="font-medium text-primary underline-offset-4 hover:underline">Open Vehicle Register</Link>
            </p>
          ) : (
            <form onSubmit={saveDocument} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SelectField
                id="fleet-document-vehicle"
                label="Vehicle"
                value={draft.vehicleId}
                required
                onChange={(vehicleId) => setDraft((current) => ({ ...current, vehicleId }))}
                options={allVehicles.map((vehicle) => ({
                  value: vehicle.id,
                  label: `${vehicle.registrationNumber}${vehicle.isActive ? '' : ' (Inactive)'}`,
                  disabled: !vehicle.isActive && vehicle.id !== draft.vehicleId,
                }))}
                placeholder="Select a vehicle"
              />
              <SelectField
                id="fleet-document-type"
                label="Document type"
                value={draft.documentType}
                required
                onChange={(documentType) => setDraft((current) => ({ ...current, documentType: documentType as VehicleDocumentType }))}
                options={documentTypes.map((documentType) => ({ value: documentType, label: documentType }))}
              />
              <TextField id="fleet-document-number" label="Document number" value={draft.documentNumber} required onChange={(documentNumber) => setDraft((current) => ({ ...current, documentNumber }))} />
              <TextField id="fleet-document-issue-date" label="Issue date" type="date" value={draft.issueDate} required onChange={(issueDate) => setDraft((current) => ({ ...current, issueDate }))} />
              <TextField id="fleet-document-expiry-date" label="Expiry date" type="date" min={draft.issueDate} value={draft.expiryDate} required onChange={(expiryDate) => setDraft((current) => ({ ...current, expiryDate }))} />
              <div className="flex items-end rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
                {selectedVehicle ? `${selectedVehicle.registrationNumber} · ${selectedVehicle.make} ${selectedVehicle.model}` : 'Choose a vehicle to link this document.'}
              </div>
              <TextareaField id="fleet-document-notes" label="Notes" value={draft.notes} onChange={(notes) => setDraft((current) => ({ ...current, notes }))} placeholder="Optional reference details" />
              <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-4">
                <Button type="submit"><SaveIcon data-icon="inline-start" />{isEditing ? 'Save changes' : 'Record document'}</Button>
                {isEditing && <Button type="button" variant="outline" onClick={cancelEdit}><XIcon data-icon="inline-start" />Cancel</Button>}
              </div>
            </form>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Vehicle document register</CardTitle>
          <CardDescription>{documents.filter((document) => document.isActive).length} active documents</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={documents}
            columns={columns}
            searchPlaceholder="Search vehicle documents…"
            exportName="vehicle-documents"
            emptyTitle="No vehicle documents recorded"
            emptyDescription="Add a vehicle document using the form above."
          />
        </CardContent>
      </Card>
    </div>
  )
}

function VehicleAvailabilityPage() {
  const { user, branches } = useFleetReferenceData()
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const [selectedDate, setSelectedDate] = useState(localDateString())
  const availableCount = vehicles.filter((vehicle) => availabilityFor(vehicle, bookings, selectedDate) === 'Available').length
  const tripCount = vehicles.filter((vehicle) => availabilityFor(vehicle, bookings, selectedDate) === 'On trip').length
  const maintenanceCount = vehicles.filter((vehicle) => availabilityFor(vehicle, bookings, selectedDate) === 'In maintenance').length
  const unavailableCount = vehicles.filter((vehicle) => availabilityFor(vehicle, bookings, selectedDate) === 'Out of service').length

  const updateStatus = (vehicle: Vehicle, status: VehicleOperationalStatus) => {
    if (isAssignedOnDate(bookings, vehicle.registrationNumber, selectedDate)) {
      toast.error('The vehicle has an assigned trip on this date; its status cannot be changed.')
      return
    }
    const saved = repositories.vehicles.update(vehicle.id, { operationalStatus: status })
    if (!saved) {
      toast.error('Vehicle status could not be updated.')
      return
    }
    toast.success('Vehicle operating status updated.')
  }

  const columns: Column<Vehicle>[] = [
    { key: 'registration', header: 'Vehicle', value: (row) => row.registrationNumber, sortable: true, cell: (row) => <div className="font-medium">{row.registrationNumber}<p className="text-xs font-normal text-muted-foreground">{row.vehicleType} · {row.make} {row.model}</p></div> },
    { key: 'branch', header: 'Branch', value: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '', cell: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? 'Unknown branch' },
    { key: 'capacity', header: 'Capacity', value: (row) => row.capacityKg, align: 'right', cell: (row) => `${row.capacityKg.toLocaleString()} kg` },
    { key: 'trip', header: 'Assigned booking', value: (row) => bookings.find((booking) => isAssignedOnDate([booking], row.registrationNumber, selectedDate))?.code ?? '', cell: (row) => bookings.find((booking) => isAssignedOnDate([booking], row.registrationNumber, selectedDate))?.code ?? '—' },
    { key: 'availability', header: 'Availability', value: (row) => availabilityFor(row, bookings, selectedDate), cell: (row) => <StateBadge state={availabilityFor(row, bookings, selectedDate)} /> },
    {
      key: 'operating-status',
      header: 'Set operating status',
      cell: (row) => (
        <select
          aria-label={`Set operating status for ${row.registrationNumber}`}
          value={row.operationalStatus}
          disabled={!row.isActive || isAssignedOnDate(bookings, row.registrationNumber, selectedDate)}
          onChange={(event) => updateStatus(row, event.target.value as VehicleOperationalStatus)}
          className={`${selectClassName} min-w-40`}
        >
          {operationalStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
        </select>
      ),
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <FleetHeader
        pageKey="vehicle-availability"
        description="Availability is derived from vehicle condition and scheduled or in-transit bookings for the selected date."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Available" value={availableCount} note={`Ready for work on ${formatDate(selectedDate)}`} icon={<CheckCircle2Icon className="size-4" />} />
        <MetricCard label="On trip" value={tripCount} note="Assigned during the selected date" icon={<TruckIcon className="size-4" />} />
        <MetricCard label="In maintenance" value={maintenanceCount} note="Not available for dispatch" icon={<WrenchIcon className="size-4" />} />
        <MetricCard label="Out of service" value={unavailableCount} note="Requires repair or inspection" icon={<AlertTriangleIcon className="size-4" />} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Fleet availability</CardTitle>
          <CardDescription>Vehicles assigned to an active trip cannot have their operating status changed for that date.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={vehicles}
            columns={columns}
            searchPlaceholder="Search availability…"
            exportName="vehicle-availability"
            toolbar={
              <div className="flex items-center gap-2 text-sm">
                <Label htmlFor="fleet-availability-date" className="whitespace-nowrap">Date</Label>
                <Input id="fleet-availability-date" type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} className="w-auto" />
              </div>
            }
            emptyTitle="No vehicles in the register"
            emptyDescription="Register vehicles to see their availability."
          />
        </CardContent>
      </Card>
    </div>
  )
}

type UtilizationRow = {
  id: string
  registrationNumber: string
  vehicleType: string
  make: string
  model: string
  tripCount: number
  bookedDays: number
  utilization: number
}

function VehicleUtilizationPage() {
  const { user } = useCurrentUser()
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds).filter((vehicle) => vehicle.isActive)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const today = localDateString()
  const [startDate, setStartDate] = useState(() => addDays(today, -29))
  const [endDate, setEndDate] = useState(today)
  const isRangeValid = Boolean(startDate && endDate && startDate <= endDate)
  const periodDays = isRangeValid ? dateDifferenceInDays(endDate, addDays(startDate, -1)) : 0

  const rows: UtilizationRow[] = vehicles.map((vehicle) => {
    const assignedBookings = bookingsForVehicle(bookings, vehicle.registrationNumber).filter(
      (booking) => booking.pickupDate <= endDate && booking.deliveryDate >= startDate,
    )
    const bookedDays = isRangeValid
      ? bookedDaysForRange(assignedBookings, startDate, endDate)
      : 0
    return {
      id: vehicle.id,
      registrationNumber: vehicle.registrationNumber,
      vehicleType: vehicle.vehicleType,
      make: vehicle.make,
      model: vehicle.model,
      tripCount: assignedBookings.length,
      bookedDays,
      utilization: periodDays > 0 ? Math.round((bookedDays / periodDays) * 100) : 0,
    }
  })
  const totalFleetDays = vehicles.length * Math.max(periodDays, 0)
  const totalBookedDays = rows.reduce((sum, row) => sum + row.bookedDays, 0)
  const overallUtilization = totalFleetDays ? Math.round((totalBookedDays / totalFleetDays) * 100) : 0
  const totalTrips = rows.reduce((sum, row) => sum + row.tripCount, 0)

  const columns: Column<UtilizationRow>[] = [
    { key: 'vehicle', header: 'Vehicle', value: (row) => row.registrationNumber, sortable: true, cell: (row) => <div className="font-medium">{row.registrationNumber}<p className="text-xs font-normal text-muted-foreground">{row.vehicleType} · {row.make} {row.model}</p></div> },
    { key: 'trips', header: 'Assigned trips', value: (row) => row.tripCount, sortable: true, align: 'right', cell: (row) => row.tripCount },
    { key: 'days', header: 'Booked days', value: (row) => row.bookedDays, sortable: true, align: 'right', cell: (row) => `${row.bookedDays} / ${Math.max(periodDays, 0)}` },
    {
      key: 'utilization',
      header: 'Utilization',
      value: (row) => row.utilization,
      sortable: true,
      align: 'right',
      cell: (row) => (
        <div className="flex min-w-28 items-center justify-end gap-2">
          <div className="h-2 w-16 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(row.utilization, 100)}%` }} />
          </div>
          <span className="w-10 text-right">{row.utilization}%</span>
        </div>
      ),
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <FleetHeader
        pageKey="vehicle-utilization"
        description="Utilization counts the unique calendar days a vehicle is assigned, so overlapping bookings are not double-counted."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Active vehicles" value={vehicles.length} note="Vehicles included in the utilization period" icon={<TruckIcon className="size-4" />} />
        <MetricCard label="Assigned trips" value={totalTrips} note="Non-cancelled vehicle assignments in the period" icon={<ClipboardCheckIcon className="size-4" />} />
        <MetricCard label="Vehicle-days used" value={`${totalBookedDays} / ${totalFleetDays}`} note="Unique assigned days / available fleet days" icon={<CalendarDaysIcon className="size-4" />} />
        <MetricCard label="Fleet utilization" value={`${overallUtilization}%`} note="Booked vehicle-days divided by fleet-days" icon={<GaugeIcon className="size-4" />} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Vehicle utilization</CardTitle>
          <CardDescription>Trip assignments come from the vehicle registration stored on each booking.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <TextField id="fleet-utilization-from" label="From" type="date" value={startDate} onChange={setStartDate} required />
            <TextField id="fleet-utilization-to" label="To" type="date" value={endDate} onChange={setEndDate} required />
            {!isRangeValid && <p className="pb-2 text-sm text-destructive">The end date must be on or after the start date.</p>}
          </div>
          <DataTable
            rows={rows}
            columns={columns}
            searchPlaceholder="Search utilization…"
            exportName="vehicle-utilization"
            emptyTitle="No active vehicles"
            emptyDescription="Register active vehicles to review fleet utilization."
          />
        </CardContent>
      </Card>
    </div>
  )
}

type ExpiryRow = VehicleDocument & {
  vehicleRegistration: string
  expiryState: ExpiryState
  remainingDays: number
}

function DocumentExpiryAlertsPage() {
  const { user, branches } = useFleetReferenceData()
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const documents = visibleCompanyRecords(useEntityList('vehicleDocuments'), user?.companyIds)
  const today = localDateString()
  const rows: ExpiryRow[] = documents
    .filter((document) => document.isActive && expiryState(document.expiryDate, today) !== 'Valid')
    .map((document) => ({
      ...document,
      vehicleRegistration: vehicles.find((vehicle) => vehicle.id === document.vehicleId)?.registrationNumber ?? 'Unknown vehicle',
      expiryState: expiryState(document.expiryDate, today),
      remainingDays: dateDifferenceInDays(document.expiryDate, today),
    }))
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
  const expiredCount = rows.filter((row) => row.expiryState === 'Expired').length
  const dueSoonCount = rows.filter((row) => row.expiryState === 'Due soon').length

  const columns: Column<ExpiryRow>[] = [
    { key: 'vehicle', header: 'Vehicle', value: (row) => row.vehicleRegistration, sortable: true, cell: (row) => <span className="font-medium">{row.vehicleRegistration}</span> },
    { key: 'document', header: 'Document', value: (row) => row.documentType, sortable: true, cell: (row) => <div>{row.documentType}<p className="text-xs text-muted-foreground">{row.documentNumber}</p></div> },
    { key: 'expiry', header: 'Expiry date', value: (row) => row.expiryDate, sortable: true, cell: (row) => <div>{formatDate(row.expiryDate)}<p className="text-xs text-muted-foreground">{expiryDaysLabel(row.expiryDate, today)}</p></div> },
    { key: 'state', header: 'Alert', value: (row) => row.expiryState, cell: (row) => <StateBadge state={row.expiryState} /> },
    { key: 'branch', header: 'Branch', value: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '', cell: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? 'Unknown branch' },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <FleetHeader
        pageKey="document-expiry"
        description="Active vehicle documents that have expired or are due within the next 30 days."
        actions={<Button variant="outline" nativeButton={false} render={<Link href="/fleet/vehicle-documents" />}><ClipboardCheckIcon data-icon="inline-start" />Manage documents</Button>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Expired documents" value={expiredCount} note="Require renewal immediately" icon={<AlertTriangleIcon className="size-4" />} />
        <MetricCard label="Due within 30 days" value={dueSoonCount} note="Plan renewals before expiry" icon={<CalendarDaysIcon className="size-4" />} />
        <MetricCard label="Total active alerts" value={rows.length} note="Expired plus upcoming deadlines" icon={<ClipboardCheckIcon className="size-4" />} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Expiry alert register</CardTitle>
          <CardDescription>Renew a document in Vehicle Documents to keep the fleet compliance record current.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={rows}
            columns={columns}
            searchPlaceholder="Search expiry alerts…"
            exportName="fleet-document-expiry-alerts"
            emptyTitle="No upcoming expiries"
            emptyDescription="No active vehicle documents are expired or due within 30 days."
          />
        </CardContent>
      </Card>
    </div>
  )
}

export function FleetPages({ pageKey }: { pageKey: string }) {
  if (!Object.prototype.hasOwnProperty.call(pageTitles, pageKey)) {
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <PageHeader
          title="Fleet page not found"
          description="Choose a Fleet section from the Fleet Dashboard."
          breadcrumbs={[{ label: 'Fleet' }]}
        />
        <Button nativeButton={false} render={<Link href="/fleet/fleet-dashboard" />}>
          Open Fleet Dashboard
        </Button>
      </div>
    )
  }

  switch (pageKey as FleetPageKey) {
    case 'fleet-dashboard':
      return <FleetDashboardPage />
    case 'vehicle-register':
      return <VehicleRegisterPage />
    case 'vehicle-documents':
      return <VehicleDocumentsPage />
    case 'vehicle-availability':
      return <VehicleAvailabilityPage />
    case 'vehicle-utilization':
      return <VehicleUtilizationPage />
    case 'document-expiry':
      return <DocumentExpiryAlertsPage />
  }
}

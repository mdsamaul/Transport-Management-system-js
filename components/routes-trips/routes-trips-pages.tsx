'use client'

import Link from 'next/link'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowUpRightIcon,
  CalendarDaysIcon,
  CheckCircle2Icon,
  ClipboardListIcon,
  Clock3Icon,
  EditIcon,
  PackageCheckIcon,
  PlusIcon,
  RouteIcon,
  SaveIcon,
  TruckIcon,
  WalletIcon,
  XIcon,
} from 'lucide-react'
import Decimal from 'decimal.js'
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
  BookingCostBreakdown,
  CrewMember,
  Driver,
  MasterDataRecord,
  TransportTrip,
  TripWorkflowStatus,
  Vehicle,
} from '@/lib/data/types'

type RouteTripPageKey =
  | 'route-register'
  | 'trip-dashboard'
  | 'trip-register'
  | 'trip-board'
  | 'trip-schedule'
  | 'trip-costing'

type RouteDraft = {
  companyId: string
  name: string
  originLocationId: string
  destinationLocationId: string
  distanceKm: string
  estimatedHours: string
  tollCost: string
  description: string
}

type TripDraft = {
  companyId: string
  branchId: string
  routeId: string
  plannedDate: string
  departureTime: string
  estimatedArrivalTime: string
  bookingIds: string[]
  vehicleId: string
  driverId: string
  crewMemberIds: string[]
  notes: string
}

const pageTitles: Record<RouteTripPageKey, string> = {
  'route-register': 'Route Register',
  'trip-dashboard': 'Trip Dashboard',
  'trip-register': 'Trip Register',
  'trip-board': 'Trip Board',
  'trip-schedule': 'Trip Schedule',
  'trip-costing': 'Trip Costing',
}

const pageLinks: Array<{ key: RouteTripPageKey; description: string }> = [
  { key: 'route-register', description: 'Maintain operational lanes, distance, duration and standard tolls.' },
  { key: 'trip-register', description: 'Review trip plans, resource assignments and shipment links.' },
  { key: 'trip-board', description: 'Dispatch planned trips and monitor delivery progress.' },
  { key: 'trip-schedule', description: 'Group confirmed bookings into an assigned vehicle trip.' },
  { key: 'trip-costing', description: 'Compare estimated and actual trip costs against freight revenue.' },
]

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50'

const costKeys: Array<{ key: keyof BookingCostBreakdown; label: string }> = [
  { key: 'fuel', label: 'Fuel' },
  { key: 'roadFees', label: 'Tolls & road fees' },
  { key: 'vehicle', label: 'Vehicle' },
  { key: 'driver', label: 'Driver' },
  { key: 'loadingUnloading', label: 'Loading / unloading' },
  { key: 'handling', label: 'Handling' },
  { key: 'insurance', label: 'Insurance' },
  { key: 'other', label: 'Other' },
]

const emptyCosts = (): BookingCostBreakdown => ({
  fuel: '',
  roadFees: '',
  vehicle: '',
  driver: '',
  loadingUnloading: '',
  handling: '',
  insurance: '',
  other: '',
})

function localDateString(date = new Date()) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 10)
}

function formatMoney(value: Decimal | string | number) {
  const amount = value instanceof Decimal ? value.toNumber() : Number(value)
  return `৳${amount.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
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

function asAmount(value?: string) {
  if (!value) return new Decimal(0)
  if (!/^\d+(\.\d+)?$/.test(value)) return new Decimal(0)
  return new Decimal(value)
}

function totalCosts(costs: BookingCostBreakdown) {
  return costKeys.reduce((total, { key }) => total.plus(asAmount(costs[key])), new Decimal(0))
}

function addBookingCosts(bookings: Booking[]) {
  return costKeys.reduce((costs, { key }) => {
    costs[key] = bookings.reduce(
      (total, booking) => total.plus(asAmount(booking.costBreakdown?.[key])),
      new Decimal(0),
    ).toFixed(2)
    return costs
  }, emptyCosts())
}

function normalizePlace(value: string) {
  return value.trim().toLocaleLowerCase().replace(/[^a-z0-9]/g, '')
}

function visibleCompanyRecords<T extends { companyId?: string }>(records: T[], userCompanyIds?: string[]) {
  if (!userCompanyIds?.length) return records
  return records.filter((record) => !record.companyId || userCompanyIds.includes(record.companyId))
}

function workflowStatus(booking: Booking) {
  return ['confirmed', 'scheduled', 'in-transit', 'delivered', 'cancelled'].includes(booking.status)
    ? booking.status
    : 'confirmed'
}

function statusBadge(status: string) {
  const tone =
    status === 'completed' || status === 'delivered'
      ? 'border-success/30 bg-success/10 text-success'
      : status === 'cancelled'
        ? 'border-destructive/30 bg-destructive/10 text-destructive'
        : status === 'in-transit'
          ? 'border-primary/30 bg-primary/10 text-primary'
          : 'border-border bg-muted text-muted-foreground'
  return <Badge variant="outline" className={tone}>{status.replace(/[-_]/g, ' ')}</Badge>
}

function emptyRouteDraft(companyId: string): RouteDraft {
  return {
    companyId,
    name: '',
    originLocationId: '',
    destinationLocationId: '',
    distanceKm: '',
    estimatedHours: '',
    tollCost: '0',
    description: '',
  }
}

function emptyTripDraft(companyId: string, branchId: string): TripDraft {
  return {
    companyId,
    branchId,
    routeId: '',
    plannedDate: localDateString(),
    departureTime: '08:00',
    estimatedArrivalTime: '',
    bookingIds: [],
    vehicleId: '',
    driverId: '',
    crewMemberIds: [],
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
  multiple,
}: {
  id: string
  label: string
  value: string | string[]
  onChange: (value: string | string[]) => void
  options: Array<{ value: string; label: string }>
  required?: boolean
  disabled?: boolean
  multiple?: boolean
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}{required ? ' *' : ''}</Label>
      <select
        id={id}
        value={value}
        required={required}
        disabled={disabled}
        multiple={multiple}
        onChange={(event) => onChange(
          multiple
            ? Array.from(event.currentTarget.selectedOptions, (option) => option.value)
            : event.target.value,
        )}
        className={`${selectClassName}${multiple ? ' min-h-28 py-2' : ''}`}
      >
        {!multiple ? <option value="">Select…</option> : null}
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
      {multiple ? <p className="text-xs text-muted-foreground">Use Ctrl or Cmd to select more than one booking or crew member.</p> : null}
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
  step,
  placeholder,
  readOnly,
}: {
  id: string
  label: string
  value: string
  onChange?: (value: string) => void
  type?: string
  required?: boolean
  min?: string
  step?: string
  placeholder?: string
  readOnly?: boolean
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
        step={step}
        placeholder={placeholder}
        readOnly={readOnly}
        onChange={(event) => onChange?.(event.target.value)}
      />
    </div>
  )
}

function RouteTripHeader({
  pageKey,
  description,
  actions,
}: {
  pageKey: RouteTripPageKey
  description: string
  actions?: ReactNode
}) {
  return (
    <PageHeader
      title={pageTitles[pageKey]}
      description={description}
      breadcrumbs={[{ label: 'Routes & Trips', href: '/routes-trips/trip-dashboard' }, { label: pageTitles[pageKey] }]}
      actions={actions}
    />
  )
}

function MetricCard({
  label,
  value,
  note,
  icon,
}: {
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

function useTripReferenceData() {
  const { user } = useCurrentUser()
  const companies = useEntityList('companies').filter(
    (company) => (!user?.companyIds.length || user.companyIds.includes(company.id)) && company.isActive,
  )
  const branches = visibleCompanyRecords(useEntityList('branches'), user?.companyIds)
    .filter((branch) => branch.isActive)
  const defaultCompanyId = user?.defaultCompanyId ?? companies[0]?.id ?? ''
  const defaultBranchId = user?.defaultBranchId !== 'all'
    ? user?.defaultBranchId ?? branches.find((branch) => branch.companyId === defaultCompanyId)?.id ?? ''
    : branches.find((branch) => branch.companyId === defaultCompanyId)?.id ?? ''
  return { user, companies, branches, defaultCompanyId, defaultBranchId }
}

function RouteRegisterPage() {
  const { user, companies, defaultCompanyId } = useTripReferenceData()
  const allRecords = useEntityList('masterData')
  const trips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds)
  const locations = visibleCompanyRecords(allRecords.filter((record) => record.kind === 'locations'), user?.companyIds)
  const allRoutes = visibleCompanyRecords(allRecords.filter((record) => record.kind === 'routes'), user?.companyIds)
  const [draft, setDraft] = useState<RouteDraft>(() => emptyRouteDraft(defaultCompanyId))
  const [editingId, setEditingId] = useState<string | null>(null)
  const activeLocations = locations.filter((location) =>
    location.isActive && (!location.companyId || location.companyId === draft.companyId),
  )
  const routeLocationOptions = locations.filter((location) =>
    (location.isActive && (!location.companyId || location.companyId === draft.companyId)) ||
    location.id === draft.originLocationId ||
    location.id === draft.destinationLocationId,
  )
  const routes = allRoutes
  const routeOrigin = (route: MasterDataRecord) =>
    locations.find((location) => location.id === route.originLocationId)?.name ?? 'Unknown origin'
  const routeDestination = (route: MasterDataRecord) =>
    locations.find((location) => location.id === route.destinationLocationId)?.name ?? 'Unknown destination'

  const resetForm = () => {
    setEditingId(null)
    setDraft(emptyRouteDraft(defaultCompanyId))
  }

  const saveRoute = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = draft.name.trim()
    if (!name || !draft.originLocationId || !draft.destinationLocationId) {
      toast.error('Enter a route name and choose both locations.')
      return
    }
    if (draft.originLocationId === draft.destinationLocationId) {
      toast.error('Choose different origin and destination locations.')
      return
    }
    const numericFields = [draft.distanceKm, draft.estimatedHours, draft.tollCost]
    if (numericFields.some((value) => value && (!Number.isFinite(Number(value)) || Number(value) < 0))) {
      toast.error('Distance, duration and toll must be non-negative numbers.')
      return
    }
    if ((draft.distanceKm && Number(draft.distanceKm) === 0) || (draft.estimatedHours && Number(draft.estimatedHours) === 0)) {
      toast.error('Distance and duration must be greater than zero when provided.')
      return
    }
    const duplicate = routes.some((route) =>
      route.id !== editingId &&
      route.isActive &&
      route.companyId === draft.companyId &&
      route.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase(),
    )
    if (duplicate) {
      toast.error('An active route with this name already exists for this company.')
      return
    }
    const payload = {
      kind: 'routes' as const,
      companyId: draft.companyId,
      name,
      originLocationId: draft.originLocationId,
      destinationLocationId: draft.destinationLocationId,
      distanceKm: draft.distanceKm.trim(),
      estimatedHours: draft.estimatedHours.trim(),
      tollCost: draft.tollCost.trim() || '0',
      description: draft.description.trim(),
    }
    const saved = editingId
      ? repositories.masterData.update(editingId, payload)
      : repositories.masterData.create(payload)
    if (!saved) {
      toast.error('The route could not be saved.')
      return
    }
    toast.success(`Route ${editingId ? 'updated' : 'created'}.`)
    resetForm()
  }

  const editRoute = (route: MasterDataRecord) => {
    setEditingId(route.id)
    setDraft({
      companyId: route.companyId ?? defaultCompanyId,
      name: route.name,
      originLocationId: route.originLocationId ?? '',
      destinationLocationId: route.destinationLocationId ?? '',
      distanceKm: route.distanceKm ?? '',
      estimatedHours: route.estimatedHours ?? '',
      tollCost: route.tollCost ?? '0',
      description: route.description ?? '',
    })
    document.getElementById('route-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const columns: Column<MasterDataRecord>[] = [
    { key: 'code', header: 'Route code', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    {
      key: 'route',
      header: 'Route',
      value: (row) => `${routeOrigin(row)} ${routeDestination(row)} ${row.name}`,
      sortable: true,
      cell: (row) => <div><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{routeOrigin(row)} → {routeDestination(row)}</p></div>,
    },
    { key: 'distance', header: 'Distance', value: (row) => Number(row.distanceKm ?? 0), sortable: true, cell: (row) => row.distanceKm ? `${row.distanceKm} km` : '—' },
    { key: 'duration', header: 'Est. duration', value: (row) => Number(row.estimatedHours ?? 0), sortable: true, cell: (row) => row.estimatedHours ? `${row.estimatedHours} h` : '—' },
    { key: 'toll', header: 'Standard toll', value: (row) => Number(row.tollCost ?? 0), sortable: true, cell: (row) => formatMoney(row.tollCost ?? '0') },
    { key: 'status', header: 'Status', value: (row) => row.isActive ? 'Active' : 'Inactive', cell: (row) => statusBadge(row.isActive ? 'active' : 'inactive') },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          <Button type="button" size="sm" variant="outline" onClick={() => editRoute(row)}><EditIcon data-icon="inline-start" />Edit</Button>
          {row.isActive ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                if (trips.some((trip) => trip.routeId === row.id && ['planned', 'in-transit'].includes(trip.tripStatus))) {
                  toast.error('This route is used by a planned or active trip and cannot be deactivated yet.')
                  return
                }
                repositories.masterData.deactivate(row.id)
                toast.success('Route deactivated.')
              }}
            >
              <XIcon data-icon="inline-start" />Deactivate
            </Button>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={() => {
              repositories.masterData.activate(row.id)
              toast.success('Route activated.')
            }}>
              <CheckCircle2Icon data-icon="inline-start" />Activate
            </Button>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <RouteTripHeader pageKey="route-register" description="Create reusable transport lanes and keep standard distance, time and road fees available to trip planning." />
      <Card id="route-form">
        <CardHeader>
          <CardTitle>{editingId ? 'Edit route' : 'Register a route'}</CardTitle>
          <CardDescription>Routes share the saved Locations from Master Data and appear in trip scheduling.</CardDescription>
        </CardHeader>
        <CardContent>
          {activeLocations.length < 2 ? (
            <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
              Add at least two active locations in <Link className="font-medium text-primary underline" href="/master-data/locations">Master Data → Locations</Link> before registering a route.
            </div>
          ) : null}
          <form onSubmit={saveRoute} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SelectField id="route-company" label="Company" value={draft.companyId} required onChange={(value) => setDraft((current) => ({ ...current, companyId: String(value) }))} options={companies.map((company) => ({ value: company.id, label: company.name }))} />
            <TextField id="route-name" label="Route name" value={draft.name} required onChange={(value) => setDraft((current) => ({ ...current, name: value }))} placeholder="Dhaka to Chattogram" />
            <SelectField id="route-origin" label="Origin" value={draft.originLocationId} required onChange={(value) => setDraft((current) => ({ ...current, originLocationId: String(value) }))} options={routeLocationOptions.map((location) => ({ value: location.id, label: `${location.name}${location.isActive ? '' : ' (Inactive)'} — ${location.city ?? ''}` }))} />
            <SelectField id="route-destination" label="Destination" value={draft.destinationLocationId} required onChange={(value) => setDraft((current) => ({ ...current, destinationLocationId: String(value) }))} options={routeLocationOptions.map((location) => ({ value: location.id, label: `${location.name}${location.isActive ? '' : ' (Inactive)'} — ${location.city ?? ''}` }))} />
            <TextField id="route-distance" label="Distance (km)" type="number" min="0.01" step="0.01" value={draft.distanceKm} onChange={(value) => setDraft((current) => ({ ...current, distanceKm: value }))} />
            <TextField id="route-hours" label="Estimated duration (hours)" type="number" min="0.01" step="0.01" value={draft.estimatedHours} onChange={(value) => setDraft((current) => ({ ...current, estimatedHours: value }))} />
            <TextField id="route-toll" label="Typical toll / road fees (৳)" type="number" min="0" step="0.01" value={draft.tollCost} onChange={(value) => setDraft((current) => ({ ...current, tollCost: value }))} />
            <div className="space-y-2 sm:col-span-2 xl:col-span-4">
              <Label htmlFor="route-notes">Notes</Label>
              <Textarea id="route-notes" value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} placeholder="Road restrictions, preferred checkpoints, or other planning notes" />
            </div>
            <div className="flex gap-2 sm:col-span-2 xl:col-span-4">
              <Button type="submit" disabled={companies.length === 0 || activeLocations.length < 2}>
                {editingId ? <SaveIcon data-icon="inline-start" /> : <PlusIcon data-icon="inline-start" />}
                {editingId ? 'Save route' : 'Register route'}
              </Button>
              {editingId ? <Button type="button" variant="outline" onClick={resetForm}>Cancel edit</Button> : null}
            </div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Route register</CardTitle><CardDescription>{routes.filter((route) => route.isActive).length} active · {routes.filter((route) => !route.isActive).length} inactive</CardDescription></CardHeader>
        <CardContent>
          <DataTable rows={routes} columns={columns} exportName="route-register" searchPlaceholder="Search routes…" emptyTitle="No routes registered" emptyDescription="Add a route using the form above, then schedule a trip." />
        </CardContent>
      </Card>
    </div>
  )
}

function TripDashboardPage() {
  const { user } = useTripReferenceData()
  const trips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds)
  const routes = visibleCompanyRecords(useEntityList('masterData').filter((record) => record.kind === 'routes'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const drivers = visibleCompanyRecords(useEntityList('drivers'), user?.companyIds)
  const today = localDateString()
  const planned = trips.filter((trip) => trip.tripStatus === 'planned')
  const inTransit = trips.filter((trip) => trip.tripStatus === 'in-transit')
  const completed = trips.filter((trip) => trip.tripStatus === 'completed')
  const upcoming = [...trips]
    .filter((trip) => trip.tripStatus === 'planned' || trip.tripStatus === 'in-transit')
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate))
    .slice(0, 8)
  const columns: Column<TransportTrip>[] = [
    { key: 'code', header: 'Trip no.', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'route', header: 'Route', value: (row) => routes.find((route) => route.id === row.routeId)?.name ?? '', cell: (row) => routes.find((route) => route.id === row.routeId)?.name ?? 'Route unavailable' },
    { key: 'date', header: 'Trip date', value: (row) => row.plannedDate, sortable: true, cell: (row) => formatDate(row.plannedDate) },
    { key: 'vehicle', header: 'Vehicle', value: (row) => vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? '', cell: (row) => vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? 'Unavailable' },
    { key: 'driver', header: 'Driver', value: (row) => drivers.find((driver) => driver.id === row.driverId)?.name ?? '', cell: (row) => drivers.find((driver) => driver.id === row.driverId)?.name ?? 'Unavailable' },
    { key: 'bookings', header: 'Bookings', value: (row) => String(row.bookingIds.length), cell: (row) => String(row.bookingIds.length) },
    { key: 'status', header: 'Status', value: (row) => row.tripStatus, cell: (row) => statusBadge(row.tripStatus) },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <RouteTripHeader
        pageKey="trip-dashboard"
        description="Plan routes, coordinate bookings and transport resources, and track trip execution and cost."
        actions={<Button nativeButton={false} render={<Link href="/routes-trips/trip-schedule" />}><PlusIcon data-icon="inline-start" />Schedule trip</Button>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Trips today" value={trips.filter((trip) => trip.plannedDate === today).length} note={`${planned.length} trip plans awaiting dispatch`} icon={<CalendarDaysIcon />} />
        <MetricCard label="Planned" value={planned.length} note="Trips ready for operational dispatch" icon={<ClipboardListIcon />} />
        <MetricCard label="In transit" value={inTransit.length} note="Trips currently moving cargo" icon={<TruckIcon />} />
        <MetricCard label="Completed" value={completed.length} note="Trips confirmed delivered" icon={<CheckCircle2Icon />} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)]">
        <Card>
          <CardHeader><CardTitle>Upcoming trips</CardTitle><CardDescription>Planned and in-transit trips ordered by scheduled date.</CardDescription></CardHeader>
          <CardContent><DataTable rows={upcoming} columns={columns} pageSize={8} searchPlaceholder="Search trips…" emptyTitle="No trips scheduled" emptyDescription="Create a route and schedule a trip to start planning operations." /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Operations workspace</CardTitle><CardDescription>Manage the complete route and trip lifecycle.</CardDescription></CardHeader>
          <CardContent className="grid gap-3">
            {pageLinks.map(({ key, description }) => (
              <Link key={key} href={`/routes-trips/${key}`} className="group rounded-lg border p-3 transition-colors hover:border-primary/40">
                <span className="flex items-center justify-between gap-3 font-medium">{pageTitles[key]}<ArrowUpRightIcon className="size-4 text-muted-foreground transition-colors group-hover:text-primary" /></span>
                <span className="mt-1 block text-sm text-muted-foreground">{description}</span>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function TripRegisterPage() {
  const { user } = useTripReferenceData()
  const trips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds)
  const routes = visibleCompanyRecords(useEntityList('masterData').filter((record) => record.kind === 'routes'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const drivers = visibleCompanyRecords(useEntityList('drivers'), user?.companyIds)
  const columns: Column<TransportTrip>[] = [
    { key: 'code', header: 'Trip no.', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'route', header: 'Route', value: (row) => routes.find((route) => route.id === row.routeId)?.name ?? '', sortable: true, cell: (row) => routes.find((route) => route.id === row.routeId)?.name ?? 'Route unavailable' },
    { key: 'date', header: 'Date / departure', value: (row) => `${row.plannedDate} ${row.departureTime}`, sortable: true, cell: (row) => <div>{formatDate(row.plannedDate)}<p className="text-xs text-muted-foreground">{row.departureTime} · ETA {row.estimatedArrivalTime || '—'}</p></div> },
    { key: 'resources', header: 'Vehicle / driver', value: (row) => `${vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? ''} ${drivers.find((driver) => driver.id === row.driverId)?.name ?? ''}`, cell: (row) => <div>{vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? 'Unavailable'}<p className="text-xs text-muted-foreground">{drivers.find((driver) => driver.id === row.driverId)?.name ?? 'Unavailable'}</p></div> },
    { key: 'bookings', header: 'Bookings', value: (row) => String(row.bookingIds.length), cell: (row) => <div>{row.bookingIds.length}<p className="text-xs text-muted-foreground">{row.bookingIds.map((id) => bookings.find((booking) => booking.id === id)?.code).filter(Boolean).join(', ') || 'No booking links'}</p></div> },
    { key: 'status', header: 'Status', value: (row) => row.tripStatus, cell: (row) => statusBadge(row.tripStatus) },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
            {row.tripStatus === 'planned' ? (
              <Button nativeButton={false} size="sm" variant="outline" render={<Link href={`/routes-trips/trip-schedule?trip=${encodeURIComponent(row.id)}`} />}>Edit schedule</Button>
            ) : null}
          <Button nativeButton={false} size="sm" variant="outline" render={<Link href="/routes-trips/trip-board" />}>Trip board</Button>
          <Button nativeButton={false} size="sm" variant="outline" render={<Link href={`/routes-trips/trip-costing?trip=${encodeURIComponent(row.id)}`} />}>Costing</Button>
        </div>
      ),
    },
  ]
  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <RouteTripHeader
        pageKey="trip-register"
        description="Search and review planned, active, completed and cancelled trips."
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/routes-trips/trip-schedule" />}><PlusIcon data-icon="inline-start" />Schedule trip</Button>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="All trips" value={trips.length} note="Trips in this company workspace" icon={<RouteIcon />} />
        <MetricCard label="Planned" value={trips.filter((trip) => trip.tripStatus === 'planned').length} note="Awaiting dispatch" icon={<CalendarDaysIcon />} />
        <MetricCard label="In transit" value={trips.filter((trip) => trip.tripStatus === 'in-transit').length} note="Currently underway" icon={<TruckIcon />} />
        <MetricCard label="Bookings moved" value={trips.reduce((total, trip) => total + trip.bookingIds.length, 0)} note="Bookings linked to trip plans" icon={<ClipboardListIcon />} />
      </div>
      <Card>
        <CardHeader><CardTitle>Trip register</CardTitle><CardDescription>Each trip connects one route, one assigned vehicle and driver, and one or more bookings.</CardDescription></CardHeader>
        <CardContent><DataTable rows={trips} columns={columns} exportName="trip-register" searchPlaceholder="Search trips…" emptyTitle="No trips registered" emptyDescription="Schedule a trip to create your first trip record." /></CardContent>
      </Card>
    </div>
  )
}

function TripSchedulePage({ initialTripId }: { initialTripId?: string }) {
  const { user, companies, branches, defaultCompanyId, defaultBranchId } = useTripReferenceData()
  const allTrips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds)
  const allBookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const allRoutes = visibleCompanyRecords(useEntityList('masterData').filter((record) => record.kind === 'routes'), user?.companyIds)
  const allLocations = visibleCompanyRecords(useEntityList('masterData').filter((record) => record.kind === 'locations'), user?.companyIds)
  const allVehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const allDrivers = visibleCompanyRecords(useEntityList('drivers'), user?.companyIds)
  const allCrew = visibleCompanyRecords(useEntityList('crewMembers'), user?.companyIds)
  const [draft, setDraft] = useState<TripDraft>(() => emptyTripDraft(defaultCompanyId, defaultBranchId))
  const [editingTripId, setEditingTripId] = useState(initialTripId ?? '')
  const editingTrip = allTrips.find((trip) => trip.id === editingTripId && trip.tripStatus === 'planned')
  useEffect(() => {
    const trip = allTrips.find((item) => item.id === initialTripId)
    if (!trip || trip.tripStatus !== 'planned') {
      setEditingTripId('')
      return
    }
    setEditingTripId(trip.id)
    setDraft({
      companyId: trip.companyId,
      branchId: trip.branchId,
      routeId: trip.routeId,
      plannedDate: trip.plannedDate,
      departureTime: trip.departureTime,
      estimatedArrivalTime: trip.estimatedArrivalTime,
      bookingIds: trip.bookingIds,
      vehicleId: trip.vehicleId,
      driverId: trip.driverId,
      crewMemberIds: trip.crewMemberIds,
      notes: trip.notes,
    })
  }, [initialTripId, allTrips.length])
  const routeOptions = allRoutes.filter((route) =>
    route.isActive && (!route.companyId || route.companyId === draft.companyId),
  )
  const branchOptions = branches.filter((branch) => branch.companyId === draft.companyId)
  const bookingOptions = allBookings.filter((booking) =>
    booking.companyId === draft.companyId &&
    (
      (booking.pickupDate === draft.plannedDate && !booking.tripId && workflowStatus(booking) === 'confirmed') ||
      (Boolean(editingTripId) && booking.tripId === editingTripId && workflowStatus(booking) === 'scheduled')
    ),
  )
  const vehicleOptions = allVehicles.filter((vehicle) =>
    vehicle.companyId === draft.companyId &&
    vehicle.isActive &&
    vehicle.operationalStatus === 'available',
  )
  const driverOptions = allDrivers.filter((driver) => driver.companyId === draft.companyId && driver.isActive)
  const crewOptions = allCrew.filter((member) => member.companyId === draft.companyId && member.isActive)
  const selectedBookings = bookingOptions.filter((booking) => draft.bookingIds.includes(booking.id))
  const selectedVehicle = vehicleOptions.find((vehicle) => vehicle.id === draft.vehicleId)
  const selectedDriver = driverOptions.find((driver) => driver.id === draft.driverId)
  const selectedRoute = routeOptions.find((route) => route.id === draft.routeId)
  const selectedOrigin = allLocations.find((location) => location.id === selectedRoute?.originLocationId)
  const selectedDestination = allLocations.find((location) => location.id === selectedRoute?.destinationLocationId)
  const cargoWeight = selectedBookings.reduce((total, booking) => total + booking.weightKg, 0)
  const matchingBookings = selectedBookings.filter((booking) => {
    const originValues = [selectedOrigin?.name, selectedOrigin?.city].filter(Boolean).map((value) => normalizePlace(value!))
    const destinationValues = [selectedDestination?.name, selectedDestination?.city].filter(Boolean).map((value) => normalizePlace(value!))
    const origin = normalizePlace(booking.originCity)
    const destination = normalizePlace(booking.destinationCity)
    return originValues.some((value) => value === origin || value.includes(origin) || origin.includes(value)) &&
      destinationValues.some((value) => value === destination || value.includes(destination) || destination.includes(value))
  })

  const saveTrip = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!draft.companyId || !draft.branchId || !draft.routeId || !draft.vehicleId || !draft.driverId || draft.bookingIds.length === 0) {
      toast.error('Choose a company, branch, route, vehicle, driver and at least one booking.')
      return
    }
    const route = routeOptions.find((item) => item.id === draft.routeId)
    const vehicle = vehicleOptions.find((item) => item.id === draft.vehicleId)
    const driver = driverOptions.find((item) => item.id === draft.driverId)
    if (!route || !vehicle || !driver) {
      toast.error('A selected route, vehicle or driver is no longer available.')
      return
    }
    if (branchOptions.every((branch) => branch.id !== draft.branchId)) {
      toast.error('Choose a branch belonging to the selected company.')
      return
    }
    if (selectedBookings.length !== draft.bookingIds.length) {
      toast.error('One or more selected bookings are no longer available for this date.')
      return
    }
    if (selectedBookings.some((booking) => booking.pickupDate !== draft.plannedDate)) {
      toast.error('All trip bookings must have a pickup date matching the planned trip date.')
      return
    }
    if (vehicle.capacityKg > 0 && cargoWeight > vehicle.capacityKg) {
      toast.error(`Selected cargo weighs ${cargoWeight.toLocaleString()} kg, exceeding this vehicle's ${vehicle.capacityKg.toLocaleString()} kg capacity.`)
      return
    }
    if (matchingBookings.length !== selectedBookings.length) {
      toast.error('Selected bookings do not match the route origin and destination.')
      return
    }
    const tripConflict = allTrips.some((trip) => {
      if (trip.id === editingTripId || !['planned', 'in-transit'].includes(trip.tripStatus) ||
        (trip.vehicleId !== vehicle.id && trip.driverId !== driver.id)) return false
      const tripBookings = trip.bookingIds
        .map((id) => allBookings.find((booking) => booking.id === id))
        .filter((booking): booking is Booking => Boolean(booking))
      return tripBookings.length
        ? selectedBookings.some((selected) => tripBookings.some((existing) =>
          existing.pickupDate <= selected.deliveryDate && existing.deliveryDate >= selected.pickupDate,
        ))
        : selectedBookings.some((selected) => selected.pickupDate <= trip.plannedDate && selected.deliveryDate >= trip.plannedDate)
    })
    const selectedStartDate = selectedBookings.reduce(
      (start, booking) => booking.pickupDate < start ? booking.pickupDate : start,
      selectedBookings[0]?.pickupDate ?? draft.plannedDate,
    )
    const selectedEndDate = selectedBookings.reduce(
      (end, booking) => booking.deliveryDate > end ? booking.deliveryDate : end,
      selectedBookings[0]?.deliveryDate ?? draft.plannedDate,
    )
    const bookingConflict = allBookings.some((booking) =>
      booking.companyId === draft.companyId &&
      !booking.tripId &&
      ['scheduled', 'in-transit'].includes(workflowStatus(booking)) &&
      booking.pickupDate <= selectedEndDate &&
      booking.deliveryDate >= selectedStartDate &&
      (booking.vehicleRegistration?.toLocaleLowerCase() === vehicle.registrationNumber.toLocaleLowerCase() ||
        booking.driverId === driver.id),
    )
    if (tripConflict || bookingConflict) {
      toast.error('This vehicle or driver is already assigned to an overlapping trip.')
      return
    }

    const estimatedCosts = addBookingCosts(selectedBookings)
    estimatedCosts.roadFees = asAmount(estimatedCosts.roadFees)
      .plus(asAmount(route.tollCost))
      .toFixed(2)
    const durationHours = Number(route.estimatedHours ?? 0)
    let estimatedArrivalTime = draft.estimatedArrivalTime
    if (!estimatedArrivalTime && Number.isFinite(durationHours) && durationHours > 0) {
      const departure = new Date(`${draft.plannedDate}T${draft.departureTime}:00`)
      departure.setMinutes(departure.getMinutes() + durationHours * 60)
      estimatedArrivalTime = `${String(departure.getHours()).padStart(2, '0')}:${String(departure.getMinutes()).padStart(2, '0')}`
    }
    if (selectedBookings.some((booking) => !repositories.bookings.get(booking.id))) {
      toast.error('A selected booking was removed before the trip could be saved.')
      return
    }

    const tripFields = {
      companyId: draft.companyId,
      branchId: draft.branchId,
      routeId: draft.routeId,
      plannedDate: draft.plannedDate,
      departureTime: draft.departureTime,
      estimatedArrivalTime,
      bookingIds: selectedBookings.map((booking) => booking.id),
      vehicleId: vehicle.id,
      driverId: driver.id,
      crewMemberIds: draft.crewMemberIds.filter((id) => crewOptions.some((member) => member.id === id)),
      estimatedCosts,
      notes: draft.notes.trim(),
    }
    const existingTrip = editingTripId ? repositories.trips.get(editingTripId) : undefined
    if (editingTripId && (!existingTrip || existingTrip.tripStatus !== 'planned')) {
      toast.error('Only an existing planned trip can be edited.')
      return
    }
    const trip = existingTrip
      ? repositories.trips.update(existingTrip.id, tripFields)
      : repositories.trips.create({
          ...tripFields,
          code: nextDocumentNumber('TRP', new Date(`${draft.plannedDate}T${draft.departureTime}:00`), draft.companyId),
          tripStatus: 'planned',
          actualCosts: emptyCosts(),
          startOdometerKm: '',
          endOdometerKm: '',
        })
    if (!trip) {
      toast.error('The trip could not be saved.')
      return
    }
    if (existingTrip) {
      const selectedIds = new Set(trip.bookingIds)
      for (const id of existingTrip.bookingIds) {
        if (selectedIds.has(id)) continue
        const booking = repositories.bookings.get(id)
        if (!booking || booking.tripId !== existingTrip.id) continue
        repositories.bookings.update(id, {
          status: 'confirmed',
          tripId: undefined,
          vehicleRegistration: undefined,
          driverId: undefined,
          driverName: undefined,
          driverPhone: undefined,
          crewMemberIds: [],
          trackingNumber: undefined,
          currentLocation: undefined,
          trackingEvents: [
            ...(booking.trackingEvents ?? []),
            {
              id: `trk_${crypto.randomUUID().slice(0, 8)}`,
              status: 'confirmed',
              location: booking.originCity,
              note: `Booking released from trip ${existingTrip.code} for rescheduling.`,
              occurredAt: new Date().toISOString(),
              actor: user?.name ?? 'System',
            },
          ],
        })
      }
    }
    for (const booking of selectedBookings) {
      const current = repositories.bookings.get(booking.id)
      if (!current) continue
      repositories.bookings.update(booking.id, {
        status: 'scheduled',
        tripId: trip.id,
        vehicleRegistration: vehicle.registrationNumber,
        driverId: driver.id,
        driverName: driver.name,
        driverPhone: driver.phone,
        crewMemberIds: trip.crewMemberIds,
        trackingNumber: current.trackingNumber || `TRK-${current.code}`,
        trackingEvents: [
          ...(current.trackingEvents ?? []),
          {
            id: `trk_${crypto.randomUUID().slice(0, 8)}`,
            status: 'scheduled',
            location: current.originCity,
            note: `Assigned to trip ${trip.code}.`,
            occurredAt: new Date().toISOString(),
            actor: user?.name ?? 'System',
          },
        ],
      })
    }
    toast.success(existingTrip
      ? `${trip.code} schedule updated.`
      : `${trip.code} scheduled with ${selectedBookings.length} booking${selectedBookings.length === 1 ? '' : 's'}.`)
    setDraft(emptyTripDraft(defaultCompanyId, defaultBranchId))
    setEditingTripId('')
  }

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <RouteTripHeader pageKey="trip-schedule" description={editingTrip ? 'Update the planned trip route, resources or booking assignments before dispatch.' : 'Build a trip from confirmed bookings scheduled for the same date, and assign compatible fleet and driver resources.'} />
      {routeOptions.length === 0 ? (
        <Card><CardContent className="py-5 text-sm text-muted-foreground">Register an active route first, then schedule a trip from this page. <Link className="font-medium text-primary underline" href="/routes-trips/route-register">Open Route Register</Link>.</CardContent></Card>
      ) : null}
      <Card>
        <CardHeader><CardTitle>Plan a trip</CardTitle><CardDescription>Selected bookings must match the route and pickup date. Creating a trip reserves the vehicle and driver on each booking.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={saveTrip} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <SelectField id="trip-company" label="Company" required disabled={Boolean(editingTrip)} value={draft.companyId} onChange={(value) => {
              const companyId = String(value)
              setDraft((current) => ({ ...emptyTripDraft(companyId, branches.find((branch) => branch.companyId === companyId)?.id ?? ''), plannedDate: current.plannedDate }))
            }} options={companies.map((company) => ({ value: company.id, label: company.name }))} />
            <SelectField id="trip-branch" label="Branch" required value={draft.branchId} onChange={(value) => setDraft((current) => ({ ...current, branchId: String(value) }))} options={branchOptions.map((branch) => ({ value: branch.id, label: branch.name }))} />
            <SelectField id="trip-route" label="Route" required value={draft.routeId} onChange={(value) => setDraft((current) => ({ ...current, routeId: String(value), estimatedArrivalTime: '' }))} options={routeOptions.map((route) => ({ value: route.id, label: `${route.name} · ${route.distanceKm ?? '—'} km` }))} />
            <TextField id="trip-date" label="Trip / pickup date" type="date" required value={draft.plannedDate} onChange={(value) => setDraft((current) => ({ ...current, plannedDate: value, bookingIds: [] }))} />
            <TextField id="trip-departure" label="Departure time" type="time" required value={draft.departureTime} onChange={(value) => setDraft((current) => ({ ...current, departureTime: value, estimatedArrivalTime: '' }))} />
            <TextField id="trip-eta" label="Estimated arrival" type="time" value={draft.estimatedArrivalTime} onChange={(value) => setDraft((current) => ({ ...current, estimatedArrivalTime: value }))} />
            <SelectField id="trip-vehicle" label="Vehicle" required value={draft.vehicleId} onChange={(value) => setDraft((current) => ({ ...current, vehicleId: String(value) }))} options={vehicleOptions.map((vehicle) => ({ value: vehicle.id, label: `${vehicle.registrationNumber} · ${vehicle.vehicleType}${vehicle.capacityKg ? ` · ${vehicle.capacityKg} kg` : ''}` }))} />
            <SelectField id="trip-driver" label="Driver" required value={draft.driverId} onChange={(value) => setDraft((current) => ({ ...current, driverId: String(value) }))} options={driverOptions.map((driver) => ({ value: driver.id, label: `${driver.name} · ${driver.phone}` }))} />
            <SelectField id="trip-crew" label="Crew members" multiple value={draft.crewMemberIds} onChange={(value) => setDraft((current) => ({ ...current, crewMemberIds: Array.isArray(value) ? value : [] }))} options={crewOptions.map((member) => ({ value: member.id, label: `${member.name} · ${member.role}` }))} />
            <div className="sm:col-span-2 xl:col-span-3">
              <SelectField id="trip-bookings" label={`Confirmed bookings for ${formatDate(draft.plannedDate)}`} required multiple value={draft.bookingIds} onChange={(value) => setDraft((current) => ({ ...current, bookingIds: Array.isArray(value) ? value : [] }))} options={bookingOptions.map((booking) => ({ value: booking.id, label: `${booking.code} · ${booking.customerName} · ${booking.originCity} → ${booking.destinationCity} · ${booking.weightKg.toLocaleString()} kg` }))} />
              {bookingOptions.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">No confirmed, unassigned bookings have this pickup date.</p> : null}
              {draft.bookingIds.length > 0 ? (
                <p className={`mt-2 text-xs ${matchingBookings.length === selectedBookings.length ? 'text-muted-foreground' : 'text-destructive'}`}>
                  {matchingBookings.length === selectedBookings.length
                    ? `${selectedBookings.length} booking${selectedBookings.length === 1 ? '' : 's'} selected · ${cargoWeight.toLocaleString()} kg total cargo`
                    : 'One or more selected bookings do not match the chosen route.'}
                  {selectedVehicle?.capacityKg ? ` · Vehicle capacity ${selectedVehicle.capacityKg.toLocaleString()} kg` : ''}
                </p>
              ) : null}
            </div>
            <div className="space-y-2 sm:col-span-2 xl:col-span-3">
              <Label htmlFor="trip-notes">Trip notes</Label>
              <Textarea id="trip-notes" value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Special instructions, checkpoints or dispatch notes" />
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2 xl:col-span-3">
              <Button type="submit" disabled={companies.length === 0 || routeOptions.length === 0 || vehicleOptions.length === 0 || driverOptions.length === 0}><CalendarDaysIcon data-icon="inline-start" />{editingTrip ? 'Save trip changes' : 'Create trip'}</Button>
              <span className="text-xs text-muted-foreground">Estimated starting costs include selected booking estimates and the route toll.</span>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

function TripBoardPage() {
  const { user } = useTripReferenceData()
  const trips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const routes = visibleCompanyRecords(useEntityList('masterData').filter((record) => record.kind === 'routes'), user?.companyIds)
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const drivers = visibleCompanyRecords(useEntityList('drivers'), user?.companyIds)
  const loadingRequests = visibleCompanyRecords(useEntityList('loadingRequests'), user?.companyIds)
  const gatePasses = visibleCompanyRecords(useEntityList('gatePasses'), user?.companyIds)
  const activeTrips = trips.filter((trip) => trip.tripStatus === 'planned' || trip.tripStatus === 'in-transit')
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate))

  const completeTrip = (trip: TransportTrip) => {
    const linkedBookings = trip.bookingIds.map((id) => repositories.bookings.get(id)).filter((booking): booking is Booking => Boolean(booking))
    if (linkedBookings.length !== trip.bookingIds.length || linkedBookings.some((booking) => workflowStatus(booking) !== 'delivered')) {
      toast.error('Complete delivery for every linked booking in Delivery Register before closing this trip.')
      return
    }
    const updated = repositories.trips.update(trip.id, { tripStatus: 'completed', status: 'completed' })
    if (!updated) {
      toast.error('The trip could not be completed.')
      return
    }
    toast.success(`${trip.code} completed.`)
  }

  const cancelTrip = (trip: TransportTrip) => {
    if (trip.tripStatus !== 'planned') {
      toast.error('Only planned trips can be cancelled.')
      return
    }
    if (gatePasses.some((pass) => pass.tripId === trip.id && pass.gateStatus === 'issued')) {
      toast.error('Void the issued gate pass before cancelling this trip.')
      return
    }
    const updated = repositories.trips.update(trip.id, { tripStatus: 'cancelled', status: 'cancelled' })
    if (!updated) {
      toast.error('The trip could not be cancelled.')
      return
    }
    for (const id of trip.bookingIds) {
      const booking = repositories.bookings.get(id)
      if (!booking || booking.tripId !== trip.id) continue
      repositories.bookings.update(id, {
        status: 'confirmed',
        tripId: undefined,
        vehicleRegistration: undefined,
        driverId: undefined,
        driverName: undefined,
        driverPhone: undefined,
        crewMemberIds: [],
        trackingNumber: undefined,
        currentLocation: undefined,
        trackingEvents: [
          ...(booking.trackingEvents ?? []),
          {
            id: `trk_${crypto.randomUUID().slice(0, 8)}`,
            status: 'confirmed',
            location: booking.originCity,
            note: `Trip ${trip.code} cancelled; booking released for rescheduling.`,
            occurredAt: new Date().toISOString(),
            actor: user?.name ?? 'System',
          },
        ],
      })
    }
    for (const request of loadingRequests.filter((item) => item.tripId === trip.id && item.loadingStatus !== 'cancelled')) {
      repositories.loadingRequests.update(request.id, { loadingStatus: 'cancelled' })
    }
    toast.success(`${trip.code} cancelled and its bookings released.`)
  }

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <RouteTripHeader
        pageKey="trip-board"
        description="Follow loading, gate clearance, dispatch and delivery progress for every planned trip."
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/loading-dispatch/dispatch-register" />}><ClipboardListIcon data-icon="inline-start" />Dispatch register</Button>}
      />
      {activeTrips.length === 0 ? (
        <Card><CardContent className="py-8 text-center"><p className="font-medium">No planned or active trips</p><p className="mt-1 text-sm text-muted-foreground">Schedule a trip to see it on the operational board.</p><Button nativeButton={false} className="mt-4" render={<Link href="/routes-trips/trip-schedule" />}>Schedule a trip</Button></CardContent></Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {activeTrips.map((trip) => {
            const route = routes.find((record) => record.id === trip.routeId)
            const vehicle = vehicles.find((record) => record.id === trip.vehicleId)
            const driver = drivers.find((record) => record.id === trip.driverId)
            const linkedBookings = trip.bookingIds.map((id) => bookings.find((booking) => booking.id === id)).filter((booking): booking is Booking => Boolean(booking))
            const delivered = linkedBookings.filter((booking) => workflowStatus(booking) === 'delivered').length
            return (
              <Card key={trip.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div><CardTitle className="font-mono">{trip.code}</CardTitle><CardDescription className="mt-1">{route?.name ?? 'Route unavailable'} · {formatDate(trip.plannedDate)} · {trip.departureTime}</CardDescription></div>
                    {statusBadge(trip.tripStatus)}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Vehicle</p><p className="mt-1 font-medium">{vehicle?.registrationNumber ?? 'Unavailable'}</p></div>
                    <div className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Driver</p><p className="mt-1 font-medium">{driver?.name ?? 'Unavailable'}</p></div>
                    <div className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Delivery progress</p><p className="mt-1 font-medium">{delivered} / {linkedBookings.length} delivered</p></div>
                  </div>
                  <div className="space-y-2">
                    {linkedBookings.map((booking) => (
                      <div key={booking.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                        <span><span className="font-mono font-medium">{booking.code}</span> · {booking.customerName} · {booking.originCity} → {booking.destinationCity}</span>
                        {statusBadge(workflowStatus(booking))}
                      </div>
                    ))}
                    {linkedBookings.length === 0 ? <p className="text-sm text-destructive">No linked bookings found.</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2 border-t pt-4">
                    {trip.tripStatus === 'planned' ? <Button nativeButton={false} render={<Link href="/loading-dispatch/loading-requests" />}><PackageCheckIcon data-icon="inline-start" />Prepare loading</Button> : null}
                    {trip.tripStatus === 'in-transit' ? <Button onClick={() => completeTrip(trip)}><CheckCircle2Icon data-icon="inline-start" />Close trip</Button> : null}
                    {trip.tripStatus === 'planned' ? <Button variant="outline" onClick={() => cancelTrip(trip)}><XIcon data-icon="inline-start" />Cancel trip</Button> : null}
                    <Button nativeButton={false} variant="outline" render={<Link href={`/routes-trips/trip-costing?trip=${encodeURIComponent(trip.id)}`} />}><WalletIcon data-icon="inline-start" />Trip costing</Button>
                    {trip.tripStatus === 'in-transit' && delivered < linkedBookings.length ? <Button nativeButton={false} variant="outline" render={<Link href="/loading-dispatch/delivery-register" />}>Record delivery</Button> : null}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

function TripCostingPage({ initialTripId }: { initialTripId?: string }) {
  const { user } = useTripReferenceData()
  const trips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const routes = visibleCompanyRecords(useEntityList('masterData').filter((record) => record.kind === 'routes'), user?.companyIds)
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const drivers = visibleCompanyRecords(useEntityList('drivers'), user?.companyIds)
  const [selectedTripId, setSelectedTripId] = useState(initialTripId ?? '')
  const selectedTrip = trips.find((trip) => trip.id === selectedTripId) ?? trips[0]
  const [estimatedCosts, setEstimatedCosts] = useState<BookingCostBreakdown>(emptyCosts)
  const [actualCosts, setActualCosts] = useState<BookingCostBreakdown>(emptyCosts)
  const selectedBookings = selectedTrip
    ? selectedTrip.bookingIds.map((id) => bookings.find((booking) => booking.id === id)).filter((booking): booking is Booking => Boolean(booking))
    : []
  const revenue = selectedBookings.reduce((total, booking) => total.plus(asAmount(booking.freightCharge)), new Decimal(0))
  const estimatedTotal = totalCosts(estimatedCosts)
  const actualTotal = totalCosts(actualCosts)
  const actualEntered = costKeys.some(({ key }) => Boolean(actualCosts[key]))
  const reportedCost = actualEntered ? actualTotal : estimatedTotal

  useEffect(() => {
    if (!selectedTrip) return
    setSelectedTripId(selectedTrip.id)
    setEstimatedCosts({ ...emptyCosts(), ...selectedTrip.estimatedCosts })
    setActualCosts({ ...emptyCosts(), ...selectedTrip.actualCosts })
  }, [selectedTrip?.id])

  useEffect(() => {
    if (initialTripId && trips.some((trip) => trip.id === initialTripId)) {
      setSelectedTripId(initialTripId)
    }
  }, [initialTripId, trips.length])

  const saveCosts = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedTrip) {
      toast.error('Choose a trip before saving costs.')
      return
    }
    const invalid = [estimatedCosts, actualCosts].some((costs) =>
      costKeys.some(({ key }) => costs[key] && (!Number.isFinite(Number(costs[key])) || Number(costs[key]) < 0)),
    )
    if (invalid) {
      toast.error('Trip cost entries must be valid non-negative amounts.')
      return
    }
    const updated = repositories.trips.update(selectedTrip.id, { estimatedCosts, actualCosts })
    if (!updated) {
      toast.error('Trip costing could not be saved.')
      return
    }
    toast.success(`${selectedTrip.code} costing saved.`)
  }

  const columns: Column<TransportTrip>[] = [
    { key: 'code', header: 'Trip no.', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'route', header: 'Route', value: (row) => routes.find((route) => route.id === row.routeId)?.name ?? '', cell: (row) => routes.find((route) => route.id === row.routeId)?.name ?? 'Unavailable' },
    { key: 'revenue', header: 'Freight revenue', value: (row) => row.bookingIds.reduce((total, id) => total.plus(asAmount(bookings.find((booking) => booking.id === id)?.freightCharge)), new Decimal(0)).toNumber(), cell: (row) => formatMoney(row.bookingIds.reduce((total, id) => total.plus(asAmount(bookings.find((booking) => booking.id === id)?.freightCharge)), new Decimal(0))) },
    { key: 'estimated', header: 'Est. cost', value: (row) => totalCosts(row.estimatedCosts).toNumber(), cell: (row) => formatMoney(totalCosts(row.estimatedCosts)) },
    { key: 'actual', header: 'Actual cost', value: (row) => totalCosts(row.actualCosts).toNumber(), cell: (row) => formatMoney(totalCosts(row.actualCosts)) },
    { key: 'status', header: 'Status', value: (row) => row.tripStatus, cell: (row) => statusBadge(row.tripStatus) },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <RouteTripHeader pageKey="trip-costing" description="Compare booking freight revenue with estimated and actual direct trip costs. Cost amounts are entered by your operations team." />
      {!selectedTrip ? (
        <Card><CardContent className="py-8 text-center"><p className="font-medium">No trip costs to record yet</p><p className="mt-1 text-sm text-muted-foreground">Schedule a trip first, and its route toll and booking cost estimates will be carried forward.</p><Button nativeButton={false} className="mt-4" render={<Link href="/routes-trips/trip-schedule" />}>Schedule a trip</Button></CardContent></Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard label="Trip freight revenue" value={formatMoney(revenue)} note={`${selectedBookings.length} linked booking${selectedBookings.length === 1 ? '' : 's'}`} icon={<WalletIcon />} />
            <MetricCard label="Estimated trip cost" value={formatMoney(estimatedTotal)} note="Planned trip cost breakdown" icon={<Clock3Icon />} />
            <MetricCard label="Actual trip cost" value={formatMoney(actualTotal)} note={actualEntered ? 'Costs recorded so far' : 'Enter actual trip costs below'} icon={<ClipboardListIcon />} />
            <MetricCard label="Estimated / actual margin" value={formatMoney(revenue.minus(reportedCost))} note={actualEntered ? 'Freight revenue less actual costs' : 'Freight revenue less estimated costs'} icon={<CheckCircle2Icon />} />
          </div>
          <Card>
            <CardHeader><CardTitle>Trip cost breakdown</CardTitle><CardDescription>Estimated values are prefilled from booking costs and standard route tolls; actual values remain editable and are not auto-invented.</CardDescription></CardHeader>
            <CardContent>
              <form onSubmit={saveCosts} className="space-y-6">
                <SelectField id="cost-trip" label="Trip" required value={selectedTrip.id} onChange={(value) => setSelectedTripId(String(value))} options={trips.map((trip) => ({ value: trip.id, label: `${trip.code} · ${routes.find((route) => route.id === trip.routeId)?.name ?? 'Route unavailable'} · ${formatDate(trip.plannedDate)}` }))} />
                <div className="grid gap-6 xl:grid-cols-2">
                  {[{ label: 'Estimated costs', costs: estimatedCosts, setter: setEstimatedCosts }, { label: 'Actual costs', costs: actualCosts, setter: setActualCosts }].map(({ label, costs, setter }) => (
                    <div key={label} className="space-y-4 rounded-lg border p-4">
                      <div><h3 className="font-semibold">{label}</h3><p className="text-sm text-muted-foreground">All values in Bangladeshi Taka (৳).</p></div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {costKeys.map(({ key, label: costLabel }) => (
                          <TextField key={`${label}-${key}`} id={`${label.toLowerCase().replace(/\s/g, '-')}-${key}`} label={costLabel} type="number" min="0" step="0.01" value={costs[key]} onChange={(value) => setter((current) => ({ ...current, [key]: value }))} />
                        ))}
                      </div>
                      <div className="flex items-center justify-between border-t pt-3 font-semibold"><span>{label} total</span><span>{formatMoney(totalCosts(costs))}</span></div>
                    </div>
                  ))}
                </div>
                <div className="rounded-lg bg-muted/40 p-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <p className="text-sm">Freight revenue <strong className="block text-base">{formatMoney(revenue)}</strong></p>
                    <p className="text-sm">Estimated profit <strong className="block text-base">{formatMoney(revenue.minus(estimatedTotal))}</strong></p>
                    <p className="text-sm">Actual profit <strong className="block text-base">{formatMoney(revenue.minus(actualTotal))}</strong></p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit"><SaveIcon data-icon="inline-start" />Save costing</Button>
                  <span className="text-xs text-muted-foreground">
                    Vehicle: {vehicles.find((vehicle) => vehicle.id === selectedTrip.vehicleId)?.registrationNumber ?? 'Unavailable'} · Driver: {drivers.find((driver) => driver.id === selectedTrip.driverId)?.name ?? 'Unavailable'}
                  </span>
                </div>
              </form>
            </CardContent>
          </Card>
        </>
      )}
      <Card>
        <CardHeader><CardTitle>Trip cost register</CardTitle><CardDescription>Revenue, estimate and actual cost across every trip.</CardDescription></CardHeader>
        <CardContent><DataTable rows={trips} columns={columns} exportName="trip-costing" searchPlaceholder="Search trip costs…" emptyTitle="No trip records" emptyDescription="Trip costs will appear here after trips are scheduled." /></CardContent>
      </Card>
    </div>
  )
}

export function RoutesTripsPages({ pageKey, initialTripId }: { pageKey: string; initialTripId?: string }) {
  switch (pageKey as RouteTripPageKey) {
    case 'route-register':
      return <RouteRegisterPage />
    case 'trip-dashboard':
      return <TripDashboardPage />
    case 'trip-register':
      return <TripRegisterPage />
    case 'trip-board':
      return <TripBoardPage />
    case 'trip-schedule':
      return <TripSchedulePage initialTripId={initialTripId} />
    case 'trip-costing':
      return <TripCostingPage initialTripId={initialTripId} />
    default:
      return (
        <div className="p-6">
          <PageHeader title="Routes & Trips" description="Choose a routes and trips workspace page." breadcrumbs={[{ label: 'Routes & Trips' }]} />
          <p className="mt-4 text-sm text-muted-foreground">Use the Routes & Trips menu to open a workspace.</p>
        </div>
      )
  }
}

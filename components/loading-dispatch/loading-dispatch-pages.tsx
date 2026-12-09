'use client'

import Link from 'next/link'
import { useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowUpRightIcon,
  CheckCircle2Icon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  Clock3Icon,
  EditIcon,
  FileCheck2Icon,
  FileTextIcon,
  PackageCheckIcon,
  PlusIcon,
  SaveIcon,
  ShieldCheckIcon,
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
import { repositories, useEntityList } from '@/lib/data/repository'
import type {
  Booking,
  Branch,
  Company,
  DeliveryCondition,
  DispatchRecord,
  GatePass,
  LoadingRequest,
  LoadingRequestStatus,
  ProofOfDelivery,
  TransportTrip,
  Vehicle,
} from '@/lib/data/types'

type LoadingDispatchPageKey =
  | 'loading-requests'
  | 'dispatch-register'
  | 'gate-pass'
  | 'delivery-register'
  | 'proof-of-delivery'

type LoadingRequestDraft = {
  tripId: string
  scheduledDate: string
  scheduledTime: string
  loadingBay: string
  supervisor: string
  notes: string
}

type DispatchDraft = {
  tripId: string
  dispatchDate: string
  dispatchTime: string
  dispatchLocation: string
  odometerKm: string
  notes: string
}

type GatePassDraft = {
  loadingRequestId: string
  issueDate: string
  exitTime: string
  securityOfficer: string
  sealNumber: string
  notes: string
}

type DeliveryDraft = {
  bookingId: string
  deliveryDate: string
  deliveryTime: string
  receiverName: string
  receiverPhone: string
  deliveryCondition: DeliveryCondition
  deliveredPackageCount: string
  proofReference: string
  notes: string
}

type ProofDraft = Omit<DeliveryDraft, 'bookingId'> & { bookingId: string }

const pageTitles: Record<LoadingDispatchPageKey, string> = {
  'loading-requests': 'Loading Requests',
  'dispatch-register': 'Dispatch Register',
  'gate-pass': 'Gate Pass',
  'delivery-register': 'Delivery Register',
  'proof-of-delivery': 'Proof of Delivery',
}

const pageLinks: Array<{ key: LoadingDispatchPageKey; description: string }> = [
  { key: 'loading-requests', description: 'Plan loading slots and confirm each trip has finished loading.' },
  { key: 'dispatch-register', description: 'Dispatch only trips cleared by loading and an issued gate pass.' },
  { key: 'gate-pass', description: 'Issue vehicle exit passes and reconcile returned passes.' },
  { key: 'delivery-register', description: 'Record recipients, delivered quantities and delivery condition.' },
  { key: 'proof-of-delivery', description: 'Review and correct proof-of-delivery records.' },
]

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50'

const deliveryConditions: DeliveryCondition[] = ['Good', 'Damaged', 'Shortage', 'Other']

function localDateString(date = new Date()) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 10)
}

function localTimeString(date = new Date()) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function formatDate(value?: string) {
  if (!value) return '—'
  const date = new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(value.length > 10 ? { hour: '2-digit', minute: '2-digit' } : {}),
    timeZone: value.length > 10 ? undefined : 'UTC',
  }).format(date)
}

function formatMoney(value: string | number) {
  return `৳${Number(value).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function statusBadge(status: string) {
  const tone =
    ['loaded', 'dispatched', 'completed', 'delivered', 'returned'].includes(status)
      ? 'border-success/30 bg-success/10 text-success'
      : ['cancelled', 'damaged', 'shortage'].includes(status)
        ? 'border-destructive/30 bg-destructive/10 text-destructive'
        : ['loading', 'in-transit', 'issued'].includes(status)
          ? 'border-primary/30 bg-primary/10 text-primary'
          : 'border-border bg-muted text-muted-foreground'
  return <Badge variant="outline" className={tone}>{status.replace(/[-_]/g, ' ')}</Badge>
}

function shipmentStatus(booking: Booking) {
  return ['confirmed', 'scheduled', 'in-transit', 'delivered', 'cancelled'].includes(booking.status)
    ? booking.status
    : 'confirmed'
}

function visibleCompanyRecords<T extends { companyId?: string }>(records: T[], userCompanyIds?: string[]) {
  if (!userCompanyIds?.length) return records
  return records.filter((record) => !record.companyId || userCompanyIds.includes(record.companyId))
}

function useLoadingReferences() {
  const { user } = useCurrentUser()
  const companies = useEntityList('companies').filter(
    (company) => (!user?.companyIds.length || user.companyIds.includes(company.id)) && company.isActive,
  )
  const branches = visibleCompanyRecords(useEntityList('branches'), user?.companyIds).filter((branch) => branch.isActive)
  return { user, companies, branches }
}

function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  required,
  disabled,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
  required?: boolean
  disabled?: boolean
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
        <option value="">Select…</option>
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
        onChange={(event) => onChange(event.target.value)}
        required={required}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
      />
    </div>
  )
}

function LoadingDispatchHeader({
  pageKey,
  description,
  actions,
}: {
  pageKey: LoadingDispatchPageKey
  description: string
  actions?: ReactNode
}) {
  return (
    <PageHeader
      title={pageTitles[pageKey]}
      description={description}
      breadcrumbs={[{ label: 'Loading, Dispatch & Delivery', href: '/loading-dispatch/loading-requests' }, { label: pageTitles[pageKey] }]}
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

function BookingRouteLabel({ booking }: { booking: Booking }) {
  return <>{booking.originCity} → {booking.destinationCity}</>
}

function LoadingRequestsPage() {
  const { user } = useLoadingReferences()
  const trips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const routes = visibleCompanyRecords(useEntityList('masterData').filter((record) => record.kind === 'routes'), user?.companyIds)
  const loadingRequests = visibleCompanyRecords(useEntityList('loadingRequests'), user?.companyIds)
  const gatePasses = visibleCompanyRecords(useEntityList('gatePasses'), user?.companyIds)
  const [draft, setDraft] = useState<LoadingRequestDraft>({
    tripId: '',
    scheduledDate: localDateString(),
    scheduledTime: '08:00',
    loadingBay: '',
    supervisor: '',
    notes: '',
  })
  const activeRequests = loadingRequests.filter((request) => request.loadingStatus !== 'cancelled')
  const activeTripIds = new Set(activeRequests.map((request) => request.tripId))
  const plannedTrips = trips.filter((trip) =>
    trip.tripStatus === 'planned' &&
    trip.bookingIds.length > 0 &&
    !activeTripIds.has(trip.id),
  )
  const tripOptions = plannedTrips.map((trip) => ({
    value: trip.id,
    label: `${trip.code} · ${routes.find((route) => route.id === trip.routeId)?.name ?? 'Route unavailable'} · ${formatDate(trip.plannedDate)}`,
  }))

  const createRequest = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trip = plannedTrips.find((item) => item.id === draft.tripId)
    if (!trip) {
      toast.error('Choose an active planned trip.')
      return
    }
    if (!draft.loadingBay.trim() || !draft.supervisor.trim()) {
      toast.error('Enter a loading bay and supervisor.')
      return
    }
    const tripBookings = trip.bookingIds
      .map((id) => repositories.bookings.get(id))
      .filter((booking): booking is Booking => Boolean(booking))
    if (tripBookings.length !== trip.bookingIds.length || tripBookings.some((booking) =>
      booking.tripId !== trip.id || shipmentStatus(booking) !== 'scheduled',
    )) {
      toast.error('All trip bookings must still be assigned and scheduled before loading can be requested.')
      return
    }
    const request = repositories.loadingRequests.create({
      companyId: trip.companyId,
      branchId: trip.branchId,
      tripId: trip.id,
      bookingIds: trip.bookingIds,
      scheduledDate: draft.scheduledDate,
      scheduledTime: draft.scheduledTime,
      loadingBay: draft.loadingBay.trim(),
      supervisor: draft.supervisor.trim(),
      loadingStatus: 'requested',
      notes: draft.notes.trim(),
    })
    if (!request) {
      toast.error('The loading request could not be saved.')
      return
    }
    toast.success(`Loading request ${request.code} created.`)
    setDraft({
      tripId: '',
      scheduledDate: localDateString(),
      scheduledTime: '08:00',
      loadingBay: '',
      supervisor: '',
      notes: '',
    })
  }

  const updateLoadingStatus = (request: LoadingRequest, status: LoadingRequestStatus) => {
    const trip = trips.find((item) => item.id === request.tripId)
    if (!trip || trip.tripStatus !== 'planned') {
      toast.error('Loading can only be changed while its trip is planned.')
      return
    }
    if (status === 'loaded') {
      const linkedBookings = request.bookingIds.map((id) => repositories.bookings.get(id))
      if (linkedBookings.some((booking) => !booking || booking.tripId !== trip.id || shipmentStatus(booking) !== 'scheduled')) {
        toast.error('A linked booking is no longer scheduled on this trip.')
        return
      }
    }
    if (status === 'cancelled' && gatePasses.some((pass) => pass.tripId === trip.id && pass.gateStatus === 'issued')) {
      toast.error('Void the issued gate pass before cancelling this loading request.')
      return
    }
    const patch = status === 'loading'
      ? { loadingStatus: status, startedAt: new Date().toISOString() }
      : status === 'loaded'
        ? { loadingStatus: status, completedAt: new Date().toISOString() }
        : { loadingStatus: status }
    const updated = repositories.loadingRequests.update(request.id, patch)
    if (!updated) {
      toast.error('The loading request could not be updated.')
      return
    }
    toast.success(`${request.code}: ${status === 'loading' ? 'loading started' : status === 'loaded' ? 'loading completed' : 'request cancelled'}.`)
  }

  const columns: Column<LoadingRequest>[] = [
    { key: 'code', header: 'Request no.', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    {
      key: 'trip',
      header: 'Trip / route',
      value: (row) => `${trips.find((trip) => trip.id === row.tripId)?.code ?? ''} ${routes.find((route) => route.id === trips.find((trip) => trip.id === row.tripId)?.routeId)?.name ?? ''}`,
      cell: (row) => {
        const trip = trips.find((item) => item.id === row.tripId)
        return <div><p className="font-mono font-medium">{trip?.code ?? 'Trip unavailable'}</p><p className="text-xs text-muted-foreground">{routes.find((route) => route.id === trip?.routeId)?.name ?? 'Route unavailable'}</p></div>
      },
    },
    { key: 'slot', header: 'Loading slot', value: (row) => `${row.scheduledDate} ${row.scheduledTime}`, sortable: true, cell: (row) => <div>{formatDate(row.scheduledDate)}<p className="text-xs text-muted-foreground">{row.scheduledTime} · {row.loadingBay}</p></div> },
    { key: 'bookings', header: 'Bookings', value: (row) => String(row.bookingIds.length), cell: (row) => <div>{row.bookingIds.length}<p className="text-xs text-muted-foreground">{row.bookingIds.map((id) => bookings.find((booking) => booking.id === id)?.code).filter(Boolean).join(', ')}</p></div> },
    { key: 'supervisor', header: 'Supervisor', value: (row) => row.supervisor, cell: (row) => row.supervisor },
    { key: 'status', header: 'Loading status', value: (row) => row.loadingStatus, cell: (row) => statusBadge(row.loadingStatus) },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.loadingStatus === 'requested' ? <Button size="sm" onClick={() => updateLoadingStatus(row, 'loading')}>Start loading</Button> : null}
          {row.loadingStatus === 'loading' ? <Button size="sm" onClick={() => updateLoadingStatus(row, 'loaded')}><CheckCircle2Icon data-icon="inline-start" />Mark loaded</Button> : null}
          {row.loadingStatus === 'requested' || row.loadingStatus === 'loading' || row.loadingStatus === 'loaded' ? (
            <Button size="sm" variant="outline" onClick={() => updateLoadingStatus(row, 'cancelled')}><XIcon data-icon="inline-start" />Cancel</Button>
          ) : null}
        </div>
      ),
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <LoadingDispatchHeader pageKey="loading-requests" description="Reserve loading slots for planned trips, record loading progress and release trips only after cargo is confirmed loaded." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Awaiting loading" value={activeRequests.filter((request) => request.loadingStatus === 'requested').length} note="Requests booked into a loading slot" icon={<Clock3Icon />} />
        <MetricCard label="Loading now" value={activeRequests.filter((request) => request.loadingStatus === 'loading').length} note="Loading activities in progress" icon={<PackageCheckIcon />} />
        <MetricCard label="Loaded trips" value={activeRequests.filter((request) => request.loadingStatus === 'loaded').length} note="Ready for gate pass clearance" icon={<CheckCircle2Icon />} />
        <MetricCard label="Trips awaiting a slot" value={plannedTrips.length} note="Planned trips with scheduled bookings" icon={<TruckIcon />} />
      </div>
      <Card>
        <CardHeader><CardTitle>Request a loading slot</CardTitle><CardDescription>One loading request is maintained per planned trip; cancelled requests can be recreated.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={createRequest} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <SelectField id="loading-trip" label="Planned trip" value={draft.tripId} required onChange={(tripId) => {
              const trip = plannedTrips.find((item) => item.id === tripId)
              setDraft((current) => ({ ...current, tripId, scheduledDate: trip?.plannedDate ?? current.scheduledDate }))
            }} options={tripOptions} />
            <TextField id="loading-date" label="Loading date" type="date" value={draft.scheduledDate} required onChange={(scheduledDate) => setDraft((current) => ({ ...current, scheduledDate }))} />
            <TextField id="loading-time" label="Loading time" type="time" value={draft.scheduledTime} required onChange={(scheduledTime) => setDraft((current) => ({ ...current, scheduledTime }))} />
            <TextField id="loading-bay" label="Loading bay / dock" value={draft.loadingBay} required onChange={(loadingBay) => setDraft((current) => ({ ...current, loadingBay }))} placeholder="Dock A" />
            <TextField id="loading-supervisor" label="Loading supervisor" value={draft.supervisor} required onChange={(supervisor) => setDraft((current) => ({ ...current, supervisor }))} />
            <div className="space-y-2 sm:col-span-2 xl:col-span-3">
              <Label htmlFor="loading-notes">Loading instructions</Label>
              <Textarea id="loading-notes" value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Cargo handling instructions, seals, or inspection notes" />
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2 xl:col-span-3">
              <Button type="submit" disabled={tripOptions.length === 0}><PlusIcon data-icon="inline-start" />Create loading request</Button>
              <Button nativeButton={false} variant="outline" render={<Link href="/routes-trips/trip-register" />}>Trip Register<ArrowUpRightIcon data-icon="inline-end" /></Button>
            </div>
            {tripOptions.length === 0 ? <p className="text-sm text-muted-foreground sm:col-span-2 xl:col-span-3">Schedule a trip with confirmed bookings before requesting loading.</p> : null}
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Loading request register</CardTitle><CardDescription>Move a request from Requested to Loading to Loaded; loaded trips become eligible for gate pass issuance.</CardDescription></CardHeader>
        <CardContent><DataTable rows={loadingRequests} columns={columns} exportName="loading-requests" searchPlaceholder="Search loading requests…" emptyTitle="No loading requests" emptyDescription="Create a loading slot for a planned trip to begin." /></CardContent>
      </Card>
    </div>
  )
}

function DispatchRegisterPage() {
  const { user } = useLoadingReferences()
  const trips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const drivers = visibleCompanyRecords(useEntityList('drivers'), user?.companyIds)
  const routes = visibleCompanyRecords(useEntityList('masterData').filter((record) => record.kind === 'routes'), user?.companyIds)
  const loadingRequests = visibleCompanyRecords(useEntityList('loadingRequests'), user?.companyIds)
  const gatePasses = visibleCompanyRecords(useEntityList('gatePasses'), user?.companyIds)
  const dispatchRecords = visibleCompanyRecords(useEntityList('dispatchRecords'), user?.companyIds)
  const dispatchedTripIds = new Set(dispatchRecords.map((record) => record.tripId))
  const dispatchableTrips = trips.filter((trip) =>
    trip.tripStatus === 'planned' &&
    !dispatchedTripIds.has(trip.id) &&
    loadingRequests.some((request) => request.tripId === trip.id && request.loadingStatus === 'loaded') &&
    gatePasses.some((pass) => pass.tripId === trip.id && pass.gateStatus === 'issued'),
  )
  const [draft, setDraft] = useState<DispatchDraft>({
    tripId: '',
    dispatchDate: localDateString(),
    dispatchTime: localTimeString(),
    dispatchLocation: '',
    odometerKm: '',
    notes: '',
  })
  const selectedTrip = dispatchableTrips.find((trip) => trip.id === draft.tripId)
  const selectedRoute = routes.find((route) => route.id === selectedTrip?.routeId)
  const originLocation = useEntityList('masterData').find((location) => location.id === selectedRoute?.originLocationId)
  const dispatchOptions = dispatchableTrips.map((trip) => ({
    value: trip.id,
    label: `${trip.code} · ${routes.find((route) => route.id === trip.routeId)?.name ?? 'Route unavailable'} · ${formatDate(trip.plannedDate)}`,
  }))

  const dispatchTrip = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trip = dispatchableTrips.find((item) => item.id === draft.tripId)
    if (!trip) {
      toast.error('Choose a trip with completed loading and an issued gate pass.')
      return
    }
    const vehicle = vehicles.find((item) => item.id === trip.vehicleId)
    const driver = drivers.find((item) => item.id === trip.driverId)
    if (!vehicle?.isActive || vehicle.operationalStatus !== 'available' || !driver?.isActive) {
      toast.error('The assigned vehicle or driver is no longer available for dispatch.')
      return
    }
    const request = loadingRequests.find((item) => item.tripId === trip.id && item.loadingStatus === 'loaded')
    const gatePass = gatePasses.find((item) => item.tripId === trip.id && item.gateStatus === 'issued')
    const linkedBookings = trip.bookingIds.map((id) => repositories.bookings.get(id))
    if (!request || !gatePass || linkedBookings.some((booking) =>
      !booking || booking.tripId !== trip.id || shipmentStatus(booking) !== 'scheduled',
    )) {
      toast.error('The trip, loading request, gate pass or linked booking changed. Refresh and verify dispatch readiness.')
      return
    }
    if (dispatchRecords.some((record) => record.tripId === trip.id)) {
      toast.error('A dispatch record already exists for this trip.')
      return
    }
    const dispatchDateTime = new Date(`${draft.dispatchDate}T${draft.dispatchTime}:00`)
    if (Number.isNaN(dispatchDateTime.getTime())) {
      toast.error('Enter a valid dispatch date and time.')
      return
    }
    const dispatchLocation = draft.dispatchLocation.trim() || linkedBookings[0]?.originCity || ''
    const record = repositories.dispatchRecords.create({
      companyId: trip.companyId,
      branchId: trip.branchId,
      tripId: trip.id,
      loadingRequestId: request.id,
      gatePassId: gatePass.id,
      dispatchDate: draft.dispatchDate,
      dispatchTime: draft.dispatchTime,
      dispatchLocation,
      odometerKm: draft.odometerKm.trim(),
      notes: draft.notes.trim(),
    })
    if (!record) {
      toast.error('The dispatch record could not be created.')
      return
    }
    const updatedTrip = repositories.trips.update(trip.id, { tripStatus: 'in-transit' })
    if (!updatedTrip) {
      toast.error(`${record.code} was recorded, but the trip status could not be updated.`)
      return
    }
    for (const booking of linkedBookings) {
      if (!booking) continue
      repositories.bookings.update(booking.id, {
        status: 'in-transit',
        actualPickupAt: dispatchDateTime.toISOString(),
        currentLocation: dispatchLocation,
        trackingEvents: [
          ...(booking.trackingEvents ?? []),
          {
            id: `trk_${crypto.randomUUID().slice(0, 8)}`,
            status: 'in-transit',
            location: dispatchLocation,
            note: `Dispatched on ${record.code}; gate pass ${gatePass.code}.`,
            occurredAt: dispatchDateTime.toISOString(),
            actor: user?.name ?? 'System',
          },
        ],
      })
    }
    toast.success(`${record.code}: ${trip.code} dispatched.`)
    setDraft({
      tripId: '',
      dispatchDate: localDateString(),
      dispatchTime: localTimeString(),
      dispatchLocation: '',
      odometerKm: '',
      notes: '',
    })
  }

  const columns: Column<DispatchRecord>[] = [
    { key: 'code', header: 'Dispatch no.', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'trip', header: 'Trip / route', value: (row) => `${trips.find((trip) => trip.id === row.tripId)?.code ?? ''} ${routes.find((route) => route.id === trips.find((trip) => trip.id === row.tripId)?.routeId)?.name ?? ''}`, cell: (row) => {
      const trip = trips.find((item) => item.id === row.tripId)
      return <div><p className="font-mono font-medium">{trip?.code ?? 'Trip unavailable'}</p><p className="text-xs text-muted-foreground">{routes.find((route) => route.id === trip?.routeId)?.name ?? 'Route unavailable'}</p></div>
    } },
    { key: 'date', header: 'Dispatch time', value: (row) => `${row.dispatchDate} ${row.dispatchTime}`, sortable: true, cell: (row) => <div>{formatDate(row.dispatchDate)}<p className="text-xs text-muted-foreground">{row.dispatchTime} · {row.dispatchLocation}</p></div> },
    { key: 'vehicle', header: 'Vehicle', value: (row) => {
      const trip = trips.find((item) => item.id === row.tripId)
      return vehicles.find((vehicle) => vehicle.id === trip?.vehicleId)?.registrationNumber ?? ''
    }, cell: (row) => {
      const trip = trips.find((item) => item.id === row.tripId)
      return vehicles.find((vehicle) => vehicle.id === trip?.vehicleId)?.registrationNumber ?? 'Unavailable'
    } },
    { key: 'gate', header: 'Gate pass', value: (row) => row.gatePassId, cell: (row) => gatePasses.find((pass) => pass.id === row.gatePassId)?.code ?? 'Unavailable' },
    { key: 'status', header: 'Status', value: (row) => trips.find((trip) => trip.id === row.tripId)?.tripStatus ?? 'unknown', cell: (row) => statusBadge(trips.find((trip) => trip.id === row.tripId)?.tripStatus ?? 'unknown') },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <LoadingDispatchHeader pageKey="dispatch-register" description="Record the actual vehicle exit and dispatch linked shipments only after loading is complete and security has issued a gate pass." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Dispatch-ready trips" value={dispatchableTrips.length} note="Loaded and cleared by security" icon={<TruckIcon />} />
        <MetricCard label="Dispatched trips" value={dispatchRecords.length} note="Dispatch documents recorded" icon={<ClipboardCheckIcon />} />
        <MetricCard label="Shipments in transit" value={bookings.filter((booking) => shipmentStatus(booking) === 'in-transit').length} note="Active shipment records" icon={<PackageCheckIcon />} />
      </div>
      <Card>
        <CardHeader><CardTitle>Dispatch a trip</CardTitle><CardDescription>Dispatching changes the trip and all linked bookings to In transit and adds a tracking event.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={dispatchTrip} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <SelectField id="dispatch-trip" label="Dispatch-ready trip" value={draft.tripId} required onChange={(tripId) => setDraft((current) => ({
              ...current,
              tripId,
              dispatchLocation: originLocation?.city ?? '',
            }))} options={dispatchOptions} />
            <TextField id="dispatch-date" label="Dispatch date" type="date" value={draft.dispatchDate} required onChange={(dispatchDate) => setDraft((current) => ({ ...current, dispatchDate }))} />
            <TextField id="dispatch-time" label="Dispatch time" type="time" value={draft.dispatchTime} required onChange={(dispatchTime) => setDraft((current) => ({ ...current, dispatchTime }))} />
            <TextField id="dispatch-location" label="Dispatch location" value={draft.dispatchLocation} required onChange={(dispatchLocation) => setDraft((current) => ({ ...current, dispatchLocation }))} placeholder="Origin gate / depot" />
            <TextField id="dispatch-odometer" label="Odometer at exit (km)" type="number" min="0" step="0.1" value={draft.odometerKm} onChange={(odometerKm) => setDraft((current) => ({ ...current, odometerKm }))} />
            <div className="space-y-2 sm:col-span-2 xl:col-span-3">
              <Label htmlFor="dispatch-notes">Dispatch notes</Label>
              <Textarea id="dispatch-notes" value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Security checks, seal verification or departure notes" />
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-3">
              <Button type="submit" disabled={dispatchableTrips.length === 0}><TruckIcon data-icon="inline-start" />Confirm dispatch</Button>
              <Button nativeButton={false} variant="outline" render={<Link href="/loading-dispatch/loading-requests" />}>Loading requests<ArrowUpRightIcon data-icon="inline-end" /></Button>
              <Button nativeButton={false} variant="outline" render={<Link href="/loading-dispatch/gate-pass" />}>Gate passes<ArrowUpRightIcon data-icon="inline-end" /></Button>
            </div>
            {dispatchableTrips.length === 0 ? <p className="text-sm text-muted-foreground sm:col-span-2 xl:col-span-3">Complete a Loading Request and issue a Gate Pass for a planned trip before dispatch.</p> : null}
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Dispatch register</CardTitle><CardDescription>Every dispatch references its loading request and security gate pass.</CardDescription></CardHeader>
        <CardContent><DataTable rows={dispatchRecords} columns={columns} exportName="dispatch-register" searchPlaceholder="Search dispatches…" emptyTitle="No dispatches recorded" emptyDescription="Trips will appear here after the loading and gate-pass checks are complete." /></CardContent>
      </Card>
    </div>
  )
}

function GatePassPage() {
  const { user } = useLoadingReferences()
  const trips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds)
  const loadingRequests = visibleCompanyRecords(useEntityList('loadingRequests'), user?.companyIds)
  const gatePasses = visibleCompanyRecords(useEntityList('gatePasses'), user?.companyIds)
  const dispatchRecords = visibleCompanyRecords(useEntityList('dispatchRecords'), user?.companyIds)
  const [draft, setDraft] = useState<GatePassDraft>({
    loadingRequestId: '',
    issueDate: localDateString(),
    exitTime: localTimeString(),
    securityOfficer: '',
    sealNumber: '',
    notes: '',
  })
  const eligibleRequests = loadingRequests.filter((request) =>
    request.loadingStatus === 'loaded' &&
    trips.some((trip) => trip.id === request.tripId && trip.tripStatus === 'planned') &&
    !gatePasses.some((pass) => pass.tripId === request.tripId && pass.gateStatus !== 'cancelled'),
  )
  const requestOptions = eligibleRequests.map((request) => {
    const trip = trips.find((item) => item.id === request.tripId)
    return {
      value: request.id,
      label: `${trip?.code ?? 'Trip'} · ${request.code} · ${formatDate(request.scheduledDate)} · ${request.loadingBay}`,
    }
  })

  const issuePass = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const request = eligibleRequests.find((item) => item.id === draft.loadingRequestId)
    const trip = trips.find((item) => item.id === request?.tripId)
    if (!request || !trip || trip.tripStatus !== 'planned' || request.loadingStatus !== 'loaded') {
      toast.error('Choose a loaded request for a planned trip.')
      return
    }
    if (!draft.securityOfficer.trim()) {
      toast.error('Enter the security officer issuing the pass.')
      return
    }
    if (gatePasses.some((pass) => pass.tripId === trip.id && pass.gateStatus !== 'cancelled')) {
      toast.error('A gate pass already exists for this trip.')
      return
    }
    const pass = repositories.gatePasses.create({
      companyId: trip.companyId,
      branchId: trip.branchId,
      tripId: trip.id,
      loadingRequestId: request.id,
      issueDate: draft.issueDate,
      exitTime: draft.exitTime,
      securityOfficer: draft.securityOfficer.trim(),
      sealNumber: draft.sealNumber.trim(),
      gateStatus: 'issued',
      notes: draft.notes.trim(),
    })
    if (!pass) {
      toast.error('The gate pass could not be issued.')
      return
    }
    toast.success(`Gate pass ${pass.code} issued for ${trip.code}.`)
    setDraft({
      loadingRequestId: '',
      issueDate: localDateString(),
      exitTime: localTimeString(),
      securityOfficer: '',
      sealNumber: '',
      notes: '',
    })
  }

  const updatePass = (pass: GatePass, status: GatePass['gateStatus']) => {
    const trip = trips.find((item) => item.id === pass.tripId)
    const hasDispatched = dispatchRecords.some((record) => record.tripId === pass.tripId)
    if (status === 'returned' && (!trip || trip.tripStatus !== 'completed')) {
      toast.error('Mark the gate pass returned after the trip is completed.')
      return
    }
    if (status === 'cancelled' && (hasDispatched || trip?.tripStatus !== 'planned')) {
      toast.error('A gate pass can only be voided before trip dispatch.')
      return
    }
    const updated = repositories.gatePasses.update(pass.id, {
      gateStatus: status,
      ...(status === 'returned' ? { returnedAt: new Date().toISOString() } : {}),
    })
    if (!updated) {
      toast.error('The gate pass could not be updated.')
      return
    }
    toast.success(`${pass.code} ${status === 'returned' ? 'marked returned' : 'voided'}.`)
  }

  const columns: Column<GatePass>[] = [
    { key: 'code', header: 'Pass no.', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'trip', header: 'Trip', value: (row) => trips.find((trip) => trip.id === row.tripId)?.code ?? '', cell: (row) => trips.find((trip) => trip.id === row.tripId)?.code ?? 'Trip unavailable' },
    { key: 'issue', header: 'Issue date / exit', value: (row) => `${row.issueDate} ${row.exitTime}`, sortable: true, cell: (row) => <div>{formatDate(row.issueDate)}<p className="text-xs text-muted-foreground">{row.exitTime}</p></div> },
    { key: 'security', header: 'Security officer', value: (row) => row.securityOfficer, cell: (row) => row.securityOfficer },
    { key: 'seal', header: 'Seal no.', value: (row) => row.sealNumber, cell: (row) => row.sealNumber || '—' },
    { key: 'status', header: 'Pass status', value: (row) => row.gateStatus, cell: (row) => statusBadge(row.gateStatus) },
    { key: 'actions', header: 'Actions', cell: (row) => (
      <div className="flex flex-wrap gap-1">
        {row.gateStatus === 'issued' && trips.find((trip) => trip.id === row.tripId)?.tripStatus === 'completed' ? <Button size="sm" onClick={() => updatePass(row, 'returned')}>Mark returned</Button> : null}
        {row.gateStatus === 'issued' && trips.find((trip) => trip.id === row.tripId)?.tripStatus === 'planned' ? <Button size="sm" variant="outline" onClick={() => updatePass(row, 'cancelled')}><XIcon data-icon="inline-start" />Void pass</Button> : null}
      </div>
    ) },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <LoadingDispatchHeader pageKey="gate-pass" description="Issue a controlled vehicle exit pass after cargo loading has been confirmed, then reconcile the pass after the trip returns." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Eligible for gate pass" value={eligibleRequests.length} note="Loaded requests awaiting security clearance" icon={<ShieldCheckIcon />} />
        <MetricCard label="Issued" value={gatePasses.filter((pass) => pass.gateStatus === 'issued').length} note="Passes issued and not yet reconciled" icon={<FileCheck2Icon />} />
        <MetricCard label="Returned / voided" value={gatePasses.filter((pass) => pass.gateStatus !== 'issued').length} note="Passes reconciled or cancelled" icon={<CheckCircle2Icon />} />
      </div>
      <Card>
        <CardHeader><CardTitle>Issue a gate pass</CardTitle><CardDescription>Only a loaded request for a planned trip can receive an exit pass.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={issuePass} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <SelectField id="gate-loading-request" label="Loaded request" value={draft.loadingRequestId} required onChange={(loadingRequestId) => setDraft((current) => ({ ...current, loadingRequestId }))} options={requestOptions} />
            <TextField id="gate-issue-date" label="Issue date" type="date" value={draft.issueDate} required onChange={(issueDate) => setDraft((current) => ({ ...current, issueDate }))} />
            <TextField id="gate-exit-time" label="Planned exit time" type="time" value={draft.exitTime} required onChange={(exitTime) => setDraft((current) => ({ ...current, exitTime }))} />
            <TextField id="gate-security-officer" label="Security officer" value={draft.securityOfficer} required onChange={(securityOfficer) => setDraft((current) => ({ ...current, securityOfficer }))} />
            <TextField id="gate-seal-number" label="Seal number" value={draft.sealNumber} onChange={(sealNumber) => setDraft((current) => ({ ...current, sealNumber }))} />
            <div className="space-y-2 sm:col-span-2 xl:col-span-3">
              <Label htmlFor="gate-notes">Security checks / notes</Label>
              <Textarea id="gate-notes" value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Inspection results, cargo seals or security instructions" />
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-3">
              <Button type="submit" disabled={requestOptions.length === 0}><ShieldCheckIcon data-icon="inline-start" />Issue gate pass</Button>
              <Button nativeButton={false} variant="outline" render={<Link href="/loading-dispatch/dispatch-register" />}>Dispatch register<ArrowUpRightIcon data-icon="inline-end" /></Button>
            </div>
            {requestOptions.length === 0 ? <p className="text-sm text-muted-foreground sm:col-span-2 xl:col-span-3">Complete a loading request before issuing a gate pass.</p> : null}
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Gate pass register</CardTitle><CardDescription>Voiding a pass is allowed before dispatch; returned passes are recorded after trip completion.</CardDescription></CardHeader>
        <CardContent><DataTable rows={gatePasses} columns={columns} exportName="gate-pass-register" searchPlaceholder="Search gate passes…" emptyTitle="No gate passes issued" emptyDescription="Eligible gate passes appear after a loading request is marked Loaded." /></CardContent>
      </Card>
    </div>
  )
}

function DeliveryRegisterPage() {
  const { user } = useLoadingReferences()
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const proofRecords = visibleCompanyRecords(useEntityList('proofOfDeliveries'), user?.companyIds)
  const trips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds)
  const companies = useEntityList('companies')
  const branches = useEntityList('branches')
  const eligibleBookings = bookings.filter((booking) =>
    shipmentStatus(booking) === 'in-transit' &&
    !booking.proofOfDeliveryId &&
    !proofRecords.some((proof) => proof.bookingId === booking.id),
  )
  const [draft, setDraft] = useState<DeliveryDraft>({
    bookingId: '',
    deliveryDate: localDateString(),
    deliveryTime: localTimeString(),
    receiverName: '',
    receiverPhone: '',
    deliveryCondition: 'Good',
    deliveredPackageCount: '',
    proofReference: '',
    notes: '',
  })
  const selectedBooking = eligibleBookings.find((booking) => booking.id === draft.bookingId)
  const bookingOptions = eligibleBookings.map((booking) => ({
    value: booking.id,
    label: `${booking.code} · ${booking.customerName} · ${booking.originCity} → ${booking.destinationCity}`,
  }))

  const recordDelivery = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const booking = eligibleBookings.find((item) => item.id === draft.bookingId)
    if (!booking || shipmentStatus(booking) !== 'in-transit') {
      toast.error('Choose a shipment that is currently in transit.')
      return
    }
    const deliveredPackageCount = Number(draft.deliveredPackageCount)
    if (!Number.isInteger(deliveredPackageCount) || deliveredPackageCount < 0 || deliveredPackageCount > booking.packageCount) {
      toast.error(`Delivered packages must be a whole number between 0 and ${booking.packageCount}.`)
      return
    }
    if (!draft.receiverName.trim() || !draft.proofReference.trim()) {
      toast.error('Enter the receiving person and a proof reference before confirming delivery.')
      return
    }
    if (proofRecords.some((proof) => proof.bookingId === booking.id)) {
      toast.error('A proof-of-delivery record already exists for this booking.')
      return
    }
    const deliveredAt = new Date(`${draft.deliveryDate}T${draft.deliveryTime}:00`)
    if (Number.isNaN(deliveredAt.getTime())) {
      toast.error('Enter a valid delivery date and time.')
      return
    }
    const proof = repositories.proofOfDeliveries.create({
      companyId: booking.companyId,
      branchId: booking.branchId,
      bookingId: booking.id,
      ...(booking.tripId ? { tripId: booking.tripId } : {}),
      deliveryDate: draft.deliveryDate,
      deliveredAt: deliveredAt.toISOString(),
      receiverName: draft.receiverName.trim(),
      receiverPhone: draft.receiverPhone.trim(),
      deliveryCondition: draft.deliveryCondition,
      deliveredPackageCount,
      proofReference: draft.proofReference.trim(),
      notes: draft.notes.trim(),
    })
    if (!proof) {
      toast.error('Proof of delivery could not be recorded.')
      return
    }
    const current = repositories.bookings.get(booking.id)
    if (!current) {
      toast.error(`${proof.code} was created, but the booking is no longer available.`)
      return
    }
    const updated = repositories.bookings.update(booking.id, {
      status: 'delivered',
      actualDeliveryAt: deliveredAt.toISOString(),
      proofOfDeliveryId: proof.id,
      deliveryReceivedBy: proof.receiverName,
      deliveryNotes: `POD ${proof.code}: ${proof.proofReference}${proof.notes ? ` · ${proof.notes}` : ''}`,
      currentLocation: booking.destinationCity,
      trackingEvents: [
        ...(current.trackingEvents ?? []),
        {
          id: `trk_${crypto.randomUUID().slice(0, 8)}`,
          status: 'delivered',
          location: booking.destinationCity,
          note: `Received by ${proof.receiverName}; ${proof.deliveredPackageCount}/${booking.packageCount} packages; POD ${proof.code}.`,
          occurredAt: deliveredAt.toISOString(),
          actor: user?.name ?? 'System',
        },
      ],
    })
    if (!updated) {
      toast.error(`${proof.code} was recorded, but the booking status could not be updated.`)
      return
    }
    toast.success(`${booking.code} delivered and POD ${proof.code} recorded.`)
    setDraft({
      bookingId: '',
      deliveryDate: localDateString(),
      deliveryTime: localTimeString(),
      receiverName: '',
      receiverPhone: '',
      deliveryCondition: 'Good',
      deliveredPackageCount: '',
      proofReference: '',
      notes: '',
    })
  }

  const columns: Column<Booking>[] = [
    { key: 'code', header: 'Booking ref', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'customer', header: 'Customer', value: (row) => row.customerName, sortable: true, cell: (row) => <div>{row.customerName}<p className="text-xs text-muted-foreground">{row.customerPhone}</p></div> },
    { key: 'route', header: 'Delivery route', value: (row) => `${row.originCity} ${row.destinationCity}`, sortable: true, cell: (row) => <BookingRouteLabel booking={row} /> },
    { key: 'trip', header: 'Trip', value: (row) => trips.find((trip) => trip.id === row.tripId)?.code ?? '', cell: (row) => row.tripId ? trips.find((trip) => trip.id === row.tripId)?.code ?? 'Trip unavailable' : 'Standalone shipment' },
    { key: 'destination', header: 'Destination / ETA', value: (row) => `${row.destinationCity} ${row.deliveryDate}`, cell: (row) => <div>{row.deliveryAddress}<p className="text-xs text-muted-foreground">{row.destinationCity} · ETA {formatDate(row.deliveryDate)}</p></div> },
    { key: 'packages', header: 'Packages', value: (row) => row.packageCount, cell: (row) => `${row.packageCount} · ${row.weightKg.toLocaleString()} kg` },
    { key: 'actions', header: 'Actions', cell: (row) => <Button size="sm" variant="outline" onClick={() => setDraft((current) => ({
      ...current,
      bookingId: row.id,
      deliveredPackageCount: String(row.packageCount),
    }))}>Record delivery</Button> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <LoadingDispatchHeader pageKey="delivery-register" description="Confirm receipt of in-transit shipments with recipient, delivered quantity, condition and proof reference." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Awaiting delivery" value={eligibleBookings.length} note="Shipments currently in transit" icon={<TruckIcon />} />
        <MetricCard label="Delivered today" value={bookings.filter((booking) => shipmentStatus(booking) === 'delivered' && booking.actualDeliveryAt?.slice(0, 10) === localDateString()).length} note="Confirmed deliveries today" icon={<CheckCircle2Icon />} />
        <MetricCard label="Proof records" value={proofRecords.length} note="Delivery records with a POD reference" icon={<FileCheck2Icon />} />
      </div>
      <Card>
        <CardHeader><CardTitle>Confirm delivery</CardTitle><CardDescription>Saving creates a Proof of Delivery record and updates the linked booking and trip workflow.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={recordDelivery} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <SelectField id="delivery-booking" label="In-transit booking" value={draft.bookingId} required onChange={(bookingId) => {
              const booking = eligibleBookings.find((item) => item.id === bookingId)
              setDraft((current) => ({ ...current, bookingId, deliveredPackageCount: booking ? String(booking.packageCount) : '' }))
            }} options={bookingOptions} />
            <TextField id="delivery-date" label="Delivery date" type="date" value={draft.deliveryDate} required onChange={(deliveryDate) => setDraft((current) => ({ ...current, deliveryDate }))} />
            <TextField id="delivery-time" label="Delivery time" type="time" value={draft.deliveryTime} required onChange={(deliveryTime) => setDraft((current) => ({ ...current, deliveryTime }))} />
            <TextField id="delivery-receiver-name" label="Received by" value={draft.receiverName} required onChange={(receiverName) => setDraft((current) => ({ ...current, receiverName }))} />
            <TextField id="delivery-receiver-phone" label="Receiver mobile" value={draft.receiverPhone} onChange={(receiverPhone) => setDraft((current) => ({ ...current, receiverPhone }))} placeholder="Optional" />
            <TextField id="delivery-packages" label={`Packages delivered${selectedBooking ? ` (of ${selectedBooking.packageCount})` : ''}`} type="number" min="0" max={selectedBooking ? String(selectedBooking.packageCount) : undefined} step="1" value={draft.deliveredPackageCount} required onChange={(deliveredPackageCount) => setDraft((current) => ({ ...current, deliveredPackageCount }))} />
            <SelectField id="delivery-condition" label="Delivery condition" value={draft.deliveryCondition} onChange={(value) => setDraft((current) => ({ ...current, deliveryCondition: value as DeliveryCondition }))} options={deliveryConditions.map((condition) => ({ value: condition, label: condition }))} />
            <TextField id="delivery-proof-reference" label="POD / receipt reference" value={draft.proofReference} required onChange={(proofReference) => setDraft((current) => ({ ...current, proofReference }))} placeholder="Signed POD no. or receipt reference" />
            <div className="space-y-2 sm:col-span-2 xl:col-span-3">
              <Label htmlFor="delivery-notes">Delivery notes</Label>
              <Textarea id="delivery-notes" value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Condition, shortages, recipient remarks or other delivery details" />
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-3">
              <Button type="submit" disabled={eligibleBookings.length === 0}><CheckCircle2Icon data-icon="inline-start" />Confirm delivery</Button>
              <Button nativeButton={false} variant="outline" render={<Link href="/loading-dispatch/proof-of-delivery" />}>View proof register<ArrowUpRightIcon data-icon="inline-end" /></Button>
            </div>
            {eligibleBookings.length === 0 ? <p className="text-sm text-muted-foreground sm:col-span-2 xl:col-span-3">No shipments are currently awaiting delivery confirmation.</p> : null}
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Shipments awaiting delivery</CardTitle><CardDescription>Trip-linked deliveries must be completed here so the Proof of Delivery and trip status stay synchronized.</CardDescription></CardHeader>
        <CardContent><DataTable rows={eligibleBookings} columns={columns} exportName="delivery-register" searchPlaceholder="Search in-transit shipments…" emptyTitle="No deliveries pending" emptyDescription="In-transit shipments will appear here." /></CardContent>
      </Card>
      <p className="sr-only">{companies.length} companies · {branches.length} branches</p>
    </div>
  )
}

function ProofOfDeliveryPage() {
  const { user } = useLoadingReferences()
  const proofRecords = visibleCompanyRecords(useEntityList('proofOfDeliveries'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const trips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<ProofDraft>({
    bookingId: '',
    deliveryDate: localDateString(),
    deliveryTime: localTimeString(),
    receiverName: '',
    receiverPhone: '',
    deliveryCondition: 'Good',
    deliveredPackageCount: '',
    proofReference: '',
    notes: '',
  })
  const editingProof = proofRecords.find((proof) => proof.id === editingId)

  const editProof = (proof: ProofOfDelivery) => {
    const deliveredAt = new Date(proof.deliveredAt)
    setEditingId(proof.id)
    setDraft({
      bookingId: proof.bookingId,
      deliveryDate: localDateString(deliveredAt),
      deliveryTime: localTimeString(deliveredAt),
      receiverName: proof.receiverName,
      receiverPhone: proof.receiverPhone,
      deliveryCondition: proof.deliveryCondition,
      deliveredPackageCount: String(proof.deliveredPackageCount),
      proofReference: proof.proofReference,
      notes: proof.notes,
    })
    document.getElementById('pod-edit-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const saveProof = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!editingProof) {
      toast.error('Choose an existing proof record to edit from the register.')
      return
    }
    const booking = bookings.find((item) => item.id === editingProof.bookingId)
    const deliveredPackageCount = Number(draft.deliveredPackageCount)
    if (!booking || !draft.receiverName.trim() || !draft.proofReference.trim()) {
      toast.error('Receiver and proof reference are required.')
      return
    }
    if (!Number.isInteger(deliveredPackageCount) || deliveredPackageCount < 0 || deliveredPackageCount > booking.packageCount) {
      toast.error(`Delivered packages must be a whole number between 0 and ${booking.packageCount}.`)
      return
    }
    const deliveredAt = new Date(`${draft.deliveryDate}T${draft.deliveryTime}:00`)
    if (Number.isNaN(deliveredAt.getTime())) {
      toast.error('Enter a valid delivery date and time.')
      return
    }
    const patch = {
      deliveryDate: draft.deliveryDate,
      deliveredAt: deliveredAt.toISOString(),
      receiverName: draft.receiverName.trim(),
      receiverPhone: draft.receiverPhone.trim(),
      deliveryCondition: draft.deliveryCondition,
      deliveredPackageCount,
      proofReference: draft.proofReference.trim(),
      notes: draft.notes.trim(),
    }
    const updated = repositories.proofOfDeliveries.update(editingProof.id, patch)
    if (!updated) {
      toast.error('The proof record could not be updated.')
      return
    }
    const bookingUpdated = repositories.bookings.update(booking.id, {
      actualDeliveryAt: patch.deliveredAt,
      proofOfDeliveryId: updated.id,
      deliveryReceivedBy: patch.receiverName,
      deliveryNotes: `POD ${updated.code}: ${patch.proofReference}${patch.notes ? ` · ${patch.notes}` : ''}`,
    })
    if (!bookingUpdated) {
      toast.error(`${updated.code} was updated, but its booking record could not be synchronized.`)
      return
    }
    toast.success(`${updated.code} updated.`)
    setEditingId(null)
  }

  const columns: Column<ProofOfDelivery>[] = [
    { key: 'code', header: 'POD no.', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'booking', header: 'Booking / customer', value: (row) => `${bookings.find((booking) => booking.id === row.bookingId)?.code ?? ''} ${bookings.find((booking) => booking.id === row.bookingId)?.customerName ?? ''}`, cell: (row) => {
      const booking = bookings.find((item) => item.id === row.bookingId)
      return <div><p className="font-mono font-medium">{booking?.code ?? 'Booking unavailable'}</p><p className="text-xs text-muted-foreground">{booking?.customerName ?? 'Customer unavailable'}</p></div>
    } },
    { key: 'route', header: 'Route / trip', value: (row) => {
      const booking = bookings.find((item) => item.id === row.bookingId)
      return `${booking?.originCity ?? ''} ${booking?.destinationCity ?? ''} ${trips.find((trip) => trip.id === row.tripId)?.code ?? ''}`
    }, cell: (row) => {
      const booking = bookings.find((item) => item.id === row.bookingId)
      return <div>{booking ? <BookingRouteLabel booking={booking} /> : 'Route unavailable'}<p className="text-xs text-muted-foreground">{row.tripId ? trips.find((trip) => trip.id === row.tripId)?.code ?? 'Trip unavailable' : 'Standalone shipment'}</p></div>
    } },
    { key: 'delivered', header: 'Delivered at', value: (row) => row.deliveredAt, sortable: true, cell: (row) => formatDate(row.deliveredAt) },
    { key: 'receiver', header: 'Received by', value: (row) => row.receiverName, cell: (row) => <div>{row.receiverName}<p className="text-xs text-muted-foreground">{row.receiverPhone || 'No mobile recorded'}</p></div> },
    { key: 'packages', header: 'Packages / condition', value: (row) => `${row.deliveredPackageCount} ${row.deliveryCondition}`, cell: (row) => <div>{row.deliveredPackageCount} packages<p className="text-xs text-muted-foreground">{statusBadge(row.deliveryCondition.toLowerCase())}</p></div> },
    { key: 'reference', header: 'Proof reference', value: (row) => row.proofReference, cell: (row) => row.proofReference },
    { key: 'actions', header: 'Actions', cell: (row) => <Button size="sm" variant="outline" onClick={() => editProof(row)}><EditIcon data-icon="inline-start" />Edit</Button> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <LoadingDispatchHeader pageKey="proof-of-delivery" description="Review proof references and update recipient, delivery condition or quantity while keeping each delivered booking synchronized." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="POD records" value={proofRecords.length} note="Saved delivery confirmations" icon={<FileCheck2Icon />} />
        <MetricCard label="Damaged / shortage" value={proofRecords.filter((proof) => proof.deliveryCondition === 'Damaged' || proof.deliveryCondition === 'Shortage').length} note="Deliveries needing follow-up" icon={<ClipboardListIcon />} />
        <MetricCard label="Without trip reference" value={proofRecords.filter((proof) => !proof.tripId).length} note="Standalone shipment deliveries" icon={<FileTextIcon />} />
      </div>
      {editingProof ? (
        <Card id="pod-edit-form">
          <CardHeader><CardTitle>Edit POD · {editingProof.code}</CardTitle><CardDescription>Changes are synchronized back to the delivered booking.</CardDescription></CardHeader>
          <CardContent>
            <form onSubmit={saveProof} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <TextField id="pod-delivery-date" label="Delivery date" type="date" value={draft.deliveryDate} required onChange={(deliveryDate) => setDraft((current) => ({ ...current, deliveryDate }))} />
              <TextField id="pod-delivery-time" label="Delivery time" type="time" value={draft.deliveryTime} required onChange={(deliveryTime) => setDraft((current) => ({ ...current, deliveryTime }))} />
              <TextField id="pod-receiver" label="Received by" value={draft.receiverName} required onChange={(receiverName) => setDraft((current) => ({ ...current, receiverName }))} />
              <TextField id="pod-receiver-phone" label="Receiver mobile" value={draft.receiverPhone} onChange={(receiverPhone) => setDraft((current) => ({ ...current, receiverPhone }))} />
              <TextField id="pod-package-count" label="Packages delivered" type="number" min="0" max={String(bookings.find((booking) => booking.id === draft.bookingId)?.packageCount ?? 0)} step="1" value={draft.deliveredPackageCount} required onChange={(deliveredPackageCount) => setDraft((current) => ({ ...current, deliveredPackageCount }))} />
              <SelectField id="pod-condition" label="Delivery condition" value={draft.deliveryCondition} onChange={(value) => setDraft((current) => ({ ...current, deliveryCondition: value as DeliveryCondition }))} options={deliveryConditions.map((condition) => ({ value: condition, label: condition }))} />
              <TextField id="pod-proof-reference" label="POD / receipt reference" value={draft.proofReference} required onChange={(proofReference) => setDraft((current) => ({ ...current, proofReference }))} />
              <div className="space-y-2 sm:col-span-2 xl:col-span-3"><Label htmlFor="pod-notes">Notes</Label><Textarea id="pod-notes" value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} /></div>
              <div className="flex gap-2 sm:col-span-2 xl:col-span-3"><Button type="submit"><SaveIcon data-icon="inline-start" />Save POD changes</Button><Button type="button" variant="outline" onClick={() => setEditingId(null)}>Cancel</Button></div>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader><CardTitle>Proof-of-delivery register</CardTitle><CardDescription>Reference numbers and notes are stored in this browser; attach the signed POD in your document system and record its reference here.</CardDescription></CardHeader>
        <CardContent><DataTable rows={proofRecords} columns={columns} exportName="proof-of-delivery" searchPlaceholder="Search proof records…" emptyTitle="No proof records" emptyDescription="Record delivery in Delivery Register to create a POD entry." /></CardContent>
      </Card>
    </div>
  )
}

export function LoadingDispatchPages({ pageKey }: { pageKey: string }) {
  switch (pageKey as LoadingDispatchPageKey) {
    case 'loading-requests':
      return <LoadingRequestsPage />
    case 'dispatch-register':
      return <DispatchRegisterPage />
    case 'gate-pass':
      return <GatePassPage />
    case 'delivery-register':
      return <DeliveryRegisterPage />
    case 'proof-of-delivery':
      return <ProofOfDeliveryPage />
    default:
      return (
        <div className="w-full space-y-6 p-4 sm:p-6">
          <PageHeader title="Loading, Dispatch & Delivery" description="Select a loading and delivery workspace." breadcrumbs={[{ label: 'Loading, Dispatch & Delivery' }]} />
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {pageLinks.map(({ key, description }) => (
              <Card key={key}>
                <CardHeader><CardTitle>{pageTitles[key]}</CardTitle><CardDescription>{description}</CardDescription></CardHeader>
                <CardContent><Button nativeButton={false} variant="outline" render={<Link href={`/loading-dispatch/${key}`} />}>Open {pageTitles[key]}<ArrowUpRightIcon data-icon="inline-end" /></Button></CardContent>
              </Card>
            ))}
          </div>
        </div>
      )
  }
}

'use client'

import Link from 'next/link'
import { useState, type FormEvent, type ReactNode } from 'react'
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  Clock3Icon,
  EditIcon,
  GaugeIcon,
  MapPinIcon,
  MapPinnedIcon,
  PlusIcon,
  SaveIcon,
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
  Geofence,
  GeofenceKind,
  TrackingAlert,
  TrackingAlertSeverity,
  TrackingAlertStatus,
  TrackingAlertType,
  Vehicle,
  VehicleLocation,
} from '@/lib/data/types'

export type GPSPageKey = 'tracking-dashboard' | 'live-map' | 'geofences' | 'tracking-alerts'

const pageTitles: Record<GPSPageKey, string> = {
  'tracking-dashboard': 'Tracking Dashboard',
  'live-map': 'Live Vehicle Map',
  geofences: 'Geofence Management',
  'tracking-alerts': 'Tracking Alerts',
}

const pageLinks: Array<{ key: GPSPageKey; description: string }> = [
  { key: 'live-map', description: 'View each vehicle’s latest GPS position and record new updates.' },
  { key: 'geofences', description: 'Create depot, customer and restricted-area circles with speed limits.' },
  { key: 'tracking-alerts', description: 'Review and resolve geofence and speeding alerts.' },
]

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50'

type GeofenceDraft = {
  companyId: string
  branchId: string
  name: string
  kind: GeofenceKind
  latitude: string
  longitude: string
  radiusMeters: string
  speedLimitKph: string
  notes: string
}

type LocationDraft = {
  vehicleId: string
  latitude: string
  longitude: string
  speedKph: string
  headingDegrees: string
  recordedAt: string
  address: string
  notes: string
}

type LocationAlertInput = {
  companyId: string
  branchId: string
  vehicleId: string
  tripId?: string
  locationId: string
  geofenceId?: string
  alertType: TrackingAlertType
  severity: TrackingAlertSeverity
  title: string
  description: string
  occurredAt: string
}

function localDateTimeString(date = new Date()) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 16)
}

function formatDateTime(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function formatAge(value: string) {
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return 'Unknown age'
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60_000))
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} hr ago`
  return `${Math.floor(hours / 24)} day${Math.floor(hours / 24) === 1 ? '' : 's'} ago`
}

function visibleCompanyRecords<T extends { companyId?: string }>(records: T[], userCompanyIds?: string[]) {
  if (!userCompanyIds?.length) return records
  return records.filter((record) => !record.companyId || userCompanyIds.includes(record.companyId))
}

function useGPSData() {
  const { user } = useCurrentUser()
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const locations = visibleCompanyRecords(useEntityList('vehicleLocations'), user?.companyIds)
  const geofences = visibleCompanyRecords(useEntityList('geofences'), user?.companyIds)
  const alerts = visibleCompanyRecords(useEntityList('trackingAlerts'), user?.companyIds)
  const trips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds)
  const companies = useEntityList('companies').filter(
    (company) => (!user?.companyIds.length || user.companyIds.includes(company.id)) && company.isActive,
  )
  const branches = visibleCompanyRecords(useEntityList('branches'), user?.companyIds).filter((branch) => branch.isActive)
  return { user, vehicles, locations, geofences, alerts, trips, companies, branches }
}

function latestLocationsByVehicle(locations: VehicleLocation[]) {
  const latest = new Map<string, VehicleLocation>()
  for (const location of [...locations].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))) {
    if (!latest.has(location.vehicleId)) latest.set(location.vehicleId, location)
  }
  return [...latest.values()].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
}

function isWithinGeofence(location: Pick<VehicleLocation, 'latitude' | 'longitude'>, geofence: Geofence) {
  const radians = (degrees: number) => degrees * Math.PI / 180
  const earthRadiusMeters = 6_371_000
  const latitudeDelta = radians(geofence.latitude - location.latitude)
  const longitudeDelta = radians(geofence.longitude - location.longitude)
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(location.latitude)) *
    Math.cos(radians(geofence.latitude)) *
    Math.sin(longitudeDelta / 2) ** 2
  const boundedA = Math.min(1, Math.max(0, a))
  const distance = earthRadiusMeters * 2 * Math.atan2(Math.sqrt(boundedA), Math.sqrt(1 - boundedA))
  return distance <= geofence.radiusMeters
}

function addTrackingAlert(input: LocationAlertInput) {
  return repositories.trackingAlerts.create({
    ...input,
    alertStatus: 'open',
  })
}

function GPSHeader({ pageKey, description, actions }: {
  pageKey: GPSPageKey
  description: string
  actions?: ReactNode
}) {
  return (
    <PageHeader
      title={pageTitles[pageKey]}
      description={description}
      breadcrumbs={[
        { label: 'GPS Tracking', href: '/gps-tracking/tracking-dashboard' },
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

function TrackingDashboardPage() {
  const { vehicles, locations, geofences, alerts } = useGPSData()
  const latest = latestLocationsByVehicle(locations)
  const activeVehicles = vehicles.filter((vehicle) => vehicle.isActive)
  const recentCutoff = Date.now() - 30 * 60_000
  const tracked = latest.filter((location) =>
    activeVehicles.some((vehicle) => vehicle.id === location.vehicleId) &&
    Date.parse(location.recordedAt) >= recentCutoff,
  ).length
  const openAlerts = alerts.filter((alert) => alert.alertStatus === 'open')
  const activeGeofences = geofences.filter((geofence) => geofence.isActive)
  const alertColumns: Column<TrackingAlert>[] = [
    { key: 'time', header: 'Time', value: (row) => row.occurredAt, sortable: true, cell: (row) => formatDateTime(row.occurredAt) },
    { key: 'vehicle', header: 'Vehicle', value: (row) => vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? '', cell: (row) => vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? 'Vehicle unavailable' },
    { key: 'alert', header: 'Alert', value: (row) => row.title, sortable: true, cell: (row) => <div className="font-medium">{row.title}<p className="text-xs font-normal text-muted-foreground">{row.description}</p></div> },
    { key: 'severity', header: 'Severity', value: (row) => row.severity, cell: (row) => <AlertBadge label={row.severity} severity={row.severity} /> },
    { key: 'status', header: 'Status', value: (row) => row.alertStatus, cell: (row) => <AlertStatusBadge status={row.alertStatus} /> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <GPSHeader
        pageKey="tracking-dashboard"
        description="Review latest saved vehicle positions, active geofences and tracking events."
        actions={<Button nativeButton={false} render={<Link href="/gps-tracking/live-map" />}><MapPinnedIcon data-icon="inline-start" />Open live map</Button>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Active vehicles" value={activeVehicles.length} note="Vehicles in the active Fleet register" icon={<TruckIcon className="size-4" />} />
        <MetricCard label="Recently tracked" value={`${tracked} / ${activeVehicles.length}`} note="Latest GPS update received within 30 minutes" icon={<MapPinIcon className="size-4" />} />
        <MetricCard label="Open alerts" value={openAlerts.length} note="Alerts needing acknowledgement or resolution" icon={<AlertTriangleIcon className="size-4" />} />
        <MetricCard label="Active geofences" value={activeGeofences.length} note="Areas monitored on each recorded location" icon={<CheckCircle2Icon className="size-4" />} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>GPS workspace</CardTitle>
            <CardDescription>Track local vehicle updates and manage automated geofence alerts.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {pageLinks.map((item) => (
              <Link
                key={item.key}
                href={`/gps-tracking/${item.key}`}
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
            <CardTitle>Latest vehicle positions</CardTitle>
            <CardDescription>Last saved GPS update for each active vehicle.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {latest.filter((location) => vehicles.some((vehicle) => vehicle.id === location.vehicleId && vehicle.isActive)).slice(0, 5).map((location) => {
              const vehicle = vehicles.find((item) => item.id === location.vehicleId)
              return (
                <div key={location.id} className="flex items-start justify-between gap-3 rounded-lg border p-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{vehicle?.registrationNumber ?? 'Vehicle unavailable'}</p>
                    <p className="text-sm text-muted-foreground">{location.address || `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`}</p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatAge(location.recordedAt)}</span>
                </div>
              )
            })}
            {latest.length === 0 ? <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No GPS updates recorded yet.</p> : null}
            <Button nativeButton={false} variant="outline" render={<Link href="/gps-tracking/live-map" />}>
              View positions
              <ArrowUpRightIcon data-icon="inline-end" />
            </Button>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Recent tracking alerts</CardTitle>
          <CardDescription>Geofence entry/exit and speed-limit events.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={[...openAlerts].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).slice(0, 5)}
            columns={alertColumns}
            searchPlaceholder="Search alerts…"
            exportName="gps-recent-alerts"
            emptyTitle="No open tracking alerts"
            emptyDescription="Location updates inside monitored areas will create alerts when their state changes."
          />
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">GPS updates are stored in this ERP’s local data store. No external GPS-device feed is currently configured.</p>
    </div>
  )
}

function AlertBadge({ label, severity }: { label: string; severity: TrackingAlertSeverity }) {
  return (
    <Badge variant={severity === 'critical' ? 'destructive' : severity === 'warning' ? 'secondary' : 'outline'}>
      {label}
    </Badge>
  )
}

function AlertStatusBadge({ status }: { status: TrackingAlertStatus }) {
  return (
    <Badge variant={status === 'resolved' ? 'outline' : status === 'acknowledged' ? 'secondary' : 'destructive'}>
      {status}
    </Badge>
  )
}

function projectCoordinates(latitude: number, longitude: number, bounds: {
  minLatitude: number
  maxLatitude: number
  minLongitude: number
  maxLongitude: number
}) {
  const width = 900
  const height = 420
  const padding = 44
  const x = padding + ((longitude - bounds.minLongitude) / (bounds.maxLongitude - bounds.minLongitude)) * (width - padding * 2)
  const y = padding + ((bounds.maxLatitude - latitude) / (bounds.maxLatitude - bounds.minLatitude)) * (height - padding * 2)
  return { x, y }
}

function LocationPlot({ locations, geofences, vehicles }: {
  locations: VehicleLocation[]
  geofences: Geofence[]
  vehicles: Vehicle[]
}) {
  const coordinates = [
    ...locations.map((location) => ({ latitude: location.latitude, longitude: location.longitude })),
    ...geofences.map((geofence) => ({ latitude: geofence.latitude, longitude: geofence.longitude })),
  ]
  if (!coordinates.length) {
    return <div className="flex min-h-72 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">Record a GPS update to see a vehicle on the coordinate map.</div>
  }
  const minLatitude = Math.min(...coordinates.map((point) => point.latitude))
  const maxLatitude = Math.max(...coordinates.map((point) => point.latitude))
  const minLongitude = Math.min(...coordinates.map((point) => point.longitude))
  const maxLongitude = Math.max(...coordinates.map((point) => point.longitude))
  const latitudePadding = Math.max((maxLatitude - minLatitude) * 0.18, 0.01)
  const longitudePadding = Math.max((maxLongitude - minLongitude) * 0.18, 0.01)
  const bounds = {
    minLatitude: minLatitude - latitudePadding,
    maxLatitude: maxLatitude + latitudePadding,
    minLongitude: minLongitude - longitudePadding,
    maxLongitude: maxLongitude + longitudePadding,
  }

  return (
    <div className="overflow-hidden rounded-lg border bg-muted/20">
      <svg viewBox="0 0 900 420" role="img" aria-label="Coordinate plot of latest vehicle GPS positions and geofences" className="h-auto min-h-72 w-full">
        {[1, 2, 3, 4].map((step) => (
          <g key={step} className="stroke-border/70">
            <line x1={step * 180} y1="0" x2={step * 180} y2="420" strokeDasharray="4 6" />
            <line x1="0" y1={step * 84} x2="900" y2={step * 84} strokeDasharray="4 6" />
          </g>
        ))}
        {geofences.filter((geofence) => geofence.isActive).map((geofence) => {
          const point = projectCoordinates(geofence.latitude, geofence.longitude, bounds)
          const latitudeSpan = bounds.maxLatitude - bounds.minLatitude
          const longitudeSpan = bounds.maxLongitude - bounds.minLongitude
          const latitudeRadius = geofence.radiusMeters / 111_320
          const longitudeRadius = geofence.radiusMeters / (111_320 * Math.max(Math.cos(geofence.latitude * Math.PI / 180), 0.1))
          const ry = latitudeRadius / latitudeSpan * 332
          const rx = longitudeRadius / longitudeSpan * 812
          return (
            <g key={geofence.id}>
              <ellipse cx={point.x} cy={point.y} rx={Math.max(rx, 4)} ry={Math.max(ry, 4)} className={geofence.kind === 'restricted' ? 'fill-destructive/10 stroke-destructive' : 'fill-primary/10 stroke-primary'} strokeDasharray="5 4" />
              <text x={point.x + 7} y={point.y - 7} className="fill-foreground text-[11px]">{geofence.name}</text>
            </g>
          )
        })}
        {locations.map((location) => {
          const point = projectCoordinates(location.latitude, location.longitude, bounds)
          const vehicle = vehicles.find((item) => item.id === location.vehicleId)
          return (
            <g key={location.id}>
              <circle cx={point.x} cy={point.y} r="7" className="fill-sky-600 stroke-background" strokeWidth="3" />
              <text x={point.x + 10} y={point.y + 4} className="fill-foreground text-[12px] font-semibold">{vehicle?.registrationNumber ?? 'Vehicle'}</text>
            </g>
          )
        })}
      </svg>
      <div className="flex flex-wrap gap-4 border-t px-3 py-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-sky-600" />Latest vehicle location</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full border border-primary bg-primary/10" />Geofence boundary</span>
        <span>Coordinate view · no external map tiles</span>
      </div>
    </div>
  )
}

function emptyLocationDraft(vehicleId = ''): LocationDraft {
  return {
    vehicleId,
    latitude: '',
    longitude: '',
    speedKph: '0',
    headingDegrees: '',
    recordedAt: localDateTimeString(),
    address: '',
    notes: '',
  }
}

function LiveMapPage() {
  const { user, vehicles, locations, geofences, trips } = useGPSData()
  const activeVehicles = vehicles.filter((vehicle) => vehicle.isActive)
  const latest = latestLocationsByVehicle(locations).filter((location) => activeVehicles.some((vehicle) => vehicle.id === location.vehicleId))
  const [draft, setDraft] = useState<LocationDraft>(() => emptyLocationDraft())
  const activeFences = geofences.filter((geofence) => geofence.isActive)

  const recordLocation = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const vehicle = activeVehicles.find((item) => item.id === draft.vehicleId)
    const latitude = Number(draft.latitude)
    const longitude = Number(draft.longitude)
    const speedKph = Number(draft.speedKph)
    const headingDegrees = draft.headingDegrees.trim() ? Number(draft.headingDegrees) : undefined
    const recordedAt = new Date(draft.recordedAt)
    if (!vehicle) {
      toast.error('Choose an active vehicle before recording a location.')
      return
    }
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      toast.error('Enter valid GPS coordinates (latitude −90 to 90, longitude −180 to 180).')
      return
    }
    if (!Number.isFinite(speedKph) || speedKph < 0 || speedKph > 300) {
      toast.error('Enter a speed between 0 and 300 km/h.')
      return
    }
    if (headingDegrees !== undefined && (!Number.isFinite(headingDegrees) || headingDegrees < 0 || headingDegrees >= 360)) {
      toast.error('Heading must be between 0 and 359 degrees.')
      return
    }
    if (!Number.isFinite(recordedAt.getTime()) || recordedAt.getTime() > Date.now() + 5 * 60_000) {
      toast.error('Enter a valid GPS time that is not in the future.')
      return
    }
    const previous = locations
      .filter((location) => location.vehicleId === vehicle.id)
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0]
    if (previous && recordedAt.getTime() < Date.parse(previous.recordedAt)) {
      toast.error('GPS updates must be recorded in chronological order for this vehicle.')
      return
    }
    const activeTrip = trips.find((trip) => trip.vehicleId === vehicle.id && trip.tripStatus === 'in-transit')
    const location = repositories.vehicleLocations.create({
      companyId: vehicle.companyId,
      branchId: vehicle.branchId,
      vehicleId: vehicle.id,
      ...(activeTrip ? { tripId: activeTrip.id } : {}),
      latitude,
      longitude,
      speedKph,
      ...(headingDegrees === undefined ? {} : { headingDegrees }),
      recordedAt: recordedAt.toISOString(),
      address: draft.address.trim(),
      notes: draft.notes.trim(),
    })
    if (!location) {
      toast.error('The GPS update could not be saved.')
      return
    }

    let bookingSyncErrors = 0
    if (activeTrip) {
      const currentLocation = draft.address.trim() || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
      for (const bookingId of activeTrip.bookingIds) {
        const booking: Booking | undefined = repositories.bookings.get(bookingId)
        if (!booking || booking.tripId !== activeTrip.id || booking.status !== 'in-transit') continue
        const updated = repositories.bookings.update(booking.id, {
          currentLocation,
          trackingEvents: [
            ...(booking.trackingEvents ?? []),
            {
              id: `trk_${crypto.randomUUID().slice(0, 8)}`,
              status: 'in-transit',
              location: currentLocation,
              note: `GPS update recorded at ${speedKph} km/h.`,
              occurredAt: location.recordedAt,
              actor: user?.name ?? 'GPS Tracking',
            },
          ],
        })
        if (!updated) bookingSyncErrors += 1
      }
    }

    let generatedAlerts = 0
    for (const geofence of activeFences.filter((item) =>
      item.companyId === vehicle.companyId && item.branchId === vehicle.branchId,
    )) {
      const wasInside = previous ? isWithinGeofence(previous, geofence) : false
      const isInside = isWithinGeofence(location, geofence)
      if (wasInside !== isInside) {
        const enteringRestricted = geofence.kind === 'restricted' && isInside
        const alertType = isInside ? 'geofence-entry' : 'geofence-exit'
        const alert = addTrackingAlert({
          companyId: vehicle.companyId,
          branchId: vehicle.branchId,
          vehicleId: vehicle.id,
          ...(activeTrip ? { tripId: activeTrip.id } : {}),
          locationId: location.id,
          geofenceId: geofence.id,
          alertType,
          severity: enteringRestricted ? 'critical' : geofence.kind === 'restricted' ? 'warning' : 'info',
          title: `${vehicle.registrationNumber} ${isInside ? 'entered' : 'exited'} ${geofence.name}`,
          description: `${vehicle.registrationNumber} ${isInside ? 'entered' : 'left'} the ${geofence.kind === 'restricted' ? 'restricted ' : ''}geofence.`,
          occurredAt: location.recordedAt,
        })
        if (alert) generatedAlerts += 1
      }
      if (isInside && geofence.speedLimitKph && speedKph > geofence.speedLimitKph) {
        const alreadyOpen = repositories.trackingAlerts.list().some((alert) =>
          alert.vehicleId === vehicle.id &&
          alert.geofenceId === geofence.id &&
          alert.alertType === 'speeding' &&
          alert.alertStatus !== 'resolved',
        )
        if (!alreadyOpen) {
          const alert = addTrackingAlert({
            companyId: vehicle.companyId,
            branchId: vehicle.branchId,
            vehicleId: vehicle.id,
            ...(activeTrip ? { tripId: activeTrip.id } : {}),
            locationId: location.id,
            geofenceId: geofence.id,
            alertType: 'speeding',
            severity: 'warning',
            title: `${vehicle.registrationNumber} exceeded ${geofence.name} speed limit`,
            description: `Recorded speed ${speedKph} km/h exceeds the ${geofence.speedLimitKph} km/h limit.`,
            occurredAt: location.recordedAt,
          })
          if (alert) generatedAlerts += 1
        }
      }
    }
    if (bookingSyncErrors) {
      toast.error(`GPS update saved, but ${bookingSyncErrors} linked booking tracking update${bookingSyncErrors === 1 ? '' : 's'} failed.`)
    } else {
      toast.success(generatedAlerts ? `GPS update saved; ${generatedAlerts} tracking alert${generatedAlerts === 1 ? '' : 's'} created.` : 'GPS update saved.')
    }
    setDraft(emptyLocationDraft(vehicle.id))
  }

  const columns: Column<VehicleLocation>[] = [
    { key: 'vehicle', header: 'Vehicle', value: (row) => vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? '', sortable: true, cell: (row) => vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? 'Vehicle unavailable' },
    { key: 'time', header: 'GPS time', value: (row) => row.recordedAt, sortable: true, cell: (row) => <div>{formatDateTime(row.recordedAt)}<p className="text-xs text-muted-foreground">{formatAge(row.recordedAt)}</p></div> },
    { key: 'coordinates', header: 'Coordinates', value: (row) => `${row.latitude},${row.longitude}`, cell: (row) => `${row.latitude.toFixed(5)}, ${row.longitude.toFixed(5)}` },
    { key: 'speed', header: 'Speed', value: (row) => row.speedKph, sortable: true, align: 'right', cell: (row) => `${row.speedKph} km/h` },
    { key: 'location', header: 'Location / trip', value: (row) => row.address, cell: (row) => <div>{row.address || 'Address not supplied'}<p className="text-xs text-muted-foreground">{row.tripId ? trips.find((trip) => trip.id === row.tripId)?.code ?? 'Trip unavailable' : 'No active trip linked'}</p></div> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <GPSHeader pageKey="live-map" description="View each active vehicle’s latest saved GPS position and add a new location update." />
      <Card>
        <CardHeader>
          <CardTitle>Vehicle coordinate map</CardTitle>
          <CardDescription>Latest location per active vehicle with active geofence boundaries.</CardDescription>
        </CardHeader>
        <CardContent><LocationPlot locations={latest} geofences={activeFences} vehicles={vehicles} /></CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Record GPS update</CardTitle>
          <CardDescription>This local workflow accepts coordinates from your vehicle GPS device or dispatcher. No third-party map or device service is contacted.</CardDescription>
        </CardHeader>
        <CardContent>
          {activeVehicles.length ? (
            <form onSubmit={recordLocation} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SelectField id="gps-vehicle" label="Vehicle" value={draft.vehicleId} required onChange={(vehicleId) => setDraft((current) => ({ ...current, vehicleId }))} options={activeVehicles.map((vehicle) => ({ value: vehicle.id, label: `${vehicle.registrationNumber} · ${vehicle.make} ${vehicle.model}` }))} />
              <div className="space-y-2"><Label htmlFor="gps-latitude">Latitude *</Label><Input id="gps-latitude" type="number" min="-90" max="90" step="any" value={draft.latitude} onChange={(event) => setDraft((current) => ({ ...current, latitude: event.target.value }))} required /></div>
              <div className="space-y-2"><Label htmlFor="gps-longitude">Longitude *</Label><Input id="gps-longitude" type="number" min="-180" max="180" step="any" value={draft.longitude} onChange={(event) => setDraft((current) => ({ ...current, longitude: event.target.value }))} required /></div>
              <div className="space-y-2"><Label htmlFor="gps-recorded-at">Recorded at *</Label><Input id="gps-recorded-at" type="datetime-local" value={draft.recordedAt} onChange={(event) => setDraft((current) => ({ ...current, recordedAt: event.target.value }))} required /></div>
              <div className="space-y-2"><Label htmlFor="gps-speed">Speed (km/h) *</Label><Input id="gps-speed" type="number" min="0" max="300" step="0.1" value={draft.speedKph} onChange={(event) => setDraft((current) => ({ ...current, speedKph: event.target.value }))} required /></div>
              <div className="space-y-2"><Label htmlFor="gps-heading">Heading (0–359°)</Label><Input id="gps-heading" type="number" min="0" max="359" step="1" value={draft.headingDegrees} onChange={(event) => setDraft((current) => ({ ...current, headingDegrees: event.target.value }))} /></div>
              <div className="space-y-2"><Label htmlFor="gps-address">Location description</Label><Input id="gps-address" value={draft.address} onChange={(event) => setDraft((current) => ({ ...current, address: event.target.value }))} placeholder="Road, area, landmark" /></div>
              <div className="space-y-2"><Label htmlFor="gps-notes">Notes</Label><Input id="gps-notes" value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional update note" /></div>
              <div className="flex items-end sm:col-span-2 xl:col-span-4"><Button type="submit"><MapPinIcon data-icon="inline-start" />Save GPS update</Button></div>
            </form>
          ) : (
            <div className="rounded-lg border border-dashed p-6 text-center">
              <p className="font-medium">No active vehicles</p>
              <p className="mt-1 text-sm text-muted-foreground">Register and activate a vehicle before recording GPS updates.</p>
              <Button className="mt-4" nativeButton={false} render={<Link href="/fleet/vehicle-register" />}>Open Fleet register</Button>
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Latest locations</CardTitle><CardDescription>One most recent GPS update per active vehicle.</CardDescription></CardHeader>
        <CardContent>
          <DataTable rows={latest} columns={columns} searchPlaceholder="Search vehicle locations…" exportName="gps-latest-locations" emptyTitle="No GPS positions" emptyDescription="Save a GPS update to see it here." />
        </CardContent>
      </Card>
    </div>
  )
}

function emptyGeofenceDraft(companyId: string, branchId: string): GeofenceDraft {
  return {
    companyId,
    branchId,
    name: '',
    kind: 'standard',
    latitude: '',
    longitude: '',
    radiusMeters: '300',
    speedLimitKph: '',
    notes: '',
  }
}

function GeofencePage() {
  const { user, geofences, companies, branches } = useGPSData()
  const defaultCompanyId = companies.find((company) => company.id === user?.defaultCompanyId)?.id ?? companies[0]?.id ?? ''
  const defaultBranchId = branches.find((branch) => branch.id === user?.defaultBranchId && branch.companyId === defaultCompanyId)?.id ??
    branches.find((branch) => branch.companyId === defaultCompanyId)?.id ?? ''
  const [draft, setDraft] = useState<GeofenceDraft>(() => emptyGeofenceDraft(defaultCompanyId, defaultBranchId))
  const [editingId, setEditingId] = useState<string | null>(null)
  const companyBranches = branches.filter((branch) => branch.companyId === draft.companyId)
  const reset = () => {
    setEditingId(null)
    setDraft(emptyGeofenceDraft(defaultCompanyId, defaultBranchId))
  }

  const saveGeofence = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const latitude = Number(draft.latitude)
    const longitude = Number(draft.longitude)
    const radiusMeters = Number(draft.radiusMeters)
    const speedLimitKph = draft.speedLimitKph.trim() ? Number(draft.speedLimitKph) : undefined
    if (!draft.companyId || !draft.branchId || !draft.name.trim()) {
      toast.error('Choose a company and branch and enter a geofence name.')
      return
    }
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      toast.error('Enter valid GPS coordinates for the geofence center.')
      return
    }
    if (!Number.isFinite(radiusMeters) || radiusMeters < 25 || radiusMeters > 50_000) {
      toast.error('Geofence radius must be between 25 and 50,000 meters.')
      return
    }
    if (speedLimitKph !== undefined && (!Number.isFinite(speedLimitKph) || speedLimitKph < 1 || speedLimitKph > 300)) {
      toast.error('Speed limit must be between 1 and 300 km/h.')
      return
    }
    const payload = {
      companyId: draft.companyId,
      branchId: draft.branchId,
      name: draft.name.trim(),
      kind: draft.kind,
      latitude,
      longitude,
      radiusMeters,
      ...(speedLimitKph === undefined ? {} : { speedLimitKph }),
      notes: draft.notes.trim(),
    }
    const saved = editingId
      ? repositories.geofences.update(editingId, payload)
      : repositories.geofences.create(payload)
    if (!saved) {
      toast.error('The geofence could not be saved.')
      return
    }
    toast.success(`Geofence ${editingId ? 'updated' : 'created'}.`)
    reset()
  }

  const editGeofence = (geofence: Geofence) => {
    setEditingId(geofence.id)
    setDraft({
      companyId: geofence.companyId,
      branchId: geofence.branchId,
      name: geofence.name,
      kind: geofence.kind,
      latitude: String(geofence.latitude),
      longitude: String(geofence.longitude),
      radiusMeters: String(geofence.radiusMeters),
      speedLimitKph: geofence.speedLimitKph === undefined ? '' : String(geofence.speedLimitKph),
      notes: geofence.notes,
    })
  }

  const toggleGeofence = (geofence: Geofence) => {
    if (geofence.isActive) repositories.geofences.deactivate(geofence.id)
    else repositories.geofences.activate(geofence.id)
    toast.success(`Geofence ${geofence.isActive ? 'deactivated' : 'activated'}.`)
  }

  const columns: Column<Geofence>[] = [
    { key: 'name', header: 'Geofence', value: (row) => row.name, sortable: true, cell: (row) => <div className="font-medium">{row.name}<p className="text-xs font-normal text-muted-foreground">{companies.find((company) => company.id === row.companyId)?.name ?? 'Company unavailable'} · {branches.find((branch) => branch.id === row.branchId)?.name ?? 'Branch unavailable'}</p></div> },
    { key: 'kind', header: 'Type', value: (row) => row.kind, cell: (row) => row.kind === 'restricted' ? <Badge variant="destructive">Restricted</Badge> : <Badge variant="outline">Standard</Badge> },
    { key: 'center', header: 'Center', value: (row) => `${row.latitude},${row.longitude}`, cell: (row) => `${row.latitude.toFixed(5)}, ${row.longitude.toFixed(5)}` },
    { key: 'radius', header: 'Radius', value: (row) => row.radiusMeters, align: 'right', cell: (row) => `${row.radiusMeters.toLocaleString()} m` },
    { key: 'speed', header: 'Speed limit', value: (row) => row.speedLimitKph ?? 0, align: 'right', cell: (row) => row.speedLimitKph ? `${row.speedLimitKph} km/h` : 'Not set' },
    { key: 'active', header: 'Status', value: (row) => row.isActive ? 'Active' : 'Inactive', cell: (row) => <Badge variant={row.isActive ? 'outline' : 'secondary'}>{row.isActive ? 'Active' : 'Inactive'}</Badge> },
    { key: 'actions', header: 'Actions', cell: (row) => (
      <div className="flex gap-1">
        <Button size="sm" variant="outline" onClick={() => editGeofence(row)}><EditIcon data-icon="inline-start" />Edit</Button>
        <Button size="sm" variant="outline" onClick={() => toggleGeofence(row)}>{row.isActive ? 'Deactivate' : 'Activate'}</Button>
      </div>
    ) },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <GPSHeader pageKey="geofences" description="Define circular monitored areas and optional local speed limits for a company branch." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Active geofences" value={geofences.filter((item) => item.isActive).length} note="Areas checked on new location updates" icon={<MapPinnedIcon className="size-4" />} />
        <MetricCard label="Restricted areas" value={geofences.filter((item) => item.isActive && item.kind === 'restricted').length} note="Entry creates a critical security alert" icon={<AlertTriangleIcon className="size-4" />} />
        <MetricCard label="Speed limits" value={geofences.filter((item) => item.isActive && item.speedLimitKph).length} note="Areas that generate speeding alerts" icon={<GaugeIcon className="size-4" />} />
      </div>
      <Card>
        <CardHeader><CardTitle>{editingId ? 'Edit geofence' : 'Create geofence'}</CardTitle><CardDescription>New GPS updates are checked against active geofences for the same company.</CardDescription></CardHeader>
        <CardContent>
          {companies.length ? (
            <form onSubmit={saveGeofence} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SelectField id="geofence-company" label="Company" value={draft.companyId} required onChange={(companyId) => {
                const branchId = branches.find((branch) => branch.companyId === companyId)?.id ?? ''
                setDraft((current) => ({ ...current, companyId, branchId }))
              }} options={companies.map((company) => ({ value: company.id, label: company.name }))} />
              <SelectField id="geofence-branch" label="Branch" value={draft.branchId} required onChange={(branchId) => setDraft((current) => ({ ...current, branchId }))} options={companyBranches.map((branch) => ({ value: branch.id, label: branch.name }))} />
              <div className="space-y-2"><Label htmlFor="geofence-name">Geofence name *</Label><Input id="geofence-name" value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} required /></div>
              <div className="space-y-2">
                <Label htmlFor="geofence-kind">Area type *</Label>
                <select id="geofence-kind" className={selectClassName} value={draft.kind} onChange={(event) => setDraft((current) => ({ ...current, kind: event.target.value as GeofenceKind }))}>
                  <option value="standard">Standard</option><option value="restricted">Restricted</option>
                </select>
              </div>
              <div className="space-y-2"><Label htmlFor="geofence-latitude">Center latitude *</Label><Input id="geofence-latitude" type="number" min="-90" max="90" step="any" value={draft.latitude} onChange={(event) => setDraft((current) => ({ ...current, latitude: event.target.value }))} required /></div>
              <div className="space-y-2"><Label htmlFor="geofence-longitude">Center longitude *</Label><Input id="geofence-longitude" type="number" min="-180" max="180" step="any" value={draft.longitude} onChange={(event) => setDraft((current) => ({ ...current, longitude: event.target.value }))} required /></div>
              <div className="space-y-2"><Label htmlFor="geofence-radius">Radius (meters) *</Label><Input id="geofence-radius" type="number" min="25" max="50000" step="1" value={draft.radiusMeters} onChange={(event) => setDraft((current) => ({ ...current, radiusMeters: event.target.value }))} required /></div>
              <div className="space-y-2"><Label htmlFor="geofence-speed">Speed limit (km/h)</Label><Input id="geofence-speed" type="number" min="1" max="300" step="1" value={draft.speedLimitKph} onChange={(event) => setDraft((current) => ({ ...current, speedLimitKph: event.target.value }))} placeholder="Optional" /></div>
              <div className="space-y-2 sm:col-span-2 xl:col-span-3"><Label htmlFor="geofence-notes">Notes</Label><Textarea id="geofence-notes" value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Area instructions or contacts" /></div>
              <div className="flex items-end gap-2">
                <Button type="submit"><SaveIcon data-icon="inline-start" />{editingId ? 'Save changes' : 'Create geofence'}</Button>
                {editingId ? <Button type="button" variant="outline" onClick={reset}><XIcon data-icon="inline-start" />Cancel</Button> : null}
              </div>
            </form>
          ) : (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Create an active company and branch before adding geofences.</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Geofence register</CardTitle><CardDescription>Latest vehicle positions are compared with these circles when an update is saved.</CardDescription></CardHeader>
        <CardContent>
          <DataTable rows={geofences} columns={columns} searchPlaceholder="Search geofences…" exportName="gps-geofences" emptyTitle="No geofences configured" emptyDescription="Create a depot, customer area or restricted zone to start monitoring." />
        </CardContent>
      </Card>
    </div>
  )
}

function TrackingAlertsPage() {
  const { vehicles, geofences, alerts } = useGPSData()
  const orderedAlerts = [...alerts].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))

  const updateAlert = (alert: TrackingAlert, status: TrackingAlertStatus) => {
    const updated = repositories.trackingAlerts.update(alert.id, {
      alertStatus: status,
      ...(status === 'acknowledged' ? { acknowledgedAt: new Date().toISOString() } : {}),
      ...(status === 'resolved' ? { resolvedAt: new Date().toISOString() } : {}),
    })
    if (!updated) {
      toast.error('The tracking alert could not be updated.')
      return
    }
    toast.success(`${alert.title} ${status}.`)
  }

  const columns: Column<TrackingAlert>[] = [
    { key: 'time', header: 'Occurred', value: (row) => row.occurredAt, sortable: true, cell: (row) => formatDateTime(row.occurredAt) },
    { key: 'vehicle', header: 'Vehicle', value: (row) => vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? '', sortable: true, cell: (row) => vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? 'Vehicle unavailable' },
    { key: 'type', header: 'Event', value: (row) => row.alertType, sortable: true, cell: (row) => row.alertType.replace('-', ' ') },
    { key: 'geofence', header: 'Geofence', value: (row) => geofences.find((fence) => fence.id === row.geofenceId)?.name ?? '', cell: (row) => geofences.find((fence) => fence.id === row.geofenceId)?.name ?? '—' },
    { key: 'description', header: 'Details', value: (row) => row.description, cell: (row) => <div className="max-w-sm">{row.title}<p className="text-xs text-muted-foreground">{row.description}</p></div> },
    { key: 'severity', header: 'Severity', value: (row) => row.severity, cell: (row) => <AlertBadge label={row.severity} severity={row.severity} /> },
    { key: 'status', header: 'Status', value: (row) => row.alertStatus, cell: (row) => <AlertStatusBadge status={row.alertStatus} /> },
    { key: 'actions', header: 'Actions', cell: (row) => (
      <div className="flex flex-wrap gap-1">
        {row.alertStatus === 'open' ? <Button size="sm" variant="outline" onClick={() => updateAlert(row, 'acknowledged')}>Acknowledge</Button> : null}
        {row.alertStatus !== 'resolved' ? <Button size="sm" onClick={() => updateAlert(row, 'resolved')}><CheckCircle2Icon data-icon="inline-start" />Resolve</Button> : null}
      </div>
    ) },
  ]

  const openCount = alerts.filter((alert) => alert.alertStatus === 'open').length
  const acknowledgedCount = alerts.filter((alert) => alert.alertStatus === 'acknowledged').length
  const resolvedCount = alerts.filter((alert) => alert.alertStatus === 'resolved').length

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <GPSHeader pageKey="tracking-alerts" description="Acknowledge and resolve alerts generated by geofence entry, exit and speed-limit events." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Open" value={openCount} note="Needs review" icon={<AlertTriangleIcon className="size-4" />} />
        <MetricCard label="Acknowledged" value={acknowledgedCount} note="Seen and awaiting resolution" icon={<Clock3Icon className="size-4" />} />
        <MetricCard label="Resolved" value={resolvedCount} note="Closed alert history" icon={<CheckCircle2Icon className="size-4" />} />
      </div>
      <Card>
        <CardHeader><CardTitle>Tracking alert register</CardTitle><CardDescription>Alerts are created when a saved GPS update crosses a monitored area boundary or breaches its speed limit.</CardDescription></CardHeader>
        <CardContent>
          <DataTable
            rows={orderedAlerts}
            columns={columns}
            searchPlaceholder="Search tracking alerts…"
            exportName="gps-tracking-alerts"
            emptyTitle="No tracking alerts"
            emptyDescription="Create a geofence and record a vehicle location to start monitoring."
          />
        </CardContent>
      </Card>
    </div>
  )
}

export function GPSTrackingPages({ pageKey }: { pageKey: string }) {
  if (!Object.prototype.hasOwnProperty.call(pageTitles, pageKey)) {
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <PageHeader title="GPS page not found" description="Choose a GPS Tracking section from the Tracking Dashboard." breadcrumbs={[{ label: 'GPS Tracking' }]} />
        <Button nativeButton={false} render={<Link href="/gps-tracking/tracking-dashboard" />}>
          Open Tracking Dashboard
        </Button>
      </div>
    )
  }

  switch (pageKey as GPSPageKey) {
    case 'tracking-dashboard':
      return <TrackingDashboardPage />
    case 'live-map':
      return <LiveMapPage />
    case 'geofences':
      return <GeofencePage />
    case 'tracking-alerts':
      return <TrackingAlertsPage />
  }
}

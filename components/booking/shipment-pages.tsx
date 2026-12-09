'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  ClipboardListIcon,
  FileTextIcon,
  MapPinIcon,
  PackageCheckIcon,
  PrinterIcon,
  TruckIcon,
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
  CargoClaim,
  CargoClaimCategory,
  ConsignmentNote,
  ShipmentWorkflowStatus,
} from '@/lib/data/types'

const claimCategories: CargoClaimCategory[] = ['Damage', 'Loss', 'Shortage', 'Delay', 'Other']

function today() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function formatMoney(value: string | number) {
  return `৳${Number(value).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatDate(value?: string) {
  if (!value) return '—'
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: value.length > 10 ? 'short' : undefined }).format(date)
}

function readableStatus(value: string) {
  return value.replace(/[-_]/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function statusBadge(status: string) {
  const tone =
    status === 'delivered' || status === 'settled'
      ? 'border-success/30 bg-success/10 text-success'
      : status === 'cancelled' || status === 'rejected'
        ? 'border-destructive/30 bg-destructive/10 text-destructive'
        : status === 'in-transit' || status === 'under-review'
          ? 'border-primary/30 bg-primary/10 text-primary'
          : 'border-border bg-muted text-muted-foreground'
  return <Badge variant="outline" className={tone}>{readableStatus(status)}</Badge>
}

function validBangladeshPhone(value: string) {
  const digits = value.replace(/\D/g, '')
  return /^01[3-9]\d{8}$/.test(digits) || /^8801[3-9]\d{8}$/.test(digits)
}

function isShipmentWorkflowStatus(status: string): status is ShipmentWorkflowStatus {
  return status === 'confirmed' || status === 'scheduled' || status === 'in-transit' || status === 'delivered' || status === 'cancelled'
}

function activeShipmentStatus(booking: Booking): ShipmentWorkflowStatus {
  if (isShipmentWorkflowStatus(booking.status)) {
    return booking.status
  }
  return 'confirmed'
}

function MetricCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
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

function Field({
  id,
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  required = false,
  min,
  step,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  placeholder?: string
  required?: boolean
  min?: string
  step?: string
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}{required ? <span className="text-destructive"> *</span> : null}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required={required}
        min={min}
        step={step}
        className="bg-background"
      />
    </div>
  )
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
  options: Array<{ value: string; label: string }>
  required?: boolean
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}{required ? <span className="text-destructive"> *</span> : null}</Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
      >
        <option value="">Select…</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  )
}

export function ShipmentRegister() {
  const allBookings = useEntityList('bookings')
  const vehicles = useEntityList('vehicles')
  const drivers = useEntityList('drivers')
  const crewMembers = useEntityList('crewMembers')
  const companies = useEntityList('companies')
  const branches = useEntityList('branches')
  const { user } = useCurrentUser()
  const bookings = allBookings.filter((booking) => !user || user.companyIds.includes(booking.companyId))
  const [selectedBookingId, setSelectedBookingId] = useState('')
  const [vehicleRegistration, setVehicleRegistration] = useState('')
  const [driverName, setDriverName] = useState('')
  const [driverPhone, setDriverPhone] = useState('')
  const [selectedCrewMemberIds, setSelectedCrewMemberIds] = useState<string[]>([])
  const [trackingNumber, setTrackingNumber] = useState('')
  const [location, setLocation] = useState('')
  const [updateNote, setUpdateNote] = useState('')
  const [deliveryReceiver, setDeliveryReceiver] = useState('')
  const [deliveryProof, setDeliveryProof] = useState('')
  const [cancelReason, setCancelReason] = useState('')

  const selectedBooking = bookings.find((booking) => booking.id === selectedBookingId)
  const selectableVehicles = vehicles.filter(
    (vehicle) =>
      vehicle.isActive &&
      (!selectedBooking || vehicle.companyId === selectedBooking.companyId),
  )
  const selectableDrivers = drivers.filter(
    (driver) => driver.isActive && (!selectedBooking || driver.companyId === selectedBooking.companyId),
  )
  const selectableCrewMembers = crewMembers.filter(
    (member) => member.isActive && (!selectedBooking || member.companyId === selectedBooking.companyId),
  )
  const count = (status: ShipmentWorkflowStatus) => bookings.filter((booking) => activeShipmentStatus(booking) === status).length

  const selectBooking = (booking: Booking) => {
    setSelectedBookingId(booking.id)
    setVehicleRegistration(booking.vehicleRegistration ?? '')
    setDriverName(booking.driverName ?? '')
    setDriverPhone(booking.driverPhone ?? '')
    setSelectedCrewMemberIds(booking.crewMemberIds ?? [])
    setTrackingNumber(booking.trackingNumber ?? `TRK-${booking.code}`)
    setLocation(booking.currentLocation ?? booking.originCity)
    setUpdateNote('')
    setDeliveryReceiver(booking.deliveryReceivedBy ?? '')
    setDeliveryProof(booking.deliveryNotes ?? '')
    setCancelReason('')
    document.getElementById('shipment-workspace')?.scrollIntoView({ behavior: 'smooth' })
  }

  const recordEvent = (
    booking: Booking,
    status: ShipmentWorkflowStatus,
    eventLocation: string,
    note: string,
    patch: Partial<Booking>,
  ) => {
    const current = repositories.bookings.get(booking.id)
    if (!current) {
      toast.error('This booking is no longer available.')
      return
    }
    const updated = repositories.bookings.update(booking.id, {
      ...patch,
      status,
      currentLocation: eventLocation || current.currentLocation,
      trackingEvents: [
        ...(current.trackingEvents ?? []),
        {
          id: `trk_${crypto.randomUUID().slice(0, 8)}`,
          status,
          location: eventLocation || current.currentLocation || current.originCity,
          note,
          occurredAt: new Date().toISOString(),
          actor: user?.name ?? 'System',
        },
      ],
    })
    if (!updated) {
      toast.error('The shipment update could not be saved.')
      return
    }
    toast.success(`${updated.code} updated: ${readableStatus(status)}.`)
    setUpdateNote('')
  }

  const scheduleShipment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedBooking) return
    if (!vehicleRegistration.trim() || !driverName.trim() || !validBangladeshPhone(driverPhone)) {
      toast.error('Enter a vehicle registration, driver name, and valid Bangladesh mobile number.')
      return
    }
    recordEvent(
      selectedBooking,
      'scheduled',
      selectedBooking.originCity,
      'Vehicle and driver assigned; shipment scheduled.',
      {
        vehicleRegistration: vehicleRegistration.trim(),
        driverId: selectableDrivers.find(
          (driver) => driver.name.trim().toLowerCase() === driverName.trim().toLowerCase(),
        )?.id,
        driverName: driverName.trim(),
        driverPhone: driverPhone.trim(),
        crewMemberIds: selectedCrewMemberIds.filter((id) =>
          selectableCrewMembers.some((member) => member.id === id),
        ),
        trackingNumber: trackingNumber.trim() || `TRK-${selectedBooking.code}`,
      },
    )
  }

  const dispatchShipment = () => {
    if (!selectedBooking) return
    if (selectedBooking.tripId) {
      toast.error('This booking belongs to a trip. Complete loading and gate clearance in Loading, Dispatch & Delivery.')
      return
    }
    if (!selectedBooking.vehicleRegistration || !selectedBooking.driverName) {
      toast.error('Assign a vehicle and driver before dispatch.')
      return
    }
    recordEvent(
      selectedBooking,
      'in-transit',
      location.trim() || selectedBooking.originCity,
      updateNote.trim() || 'Shipment picked up and dispatched.',
      { actualPickupAt: new Date().toISOString() },
    )
  }

  const addLocationUpdate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedBooking || !location.trim()) {
      toast.error('Enter the shipment’s current location.')
      return
    }
    recordEvent(selectedBooking, 'in-transit', location.trim(), updateNote.trim() || 'Location updated.', {})
  }

  const deliverShipment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (selectedBooking?.tripId) {
      toast.error('Record trip-linked delivery in the Delivery Register so proof of delivery stays synchronized.')
      return
    }
    if (!selectedBooking || !deliveryReceiver.trim() || !deliveryProof.trim()) {
      toast.error('Record the recipient and delivery confirmation before marking this shipment delivered.')
      return
    }
    recordEvent(
      selectedBooking,
      'delivered',
      selectedBooking.destinationCity,
      `Received by ${deliveryReceiver.trim()}. ${deliveryProof.trim()}`,
      {
        actualDeliveryAt: new Date().toISOString(),
        deliveryReceivedBy: deliveryReceiver.trim(),
        deliveryNotes: deliveryProof.trim(),
      },
    )
  }

  const cancelShipment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (selectedBooking?.tripId) {
      toast.error('Cancel the planned trip from the Trip Board to release its bookings.')
      return
    }
    if (!selectedBooking || !cancelReason.trim()) {
      toast.error('Enter a reason before cancelling the shipment.')
      return
    }
    recordEvent(selectedBooking, 'cancelled', selectedBooking.currentLocation ?? selectedBooking.originCity, cancelReason.trim(), {})
  }

  const columns: Column<Booking>[] = [
    { key: 'code', header: 'Booking ref', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'tracking', header: 'Tracking no.', value: (row) => row.trackingNumber ?? '', cell: (row) => row.trackingNumber ?? 'Not assigned' },
    { key: 'customer', header: 'Customer', value: (row) => row.customerName, sortable: true, cell: (row) => <div><p className="font-medium">{row.customerName}</p><p className="text-xs text-muted-foreground">{row.customerPhone}</p></div> },
    { key: 'route', header: 'Route', value: (row) => `${row.originCity} ${row.destinationCity}`, sortable: true, cell: (row) => <span>{row.originCity} → {row.destinationCity}</span> },
    { key: 'pickup', header: 'Pickup date', value: (row) => row.pickupDate, sortable: true, cell: (row) => formatDate(row.pickupDate) },
    { key: 'driver', header: 'Driver / vehicle / crew', value: (row) => `${row.driverName ?? ''} ${row.vehicleRegistration ?? ''} ${(row.crewMemberIds ?? []).map((id) => crewMembers.find((member) => member.id === id)?.name ?? '').join(' ')}`, cell: (row) => <div>{row.driverName ?? 'Unassigned'}<p className="text-xs text-muted-foreground">{row.vehicleRegistration ?? 'No vehicle'}{row.crewMemberIds?.length ? ` · ${row.crewMemberIds.map((id) => crewMembers.find((member) => member.id === id)?.name ?? '').filter(Boolean).join(', ')}` : ''}</p></div> },
    { key: 'location', header: 'Last location', value: (row) => row.currentLocation ?? row.originCity, cell: (row) => row.currentLocation ?? row.originCity },
    { key: 'status', header: 'Shipment status', value: (row) => activeShipmentStatus(row), cell: (row) => statusBadge(activeShipmentStatus(row)) },
    { key: 'manage', header: 'Actions', cell: (row) => <Button size="sm" variant="outline" onClick={() => selectBooking(row)}>Manage</Button> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Shipment register"
        description="Assign transport, dispatch confirmed bookings, record live location updates and confirm delivery."
        breadcrumbs={[{ label: 'Booking & Shipment' }, { label: 'Shipment Register' }]}
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/booking-shipment/booking-register" />}><ClipboardListIcon data-icon="inline-start" />Booking register</Button>}
      />
      <div className="overflow-x-auto pb-1">
        <div className="grid min-w-[800px] grid-cols-5 gap-3">
          <MetricCard label="Awaiting dispatch" value={String(count('confirmed'))} icon={<PackageCheckIcon />} />
          <MetricCard label="Scheduled" value={String(count('scheduled'))} icon={<ClipboardListIcon />} />
          <MetricCard label="In transit" value={String(count('in-transit'))} icon={<TruckIcon />} />
          <MetricCard label="Delivered" value={String(count('delivered'))} icon={<CheckCircle2Icon />} />
          <MetricCard label="Cancelled" value={String(count('cancelled'))} icon={<AlertTriangleIcon />} />
        </div>
      </div>
      {selectedBooking ? (
        <Card id="shipment-workspace">
          <CardHeader>
            <CardTitle>Manage shipment · {selectedBooking.code}</CardTitle>
            <CardDescription>
              {companies.find((company) => company.id === selectedBooking.companyId)?.name ?? 'Company'} · {branches.find((branch) => branch.id === selectedBooking.branchId)?.name ?? 'Branch'} · {selectedBooking.customerName}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(18rem,0.8fr)]">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                {statusBadge(activeShipmentStatus(selectedBooking))}
                <span className="text-sm text-muted-foreground">{selectedBooking.originCity} → {selectedBooking.destinationCity}</span>
                <span className="text-sm text-muted-foreground">Pickup {formatDate(selectedBooking.pickupDate)}</span>
              </div>
              {activeShipmentStatus(selectedBooking) === 'confirmed' ? (
                <form onSubmit={scheduleShipment} className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="shipment-vehicle">Vehicle registration *</Label>
                    <Input
                      id="shipment-vehicle"
                      list="shipment-fleet-vehicles"
                      value={vehicleRegistration}
                      onChange={(event) => setVehicleRegistration(event.target.value)}
                      placeholder="Select a fleet vehicle or enter an external registration"
                      required
                    />
                    <datalist id="shipment-fleet-vehicles">
                      {selectableVehicles.map((vehicle) => (
                        <option key={vehicle.id} value={vehicle.registrationNumber}>
                          {vehicle.vehicleType} · {vehicle.operationalStatus}
                        </option>
                      ))}
                    </datalist>
                    <p className="text-xs text-muted-foreground">Registered fleet vehicles are suggested; external vehicle registrations can still be entered.</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="shipment-driver">Driver name *</Label>
                    <Input
                      id="shipment-driver"
                      list="shipment-registered-drivers"
                      value={driverName}
                      onChange={(event) => {
                        const name = event.target.value
                        setDriverName(name)
                        const driver = selectableDrivers.find(
                          (item) => item.name.trim().toLowerCase() === name.trim().toLowerCase(),
                        )
                        if (driver?.phone) setDriverPhone(driver.phone)
                      }}
                      required
                    />
                    <datalist id="shipment-registered-drivers">
                      {selectableDrivers.map((driver) => (
                        <option key={driver.id} value={driver.name}>
                          {driver.employeeId} · {driver.phone}
                        </option>
                      ))}
                    </datalist>
                  </div>
                  <Field id="shipment-driver-phone" label="Driver mobile" value={driverPhone} onChange={setDriverPhone} placeholder="01XXXXXXXXX" required />
                  <div className="space-y-2">
                    <Label htmlFor="shipment-crew">Crew members</Label>
                    <select
                      id="shipment-crew"
                      multiple
                      value={selectedCrewMemberIds}
                      onChange={(event) =>
                        setSelectedCrewMemberIds(
                          Array.from(event.currentTarget.selectedOptions, (option) => option.value),
                        )
                      }
                      className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
                    >
                      {selectableCrewMembers.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.name} · {member.role}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-muted-foreground">Optional. Use Ctrl or Cmd to select more than one crew member.</p>
                  </div>
                  <Field id="shipment-tracking" label="Tracking number" value={trackingNumber} onChange={setTrackingNumber} placeholder={`TRK-${selectedBooking.code}`} />
                  <div className="sm:col-span-2"><Button type="submit"><TruckIcon data-icon="inline-start" />Assign & schedule</Button></div>
                </form>
              ) : null}
              {activeShipmentStatus(selectedBooking) === 'scheduled' ? (
                <div className="grid gap-3">
                  {selectedBooking.tripId ? (
                    <p className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                      This booking is assigned to a trip. Begin trip dispatch in the <Link className="font-medium text-primary underline" href="/loading-dispatch/loading-requests">Loading Requests</Link> page.
                    </p>
                  ) : null}
                  <div className="rounded-lg bg-muted/40 p-3 text-sm">
                    <p><span className="text-muted-foreground">Driver:</span> {selectedBooking.driverName} · {selectedBooking.driverPhone}</p>
                    <p><span className="text-muted-foreground">Vehicle:</span> {selectedBooking.vehicleRegistration}</p>
                    <p><span className="text-muted-foreground">Tracking:</span> {selectedBooking.trackingNumber}</p>
                  </div>
                  {!selectedBooking.tripId ? (
                    <>
                      <Field id="dispatch-location" label="Dispatch location" value={location} onChange={setLocation} required />
                      <Field id="dispatch-note" label="Dispatch note" value={updateNote} onChange={setUpdateNote} placeholder="Optional dispatch note" />
                      <div><Button onClick={dispatchShipment}><TruckIcon data-icon="inline-start" />Mark picked up & dispatch</Button></div>
                    </>
                  ) : null}
                </div>
              ) : null}
              {activeShipmentStatus(selectedBooking) === 'in-transit' ? (
                <div className="grid gap-5">
                  <form onSubmit={addLocationUpdate} className="grid gap-4 sm:grid-cols-2">
                    <Field id="current-location" label="Current location" value={location} onChange={setLocation} required />
                    <Field id="location-update-note" label="Update note" value={updateNote} onChange={setUpdateNote} placeholder="Optional status update" />
                    <div className="sm:col-span-2"><Button type="submit" variant="outline"><MapPinIcon data-icon="inline-start" />Record location update</Button></div>
                  </form>
                  {selectedBooking.tripId ? (
                    <p className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                      This shipment is assigned to a trip. Record its recipient and proof in the <Link className="font-medium text-primary underline" href="/loading-dispatch/delivery-register">Delivery Register</Link>.
                    </p>
                  ) : (
                    <form onSubmit={deliverShipment} className="grid gap-4 border-t pt-4 sm:grid-cols-2">
                      <Field id="delivery-receiver" label="Received by" value={deliveryReceiver} onChange={setDeliveryReceiver} required />
                      <div className="grid gap-1.5 sm:col-span-2">
                        <Label htmlFor="delivery-proof">Delivery confirmation / proof reference <span className="text-destructive">*</span></Label>
                        <Textarea id="delivery-proof" value={deliveryProof} onChange={(event) => setDeliveryProof(event.target.value)} required placeholder="Record signed POD, receipt reference, or delivery condition." className="min-h-20 bg-background" />
                      </div>
                      <div className="sm:col-span-2"><Button type="submit"><CheckCircle2Icon data-icon="inline-start" />Confirm delivery</Button></div>
                    </form>
                  )}
                </div>
              ) : null}
              {activeShipmentStatus(selectedBooking) === 'delivered' ? (
                <div className="rounded-lg border border-success/30 bg-success/5 p-4 text-sm">
                  <p className="font-medium">Delivered {formatDate(selectedBooking.actualDeliveryAt)}</p>
                  <p className="mt-1 text-muted-foreground">Received by {selectedBooking.deliveryReceivedBy ?? '—'}</p>
                  <p className="mt-1">{selectedBooking.deliveryNotes ?? 'No delivery note recorded.'}</p>
                </div>
              ) : null}
              {selectedBooking.tripId && activeShipmentStatus(selectedBooking) === 'scheduled' ? (
                <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
                  This booking is reserved by a planned trip. Cancel the trip from the <Link className="font-medium text-primary underline" href="/routes-trips/trip-board">Trip Board</Link> to release it.
                </p>
              ) : null}
              {(activeShipmentStatus(selectedBooking) === 'confirmed' || activeShipmentStatus(selectedBooking) === 'scheduled') && !selectedBooking.tripId ? (
                <form onSubmit={cancelShipment} className="grid gap-3 border-t pt-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <Field id="cancel-reason" label="Cancellation reason" value={cancelReason} onChange={setCancelReason} placeholder="Required if cancelling" />
                  <div className="flex items-end"><Button type="submit" variant="destructive" disabled={!cancelReason.trim()}>Cancel shipment</Button></div>
                </form>
              ) : null}
            </div>
            <section className="rounded-lg border p-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><MapPinIcon className="size-4" />Shipment timeline</h3>
              <ol className="space-y-4">
                {(selectedBooking.trackingEvents?.length
                  ? [...selectedBooking.trackingEvents].reverse()
                  : [{
                      id: `created-${selectedBooking.id}`,
                      status: 'confirmed' as const,
                      location: selectedBooking.originCity,
                      note: 'Booking confirmed.',
                      occurredAt: selectedBooking.createdAt,
                      actor: selectedBooking.createdBy,
                    }]
                ).map((event) => (
                  <li key={event.id} className="relative border-l pl-4 last:border-l-transparent">
                    <span className="absolute -left-1.25 top-1 size-2 rounded-full bg-primary" />
                    <p className="text-sm font-medium">{readableStatus(event.status)} · {event.location || 'Location not set'}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{event.note}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{formatDate(event.occurredAt)} · {event.actor}</p>
                  </li>
                ))}
              </ol>
            </section>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader><CardTitle>Shipment queue</CardTitle><CardDescription>Choose a booking to assign its vehicle, dispatch it, update its location or record proof of delivery.</CardDescription></CardHeader>
        <CardContent>
          <DataTable
            rows={bookings}
            columns={columns}
            searchPlaceholder="Search shipment, booking, customer, route or driver…"
            exportName="shipment-register"
            emptyTitle="No bookings to ship"
            emptyDescription="Create a booking first; confirmed bookings will appear here for transport assignment."
          />
        </CardContent>
      </Card>
    </div>
  )
}

export function ConsignmentNotesPage() {
  const allBookings = useEntityList('bookings')
  const allNotes = useEntityList('consignmentNotes')
  const { user } = useCurrentUser()
  const bookings = allBookings.filter((booking) => !user || user.companyIds.includes(booking.companyId))
  const notes = allNotes.filter((note) => !user || user.companyIds.includes(note.companyId))
  const [bookingId, setBookingId] = useState('')
  const [consigneeName, setConsigneeName] = useState('')
  const [consigneePhone, setConsigneePhone] = useState('')
  const [remarks, setRemarks] = useState('')
  const [activeNoteId, setActiveNoteId] = useState('')
  const selectedBooking = bookings.find((booking) => booking.id === bookingId)
  const activeNote = notes.find((note) => note.id === activeNoteId)
  const availableBookings = bookings.filter(
    (booking) => booking.status !== 'cancelled' && !notes.some((note) => note.bookingId === booking.id),
  )

  const createNote = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedBooking || !consigneeName.trim() || !validBangladeshPhone(consigneePhone)) {
      toast.error('Select a booking and enter the consignee name and a valid Bangladesh mobile number.')
      return
    }
    if (repositories.consignmentNotes.list().some((note) => note.bookingId === selectedBooking.id)) {
      toast.error('A consignment note already exists for this booking.')
      return
    }
    const note = repositories.consignmentNotes.create({
      companyId: selectedBooking.companyId,
      branchId: selectedBooking.branchId,
      bookingId: selectedBooking.id,
      issueDate: today(),
      consignorName: selectedBooking.customerName,
      consignorPhone: selectedBooking.customerPhone,
      consigneeName: consigneeName.trim(),
      consigneePhone: consigneePhone.trim(),
      originCity: selectedBooking.originCity,
      destinationCity: selectedBooking.destinationCity,
      pickupAddress: selectedBooking.pickupAddress,
      deliveryAddress: selectedBooking.deliveryAddress,
      service: selectedBooking.service,
      cargoDescription: selectedBooking.cargoDescription,
      packageCount: selectedBooking.packageCount,
      weightKg: selectedBooking.weightKg,
      vehicleType: selectedBooking.vehicleType,
      freightCharge: selectedBooking.freightCharge,
      notes: remarks.trim() || selectedBooking.notes,
      code: nextDocumentNumber('CN', new Date(), selectedBooking.companyId),
      status: 'issued',
    })
    setActiveNoteId(note.id)
    setBookingId('')
    setConsigneeName('')
    setConsigneePhone('')
    setRemarks('')
    toast.success(`Consignment note ${note.code} issued.`)
  }

  const printNote = () => {
    document.body.classList.add('printing-consignment-note')
    window.addEventListener('afterprint', () => document.body.classList.remove('printing-consignment-note'), { once: true })
    window.print()
  }

  const columns: Column<ConsignmentNote>[] = [
    { key: 'code', header: 'Note no.', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'booking', header: 'Booking', value: (row) => bookings.find((booking) => booking.id === row.bookingId)?.code ?? '', cell: (row) => bookings.find((booking) => booking.id === row.bookingId)?.code ?? '—' },
    { key: 'consignor', header: 'Consignor', value: (row) => row.consignorName, sortable: true, cell: (row) => <div>{row.consignorName}<p className="text-xs text-muted-foreground">{row.consignorPhone}</p></div> },
    { key: 'consignee', header: 'Consignee', value: (row) => row.consigneeName, sortable: true, cell: (row) => <div>{row.consigneeName}<p className="text-xs text-muted-foreground">{row.consigneePhone}</p></div> },
    { key: 'route', header: 'Route', value: (row) => `${row.originCity} ${row.destinationCity}`, cell: (row) => `${row.originCity} → ${row.destinationCity}` },
    { key: 'date', header: 'Issue date', value: (row) => row.issueDate, sortable: true, cell: (row) => formatDate(row.issueDate) },
    { key: 'status', header: 'Status', value: (row) => row.status, cell: (row) => statusBadge(row.status) },
    { key: 'actions', header: 'Actions', cell: (row) => <Button size="sm" variant="outline" onClick={() => setActiveNoteId(row.id)}>View / print</Button> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Consignment notes"
        description="Issue and reprint shipment documents linked to confirmed bookings."
        breadcrumbs={[{ label: 'Booking & Shipment' }, { label: 'Consignment Notes' }]}
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/booking-shipment/shipment-register" />}><TruckIcon data-icon="inline-start" />Shipment register</Button>}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <Card>
          <CardHeader><CardTitle>Issue a consignment note</CardTitle><CardDescription>One note can be issued per booking. Cargo and route details are copied from the booking record.</CardDescription></CardHeader>
          <CardContent>
            {availableBookings.length ? (
              <form onSubmit={createNote} className="grid gap-4">
                <SelectField
                  id="consignment-booking"
                  label="Booking"
                  value={bookingId}
                  onChange={(value) => setBookingId(value)}
                  required
                  options={availableBookings.map((booking) => ({
                    value: booking.id,
                    label: `${booking.code} · ${booking.customerName} · ${booking.originCity} → ${booking.destinationCity}`,
                  }))}
                />
                <Field id="consignee-name" label="Consignee / recipient" value={consigneeName} onChange={setConsigneeName} required />
                <Field id="consignee-phone" label="Recipient mobile" value={consigneePhone} onChange={setConsigneePhone} placeholder="01XXXXXXXXX" required />
                <div className="grid gap-1.5">
                  <Label htmlFor="consignment-remarks">Handling / document remarks</Label>
                  <Textarea id="consignment-remarks" value={remarks} onChange={(event) => setRemarks(event.target.value)} placeholder="Optional cargo handling or delivery instructions" className="min-h-20 bg-background" />
                </div>
                {selectedBooking ? (
                  <div className="rounded-lg bg-muted/40 p-3 text-sm">
                    <p className="font-medium">{selectedBooking.cargoDescription}</p>
                    <p className="text-muted-foreground">{selectedBooking.packageCount} packages · {selectedBooking.weightKg} kg · {selectedBooking.service}</p>
                    <p className="mt-1 text-muted-foreground">{selectedBooking.pickupAddress} → {selectedBooking.deliveryAddress}</p>
                  </div>
                ) : null}
                <Button type="submit"><FileTextIcon data-icon="inline-start" />Issue consignment note</Button>
              </form>
            ) : (
              <div className="rounded-lg border border-dashed p-6 text-center">
                <p className="font-medium">No eligible bookings</p>
                <p className="mt-1 text-sm text-muted-foreground">Create a booking without an existing consignment note to issue a document.</p>
                <Button className="mt-4" nativeButton={false} render={<Link href="/booking-shipment/new-booking" />}>Create booking</Button>
              </div>
            )}
          </CardContent>
        </Card>
        {activeNote ? (
          <Card data-printable-consignment-note>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div><CardTitle>Consignment note · {activeNote.code}</CardTitle><CardDescription>Issued {formatDate(activeNote.issueDate)} · Booking {bookings.find((booking) => booking.id === activeNote.bookingId)?.code ?? '—'}</CardDescription></div>
              <Button className="print:hidden" variant="outline" size="sm" onClick={printNote}><PrinterIcon data-icon="inline-start" />Print</Button>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border p-3"><p className="text-xs font-medium uppercase text-muted-foreground">Consignor</p><p className="mt-2 font-semibold">{activeNote.consignorName}</p><p className="text-sm text-muted-foreground">{activeNote.consignorPhone}</p></div>
                <div className="rounded-lg border p-3"><p className="text-xs font-medium uppercase text-muted-foreground">Consignee</p><p className="mt-2 font-semibold">{activeNote.consigneeName}</p><p className="text-sm text-muted-foreground">{activeNote.consigneePhone}</p></div>
              </div>
              <dl className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
                <div><dt className="text-xs text-muted-foreground">Pickup</dt><dd className="text-sm font-medium">{activeNote.pickupAddress}, {activeNote.originCity}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Delivery</dt><dd className="text-sm font-medium">{activeNote.deliveryAddress}, {activeNote.destinationCity}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Cargo</dt><dd className="text-sm font-medium">{activeNote.cargoDescription}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Packages / weight</dt><dd className="text-sm font-medium">{activeNote.packageCount} / {activeNote.weightKg} kg</dd></div>
                <div><dt className="text-xs text-muted-foreground">Service / vehicle</dt><dd className="text-sm font-medium">{activeNote.service} / {activeNote.vehicleType}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Freight charge</dt><dd className="text-sm font-medium">{formatMoney(activeNote.freightCharge)}</dd></div>
              </dl>
              {activeNote.notes ? <p className="rounded-lg bg-muted/40 p-3 text-sm"><span className="font-medium">Remarks:</span> {activeNote.notes}</p> : null}
              <div className="grid grid-cols-2 gap-6 pt-6 text-center text-xs text-muted-foreground"><div className="border-t pt-2">Consignor signature</div><div className="border-t pt-2">Received by / signature</div></div>
            </CardContent>
          </Card>
        ) : (
          <Card><CardHeader><CardTitle>Document preview</CardTitle><CardDescription>Select a note from the register to view or print its cargo details.</CardDescription></CardHeader><CardContent className="flex min-h-40 items-center justify-center text-sm text-muted-foreground"><FileTextIcon className="mr-2 size-4" />No note selected</CardContent></Card>
        )}
      </div>
      <Card>
        <CardHeader><CardTitle>Consignment note register</CardTitle><CardDescription>Issued notes are linked to their source booking and can be reprinted at any time.</CardDescription></CardHeader>
        <CardContent><DataTable rows={notes} columns={columns} searchPlaceholder="Search note, booking, consignor or consignee…" exportName="consignment-notes" emptyTitle="No consignment notes issued" emptyDescription="Issue a note from a booking to keep a printable record of the shipment." /></CardContent>
      </Card>
    </div>
  )
}

export function CargoClaimsPage() {
  const allBookings = useEntityList('bookings')
  const allClaims = useEntityList('cargoClaims')
  const { user } = useCurrentUser()
  const bookings = allBookings.filter((booking) => !user || user.companyIds.includes(booking.companyId))
  const claims = allClaims.filter((claim) => !user || user.companyIds.includes(claim.companyId))
  const [bookingId, setBookingId] = useState('')
  const [category, setCategory] = useState<CargoClaimCategory>('Damage')
  const [reportedAt, setReportedAt] = useState(today())
  const [claimAmount, setClaimAmount] = useState('')
  const [description, setDescription] = useState('')
  const [selectedClaimId, setSelectedClaimId] = useState('')
  const [approvedAmount, setApprovedAmount] = useState('')
  const [settlementAmount, setSettlementAmount] = useState('')
  const [reviewNote, setReviewNote] = useState('')
  const selectedBooking = bookings.find((booking) => booking.id === bookingId)
  const selectedClaim = claims.find((claim) => claim.id === selectedClaimId)
  const openCount = claims.filter((claim) => ['reported', 'under-review', 'approved'].includes(claim.status)).length
  const totalClaimed = claims.reduce((total, claim) => total + Number(claim.claimAmount || 0), 0)
  const totalSettled = claims.reduce((total, claim) => total + Number(claim.settlementAmount || 0), 0)

  const createClaim = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedBooking || !reportedAt || !description.trim() || !Number.isFinite(Number(claimAmount)) || Number(claimAmount) <= 0) {
      toast.error('Select a booking and provide the report date, claim amount and issue details.')
      return
    }
    const claim = repositories.cargoClaims.create({
      companyId: selectedBooking.companyId,
      branchId: selectedBooking.branchId,
      bookingId: selectedBooking.id,
      customerName: selectedBooking.customerName,
      reportedAt,
      category,
      claimAmount: Number(claimAmount).toFixed(2),
      description: description.trim(),
      code: nextDocumentNumber('CLM', new Date(), selectedBooking.companyId),
      status: 'reported',
    })
    setSelectedClaimId(claim.id)
    setApprovedAmount(claim.claimAmount)
    setSettlementAmount(claim.claimAmount)
    setBookingId('')
    setClaimAmount('')
    setDescription('')
    toast.success(`Cargo claim ${claim.code} reported.`)
  }

  const chooseClaim = (claim: CargoClaim) => {
    setSelectedClaimId(claim.id)
    setApprovedAmount(claim.approvedAmount ?? claim.claimAmount)
    setSettlementAmount(claim.settlementAmount ?? claim.approvedAmount ?? claim.claimAmount)
    setReviewNote(claim.reviewNote ?? '')
  }

  const updateClaim = (status: string, patch: Partial<CargoClaim> = {}) => {
    if (!selectedClaim) return
    const updated = repositories.cargoClaims.update(selectedClaim.id, { ...patch, status })
    if (!updated) {
      toast.error('The claim could not be updated.')
      return
    }
    toast.success(`${updated.code} moved to ${readableStatus(status)}.`)
  }

  const approveClaim = () => {
    if (!selectedClaim || !Number.isFinite(Number(approvedAmount)) || Number(approvedAmount) <= 0 || Number(approvedAmount) > Number(selectedClaim.claimAmount)) {
      toast.error('The approved amount must be greater than zero and cannot exceed the claim amount.')
      return
    }
    updateClaim('approved', { approvedAmount: Number(approvedAmount).toFixed(2), reviewNote: reviewNote.trim() })
  }

  const rejectClaim = () => {
    if (!reviewNote.trim()) {
      toast.error('Enter a reason before rejecting the claim.')
      return
    }
    updateClaim('rejected', { reviewNote: reviewNote.trim(), resolvedAt: new Date().toISOString() })
  }

  const settleClaim = () => {
    if (!selectedClaim || !Number.isFinite(Number(settlementAmount)) || Number(settlementAmount) <= 0 || Number(settlementAmount) > Number(selectedClaim.approvedAmount ?? selectedClaim.claimAmount)) {
      toast.error('Settlement must be greater than zero and cannot exceed the approved amount.')
      return
    }
    updateClaim('settled', { settlementAmount: Number(settlementAmount).toFixed(2), resolvedAt: new Date().toISOString() })
  }

  const columns: Column<CargoClaim>[] = [
    { key: 'code', header: 'Claim ref', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'booking', header: 'Booking', value: (row) => bookings.find((booking) => booking.id === row.bookingId)?.code ?? '', cell: (row) => bookings.find((booking) => booking.id === row.bookingId)?.code ?? '—' },
    { key: 'customer', header: 'Customer', value: (row) => row.customerName, sortable: true, cell: (row) => row.customerName },
    { key: 'category', header: 'Issue', value: (row) => row.category, cell: (row) => row.category },
    { key: 'reported', header: 'Reported', value: (row) => row.reportedAt, sortable: true, cell: (row) => formatDate(row.reportedAt) },
    { key: 'amount', header: 'Claim amount', value: (row) => Number(row.claimAmount), sortable: true, align: 'right', cell: (row) => formatMoney(row.claimAmount) },
    { key: 'status', header: 'Status', value: (row) => row.status, cell: (row) => statusBadge(row.status) },
    { key: 'actions', header: 'Actions', cell: (row) => <Button size="sm" variant="outline" onClick={() => chooseClaim(row)}>Review</Button> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Cargo claims"
        description="Record cargo loss, damage, shortage or delay claims and follow them through review and settlement."
        breadcrumbs={[{ label: 'Booking & Shipment' }, { label: 'Cargo Claims' }]}
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/booking-shipment/shipment-register" />}><TruckIcon data-icon="inline-start" />Shipment register</Button>}
      />
      <div className="overflow-x-auto pb-1">
        <div className="grid min-w-[720px] grid-cols-3 gap-3">
          <MetricCard label="Open claims" value={String(openCount)} icon={<AlertTriangleIcon />} />
          <MetricCard label="Total claimed" value={formatMoney(totalClaimed)} icon={<FileTextIcon />} />
          <MetricCard label="Total settled" value={formatMoney(totalSettled)} icon={<CheckCircle2Icon />} />
        </div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <Card>
          <CardHeader><CardTitle>Report cargo claim</CardTitle><CardDescription>Every claim is linked to a booking and begins in the reported queue.</CardDescription></CardHeader>
          <CardContent>
            {bookings.length ? (
              <form onSubmit={createClaim} className="grid gap-4">
                <SelectField
                  id="claim-booking"
                  label="Booking"
                  value={bookingId}
                  onChange={setBookingId}
                  required
                  options={bookings.map((booking) => ({ value: booking.id, label: `${booking.code} · ${booking.customerName} · ${booking.originCity} → ${booking.destinationCity}` }))}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <SelectField id="claim-category" label="Issue type" value={category} onChange={(value) => setCategory(value as CargoClaimCategory)} options={claimCategories.map((item) => ({ value: item, label: item }))} />
                  <Field id="claim-date" label="Report date" type="date" value={reportedAt} onChange={setReportedAt} required />
                  <Field id="claim-amount" label="Claim amount (BDT)" type="number" min="0.01" step="0.01" value={claimAmount} onChange={setClaimAmount} required />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="claim-description">Issue details <span className="text-destructive">*</span></Label>
                  <Textarea id="claim-description" value={description} onChange={(event) => setDescription(event.target.value)} required placeholder="Describe the reported loss, damage, shortage or delay." className="min-h-24 bg-background" />
                </div>
                {selectedBooking ? <p className="text-sm text-muted-foreground">Customer: {selectedBooking.customerName} · {selectedBooking.originCity} → {selectedBooking.destinationCity}</p> : null}
                <Button type="submit"><AlertTriangleIcon data-icon="inline-start" />Report claim</Button>
              </form>
            ) : (
              <div className="rounded-lg border border-dashed p-6 text-center">
                <p className="font-medium">No bookings available</p>
                <p className="mt-1 text-sm text-muted-foreground">A cargo claim must reference a booking.</p>
                <Button className="mt-4" nativeButton={false} render={<Link href="/booking-shipment/new-booking" />}>Create booking</Button>
              </div>
            )}
          </CardContent>
        </Card>
        {selectedClaim ? (
          <Card>
            <CardHeader>
              <CardTitle>Review claim · {selectedClaim.code}</CardTitle>
              <CardDescription>{selectedClaim.customerName} · Booking {bookings.find((booking) => booking.id === selectedClaim.bookingId)?.code ?? '—'} · Reported {formatDate(selectedClaim.reportedAt)}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">{statusBadge(selectedClaim.status)}<span className="text-sm">{selectedClaim.category}</span><span className="text-sm font-medium">{formatMoney(selectedClaim.claimAmount)} claimed</span></div>
              <p className="rounded-lg bg-muted/40 p-3 text-sm">{selectedClaim.description}</p>
              {selectedClaim.status === 'reported' ? (
                <Button onClick={() => updateClaim('under-review')}><ClipboardListIcon data-icon="inline-start" />Start review</Button>
              ) : null}
              {selectedClaim.status === 'under-review' ? (
                <div className="grid gap-4">
                  <Field id="claim-approved-amount" label="Approved amount (BDT)" type="number" min="0.01" step="0.01" value={approvedAmount} onChange={setApprovedAmount} required />
                  <div className="grid gap-1.5"><Label htmlFor="claim-review-note">Review / rejection note</Label><Textarea id="claim-review-note" value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Explain the decision; required when rejecting." className="min-h-20 bg-background" /></div>
                  <div className="flex flex-wrap gap-2"><Button onClick={approveClaim}><CheckCircle2Icon data-icon="inline-start" />Approve claim</Button><Button variant="destructive" onClick={rejectClaim}>Reject claim</Button></div>
                </div>
              ) : null}
              {selectedClaim.status === 'approved' ? (
                <div className="grid gap-4">
                  <p className="text-sm text-muted-foreground">Approved amount: {formatMoney(selectedClaim.approvedAmount ?? selectedClaim.claimAmount)}</p>
                  <Field id="claim-settlement-amount" label="Settlement amount (BDT)" type="number" min="0.01" step="0.01" value={settlementAmount} onChange={setSettlementAmount} required />
                  <Button onClick={settleClaim}><CheckCircle2Icon data-icon="inline-start" />Mark as settled</Button>
                </div>
              ) : null}
              {selectedClaim.reviewNote ? <p className="text-sm text-muted-foreground">Review note: {selectedClaim.reviewNote}</p> : null}
              {selectedClaim.status === 'settled' ? <p className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm">Settled {formatMoney(selectedClaim.settlementAmount ?? '0')} · {formatDate(selectedClaim.resolvedAt)}</p> : null}
              {selectedClaim.status === 'rejected' ? <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">Rejected · {formatDate(selectedClaim.resolvedAt)}</p> : null}
            </CardContent>
          </Card>
        ) : (
          <Card><CardHeader><CardTitle>Claim review</CardTitle><CardDescription>Select a claim from the register to review or record its resolution.</CardDescription></CardHeader><CardContent className="flex min-h-36 items-center text-sm text-muted-foreground">Reported → Under review → Approved / Rejected → Settled</CardContent></Card>
        )}
      </div>
      <Card>
        <CardHeader><CardTitle>Claim register</CardTitle><CardDescription>Search claims by reference, booking, customer or issue type.</CardDescription></CardHeader>
        <CardContent><DataTable rows={claims} columns={columns} searchPlaceholder="Search claim, booking, customer or issue…" exportName="cargo-claims" emptyTitle="No cargo claims" emptyDescription="Reported cargo claims will appear here for review." /></CardContent>
      </Card>
    </div>
  )
}

'use client'

import Link from 'next/link'
import { useState, type FormEvent, type ReactNode } from 'react'
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CalendarCheckIcon,
  CheckCircle2Icon,
  ClipboardCheckIcon,
  EditIcon,
  PlusIcon,
  SaveIcon,
  UsersIcon,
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
import { repositories, useEntityList } from '@/lib/data/repository'
import type {
  AttendancePersonType,
  AttendanceStatus,
  Booking,
  Branch,
  Company,
  CrewMember,
  CrewRole,
  Driver,
  DriverAttendance,
  DriverEmploymentType,
  DriverLicense,
  DriverLicenseCategory,
  DriverSettlement,
  DriverSettlementPaymentStatus,
  ExpensePaymentMethod,
} from '@/lib/data/types'

type DriversCrewPageKey =
  | 'driver-dashboard'
  | 'driver-register'
  | 'license-management'
  | 'crew-management'
  | 'driver-attendance'
  | 'driver-settlement'

const pageTitles: Record<DriversCrewPageKey, string> = {
  'driver-dashboard': 'Driver Dashboard',
  'driver-register': 'Driver Register',
  'license-management': 'License Management',
  'crew-management': 'Crew Management',
  'driver-attendance': 'Attendance',
  'driver-settlement': 'Settlement',
}

const pageLinks: Array<{ key: DriversCrewPageKey; description: string }> = [
  { key: 'driver-register', description: 'Manage driver details, employment and emergency contacts.' },
  { key: 'license-management', description: 'Track license categories, validity and renewal deadlines.' },
  { key: 'crew-management', description: 'Maintain assistants, helpers, loaders and other crew.' },
  { key: 'driver-attendance', description: 'Record daily attendance for drivers and crew.' },
  { key: 'driver-settlement', description: 'Settle driver trip payments against completed shipments.' },
]

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50'

const employmentTypes: DriverEmploymentType[] = ['Employee', 'Contract', 'Owner-operator']
const licenseCategories: DriverLicenseCategory[] = ['Light', 'Medium', 'Heavy', 'Professional', 'Other']
const crewRoles: CrewRole[] = ['Conductor', 'Assistant', 'Helper', 'Loader', 'Supervisor', 'Other']
const attendanceStatuses: AttendanceStatus[] = ['present', 'half-day', 'absent', 'leave', 'off-duty']
const paymentMethods: ExpensePaymentMethod[] = ['Cash', 'Bank transfer', 'Mobile banking', 'Card']

type DriverDraft = {
  companyId: string
  branchId: string
  employeeId: string
  name: string
  phone: string
  email: string
  nationalId: string
  address: string
  joiningDate: string
  employmentType: DriverEmploymentType
  emergencyContactName: string
  emergencyContactPhone: string
  notes: string
}

type CrewDraft = DriverDraft & { role: CrewRole }

type LicenseDraft = {
  driverId: string
  category: DriverLicenseCategory
  licenseNumber: string
  issueDate: string
  expiryDate: string
  issuingAuthority: string
  notes: string
}

type AttendanceDraft = {
  personType: AttendancePersonType
  personId: string
  attendanceDate: string
  attendanceStatus: AttendanceStatus
  checkInTime: string
  checkOutTime: string
  notes: string
}

type SettlementDraft = {
  driverId: string
  bookingId: string
  settlementDate: string
  amount: string
  paymentMethod: ExpensePaymentMethod
  reference: string
  note: string
  paymentStatus: DriverSettlementPaymentStatus
}

type ExpiryState = 'Expired' | 'Due soon' | 'Valid'

function localDateString(date = new Date()) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 10)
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

function formatMoney(value: string | number) {
  const amount = new Decimal(value || 0)
  return `৳${amount.toNumber().toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function expiryState(expiryDate: string, today = localDateString()): ExpiryState {
  const days = dateDifferenceInDays(expiryDate, today)
  if (!Number.isFinite(days) || days < 0) return 'Expired'
  if (days <= 30) return 'Due soon'
  return 'Valid'
}

function expiryDescription(expiryDate: string, today = localDateString()) {
  const days = dateDifferenceInDays(expiryDate, today)
  if (!Number.isFinite(days)) return 'Invalid expiry date'
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} overdue`
  if (days === 0) return 'Expires today'
  return `${days} day${days === 1 ? '' : 's'} remaining`
}

function visibleCompanyRecords<T extends { companyId?: string }>(records: T[], userCompanyIds?: string[]) {
  if (!userCompanyIds?.length) return records
  return records.filter((record) => !record.companyId || userCompanyIds.includes(record.companyId))
}

function useStaffReferenceData() {
  const { user } = useCurrentUser()
  const allCompanies = useEntityList('companies')
  const allBranches = useEntityList('branches')
  const companies = allCompanies.filter(
    (company) => (!user?.companyIds.length || user.companyIds.includes(company.id)) && company.isActive,
  )
  const branches = visibleCompanyRecords(allBranches, user?.companyIds).filter((branch) => branch.isActive)
  return { user, companies, branches }
}

function initialCompanyBranch(
  companies: Company[],
  branches: Branch[],
  user?: { defaultCompanyId: string; defaultBranchId: string } | null,
) {
  const companyId =
    companies.find((company) => company.id === user?.defaultCompanyId)?.id ?? companies[0]?.id ?? ''
  const branchId =
    branches.find((branch) => branch.id === user?.defaultBranchId && branch.companyId === companyId)?.id ??
    branches.find((branch) => branch.companyId === companyId)?.id ??
    ''
  return { companyId, branchId }
}

function emptyDriverDraft(companyId: string, branchId: string): DriverDraft {
  return {
    companyId,
    branchId,
    employeeId: '',
    name: '',
    phone: '',
    email: '',
    nationalId: '',
    address: '',
    joiningDate: localDateString(),
    employmentType: 'Employee',
    emergencyContactName: '',
    emergencyContactPhone: '',
    notes: '',
  }
}

function emptyCrewDraft(companyId: string, branchId: string): CrewDraft {
  return { ...emptyDriverDraft(companyId, branchId), role: 'Assistant' }
}

function emptyLicenseDraft(driverId: string): LicenseDraft {
  return {
    driverId,
    category: 'Heavy',
    licenseNumber: '',
    issueDate: localDateString(),
    expiryDate: '',
    issuingAuthority: '',
    notes: '',
  }
}

function emptyAttendanceDraft(personType: AttendancePersonType, personId: string): AttendanceDraft {
  return {
    personType,
    personId,
    attendanceDate: localDateString(),
    attendanceStatus: 'present',
    checkInTime: '',
    checkOutTime: '',
    notes: '',
  }
}

function emptySettlementDraft(driverId: string): SettlementDraft {
  return {
    driverId,
    bookingId: '',
    settlementDate: localDateString(),
    amount: '',
    paymentMethod: 'Cash',
    reference: '',
    note: '',
    paymentStatus: 'pending',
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

function StaffHeader({ pageKey, description, actions }: {
  pageKey: DriversCrewPageKey
  description: string
  actions?: ReactNode
}) {
  return (
    <PageHeader
      title={pageTitles[pageKey]}
      description={description}
      breadcrumbs={[
        { label: 'Drivers & Crew', href: '/drivers-crew/driver-dashboard' },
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

function ExpiryBadge({ state }: { state: ExpiryState }) {
  return (
    <Badge
      variant={state === 'Expired' ? 'destructive' : state === 'Due soon' ? 'secondary' : 'outline'}
      className={state === 'Valid' ? 'text-emerald-700 dark:text-emerald-400' : undefined}
    >
      {state}
    </Badge>
  )
}

function driverForBooking(booking: Booking, drivers: Driver[]) {
  if (booking.driverId) return drivers.find((driver) => driver.id === booking.driverId)
  const name = booking.driverName?.trim().toLowerCase()
  if (!name) return undefined
  return drivers.find(
    (driver) => driver.companyId === booking.companyId && driver.name.trim().toLowerCase() === name,
  )
}

function DriverDashboardPage() {
  const { user } = useCurrentUser()
  const drivers = visibleCompanyRecords(useEntityList('drivers'), user?.companyIds)
  const crewMembers = visibleCompanyRecords(useEntityList('crewMembers'), user?.companyIds)
  const licenses = visibleCompanyRecords(useEntityList('driverLicenses'), user?.companyIds)
  const attendance = visibleCompanyRecords(useEntityList('driverAttendances'), user?.companyIds)
  const settlements = visibleCompanyRecords(useEntityList('driverSettlements'), user?.companyIds)
  const today = localDateString()
  const activeDrivers = drivers.filter((driver) => driver.isActive)
  const activeCrew = crewMembers.filter((member) => member.isActive)
  const todayAttendance = attendance.filter((record) => record.isActive && record.attendanceDate === today)
  const onDuty = todayAttendance.filter(
    (record) => record.attendanceStatus === 'present' || record.attendanceStatus === 'half-day',
  ).length
  const activeLicenses = licenses.filter((license) => license.isActive)
  const expiredLicenses = activeLicenses.filter((license) => expiryState(license.expiryDate, today) === 'Expired')
  const dueLicenses = activeLicenses.filter((license) => expiryState(license.expiryDate, today) === 'Due soon')
  const pendingSettlements = settlements.filter(
    (settlement) => settlement.isActive && settlement.paymentStatus === 'pending',
  )
  const pendingAmount = pendingSettlements.reduce(
    (total, settlement) => total.plus(settlement.amount || 0),
    new Decimal(0),
  )
  const upcoming = [...expiredLicenses, ...dueLicenses]
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
    .slice(0, 5)

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <StaffHeader
        pageKey="driver-dashboard"
        description="Monitor driver and crew headcount, attendance, license compliance and trip settlements."
        actions={<Button nativeButton={false} render={<Link href="/drivers-crew/driver-register" />}><PlusIcon data-icon="inline-start" />Add driver</Button>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Active drivers" value={activeDrivers.length} note="Drivers in the active register" icon={<UsersIcon className="size-4" />} />
        <MetricCard label="Active crew" value={activeCrew.length} note="Non-driver crew members" icon={<UsersIcon className="size-4" />} />
        <MetricCard label="On duty today" value={onDuty} note={`${todayAttendance.length} attendance records for today`} icon={<CalendarCheckIcon className="size-4" />} />
        <MetricCard label="License alerts" value={expiredLicenses.length + dueLicenses.length} note={`${expiredLicenses.length} expired · ${dueLicenses.length} due within 30 days`} icon={<AlertTriangleIcon className="size-4" />} />
        <MetricCard label="Pending settlements" value={formatMoney(pendingAmount.toFixed(2))} note={`${pendingSettlements.length} trip payments awaiting settlement`} icon={<WalletIcon className="size-4" />} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>People workspace</CardTitle>
            <CardDescription>Manage the driver and crew operating lifecycle.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {pageLinks.map((item) => (
              <Link
                key={item.key}
                href={`/drivers-crew/${item.key}`}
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
            <CardTitle>License renewal alerts</CardTitle>
            <CardDescription>Expired licenses and those expiring within 30 days.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {upcoming.length ? upcoming.map((license) => {
              const driver = drivers.find((item) => item.id === license.driverId)
              const state = expiryState(license.expiryDate, today)
              return (
                <div key={license.id} className="flex items-start justify-between gap-3 rounded-lg border p-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{driver?.name ?? 'Unknown driver'} · {license.category}</p>
                    <p className="text-sm text-muted-foreground">{formatDate(license.expiryDate)} · {expiryDescription(license.expiryDate, today)}</p>
                  </div>
                  <ExpiryBadge state={state} />
                </div>
              )
            }) : (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                No active driver licenses need attention.
              </p>
            )}
            <Button variant="outline" nativeButton={false} render={<Link href="/drivers-crew/license-management" />}>
              Manage licenses
              <ArrowUpRightIcon data-icon="inline-end" />
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function DriverRegisterPage() {
  const { user, companies, branches } = useStaffReferenceData()
  const drivers = visibleCompanyRecords(useEntityList('drivers'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const initial = initialCompanyBranch(companies, branches, user)
  const [draft, setDraft] = useState<DriverDraft>(() => emptyDriverDraft(initial.companyId, initial.branchId))
  const [editingId, setEditingId] = useState<string | null>(null)
  const activeBranches = branches.filter((branch) => branch.companyId === draft.companyId)
  const isEditing = editingId !== null

  const saveDriver = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const employeeId = draft.employeeId.trim()
    const duplicateEmployeeId = drivers.some(
      (driver) =>
        driver.id !== editingId &&
        driver.companyId === draft.companyId &&
        driver.employeeId.trim().toLowerCase() === employeeId.toLowerCase(),
    )
    if (duplicateEmployeeId) {
      toast.error('This employee ID is already registered for the selected company.')
      return
    }
    const payload = {
      companyId: draft.companyId,
      branchId: draft.branchId,
      employeeId,
      name: draft.name.trim(),
      phone: draft.phone.trim(),
      email: draft.email.trim(),
      nationalId: draft.nationalId.trim(),
      address: draft.address.trim(),
      joiningDate: draft.joiningDate,
      employmentType: draft.employmentType,
      emergencyContactName: draft.emergencyContactName.trim(),
      emergencyContactPhone: draft.emergencyContactPhone.trim(),
      notes: draft.notes.trim(),
    }
    const saved = editingId
      ? repositories.drivers.update(editingId, payload)
      : repositories.drivers.create(payload)
    if (!saved) {
      toast.error('The driver record could not be saved.')
      return
    }
    toast.success(isEditing ? 'Driver updated.' : 'Driver registered.')
    setDraft(emptyDriverDraft(draft.companyId, activeBranches[0]?.id ?? draft.branchId))
    setEditingId(null)
  }

  const beginEdit = (driver: Driver) => {
    setDraft({
      companyId: driver.companyId,
      branchId: driver.branchId,
      employeeId: driver.employeeId,
      name: driver.name,
      phone: driver.phone,
      email: driver.email,
      nationalId: driver.nationalId,
      address: driver.address,
      joiningDate: driver.joiningDate,
      employmentType: driver.employmentType,
      emergencyContactName: driver.emergencyContactName,
      emergencyContactPhone: driver.emergencyContactPhone,
      notes: driver.notes,
    })
    setEditingId(driver.id)
  }

  const cancelEdit = () => {
    const defaults = initialCompanyBranch(companies, branches, user)
    setDraft(emptyDriverDraft(defaults.companyId, defaults.branchId))
    setEditingId(null)
  }

  const toggleActive = (driver: Driver) => {
    if (driver.isActive) {
      const hasActiveTrip = bookings.some(
        (booking) =>
          booking.companyId === driver.companyId &&
          driverForBooking(booking, [driver])?.id === driver.id &&
          (booking.status === 'scheduled' || booking.status === 'in-transit'),
      )
      if (hasActiveTrip) {
        toast.error('This driver is assigned to a scheduled or in-transit shipment and cannot be archived.')
        return
      }
      repositories.drivers.deactivate(driver.id)
      toast.success('Driver archived.')
    } else {
      repositories.drivers.activate(driver.id)
      toast.success('Driver restored.')
    }
  }

  const columns: Column<Driver>[] = [
    { key: 'employeeId', header: 'Employee ID', value: (row) => row.employeeId, sortable: true, cell: (row) => <span className="font-medium">{row.employeeId}</span> },
    { key: 'name', header: 'Driver', value: (row) => row.name, sortable: true, cell: (row) => <div className="font-medium">{row.name}<p className="text-xs font-normal text-muted-foreground">{row.phone}{row.email ? ` · ${row.email}` : ''}</p></div> },
    { key: 'branch', header: 'Branch', value: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '', cell: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? 'Unknown branch' },
    { key: 'employment', header: 'Employment', value: (row) => row.employmentType, cell: (row) => row.employmentType },
    { key: 'joined', header: 'Joining date', value: (row) => row.joiningDate, sortable: true, cell: (row) => formatDate(row.joiningDate) },
    { key: 'record', header: 'Record status', value: (row) => row.isActive ? 'Active' : 'Archived', cell: (row) => row.isActive ? 'Active' : 'Archived' },
    { key: 'actions', header: 'Actions', cell: (row) => <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => beginEdit(row)}><EditIcon data-icon="inline-start" />Edit</Button><Button size="sm" variant="outline" onClick={() => toggleActive(row)}>{row.isActive ? 'Archive' : 'Restore'}</Button></div> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <StaffHeader pageKey="driver-register" description="Maintain driver identity, work details and emergency contacts." />
      <Card>
        <CardHeader>
          <CardTitle>{isEditing ? 'Update driver' : 'Register a driver'}</CardTitle>
          <CardDescription>License records are managed separately in License Management.</CardDescription>
        </CardHeader>
        <CardContent>
          {!companies.length ? (
            <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">Add an active company in Organization before registering drivers.</p>
          ) : !activeBranches.length ? (
            <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">Add an active branch for the selected company before registering a driver.</p>
          ) : (
            <form onSubmit={saveDriver} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SelectField id="driver-company" label="Company" value={draft.companyId} required onChange={(companyId) => setDraft((current) => ({ ...current, companyId, branchId: branches.find((branch) => branch.companyId === companyId)?.id ?? '' }))} options={companies.map((company) => ({ value: company.id, label: company.name }))} />
              <SelectField id="driver-branch" label="Branch" value={draft.branchId} required onChange={(branchId) => setDraft((current) => ({ ...current, branchId }))} options={activeBranches.map((branch) => ({ value: branch.id, label: branch.name }))} />
              <TextField id="driver-employee-id" label="Employee ID" value={draft.employeeId} required onChange={(employeeId) => setDraft((current) => ({ ...current, employeeId }))} placeholder="e.g. DRV-1001" />
              <TextField id="driver-name" label="Full name" value={draft.name} required onChange={(name) => setDraft((current) => ({ ...current, name }))} />
              <TextField id="driver-phone" label="Mobile number" value={draft.phone} required onChange={(phone) => setDraft((current) => ({ ...current, phone }))} placeholder="01XXXXXXXXX" />
              <TextField id="driver-email" label="Email" type="email" value={draft.email} onChange={(email) => setDraft((current) => ({ ...current, email }))} />
              <TextField id="driver-nid" label="National ID" value={draft.nationalId} onChange={(nationalId) => setDraft((current) => ({ ...current, nationalId }))} />
              <TextField id="driver-joining-date" label="Joining date" type="date" value={draft.joiningDate} required onChange={(joiningDate) => setDraft((current) => ({ ...current, joiningDate }))} />
              <SelectField id="driver-employment" label="Employment type" value={draft.employmentType} required onChange={(employmentType) => setDraft((current) => ({ ...current, employmentType: employmentType as DriverEmploymentType }))} options={employmentTypes.map((employmentType) => ({ value: employmentType, label: employmentType }))} />
              <TextField id="driver-emergency-name" label="Emergency contact" value={draft.emergencyContactName} onChange={(emergencyContactName) => setDraft((current) => ({ ...current, emergencyContactName }))} />
              <TextField id="driver-emergency-phone" label="Emergency mobile" value={draft.emergencyContactPhone} onChange={(emergencyContactPhone) => setDraft((current) => ({ ...current, emergencyContactPhone }))} />
              <TextField id="driver-address" label="Address" value={draft.address} onChange={(address) => setDraft((current) => ({ ...current, address }))} />
              <TextareaField id="driver-notes" label="Notes" value={draft.notes} onChange={(notes) => setDraft((current) => ({ ...current, notes }))} />
              <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-4">
                <Button type="submit"><SaveIcon data-icon="inline-start" />{isEditing ? 'Save changes' : 'Register driver'}</Button>
                {isEditing && <Button type="button" variant="outline" onClick={cancelEdit}><XIcon data-icon="inline-start" />Cancel</Button>}
              </div>
            </form>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Driver register</CardTitle>
          <CardDescription>{drivers.filter((driver) => driver.isActive).length} active · {drivers.filter((driver) => !driver.isActive).length} archived</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable rows={drivers} columns={columns} searchPlaceholder="Search drivers…" exportName="driver-register" emptyTitle="No drivers registered" emptyDescription="Add the first driver using the form above." />
        </CardContent>
      </Card>
    </div>
  )
}

function LicenseManagementPage() {
  const { user } = useCurrentUser()
  const drivers = visibleCompanyRecords(useEntityList('drivers'), user?.companyIds)
  const licenses = visibleCompanyRecords(useEntityList('driverLicenses'), user?.companyIds)
  const activeDrivers = drivers.filter((driver) => driver.isActive)
  const [draft, setDraft] = useState<LicenseDraft>(() => emptyLicenseDraft(activeDrivers[0]?.id ?? ''))
  const [editingId, setEditingId] = useState<string | null>(null)
  const today = localDateString()
  const isEditing = editingId !== null

  const saveLicense = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const driver = drivers.find((item) => item.id === draft.driverId)
    if (!driver || (!driver.isActive && !isEditing)) {
      toast.error('Select an active driver for this license.')
      return
    }
    if (draft.expiryDate < draft.issueDate) {
      toast.error('License expiry date must be on or after the issue date.')
      return
    }
    const duplicate = licenses.some(
      (license) =>
        license.id !== editingId &&
        license.isActive &&
        license.licenseNumber.trim().toLowerCase() === draft.licenseNumber.trim().toLowerCase(),
    )
    if (duplicate) {
      toast.error('This license number is already active in the register.')
      return
    }
    const payload = {
      companyId: driver.companyId,
      branchId: driver.branchId,
      driverId: driver.id,
      category: draft.category,
      licenseNumber: draft.licenseNumber.trim(),
      issueDate: draft.issueDate,
      expiryDate: draft.expiryDate,
      issuingAuthority: draft.issuingAuthority.trim(),
      notes: draft.notes.trim(),
    }
    const saved = editingId
      ? repositories.driverLicenses.update(editingId, payload)
      : repositories.driverLicenses.create(payload)
    if (!saved) {
      toast.error('The license record could not be saved.')
      return
    }
    toast.success(isEditing ? 'Driver license updated.' : 'Driver license recorded.')
    setDraft(emptyLicenseDraft(activeDrivers[0]?.id ?? ''))
    setEditingId(null)
  }

  const beginEdit = (license: DriverLicense) => {
    setDraft({
      driverId: license.driverId,
      category: license.category,
      licenseNumber: license.licenseNumber,
      issueDate: license.issueDate,
      expiryDate: license.expiryDate,
      issuingAuthority: license.issuingAuthority,
      notes: license.notes,
    })
    setEditingId(license.id)
  }

  const toggleActive = (license: DriverLicense) => {
    if (license.isActive) {
      repositories.driverLicenses.deactivate(license.id)
      toast.success('License record archived.')
    } else {
      repositories.driverLicenses.activate(license.id)
      toast.success('License record restored.')
    }
  }

  const columns: Column<DriverLicense>[] = [
    { key: 'driver', header: 'Driver', value: (row) => drivers.find((driver) => driver.id === row.driverId)?.name ?? '', sortable: true, cell: (row) => <div className="font-medium">{drivers.find((driver) => driver.id === row.driverId)?.name ?? 'Unknown driver'}<p className="text-xs font-normal text-muted-foreground">{row.category}</p></div> },
    { key: 'license', header: 'License number', value: (row) => row.licenseNumber, sortable: true, cell: (row) => row.licenseNumber },
    { key: 'authority', header: 'Issuing authority', value: (row) => row.issuingAuthority, cell: (row) => row.issuingAuthority || '—' },
    { key: 'expiry', header: 'Expiry date', value: (row) => row.expiryDate, sortable: true, cell: (row) => <div>{formatDate(row.expiryDate)}<p className="text-xs text-muted-foreground">{expiryDescription(row.expiryDate, today)}</p></div> },
    { key: 'alert', header: 'Validity', value: (row) => expiryState(row.expiryDate, today), cell: (row) => <ExpiryBadge state={expiryState(row.expiryDate, today)} /> },
    { key: 'record', header: 'Record status', value: (row) => row.isActive ? 'Active' : 'Archived', cell: (row) => row.isActive ? 'Active' : 'Archived' },
    { key: 'actions', header: 'Actions', cell: (row) => <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => beginEdit(row)}><EditIcon data-icon="inline-start" />Edit</Button><Button size="sm" variant="outline" onClick={() => toggleActive(row)}>{row.isActive ? 'Archive' : 'Restore'}</Button></div> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <StaffHeader
        pageKey="license-management"
        description="Record one or more license categories per driver and monitor their renewal dates."
        actions={<Button variant="outline" nativeButton={false} render={<Link href="/drivers-crew/driver-register" />}><UsersIcon data-icon="inline-start" />Driver register</Button>}
      />
      <Card>
        <CardHeader>
          <CardTitle>{isEditing ? 'Update license' : 'Record a driver license'}</CardTitle>
          <CardDescription>Expired and 30-day renewal warnings are calculated automatically.</CardDescription>
        </CardHeader>
        <CardContent>
          {!activeDrivers.length && !isEditing ? (
            <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
              Register a driver before recording a license.
              {' '}<Link href="/drivers-crew/driver-register" className="font-medium text-primary underline-offset-4 hover:underline">Open Driver Register</Link>
            </p>
          ) : (
            <form onSubmit={saveLicense} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SelectField id="license-driver" label="Driver" value={draft.driverId} required onChange={(driverId) => setDraft((current) => ({ ...current, driverId }))} options={drivers.map((driver) => ({ value: driver.id, label: `${driver.name} · ${driver.employeeId}`, disabled: !driver.isActive && driver.id !== draft.driverId }))} placeholder="Select a driver" />
              <SelectField id="license-category" label="License category" value={draft.category} required onChange={(category) => setDraft((current) => ({ ...current, category: category as DriverLicenseCategory }))} options={licenseCategories.map((category) => ({ value: category, label: category }))} />
              <TextField id="license-number" label="License number" value={draft.licenseNumber} required onChange={(licenseNumber) => setDraft((current) => ({ ...current, licenseNumber }))} />
              <TextField id="license-authority" label="Issuing authority" value={draft.issuingAuthority} onChange={(issuingAuthority) => setDraft((current) => ({ ...current, issuingAuthority }))} />
              <TextField id="license-issue-date" label="Issue date" type="date" value={draft.issueDate} required onChange={(issueDate) => setDraft((current) => ({ ...current, issueDate }))} />
              <TextField id="license-expiry-date" label="Expiry date" type="date" min={draft.issueDate} value={draft.expiryDate} required onChange={(expiryDate) => setDraft((current) => ({ ...current, expiryDate }))} />
              <TextareaField id="license-notes" label="Notes" value={draft.notes} onChange={(notes) => setDraft((current) => ({ ...current, notes }))} placeholder="Optional renewal or restriction notes" />
              <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-4">
                <Button type="submit"><SaveIcon data-icon="inline-start" />{isEditing ? 'Save changes' : 'Record license'}</Button>
                {isEditing && <Button type="button" variant="outline" onClick={() => { setEditingId(null); setDraft(emptyLicenseDraft(activeDrivers[0]?.id ?? '')) }}><XIcon data-icon="inline-start" />Cancel</Button>}
              </div>
            </form>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>License register</CardTitle>
          <CardDescription>{licenses.filter((license) => license.isActive).length} active records</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable rows={licenses} columns={columns} searchPlaceholder="Search driver licenses…" exportName="driver-licenses" emptyTitle="No licenses recorded" emptyDescription="Add a driver and record their license details above." />
        </CardContent>
      </Card>
    </div>
  )
}

function CrewManagementPage() {
  const { user, companies, branches } = useStaffReferenceData()
  const crewMembers = visibleCompanyRecords(useEntityList('crewMembers'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const initial = initialCompanyBranch(companies, branches, user)
  const [draft, setDraft] = useState<CrewDraft>(() => emptyCrewDraft(initial.companyId, initial.branchId))
  const [editingId, setEditingId] = useState<string | null>(null)
  const activeBranches = branches.filter((branch) => branch.companyId === draft.companyId)
  const isEditing = editingId !== null

  const saveCrewMember = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const duplicate = crewMembers.some(
      (member) =>
        member.id !== editingId &&
        member.companyId === draft.companyId &&
        member.employeeId.trim().toLowerCase() === draft.employeeId.trim().toLowerCase(),
    )
    if (duplicate) {
      toast.error('This employee ID is already registered for the selected company.')
      return
    }
    const payload = {
      companyId: draft.companyId,
      branchId: draft.branchId,
      employeeId: draft.employeeId.trim(),
      name: draft.name.trim(),
      role: draft.role,
      phone: draft.phone.trim(),
      email: draft.email.trim(),
      nationalId: draft.nationalId.trim(),
      address: draft.address.trim(),
      joiningDate: draft.joiningDate,
      employmentType: draft.employmentType,
      emergencyContactName: draft.emergencyContactName.trim(),
      emergencyContactPhone: draft.emergencyContactPhone.trim(),
      notes: draft.notes.trim(),
    }
    const saved = editingId
      ? repositories.crewMembers.update(editingId, payload)
      : repositories.crewMembers.create(payload)
    if (!saved) {
      toast.error('The crew record could not be saved.')
      return
    }
    toast.success(isEditing ? 'Crew member updated.' : 'Crew member registered.')
    setDraft(emptyCrewDraft(draft.companyId, activeBranches[0]?.id ?? draft.branchId))
    setEditingId(null)
  }

  const beginEdit = (member: CrewMember) => {
    setDraft({
      companyId: member.companyId,
      branchId: member.branchId,
      employeeId: member.employeeId,
      name: member.name,
      role: member.role,
      phone: member.phone,
      email: member.email,
      nationalId: member.nationalId,
      address: member.address,
      joiningDate: member.joiningDate,
      employmentType: member.employmentType,
      emergencyContactName: member.emergencyContactName,
      emergencyContactPhone: member.emergencyContactPhone,
      notes: member.notes,
    })
    setEditingId(member.id)
  }

  const toggleActive = (member: CrewMember) => {
    if (member.isActive) {
      const hasActiveTrip = bookings.some(
        (booking) =>
          booking.crewMemberIds?.includes(member.id) &&
          (booking.status === 'scheduled' || booking.status === 'in-transit'),
      )
      if (hasActiveTrip) {
        toast.error('This crew member is assigned to a scheduled or in-transit shipment and cannot be archived.')
        return
      }
      repositories.crewMembers.deactivate(member.id)
      toast.success('Crew member archived.')
    } else {
      repositories.crewMembers.activate(member.id)
      toast.success('Crew member restored.')
    }
  }

  const columns: Column<CrewMember>[] = [
    { key: 'employeeId', header: 'Employee ID', value: (row) => row.employeeId, sortable: true, cell: (row) => <span className="font-medium">{row.employeeId}</span> },
    { key: 'name', header: 'Crew member', value: (row) => row.name, sortable: true, cell: (row) => <div className="font-medium">{row.name}<p className="text-xs font-normal text-muted-foreground">{row.phone}{row.email ? ` · ${row.email}` : ''}</p></div> },
    { key: 'role', header: 'Crew role', value: (row) => row.role, sortable: true, cell: (row) => row.role },
    { key: 'branch', header: 'Branch', value: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '', cell: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? 'Unknown branch' },
    { key: 'joined', header: 'Joining date', value: (row) => row.joiningDate, sortable: true, cell: (row) => formatDate(row.joiningDate) },
    { key: 'record', header: 'Record status', value: (row) => row.isActive ? 'Active' : 'Archived', cell: (row) => row.isActive ? 'Active' : 'Archived' },
    { key: 'actions', header: 'Actions', cell: (row) => <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => beginEdit(row)}><EditIcon data-icon="inline-start" />Edit</Button><Button size="sm" variant="outline" onClick={() => toggleActive(row)}>{row.isActive ? 'Archive' : 'Restore'}</Button></div> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <StaffHeader pageKey="crew-management" description="Register crew members who support drivers with loading, handling and delivery." />
      <Card>
        <CardHeader>
          <CardTitle>{isEditing ? 'Update crew member' : 'Register a crew member'}</CardTitle>
          <CardDescription>Active crew can be assigned to shipments from the Shipment Register.</CardDescription>
        </CardHeader>
        <CardContent>
          {!companies.length ? (
            <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">Add an active company in Organization before registering crew members.</p>
          ) : !activeBranches.length ? (
            <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">Add an active branch for the selected company before registering crew.</p>
          ) : (
            <form onSubmit={saveCrewMember} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SelectField id="crew-company" label="Company" value={draft.companyId} required onChange={(companyId) => setDraft((current) => ({ ...current, companyId, branchId: branches.find((branch) => branch.companyId === companyId)?.id ?? '' }))} options={companies.map((company) => ({ value: company.id, label: company.name }))} />
              <SelectField id="crew-branch" label="Branch" value={draft.branchId} required onChange={(branchId) => setDraft((current) => ({ ...current, branchId }))} options={activeBranches.map((branch) => ({ value: branch.id, label: branch.name }))} />
              <TextField id="crew-employee-id" label="Employee ID" value={draft.employeeId} required onChange={(employeeId) => setDraft((current) => ({ ...current, employeeId }))} placeholder="e.g. CRW-1001" />
              <TextField id="crew-name" label="Full name" value={draft.name} required onChange={(name) => setDraft((current) => ({ ...current, name }))} />
              <SelectField id="crew-role" label="Crew role" value={draft.role} required onChange={(role) => setDraft((current) => ({ ...current, role: role as CrewRole }))} options={crewRoles.map((role) => ({ value: role, label: role }))} />
              <TextField id="crew-phone" label="Mobile number" value={draft.phone} required onChange={(phone) => setDraft((current) => ({ ...current, phone }))} placeholder="01XXXXXXXXX" />
              <TextField id="crew-email" label="Email" type="email" value={draft.email} onChange={(email) => setDraft((current) => ({ ...current, email }))} />
              <TextField id="crew-nid" label="National ID" value={draft.nationalId} onChange={(nationalId) => setDraft((current) => ({ ...current, nationalId }))} />
              <TextField id="crew-joining-date" label="Joining date" type="date" value={draft.joiningDate} required onChange={(joiningDate) => setDraft((current) => ({ ...current, joiningDate }))} />
              <SelectField id="crew-employment" label="Employment type" value={draft.employmentType} required onChange={(employmentType) => setDraft((current) => ({ ...current, employmentType: employmentType as DriverEmploymentType }))} options={employmentTypes.map((employmentType) => ({ value: employmentType, label: employmentType }))} />
              <TextField id="crew-emergency-name" label="Emergency contact" value={draft.emergencyContactName} onChange={(emergencyContactName) => setDraft((current) => ({ ...current, emergencyContactName }))} />
              <TextField id="crew-emergency-phone" label="Emergency mobile" value={draft.emergencyContactPhone} onChange={(emergencyContactPhone) => setDraft((current) => ({ ...current, emergencyContactPhone }))} />
              <TextField id="crew-address" label="Address" value={draft.address} onChange={(address) => setDraft((current) => ({ ...current, address }))} />
              <TextareaField id="crew-notes" label="Notes" value={draft.notes} onChange={(notes) => setDraft((current) => ({ ...current, notes }))} />
              <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-4">
                <Button type="submit"><SaveIcon data-icon="inline-start" />{isEditing ? 'Save changes' : 'Register crew member'}</Button>
                {isEditing && <Button type="button" variant="outline" onClick={() => { setEditingId(null); setDraft(emptyCrewDraft(initial.companyId, initial.branchId)) }}><XIcon data-icon="inline-start" />Cancel</Button>}
              </div>
            </form>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Crew register</CardTitle>
          <CardDescription>{crewMembers.filter((member) => member.isActive).length} active · {crewMembers.filter((member) => !member.isActive).length} archived</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable rows={crewMembers} columns={columns} searchPlaceholder="Search crew members…" exportName="crew-register" emptyTitle="No crew members registered" emptyDescription="Add assistants, helpers or other crew using the form above." />
        </CardContent>
      </Card>
    </div>
  )
}

type PersonRecord = {
  id: string
  companyId: string
  branchId: string
  code: string
  name: string
}

type AttendanceRow = DriverAttendance & {
  personName: string
  personCode: string
  personTypeLabel: string
}

function DriverAttendancePage() {
  const { user } = useCurrentUser()
  const drivers = visibleCompanyRecords(useEntityList('drivers'), user?.companyIds)
  const crewMembers = visibleCompanyRecords(useEntityList('crewMembers'), user?.companyIds)
  const attendance = visibleCompanyRecords(useEntityList('driverAttendances'), user?.companyIds)
  const driverPeople: PersonRecord[] = drivers.map((driver) => ({
    id: driver.id,
    companyId: driver.companyId,
    branchId: driver.branchId,
    code: driver.employeeId,
    name: driver.name,
  }))
  const crewPeople: PersonRecord[] = crewMembers.map((member) => ({
    id: member.id,
    companyId: member.companyId,
    branchId: member.branchId,
    code: member.employeeId,
    name: member.name,
  }))
  const [draft, setDraft] = useState<AttendanceDraft>(() =>
    emptyAttendanceDraft('driver', drivers.find((driver) => driver.isActive)?.id ?? ''),
  )
  const [editingId, setEditingId] = useState<string | null>(null)
  const isEditing = editingId !== null
  const people = draft.personType === 'driver' ? driverPeople : crewPeople
  const activePeople = people.filter((person) =>
    draft.personType === 'driver'
      ? drivers.find((driver) => driver.id === person.id)?.isActive
      : crewMembers.find((member) => member.id === person.id)?.isActive,
  )
  const selectedPerson = people.find((person) => person.id === draft.personId)
  const personOptions =
    isEditing && selectedPerson && !activePeople.some((person) => person.id === selectedPerson.id)
      ? [...activePeople, selectedPerson]
      : activePeople

  const rows: AttendanceRow[] = attendance
    .filter((record) => record.isActive)
    .map((record) => {
      const personList = record.personType === 'driver' ? driverPeople : crewPeople
      const person = personList.find((item) => item.id === record.personId)
      return {
        ...record,
        personName: person?.name ?? 'Unknown person',
        personCode: person?.code ?? '',
        personTypeLabel: record.personType === 'driver' ? 'Driver' : 'Crew',
      }
    })
    .sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate))

  const saveAttendance = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedPerson) {
      toast.error('Select an active driver or crew member.')
      return
    }
    const duplicate = attendance.some(
      (record) =>
        record.id !== editingId &&
        record.isActive &&
        record.personType === draft.personType &&
        record.personId === selectedPerson.id &&
        record.attendanceDate === draft.attendanceDate,
    )
    if (duplicate) {
      toast.error('Attendance has already been recorded for this person and date.')
      return
    }
    const payload = {
      companyId: selectedPerson.companyId,
      branchId: selectedPerson.branchId,
      personType: draft.personType,
      personId: selectedPerson.id,
      attendanceDate: draft.attendanceDate,
      attendanceStatus: draft.attendanceStatus,
      checkInTime: draft.attendanceStatus === 'present' || draft.attendanceStatus === 'half-day' ? draft.checkInTime : '',
      checkOutTime: draft.attendanceStatus === 'present' || draft.attendanceStatus === 'half-day' ? draft.checkOutTime : '',
      notes: draft.notes.trim(),
    }
    const saved = editingId
      ? repositories.driverAttendances.update(editingId, payload)
      : repositories.driverAttendances.create(payload)
    if (!saved) {
      toast.error('The attendance record could not be saved.')
      return
    }
    toast.success(isEditing ? 'Attendance updated.' : 'Attendance recorded.')
    setDraft(emptyAttendanceDraft(draft.personType, activePeople[0]?.id ?? ''))
    setEditingId(null)
  }

  const beginEdit = (record: AttendanceRow) => {
    setDraft({
      personType: record.personType,
      personId: record.personId,
      attendanceDate: record.attendanceDate,
      attendanceStatus: record.attendanceStatus,
      checkInTime: record.checkInTime,
      checkOutTime: record.checkOutTime,
      notes: record.notes,
    })
    setEditingId(record.id)
  }

  const columns: Column<AttendanceRow>[] = [
    { key: 'date', header: 'Date', value: (row) => row.attendanceDate, sortable: true, cell: (row) => formatDate(row.attendanceDate) },
    { key: 'person', header: 'Team member', value: (row) => `${row.personName} ${row.personCode}`, sortable: true, cell: (row) => <div className="font-medium">{row.personName}<p className="text-xs font-normal text-muted-foreground">{row.personCode} · {row.personTypeLabel}</p></div> },
    { key: 'status', header: 'Attendance', value: (row) => row.attendanceStatus, sortable: true, cell: (row) => <Badge variant={row.attendanceStatus === 'present' ? 'outline' : row.attendanceStatus === 'absent' ? 'destructive' : 'secondary'}>{row.attendanceStatus.replace('-', ' ')}</Badge> },
    { key: 'check-in', header: 'Check-in', value: (row) => row.checkInTime, cell: (row) => row.checkInTime || '—' },
    { key: 'check-out', header: 'Check-out', value: (row) => row.checkOutTime, cell: (row) => row.checkOutTime || '—' },
    { key: 'notes', header: 'Notes', value: (row) => row.notes, cell: (row) => row.notes || '—' },
    { key: 'actions', header: 'Actions', cell: (row) => <Button size="sm" variant="outline" onClick={() => beginEdit(row)}><EditIcon data-icon="inline-start" />Edit</Button> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <StaffHeader pageKey="driver-attendance" description="Record one attendance status per driver or crew member per day." />
      <Card>
        <CardHeader>
          <CardTitle>{isEditing ? 'Update attendance' : 'Record daily attendance'}</CardTitle>
          <CardDescription>Present, half-day, absent, leave and off-duty statuses are supported.</CardDescription>
        </CardHeader>
        <CardContent>
          {!drivers.some((driver) => driver.isActive) && !crewMembers.some((member) => member.isActive) ? (
            <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">Register a driver or crew member before recording attendance.</p>
          ) : (
            <form onSubmit={saveAttendance} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SelectField id="attendance-person-type" label="Team type" value={draft.personType} required onChange={(personType) => {
                const nextType = personType as AttendancePersonType
                const nextPersonId = nextType === 'driver'
                  ? drivers.find((driver) => driver.isActive)?.id ?? ''
                  : crewMembers.find((member) => member.isActive)?.id ?? ''
                setDraft((current) => ({ ...current, personType: nextType, personId: nextPersonId }))
              }} options={[{ value: 'driver', label: 'Driver' }, { value: 'crew', label: 'Crew' }]} />
              <SelectField id="attendance-person" label="Team member" value={draft.personId} required onChange={(personId) => setDraft((current) => ({ ...current, personId }))} options={personOptions.map((person) => ({ value: person.id, label: `${person.name} · ${person.code}${activePeople.some((activePerson) => activePerson.id === person.id) ? '' : ' (Archived)'}` }))} placeholder="Select a person" />
              <TextField id="attendance-date" label="Attendance date" type="date" value={draft.attendanceDate} required onChange={(attendanceDate) => setDraft((current) => ({ ...current, attendanceDate }))} />
              <SelectField id="attendance-status" label="Attendance status" value={draft.attendanceStatus} required onChange={(attendanceStatus) => setDraft((current) => ({ ...current, attendanceStatus: attendanceStatus as AttendanceStatus }))} options={attendanceStatuses.map((attendanceStatus) => ({ value: attendanceStatus, label: attendanceStatus.replace('-', ' ') }))} />
              <TextField id="attendance-check-in" label="Check-in time" type="time" value={draft.checkInTime} onChange={(checkInTime) => setDraft((current) => ({ ...current, checkInTime }))} />
              <TextField id="attendance-check-out" label="Check-out time" type="time" value={draft.checkOutTime} onChange={(checkOutTime) => setDraft((current) => ({ ...current, checkOutTime }))} />
              <TextareaField id="attendance-notes" label="Notes" value={draft.notes} onChange={(notes) => setDraft((current) => ({ ...current, notes }))} placeholder="Optional shift or absence note" />
              <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-4">
                <Button type="submit"><SaveIcon data-icon="inline-start" />{isEditing ? 'Save changes' : 'Record attendance'}</Button>
                {isEditing && <Button type="button" variant="outline" onClick={() => { setEditingId(null); setDraft(emptyAttendanceDraft('driver', drivers.find((driver) => driver.isActive)?.id ?? '')) }}><XIcon data-icon="inline-start" />Cancel</Button>}
              </div>
            </form>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Attendance register</CardTitle>
          <CardDescription>{rows.length} attendance records</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable rows={rows} columns={columns} searchPlaceholder="Search attendance…" exportName="driver-crew-attendance" emptyTitle="No attendance recorded" emptyDescription="Record daily attendance for a driver or crew member." />
        </CardContent>
      </Card>
    </div>
  )
}

function DriverSettlementPage() {
  const { user } = useCurrentUser()
  const drivers = visibleCompanyRecords(useEntityList('drivers'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const settlements = visibleCompanyRecords(useEntityList('driverSettlements'), user?.companyIds)
  const activeDrivers = drivers.filter((driver) => driver.isActive)
  const [draft, setDraft] = useState<SettlementDraft>(() => emptySettlementDraft(activeDrivers[0]?.id ?? ''))
  const [editingId, setEditingId] = useState<string | null>(null)
  const isEditing = editingId !== null
  const selectedDriver = drivers.find((driver) => driver.id === draft.driverId)
  const settlementDriverOptions = drivers.filter((driver) => driver.isActive || driver.id === draft.driverId)
  const eligibleBookings = selectedDriver
    ? bookings.filter(
        (booking) =>
          driverForBooking(booking, [selectedDriver])?.id === selectedDriver.id &&
          (booking.status === 'delivered' ||
            settlements.some(
              (settlement) =>
                settlement.isActive &&
                settlement.driverId === selectedDriver.id &&
                settlement.bookingId === booking.id,
            )),
      )
    : []
  const currentSettlement = settlements.find(
    (settlement) => settlement.id === editingId || (
      settlement.driverId === draft.driverId && settlement.bookingId === draft.bookingId && settlement.isActive
    ),
  )
  const pendingSettlements = settlements.filter(
    (settlement) => settlement.isActive && settlement.paymentStatus === 'pending',
  )
  const pendingAmount = pendingSettlements.reduce(
    (total, settlement) => total.plus(settlement.amount || 0),
    new Decimal(0),
  )
  const paidThisMonth = settlements
    .filter((settlement) => settlement.isActive && settlement.paymentStatus === 'paid' && settlement.settlementDate.slice(0, 7) === localDateString().slice(0, 7))
    .reduce((total, settlement) => total.plus(settlement.amount || 0), new Decimal(0))

  const setBooking = (bookingId: string) => {
    const existing = settlements.find(
      (settlement) => settlement.isActive && settlement.driverId === draft.driverId && settlement.bookingId === bookingId,
    )
    if (existing) {
      setEditingId(existing.id)
      setDraft({
        driverId: existing.driverId,
        bookingId: existing.bookingId,
        settlementDate: existing.settlementDate,
        amount: existing.amount,
        paymentMethod: existing.paymentMethod,
        reference: existing.reference,
        note: existing.note,
        paymentStatus: existing.paymentStatus,
      })
      return
    }
    const booking = bookings.find((item) => item.id === bookingId)
    const tripDriverAmount = Number(booking?.costBreakdown.driver)
    setEditingId(null)
    setDraft((current) => ({
      ...current,
      bookingId,
      amount: Number.isFinite(tripDriverAmount) && tripDriverAmount > 0 ? tripDriverAmount.toFixed(2) : '',
      paymentStatus: 'pending',
      reference: '',
      note: '',
      settlementDate: localDateString(),
      paymentMethod: 'Cash',
    }))
  }

  const saveSettlement = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const driver = drivers.find((item) => item.id === draft.driverId)
    const booking = bookings.find((item) => item.id === draft.bookingId)
    const amount = Number(draft.amount)
    const hasExistingSettlement = settlements.some(
      (settlement) => settlement.id === editingId && settlement.bookingId === booking?.id,
    )
    if (
      !driver ||
      !booking ||
      (booking.status !== 'delivered' && !hasExistingSettlement) ||
      driverForBooking(booking, [driver])?.id !== driver.id
    ) {
      toast.error('Choose a completed trip assigned to the selected driver.')
      return
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a settlement amount greater than zero.')
      return
    }
    const duplicate = settlements.some(
      (settlement) =>
        settlement.id !== editingId &&
        settlement.isActive &&
        settlement.driverId === driver.id &&
        settlement.bookingId === booking.id,
    )
    if (duplicate) {
      toast.error('A settlement is already recorded for this driver and trip.')
      return
    }
    const payload = {
      companyId: driver.companyId,
      branchId: driver.branchId,
      driverId: driver.id,
      bookingId: booking.id,
      settlementDate: draft.settlementDate,
      amount: new Decimal(amount).toFixed(2),
      paymentMethod: draft.paymentMethod,
      reference: draft.reference.trim(),
      note: draft.note.trim(),
      paymentStatus: draft.paymentStatus,
    }
    const saved = editingId
      ? repositories.driverSettlements.update(editingId, payload)
      : repositories.driverSettlements.create(payload)
    if (!saved) {
      toast.error('The driver settlement could not be saved.')
      return
    }
    toast.success(isEditing ? 'Driver settlement updated.' : 'Driver settlement recorded.')
    setEditingId(null)
    setDraft(emptySettlementDraft(activeDrivers[0]?.id ?? ''))
  }

  const markPaid = (settlement: DriverSettlement) => {
    const updated = repositories.driverSettlements.update(settlement.id, { paymentStatus: 'paid' })
    if (!updated) {
      toast.error('The settlement payment status could not be updated.')
      return
    }
    toast.success(`${formatMoney(settlement.amount)} marked as paid.`)
  }

  const columns: Column<DriverSettlement>[] = [
    { key: 'code', header: 'Settlement ref', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-medium">{row.code}</span> },
    { key: 'driver', header: 'Driver', value: (row) => drivers.find((driver) => driver.id === row.driverId)?.name ?? '', sortable: true, cell: (row) => drivers.find((driver) => driver.id === row.driverId)?.name ?? 'Unknown driver' },
    { key: 'booking', header: 'Completed trip', value: (row) => bookings.find((booking) => booking.id === row.bookingId)?.code ?? '', sortable: true, cell: (row) => bookings.find((booking) => booking.id === row.bookingId)?.code ?? 'Unknown trip' },
    { key: 'date', header: 'Payment date', value: (row) => row.settlementDate, sortable: true, cell: (row) => formatDate(row.settlementDate) },
    { key: 'method', header: 'Method', value: (row) => row.paymentMethod, cell: (row) => row.paymentMethod },
    { key: 'amount', header: 'Amount', value: (row) => Number(row.amount), sortable: true, align: 'right', cell: (row) => formatMoney(row.amount) },
    { key: 'payment-status', header: 'Payment status', value: (row) => row.paymentStatus, cell: (row) => <Badge variant={row.paymentStatus === 'paid' ? 'outline' : 'secondary'}>{row.paymentStatus}</Badge> },
    { key: 'actions', header: 'Actions', cell: (row) => <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => { setEditingId(row.id); setDraft({ driverId: row.driverId, bookingId: row.bookingId, settlementDate: row.settlementDate, amount: row.amount, paymentMethod: row.paymentMethod, reference: row.reference, note: row.note, paymentStatus: row.paymentStatus }) }}><EditIcon data-icon="inline-start" />Edit</Button>{row.paymentStatus === 'pending' && <Button size="sm" onClick={() => markPaid(row)}><CheckCircle2Icon data-icon="inline-start" />Mark paid</Button>}</div> },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <StaffHeader pageKey="driver-settlement" description="Record and track driver payments against completed shipments." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Pending payments" value={formatMoney(pendingAmount.toFixed(2))} note={`${pendingSettlements.length} trip settlements awaiting payment`} icon={<WalletIcon className="size-4" />} />
        <MetricCard label="Paid this month" value={formatMoney(paidThisMonth.toFixed(2))} note="Driver settlements paid this calendar month" icon={<CheckCircle2Icon className="size-4" />} />
        <MetricCard label="Settlement records" value={settlements.filter((settlement) => settlement.isActive).length} note="Recorded payments and outstanding trip costs" icon={<ClipboardCheckIcon className="size-4" />} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{isEditing ? 'Update driver settlement' : 'Record a driver settlement'}</CardTitle>
          <CardDescription>Only delivered trips assigned to the selected driver can be settled. The trip driver cost is suggested when available.</CardDescription>
        </CardHeader>
        <CardContent>
          {!activeDrivers.length && !isEditing ? (
            <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">Register a driver and complete an assigned shipment before recording a settlement.</p>
          ) : (
            <form onSubmit={saveSettlement} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SelectField id="driver-settlement-driver" label="Driver" value={draft.driverId} required onChange={(driverId) => { setEditingId(null); setDraft(emptySettlementDraft(driverId)) }} options={settlementDriverOptions.map((driver) => ({ value: driver.id, label: `${driver.name} · ${driver.employeeId}${driver.isActive ? '' : ' (Archived)'}`, disabled: !driver.isActive && driver.id !== draft.driverId }))} placeholder="Select a driver" />
              <SelectField id="driver-settlement-trip" label="Completed trip" value={draft.bookingId} required onChange={setBooking} options={eligibleBookings.map((booking) => {
                const existing = settlements.find((settlement) => settlement.isActive && settlement.driverId === draft.driverId && settlement.bookingId === booking.id)
                return { value: booking.id, label: `${booking.code} · ${booking.originCity} → ${booking.destinationCity}${existing ? ` · ${existing.paymentStatus}` : ''}` }
              })} placeholder={eligibleBookings.length ? 'Select a delivered trip' : 'No completed trips for this driver'} />
              <TextField id="driver-settlement-date" label="Settlement date" type="date" value={draft.settlementDate} required onChange={(settlementDate) => setDraft((current) => ({ ...current, settlementDate }))} />
              <TextField id="driver-settlement-amount" label="Amount (BDT)" type="number" min="0.01" step="0.01" value={draft.amount} required onChange={(amount) => setDraft((current) => ({ ...current, amount }))} />
              <SelectField id="driver-settlement-method" label="Payment method" value={draft.paymentMethod} required onChange={(paymentMethod) => setDraft((current) => ({ ...current, paymentMethod: paymentMethod as ExpensePaymentMethod }))} options={paymentMethods.map((paymentMethod) => ({ value: paymentMethod, label: paymentMethod }))} />
              <SelectField id="driver-settlement-status" label="Payment status" value={draft.paymentStatus} required onChange={(paymentStatus) => setDraft((current) => ({ ...current, paymentStatus: paymentStatus as DriverSettlementPaymentStatus }))} options={[{ value: 'pending', label: 'Pending' }, { value: 'paid', label: 'Paid' }]} />
              <TextField id="driver-settlement-reference" label="Payment reference" value={draft.reference} onChange={(reference) => setDraft((current) => ({ ...current, reference }))} placeholder="Voucher / transaction number" />
              <TextareaField id="driver-settlement-note" label="Note" value={draft.note} onChange={(note) => setDraft((current) => ({ ...current, note }))} placeholder="Optional settlement note" />
              <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-4">
                <Button type="submit" disabled={!draft.bookingId}><SaveIcon data-icon="inline-start" />{isEditing ? 'Save changes' : 'Record settlement'}</Button>
                {isEditing && <Button type="button" variant="outline" onClick={() => { setEditingId(null); setDraft(emptySettlementDraft(activeDrivers[0]?.id ?? '')) }}><XIcon data-icon="inline-start" />Cancel</Button>}
              </div>
              {currentSettlement && (
                <p className="text-sm text-muted-foreground sm:col-span-2 xl:col-span-4">
                  Existing record {currentSettlement.code} · {currentSettlement.paymentStatus} · {formatMoney(currentSettlement.amount)}
                </p>
              )}
            </form>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Driver settlement register</CardTitle>
          <CardDescription>Completed trips, payment method, reference and settlement status.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable rows={settlements.filter((settlement) => settlement.isActive)} columns={columns} searchPlaceholder="Search driver settlements…" exportName="driver-settlements" emptyTitle="No driver settlements recorded" emptyDescription="Complete a shipment and record its driver payment above." />
        </CardContent>
      </Card>
    </div>
  )
}

export function DriversCrewPages({ pageKey }: { pageKey: string }) {
  if (!Object.prototype.hasOwnProperty.call(pageTitles, pageKey)) {
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <PageHeader title="Drivers & Crew page not found" description="Choose a Drivers & Crew section from the dashboard." breadcrumbs={[{ label: 'Drivers & Crew' }]} />
        <Button nativeButton={false} render={<Link href="/drivers-crew/driver-dashboard" />}>
          Open Drivers & Crew Dashboard
        </Button>
      </div>
    )
  }

  switch (pageKey as DriversCrewPageKey) {
    case 'driver-dashboard':
      return <DriverDashboardPage />
    case 'driver-register':
      return <DriverRegisterPage />
    case 'license-management':
      return <LicenseManagementPage />
    case 'crew-management':
      return <CrewManagementPage />
    case 'driver-attendance':
      return <DriverAttendancePage />
    case 'driver-settlement':
      return <DriverSettlementPage />
  }
}

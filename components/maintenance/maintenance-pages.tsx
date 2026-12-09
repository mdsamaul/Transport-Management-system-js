'use client'

import Link from 'next/link'
import { useState, type FormEvent, type ReactNode } from 'react'
import Decimal from 'decimal.js'
import {
  AlertTriangleIcon,
  CalendarDaysIcon,
  CheckCircle2Icon,
  Clock3Icon,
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
  ExpensePaymentMethod,
  MaintenanceJobCard,
  MaintenanceJobPriority,
  MaintenanceJobStatus,
  Vehicle,
  VehicleDowntime,
  VehicleMaintenanceSchedule,
  VehicleOperationalStatus,
  VehicleTyre,
} from '@/lib/data/types'

export type MaintenancePageKey =
  | 'maintenance-dashboard'
  | 'maintenance-schedule'
  | 'job-cards'
  | 'tyre-management'
  | 'vehicle-downtime'

const pageTitles: Record<MaintenancePageKey, string> = {
  'maintenance-dashboard': 'Maintenance Dashboard',
  'maintenance-schedule': 'Maintenance Schedule',
  'job-cards': 'Job Cards',
  'tyre-management': 'Tyre Management',
  'vehicle-downtime': 'Vehicle Downtime',
}

const pageLinks: Array<{ key: MaintenancePageKey; description: string }> = [
  { key: 'maintenance-schedule', description: 'Set date- and odometer-based preventive maintenance reminders.' },
  { key: 'job-cards', description: 'Open, start and complete repair work with costs and expense linkage.' },
  { key: 'tyre-management', description: 'Track tyre fitment, inspections, tread depth and replacement history.' },
  { key: 'vehicle-downtime', description: 'Log breakdowns and review open or resolved vehicle downtime.' },
]

const paymentMethods: ExpensePaymentMethod[] = ['Cash', 'Bank transfer', 'Mobile banking', 'Card']
const priorities: MaintenanceJobPriority[] = ['low', 'normal', 'high', 'urgent']
const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50'

type ScheduleDraft = {
  companyId: string
  branchId: string
  vehicleId: string
  serviceName: string
  intervalKm: string
  intervalDays: string
  lastServiceDate: string
  lastServiceOdometerKm: string
  nextDueDate: string
  nextDueOdometerKm: string
  notes: string
}

type JobDraft = {
  companyId: string
  branchId: string
  vehicleId: string
  scheduleId: string
  jobType: string
  priority: MaintenanceJobPriority
  openedAt: string
  odometerKm: string
  issueDescription: string
  serviceProvider: string
  notes: string
}

type JobFinishDraft = {
  workPerformed: string
  laborCost: string
  partsCost: string
  paymentMethod: ExpensePaymentMethod
}

type TyreDraft = {
  companyId: string
  branchId: string
  vehicleId: string
  position: string
  serialNumber: string
  brand: string
  size: string
  installedAt: string
  installedOdometerKm: string
  treadDepthMm: string
  purchaseCost: string
  notes: string
}

type TyreInspectionDraft = {
  tyreId: string
  treadDepthMm: string
  notes: string
}

type DowntimeDraft = {
  companyId: string
  branchId: string
  vehicleId: string
  startedAt: string
  reason: string
  location: string
  notes: string
}

function localDateString(date = new Date()) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 10)
}

function localDateTimeString(date = new Date()) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 16)
}

function addDays(dateString: string, days: number) {
  const date = new Date(`${dateString}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function decimal(value: string | number | undefined) {
  if (value === undefined || value === '' || !/^-?\d+(\.\d+)?$/.test(String(value))) return new Decimal(0)
  return new Decimal(value)
}

function isNonNegativeAmount(value: string) {
  return /^\d+(\.\d{1,2})?$/.test(value)
}

function formatNumber(value: string | number | Decimal, maximumFractionDigits = 2) {
  const number = value instanceof Decimal ? value.toNumber() : Number(value)
  return number.toLocaleString('en-BD', { maximumFractionDigits })
}

function formatMoney(value: string | number | Decimal) {
  return `৳${formatNumber(value, 2)}`
}

function formatDate(value?: string) {
  if (!value) return '—'
  const date = new Date(`${value.slice(0, 10)}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium' }).format(date)
}

function formatDateTime(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function visibleCompanyRecords<T extends { companyId?: string }>(records: T[], userCompanyIds?: string[]) {
  if (!userCompanyIds?.length) return records
  return records.filter((record) => !record.companyId || userCompanyIds.includes(record.companyId))
}

function useMaintenanceData() {
  const { user } = useCurrentUser()
  const companies = useEntityList('companies').filter(
    (company) => company.isActive && (!user?.companyIds.length || user.companyIds.includes(company.id)),
  )
  const branches = visibleCompanyRecords(useEntityList('branches'), user?.companyIds).filter((record) => record.isActive)
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const schedules = visibleCompanyRecords(useEntityList('maintenanceSchedules'), user?.companyIds)
  const jobCards = visibleCompanyRecords(useEntityList('maintenanceJobCards'), user?.companyIds)
  const downtimes = visibleCompanyRecords(useEntityList('vehicleDowntimes'), user?.companyIds)
  const tyres = visibleCompanyRecords(useEntityList('vehicleTyres'), user?.companyIds)
  return { companies, branches, vehicles, schedules, jobCards, downtimes, tyres }
}

function getScheduleCondition(schedule: VehicleMaintenanceSchedule, vehicle: Vehicle | undefined, today: string) {
  const dateDays = schedule.nextDueDate
    ? Math.floor((Date.parse(`${schedule.nextDueDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
    : Number.POSITIVE_INFINITY
  const kmRemaining = schedule.nextDueOdometerKm
    ? Number(schedule.nextDueOdometerKm) - (vehicle?.currentOdometerKm ?? 0)
    : Number.POSITIVE_INFINITY
  if (dateDays < 0 || kmRemaining < 0) return 'Overdue'
  if (dateDays === 0 || kmRemaining === 0) return 'Due today'
  if (dateDays <= 30 || kmRemaining <= 1000) return 'Due soon'
  return 'On track'
}

function statusBadge(status: string) {
  const tone =
    status === 'completed' || status === 'resolved' || status === 'On track' || status === 'installed'
      ? 'border-success/30 bg-success/10 text-success'
      : status === 'Overdue' || status === 'urgent' || status === 'open' || status === 'in-progress' || status === 'Due today'
        ? 'border-destructive/30 bg-destructive/10 text-destructive'
        : status === 'Due soon' || status === 'high'
          ? 'border-warning/30 bg-warning/10 text-warning'
          : ''
  return <Badge variant="outline" className={tone}>{status.replaceAll('-', ' ')}</Badge>
}

function Header({
  pageKey,
  description,
  actions,
}: {
  pageKey: MaintenancePageKey
  description: string
  actions?: ReactNode
}) {
  return (
    <PageHeader
      title={pageTitles[pageKey]}
      description={description}
      breadcrumbs={[
        { label: 'Maintenance', href: '/maintenance/maintenance-dashboard' },
        { label: pageTitles[pageKey] },
      ]}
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
  value: string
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

function Field({
  id,
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  min,
  max,
  step,
  required = false,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  placeholder?: string
  min?: string
  max?: string
  step?: string
  required?: boolean
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}{required && <span className="text-destructive"> *</span>}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        min={min}
        max={max}
        step={step}
        required={required}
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
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}{required && <span className="text-destructive"> *</span>}</Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        className={selectClassName}
      >
        <option value="">Select {label.toLowerCase()}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  )
}

export function MaintenancePages({ pageKey }: { pageKey: MaintenancePageKey }) {
  const { companies, branches, vehicles, schedules, jobCards, downtimes, tyres } = useMaintenanceData()
  const activeVehicles = vehicles.filter((vehicle) => vehicle.isActive)
  const today = localDateString()
  const [scheduleDraft, setScheduleDraft] = useState<ScheduleDraft>({
    companyId: '',
    branchId: '',
    vehicleId: '',
    serviceName: '',
    intervalKm: '',
    intervalDays: '',
    lastServiceDate: '',
    lastServiceOdometerKm: '',
    nextDueDate: '',
    nextDueOdometerKm: '',
    notes: '',
  })
  const [jobDraft, setJobDraft] = useState<JobDraft>({
    companyId: '',
    branchId: '',
    vehicleId: '',
    scheduleId: '',
    jobType: '',
    priority: 'normal',
    openedAt: localDateTimeString(),
    odometerKm: '',
    issueDescription: '',
    serviceProvider: '',
    notes: '',
  })
  const [finishingJobId, setFinishingJobId] = useState('')
  const [finishDraft, setFinishDraft] = useState<JobFinishDraft>({
    workPerformed: '',
    laborCost: '',
    partsCost: '',
    paymentMethod: 'Cash',
  })
  const [tyreDraft, setTyreDraft] = useState<TyreDraft>({
    companyId: '',
    branchId: '',
    vehicleId: '',
    position: '',
    serialNumber: '',
    brand: '',
    size: '',
    installedAt: today,
    installedOdometerKm: '',
    treadDepthMm: '',
    purchaseCost: '',
    notes: '',
  })
  const [inspectionDraft, setInspectionDraft] = useState<TyreInspectionDraft>({
    tyreId: '',
    treadDepthMm: '',
    notes: '',
  })
  const [downtimeDraft, setDowntimeDraft] = useState<DowntimeDraft>({
    companyId: '',
    branchId: '',
    vehicleId: '',
    startedAt: localDateTimeString(),
    reason: '',
    location: '',
    notes: '',
  })

  const activeSchedules = schedules.filter((schedule) => schedule.isActive && schedule.scheduleStatus === 'active')
  const activeJobs = jobCards.filter((job) => job.isActive && (job.jobStatus === 'open' || job.jobStatus === 'in-progress'))
  const openDowntimes = downtimes.filter((record) => record.isActive && record.downtimeStatus === 'open')
  const installedTyres = tyres.filter((tyre) => tyre.isActive && tyre.tyreStatus === 'installed')
  const overdueSchedules = activeSchedules.filter((schedule) =>
    getScheduleCondition(schedule, vehicles.find((vehicle) => vehicle.id === schedule.vehicleId), today) === 'Overdue',
  )
  const dueSoonSchedules = activeSchedules.filter((schedule) => {
    const state = getScheduleCondition(schedule, vehicles.find((vehicle) => vehicle.id === schedule.vehicleId), today)
    return state === 'Due soon' || state === 'Due today'
  })
  const maintenanceSpend = jobCards
    .filter((job) => job.isActive && job.jobStatus === 'completed')
    .reduce((total, job) => total.plus(decimal(job.totalCost)), new Decimal(0))

  const scheduleVehicles = activeVehicles.filter((vehicle) =>
    vehicle.companyId === (scheduleDraft.companyId || companies[0]?.id)
    && (!scheduleDraft.branchId || vehicle.branchId === scheduleDraft.branchId),
  )
  const jobVehicles = activeVehicles.filter((vehicle) =>
    vehicle.companyId === (jobDraft.companyId || companies[0]?.id)
    && (!jobDraft.branchId || vehicle.branchId === jobDraft.branchId),
  )
  const tyreVehicles = activeVehicles.filter((vehicle) =>
    vehicle.companyId === (tyreDraft.companyId || companies[0]?.id)
    && (!tyreDraft.branchId || vehicle.branchId === tyreDraft.branchId),
  )
  const downtimeVehicles = activeVehicles.filter((vehicle) =>
    vehicle.companyId === (downtimeDraft.companyId || companies[0]?.id)
    && (!downtimeDraft.branchId || vehicle.branchId === downtimeDraft.branchId),
  )
  const activeSchedulesForJob = activeSchedules.filter((schedule) => schedule.vehicleId === jobDraft.vehicleId)
  const selectedFinishJob = jobCards.find((job) => job.id === finishingJobId)

  const vehicleName = (vehicleId: string) => {
    const vehicle = vehicles.find((record) => record.id === vehicleId)
    return vehicle ? `${vehicle.registrationNumber} · ${vehicle.make} ${vehicle.model}` : 'Unknown vehicle'
  }
  const branchName = (branchId: string) => branches.find((branch) => branch.id === branchId)?.name ?? 'Unknown branch'

  const saveSchedule = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const vehicle = activeVehicles.find((item) => item.id === scheduleDraft.vehicleId)
    if (!vehicle || !scheduleDraft.serviceName.trim()) {
      toast.error('Select a vehicle and enter a maintenance service name.')
      return
    }
    if (scheduleDraft.intervalKm && (!/^\d+(\.\d+)?$/.test(scheduleDraft.intervalKm) || !decimal(scheduleDraft.intervalKm).greaterThan(0))) {
      toast.error('Enter a kilometre interval greater than zero.')
      return
    }
    if (scheduleDraft.intervalDays && (!/^\d+$/.test(scheduleDraft.intervalDays) || Number(scheduleDraft.intervalDays) < 1)) {
      toast.error('The day interval must be a whole number greater than zero.')
      return
    }
    if (scheduleDraft.nextDueOdometerKm && !/^\d+(\.\d+)?$/.test(scheduleDraft.nextDueOdometerKm)) {
      toast.error('Enter a valid next-due odometer reading.')
      return
    }
    if (!scheduleDraft.nextDueDate && !scheduleDraft.nextDueOdometerKm && !scheduleDraft.intervalKm && !scheduleDraft.intervalDays) {
      toast.error('Provide a due date, due odometer, or service interval.')
      return
    }
    const companyId = vehicle.companyId
    const branchId = vehicle.branchId
    const schedule = repositories.maintenanceSchedules.create({
      companyId,
      branchId,
      vehicleId: vehicle.id,
      serviceName: scheduleDraft.serviceName.trim(),
      intervalKm: scheduleDraft.intervalKm ? new Decimal(scheduleDraft.intervalKm).toFixed(1) : '',
      intervalDays: scheduleDraft.intervalDays,
      lastServiceDate: scheduleDraft.lastServiceDate,
      lastServiceOdometerKm: scheduleDraft.lastServiceOdometerKm,
      nextDueDate: scheduleDraft.nextDueDate || (scheduleDraft.intervalDays ? addDays(scheduleDraft.lastServiceDate || today, Number(scheduleDraft.intervalDays)) : ''),
      nextDueOdometerKm: scheduleDraft.nextDueOdometerKm || (scheduleDraft.intervalKm && scheduleDraft.lastServiceOdometerKm
        ? decimal(scheduleDraft.lastServiceOdometerKm).plus(scheduleDraft.intervalKm).toFixed(1)
        : ''),
      scheduleStatus: 'active',
      notes: scheduleDraft.notes.trim(),
    })
    setScheduleDraft((current) => ({ ...current, serviceName: '', nextDueDate: '', nextDueOdometerKm: '', notes: '' }))
    toast.success(`Maintenance schedule ${schedule.code} created.`)
  }

  const toggleSchedule = (schedule: VehicleMaintenanceSchedule) => {
    const scheduleStatus = schedule.scheduleStatus === 'active' ? 'paused' : 'active'
    repositories.maintenanceSchedules.update(schedule.id, { scheduleStatus })
    toast.success(scheduleStatus === 'active' ? 'Schedule resumed.' : 'Schedule paused.')
  }

  const saveJobCard = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const vehicle = activeVehicles.find((item) => item.id === jobDraft.vehicleId)
    if (!vehicle || !jobDraft.jobType.trim() || !jobDraft.issueDescription.trim() || !jobDraft.serviceProvider.trim()) {
      toast.error('Select a vehicle and complete the job type, issue and service provider.')
      return
    }
    if (!/^\d+(\.\d+)?$/.test(jobDraft.odometerKm)) {
      toast.error('Enter a valid odometer reading.')
      return
    }
    if (Number(jobDraft.odometerKm) < vehicle.currentOdometerKm) {
      toast.error(`Odometer cannot be below the current vehicle reading (${formatNumber(vehicle.currentOdometerKm)} km).`)
      return
    }
    const schedule = schedules.find((record) => record.id === jobDraft.scheduleId && record.vehicleId === vehicle.id)
    const job = repositories.maintenanceJobCards.create({
      companyId: vehicle.companyId,
      branchId: vehicle.branchId,
      vehicleId: vehicle.id,
      scheduleId: schedule?.id,
      jobType: jobDraft.jobType.trim(),
      priority: jobDraft.priority,
      jobStatus: 'open',
      openedAt: jobDraft.openedAt,
      odometerKm: new Decimal(jobDraft.odometerKm).toFixed(1),
      issueDescription: jobDraft.issueDescription.trim(),
      serviceProvider: jobDraft.serviceProvider.trim(),
      workPerformed: '',
      laborCost: '0.00',
      partsCost: '0.00',
      totalCost: '0.00',
      notes: jobDraft.notes.trim(),
    })
    setJobDraft((current) => ({ ...current, scheduleId: '', jobType: '', issueDescription: '', serviceProvider: '', notes: '' }))
    toast.success(`Job card ${job.code} opened.`)
  }

  const startJobCard = (job: MaintenanceJobCard) => {
    const vehicle = activeVehicles.find((item) => item.id === job.vehicleId)
    if (!vehicle) {
      toast.error('The assigned vehicle is inactive or unavailable.')
      return
    }
    if (openDowntimes.some((record) => record.vehicleId === vehicle.id)) {
      toast.error('Resolve the vehicle’s existing downtime before starting another job.')
      return
    }
    if (activeJobs.some((record) => record.id !== job.id && record.vehicleId === vehicle.id)) {
      toast.error('This vehicle already has another open maintenance job.')
      return
    }
    const now = new Date().toISOString()
    const downtime = repositories.vehicleDowntimes.create({
      companyId: vehicle.companyId,
      branchId: vehicle.branchId,
      vehicleId: vehicle.id,
      jobCardId: job.id,
      startedAt: now,
      downtimeStatus: 'open',
      reason: job.issueDescription,
      location: job.serviceProvider,
      vehicleStatusBefore: vehicle.operationalStatus,
      notes: `Downtime opened for job ${job.code}.`,
    })
    repositories.vehicles.update(vehicle.id, { operationalStatus: 'maintenance' })
    repositories.maintenanceJobCards.update(job.id, {
      jobStatus: 'in-progress',
      downtimeId: downtime.id,
    })
    toast.success(`${job.code} started; ${vehicle.registrationNumber} is now in maintenance.`)
  }

  const cancelJobCard = (job: MaintenanceJobCard) => {
    if (job.jobStatus !== 'open') return
    repositories.maintenanceJobCards.update(job.id, { jobStatus: 'cancelled' })
    toast.success(`${job.code} cancelled.`)
  }

  const completeJobCard = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const job = jobCards.find((record) => record.id === finishingJobId && record.jobStatus === 'in-progress')
    if (!job) {
      toast.error('Select an active job card to complete.')
      return
    }
    if (!finishDraft.workPerformed.trim()) {
      toast.error('Describe the repair or service work completed.')
      return
    }
    if (!isNonNegativeAmount(finishDraft.laborCost) || !isNonNegativeAmount(finishDraft.partsCost)) {
      toast.error('Labor and parts costs must be valid non-negative amounts.')
      return
    }
    const vehicle = activeVehicles.find((item) => item.id === job.vehicleId)
    if (!vehicle) {
      toast.error('The assigned vehicle is inactive or unavailable.')
      return
    }
    const totalCost = decimal(finishDraft.laborCost).plus(finishDraft.partsCost)
    const completedAt = new Date().toISOString()
    const downtime = downtimes.find((record) => record.id === job.downtimeId && record.downtimeStatus === 'open')
    repositories.maintenanceJobCards.update(job.id, {
      jobStatus: 'completed',
      completedAt,
      workPerformed: finishDraft.workPerformed.trim(),
      laborCost: decimal(finishDraft.laborCost).toFixed(2),
      partsCost: decimal(finishDraft.partsCost).toFixed(2),
      totalCost: totalCost.toFixed(2),
    })
    if (downtime) {
      repositories.vehicleDowntimes.update(downtime.id, {
        endedAt: completedAt,
        downtimeStatus: 'resolved',
      })
      repositories.vehicles.update(vehicle.id, { operationalStatus: downtime.vehicleStatusBefore })
    }
    if (Number(job.odometerKm) > vehicle.currentOdometerKm) {
      repositories.vehicles.update(vehicle.id, { currentOdometerKm: Number(job.odometerKm) })
    }
    const schedule = schedules.find((record) => record.id === job.scheduleId)
    if (schedule) {
      const intervalDays = Number(schedule.intervalDays)
      const nextDueDate = intervalDays > 0 ? addDays(localDateString(), intervalDays) : ''
      const nextDueOdometerKm = decimal(schedule.intervalKm).greaterThan(0)
        ? decimal(job.odometerKm).plus(schedule.intervalKm).toFixed(1)
        : ''
      repositories.maintenanceSchedules.update(schedule.id, {
        lastServiceDate: localDateString(),
        lastServiceOdometerKm: job.odometerKm,
        nextDueDate,
        nextDueOdometerKm,
        scheduleStatus: schedule.scheduleStatus === 'paused' || (!intervalDays && !decimal(schedule.intervalKm).greaterThan(0))
          ? 'paused'
          : 'active',
      })
    }
    let expenseId: string | undefined
    if (totalCost.greaterThan(0)) {
      const expense = repositories.expenses.create({
        companyId: job.companyId,
        branchId: job.branchId,
        expenseDate: localDateString(),
        category: 'Vehicle maintenance',
        payee: job.serviceProvider,
        description: `${job.jobType}: ${finishDraft.workPerformed.trim()}`,
        amount: totalCost.toFixed(2),
        paymentMethod: finishDraft.paymentMethod,
        reference: job.code,
        vehicleOrTrip: vehicle.registrationNumber,
        status: 'draft',
      })
      expenseId = expense.id
      repositories.maintenanceJobCards.update(job.id, { expenseId })
    }
    setFinishingJobId('')
    setFinishDraft({ workPerformed: '', laborCost: '', partsCost: '', paymentMethod: 'Cash' })
    toast.success(totalCost.greaterThan(0)
      ? `${job.code} completed; ${formatMoney(totalCost)} maintenance expense saved as a draft.`
      : `${job.code} completed.`)
  }

  const saveTyre = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const vehicle = activeVehicles.find((item) => item.id === tyreDraft.vehicleId)
    if (!vehicle || !tyreDraft.position.trim() || !tyreDraft.serialNumber.trim() || !tyreDraft.size.trim()) {
      toast.error('Select a vehicle and enter tyre position, serial number and size.')
      return
    }
    if (!/^\d+(\.\d+)?$/.test(tyreDraft.installedOdometerKm) || Number(tyreDraft.installedOdometerKm) < vehicle.currentOdometerKm) {
      toast.error(`Installation odometer must be valid and at least ${formatNumber(vehicle.currentOdometerKm)} km.`)
      return
    }
    if (!/^\d+(\.\d{1,2})?$/.test(tyreDraft.treadDepthMm) || Number(tyreDraft.treadDepthMm) > 30) {
      toast.error('Enter a tyre tread depth between 0 and 30 mm.')
      return
    }
    if (tyreDraft.purchaseCost && !isNonNegativeAmount(tyreDraft.purchaseCost)) {
      toast.error('Enter a valid non-negative tyre purchase cost.')
      return
    }
    const installedAt = tyreDraft.installedAt || today
    const previous = installedTyres.find(
      (record) => record.vehicleId === vehicle.id && record.position.trim().toLocaleLowerCase() === tyreDraft.position.trim().toLocaleLowerCase(),
    )
    if (previous) {
      repositories.vehicleTyres.update(previous.id, {
        tyreStatus: 'retired',
        removedAt: installedAt,
        removedOdometerKm: new Decimal(tyreDraft.installedOdometerKm).toFixed(1),
      })
    }
    const tyre = repositories.vehicleTyres.create({
      companyId: vehicle.companyId,
      branchId: vehicle.branchId,
      vehicleId: vehicle.id,
      position: tyreDraft.position.trim(),
      serialNumber: tyreDraft.serialNumber.trim(),
      brand: tyreDraft.brand.trim(),
      size: tyreDraft.size.trim(),
      installedAt,
      installedOdometerKm: new Decimal(tyreDraft.installedOdometerKm).toFixed(1),
      treadDepthMm: new Decimal(tyreDraft.treadDepthMm).toFixed(1),
      purchaseCost: tyreDraft.purchaseCost ? new Decimal(tyreDraft.purchaseCost).toFixed(2) : '0.00',
      tyreStatus: 'installed',
      notes: tyreDraft.notes.trim(),
    })
    if (Number(tyreDraft.installedOdometerKm) > vehicle.currentOdometerKm) {
      repositories.vehicles.update(vehicle.id, { currentOdometerKm: Number(tyreDraft.installedOdometerKm) })
    }
    setTyreDraft((current) => ({ ...current, serialNumber: '', brand: '', treadDepthMm: '', purchaseCost: '', notes: '' }))
    toast.success(previous
      ? `Tyre ${tyre.code} installed; the previous tyre at ${tyre.position} was retired.`
      : `Tyre ${tyre.code} installed.`)
  }

  const inspectTyre = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const tyre = installedTyres.find((record) => record.id === inspectionDraft.tyreId)
    if (!tyre) {
      toast.error('Select an installed tyre to inspect.')
      return
    }
    if (!/^\d+(\.\d{1,2})?$/.test(inspectionDraft.treadDepthMm) || Number(inspectionDraft.treadDepthMm) > 30) {
      toast.error('Enter a tyre tread depth between 0 and 30 mm.')
      return
    }
    repositories.vehicleTyres.update(tyre.id, {
      treadDepthMm: new Decimal(inspectionDraft.treadDepthMm).toFixed(1),
      inspectedAt: today,
      notes: inspectionDraft.notes.trim() || tyre.notes,
    })
    setInspectionDraft({ tyreId: '', treadDepthMm: '', notes: '' })
    toast.success(`Tyre ${tyre.code} inspection recorded.`)
  }

  const retireTyre = (tyre: VehicleTyre) => {
    if (tyre.tyreStatus !== 'installed') return
    const vehicle = vehicles.find((record) => record.id === tyre.vehicleId)
    repositories.vehicleTyres.update(tyre.id, {
      tyreStatus: 'retired',
      removedAt: today,
      removedOdometerKm: String(vehicle?.currentOdometerKm ?? ''),
    })
    toast.success(`Tyre ${tyre.code} retired.`)
  }

  const saveDowntime = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const vehicle = activeVehicles.find((item) => item.id === downtimeDraft.vehicleId)
    if (!vehicle || !downtimeDraft.reason.trim()) {
      toast.error('Select a vehicle and describe the downtime reason.')
      return
    }
    if (openDowntimes.some((record) => record.vehicleId === vehicle.id)) {
      toast.error('This vehicle already has an open downtime record.')
      return
    }
    const startedAt = Date.parse(downtimeDraft.startedAt)
    if (!Number.isFinite(startedAt) || startedAt > Date.now()) {
      toast.error('Downtime start must be a valid time in the past or present.')
      return
    }
    repositories.vehicleDowntimes.create({
      companyId: vehicle.companyId,
      branchId: vehicle.branchId,
      vehicleId: vehicle.id,
      startedAt: new Date(startedAt).toISOString(),
      downtimeStatus: 'open',
      reason: downtimeDraft.reason.trim(),
      location: downtimeDraft.location.trim(),
      vehicleStatusBefore: vehicle.operationalStatus,
      notes: downtimeDraft.notes.trim(),
    })
    repositories.vehicles.update(vehicle.id, { operationalStatus: 'out-of-service' })
    setDowntimeDraft((current) => ({ ...current, reason: '', location: '', notes: '' }))
    toast.success(`${vehicle.registrationNumber} marked out of service.`)
  }

  const resolveDowntime = (record: VehicleDowntime) => {
    if (record.downtimeStatus !== 'open' || record.jobCardId) return
    const vehicle = vehicles.find((item) => item.id === record.vehicleId)
    const endedAt = new Date().toISOString()
    repositories.vehicleDowntimes.update(record.id, { endedAt, downtimeStatus: 'resolved' })
    if (vehicle) repositories.vehicles.update(vehicle.id, { operationalStatus: record.vehicleStatusBefore })
    toast.success(`${vehicle?.registrationNumber ?? 'Vehicle'} downtime resolved.`)
  }

  const scheduleColumns: Column<VehicleMaintenanceSchedule>[] = [
    { key: 'code', header: 'Schedule #', cell: (row) => <span className="font-medium">{row.code}</span>, value: (row) => row.code, sortable: true },
    { key: 'vehicle', header: 'Vehicle', cell: (row) => vehicleName(row.vehicleId), value: (row) => vehicleName(row.vehicleId) },
    { key: 'service', header: 'Service', cell: (row) => row.serviceName, value: (row) => row.serviceName },
    { key: 'nextDate', header: 'Next due date', cell: (row) => formatDate(row.nextDueDate), value: (row) => row.nextDueDate, sortable: true },
    { key: 'nextOdometer', header: 'Next due odometer', cell: (row) => row.nextDueOdometerKm ? `${formatNumber(row.nextDueOdometerKm)} km` : '—', value: (row) => Number(row.nextDueOdometerKm || 0), align: 'right', sortable: true },
    { key: 'condition', header: 'Condition', cell: (row) => row.scheduleStatus === 'paused' ? statusBadge('Paused') : statusBadge(getScheduleCondition(row, vehicles.find((vehicle) => vehicle.id === row.vehicleId), today)), value: (row) => row.scheduleStatus === 'paused' ? 'Paused' : getScheduleCondition(row, vehicles.find((vehicle) => vehicle.id === row.vehicleId), today) },
    { key: 'actions', header: 'Action', cell: (row) => <Button size="sm" variant="outline" onClick={() => toggleSchedule(row)}>{row.scheduleStatus === 'active' ? 'Pause' : 'Resume'}</Button> },
  ]

  const jobColumns: Column<MaintenanceJobCard>[] = [
    { key: 'code', header: 'Job card #', cell: (row) => <span className="font-medium">{row.code}</span>, value: (row) => row.code, sortable: true },
    { key: 'vehicle', header: 'Vehicle', cell: (row) => vehicleName(row.vehicleId), value: (row) => vehicleName(row.vehicleId) },
    { key: 'jobType', header: 'Job type', cell: (row) => row.jobType, value: (row) => row.jobType },
    { key: 'openedAt', header: 'Opened', cell: (row) => formatDateTime(row.openedAt), value: (row) => row.openedAt, sortable: true },
    { key: 'priority', header: 'Priority', cell: (row) => statusBadge(row.priority), value: (row) => row.priority },
    { key: 'status', header: 'Status', cell: (row) => statusBadge(row.jobStatus), value: (row) => row.jobStatus },
    { key: 'cost', header: 'Cost', cell: (row) => formatMoney(row.totalCost), value: (row) => Number(row.totalCost), align: 'right', sortable: true },
    {
      key: 'actions',
      header: 'Action',
      cell: (row) => row.jobStatus === 'open'
        ? <div className="flex gap-2"><Button size="sm" onClick={() => startJobCard(row)}>Start</Button><Button size="sm" variant="outline" onClick={() => cancelJobCard(row)}>Cancel</Button></div>
        : row.jobStatus === 'in-progress'
          ? <Button size="sm" onClick={() => { setFinishingJobId(row.id); setFinishDraft({ workPerformed: '', laborCost: '', partsCost: '', paymentMethod: 'Cash' }) }}>Complete</Button>
          : statusBadge(row.jobStatus),
    },
  ]

  const tyreColumns: Column<VehicleTyre>[] = [
    { key: 'code', header: 'Tyre #', cell: (row) => <span className="font-medium">{row.code}</span>, value: (row) => row.code, sortable: true },
    { key: 'vehicle', header: 'Vehicle', cell: (row) => vehicleName(row.vehicleId), value: (row) => vehicleName(row.vehicleId) },
    { key: 'position', header: 'Position', cell: (row) => row.position, value: (row) => row.position },
    { key: 'tyre', header: 'Tyre', cell: (row) => `${row.brand || '—'} ${row.size} · ${row.serialNumber}`, value: (row) => `${row.brand} ${row.size} ${row.serialNumber}` },
    { key: 'tread', header: 'Tread depth', cell: (row) => <span className={row.tyreStatus === 'installed' && Number(row.treadDepthMm) <= 3 ? 'font-medium text-destructive' : ''}>{formatNumber(row.treadDepthMm, 1)} mm</span>, value: (row) => Number(row.treadDepthMm), align: 'right', sortable: true },
    { key: 'inspection', header: 'Last inspected', cell: (row) => formatDate(row.inspectedAt), value: (row) => row.inspectedAt ?? '' },
    { key: 'status', header: 'Status', cell: (row) => statusBadge(row.tyreStatus), value: (row) => row.tyreStatus },
    { key: 'actions', header: 'Action', cell: (row) => row.tyreStatus === 'installed' ? <Button size="sm" variant="outline" onClick={() => retireTyre(row)}>Retire</Button> : statusBadge('retired') },
  ]

  const downtimeColumns: Column<VehicleDowntime>[] = [
    { key: 'code', header: 'Downtime #', cell: (row) => <span className="font-medium">{row.code}</span>, value: (row) => row.code, sortable: true },
    { key: 'vehicle', header: 'Vehicle', cell: (row) => vehicleName(row.vehicleId), value: (row) => vehicleName(row.vehicleId) },
    { key: 'reason', header: 'Reason', cell: (row) => row.reason, value: (row) => row.reason },
    { key: 'location', header: 'Location', cell: (row) => row.location || '—', value: (row) => row.location },
    { key: 'started', header: 'Started', cell: (row) => formatDateTime(row.startedAt), value: (row) => row.startedAt, sortable: true },
    { key: 'duration', header: 'Duration', cell: (row) => {
      const end = row.endedAt ? Date.parse(row.endedAt) : Date.now()
      const hours = Math.max(0, Math.floor((end - Date.parse(row.startedAt)) / 3_600_000))
      return `${hours} hr`
    }, value: (row) => Math.max(0, Math.floor(((row.endedAt ? Date.parse(row.endedAt) : Date.now()) - Date.parse(row.startedAt)) / 3_600_000)), align: 'right', sortable: true },
    { key: 'status', header: 'Status', cell: (row) => statusBadge(row.downtimeStatus), value: (row) => row.downtimeStatus },
    { key: 'actions', header: 'Action', cell: (row) => row.downtimeStatus === 'open' && !row.jobCardId ? <Button size="sm" onClick={() => resolveDowntime(row)}>Resolve</Button> : row.jobCardId ? <span className="text-xs text-muted-foreground">Job linked</span> : statusBadge('resolved') },
  ]

  const quickLinks = pageLinks.map(({ key, description }) => (
    <Link key={key} href={`/maintenance/${key}`} className="group rounded-lg border p-4 transition-colors hover:bg-muted/50">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium group-hover:text-primary">{pageTitles[key]}</p>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <WrenchIcon className="size-4 shrink-0 text-muted-foreground" />
      </div>
    </Link>
  ))

  const scheduleForm = (
    <Card>
      <CardHeader>
        <CardTitle>Add preventive maintenance schedule</CardTitle>
        <CardDescription>Set due dates, odometer targets, or repeat intervals for each vehicle.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={saveSchedule}>
          <SelectField id="maintenance-schedule-company" label="Company" value={scheduleDraft.companyId || companies[0]?.id || ''} onChange={(companyId) => setScheduleDraft((current) => ({ ...current, companyId, branchId: '', vehicleId: '' }))} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
          <SelectField id="maintenance-schedule-branch" label="Branch" value={scheduleDraft.branchId} onChange={(branchId) => setScheduleDraft((current) => ({ ...current, branchId, vehicleId: '' }))} options={branches.filter((branch) => branch.companyId === (scheduleDraft.companyId || companies[0]?.id)).map((branch) => ({ value: branch.id, label: branch.name }))} required />
          <SelectField id="maintenance-schedule-vehicle" label="Vehicle" value={scheduleDraft.vehicleId} onChange={(vehicleId) => setScheduleDraft((current) => ({ ...current, vehicleId }))} options={scheduleVehicles.map((vehicle) => ({ value: vehicle.id, label: `${vehicle.registrationNumber} · ${vehicle.currentOdometerKm.toLocaleString()} km` }))} required />
          <Field id="maintenance-schedule-name" label="Service name" value={scheduleDraft.serviceName} onChange={(serviceName) => setScheduleDraft((current) => ({ ...current, serviceName }))} placeholder="e.g. Engine oil and filter" required />
          <Field id="maintenance-interval-km" label="Repeat interval (km)" type="number" min="1" step="1" value={scheduleDraft.intervalKm} onChange={(intervalKm) => setScheduleDraft((current) => ({ ...current, intervalKm }))} placeholder="Optional" />
          <Field id="maintenance-interval-days" label="Repeat interval (days)" type="number" min="1" step="1" value={scheduleDraft.intervalDays} onChange={(intervalDays) => setScheduleDraft((current) => ({ ...current, intervalDays }))} placeholder="Optional" />
          <Field id="maintenance-last-date" label="Last service date" type="date" value={scheduleDraft.lastServiceDate} onChange={(lastServiceDate) => setScheduleDraft((current) => ({ ...current, lastServiceDate }))} />
          <Field id="maintenance-last-odo" label="Last service odometer (km)" type="number" min="0" step="0.1" value={scheduleDraft.lastServiceOdometerKm} onChange={(lastServiceOdometerKm) => setScheduleDraft((current) => ({ ...current, lastServiceOdometerKm }))} />
          <Field id="maintenance-next-date" label="Next due date" type="date" value={scheduleDraft.nextDueDate} onChange={(nextDueDate) => setScheduleDraft((current) => ({ ...current, nextDueDate }))} />
          <Field id="maintenance-next-odo" label="Next due odometer (km)" type="number" min="0" step="0.1" value={scheduleDraft.nextDueOdometerKm} onChange={(nextDueOdometerKm) => setScheduleDraft((current) => ({ ...current, nextDueOdometerKm }))} />
          <div className="grid gap-1.5 md:col-span-2 xl:col-span-3">
            <Label htmlFor="maintenance-schedule-notes">Notes</Label>
            <Textarea id="maintenance-schedule-notes" value={scheduleDraft.notes} onChange={(event) => setScheduleDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional service instructions" />
          </div>
          <div className="flex justify-end md:col-span-2 xl:col-span-3"><Button type="submit"><PlusIcon data-icon="inline-start" />Save schedule</Button></div>
        </form>
      </CardContent>
    </Card>
  )

  const jobForm = (
    <Card>
      <CardHeader>
        <CardTitle>Open a maintenance job card</CardTitle>
        <CardDescription>Starting the job creates a downtime record and marks the vehicle in maintenance.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={saveJobCard}>
          <SelectField id="maintenance-job-company" label="Company" value={jobDraft.companyId || companies[0]?.id || ''} onChange={(companyId) => setJobDraft((current) => ({ ...current, companyId, branchId: '', vehicleId: '', scheduleId: '' }))} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
          <SelectField id="maintenance-job-branch" label="Branch" value={jobDraft.branchId} onChange={(branchId) => setJobDraft((current) => ({ ...current, branchId, vehicleId: '', scheduleId: '' }))} options={branches.filter((branch) => branch.companyId === (jobDraft.companyId || companies[0]?.id)).map((branch) => ({ value: branch.id, label: branch.name }))} required />
          <SelectField id="maintenance-job-vehicle" label="Vehicle" value={jobDraft.vehicleId} onChange={(vehicleId) => {
            const vehicle = activeVehicles.find((item) => item.id === vehicleId)
            setJobDraft((current) => ({ ...current, vehicleId, odometerKm: String(vehicle?.currentOdometerKm ?? ''), scheduleId: '' }))
          }} options={jobVehicles.map((vehicle) => ({ value: vehicle.id, label: `${vehicle.registrationNumber} · ${vehicle.operationalStatus.replaceAll('-', ' ')}` }))} required />
          <SelectField id="maintenance-job-schedule" label="Preventive schedule (optional)" value={jobDraft.scheduleId} onChange={(scheduleId) => {
            const schedule = schedules.find((item) => item.id === scheduleId)
            setJobDraft((current) => ({ ...current, scheduleId, jobType: schedule?.serviceName ?? current.jobType }))
          }} options={activeSchedulesForJob.map((schedule) => ({ value: schedule.id, label: `${schedule.code} · ${schedule.serviceName}` }))} />
          <Field id="maintenance-job-type" label="Job type" value={jobDraft.jobType} onChange={(jobType) => setJobDraft((current) => ({ ...current, jobType }))} placeholder="e.g. Preventive service" required />
          <SelectField id="maintenance-job-priority" label="Priority" value={jobDraft.priority} onChange={(priority) => setJobDraft((current) => ({ ...current, priority: priority as MaintenanceJobPriority }))} options={priorities.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }))} required />
          <Field id="maintenance-job-opened" label="Opened at" type="datetime-local" value={jobDraft.openedAt} onChange={(openedAt) => setJobDraft((current) => ({ ...current, openedAt }))} required />
          <Field id="maintenance-job-odometer" label="Odometer (km)" type="number" min="0" step="0.1" value={jobDraft.odometerKm} onChange={(odometerKm) => setJobDraft((current) => ({ ...current, odometerKm }))} required />
          <Field id="maintenance-job-provider" label="Workshop / provider" value={jobDraft.serviceProvider} onChange={(serviceProvider) => setJobDraft((current) => ({ ...current, serviceProvider }))} placeholder="Workshop or technician" required />
          <div className="grid gap-1.5 md:col-span-2 xl:col-span-3">
            <Label htmlFor="maintenance-job-issue">Reported issue / planned work <span className="text-destructive">*</span></Label>
            <Textarea id="maintenance-job-issue" value={jobDraft.issueDescription} onChange={(event) => setJobDraft((current) => ({ ...current, issueDescription: event.target.value }))} placeholder="Describe the fault or scheduled maintenance" required />
          </div>
          <div className="grid gap-1.5 md:col-span-2 xl:col-span-3">
            <Label htmlFor="maintenance-job-notes">Notes</Label>
            <Textarea id="maintenance-job-notes" value={jobDraft.notes} onChange={(event) => setJobDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional job notes" />
          </div>
          <div className="flex justify-end md:col-span-2 xl:col-span-3"><Button type="submit"><PlusIcon data-icon="inline-start" />Open job card</Button></div>
        </form>
      </CardContent>
    </Card>
  )

  const finishForm = selectedFinishJob && (
    <Card>
      <CardHeader>
        <CardTitle>Complete {selectedFinishJob.code}</CardTitle>
        <CardDescription>Record the work performed and actual maintenance costs.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={completeJobCard}>
          <div className="grid gap-1.5 md:col-span-2 xl:col-span-3">
            <Label htmlFor="maintenance-finish-work">Work performed <span className="text-destructive">*</span></Label>
            <Textarea id="maintenance-finish-work" value={finishDraft.workPerformed} onChange={(event) => setFinishDraft((current) => ({ ...current, workPerformed: event.target.value }))} required />
          </div>
          <Field id="maintenance-finish-labor" label="Labor cost (৳)" type="number" min="0" step="0.01" value={finishDraft.laborCost} onChange={(laborCost) => setFinishDraft((current) => ({ ...current, laborCost }))} required />
          <Field id="maintenance-finish-parts" label="Parts cost (৳)" type="number" min="0" step="0.01" value={finishDraft.partsCost} onChange={(partsCost) => setFinishDraft((current) => ({ ...current, partsCost }))} required />
          <SelectField id="maintenance-finish-payment" label="Payment method" value={finishDraft.paymentMethod} onChange={(paymentMethod) => setFinishDraft((current) => ({ ...current, paymentMethod: paymentMethod as ExpensePaymentMethod }))} options={paymentMethods.map((method) => ({ value: method, label: method }))} required />
          <div className="flex justify-end gap-2 md:col-span-2 xl:col-span-3">
            <Button type="button" variant="outline" onClick={() => setFinishingJobId('')}><XIcon data-icon="inline-start" />Close</Button>
            <Button type="submit"><CheckCircle2Icon data-icon="inline-start" />Complete job</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )

  const tyreForm = (
    <Card>
      <CardHeader>
        <CardTitle>Install or replace a tyre</CardTitle>
        <CardDescription>Installing at an occupied position retires the previous tyre and preserves its fitment history.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={saveTyre}>
          <SelectField id="maintenance-tyre-company" label="Company" value={tyreDraft.companyId || companies[0]?.id || ''} onChange={(companyId) => setTyreDraft((current) => ({ ...current, companyId, branchId: '', vehicleId: '' }))} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
          <SelectField id="maintenance-tyre-branch" label="Branch" value={tyreDraft.branchId} onChange={(branchId) => setTyreDraft((current) => ({ ...current, branchId, vehicleId: '' }))} options={branches.filter((branch) => branch.companyId === (tyreDraft.companyId || companies[0]?.id)).map((branch) => ({ value: branch.id, label: branch.name }))} required />
          <SelectField id="maintenance-tyre-vehicle" label="Vehicle" value={tyreDraft.vehicleId} onChange={(vehicleId) => {
            const vehicle = activeVehicles.find((item) => item.id === vehicleId)
            setTyreDraft((current) => ({ ...current, vehicleId, installedOdometerKm: String(vehicle?.currentOdometerKm ?? '') }))
          }} options={tyreVehicles.map((vehicle) => ({ value: vehicle.id, label: vehicle.registrationNumber }))} required />
          <Field id="maintenance-tyre-position" label="Wheel position" value={tyreDraft.position} onChange={(position) => setTyreDraft((current) => ({ ...current, position }))} placeholder="e.g. Front left outer" required />
          <Field id="maintenance-tyre-serial" label="Serial number" value={tyreDraft.serialNumber} onChange={(serialNumber) => setTyreDraft((current) => ({ ...current, serialNumber }))} required />
          <Field id="maintenance-tyre-brand" label="Brand" value={tyreDraft.brand} onChange={(brand) => setTyreDraft((current) => ({ ...current, brand }))} />
          <Field id="maintenance-tyre-size" label="Tyre size" value={tyreDraft.size} onChange={(size) => setTyreDraft((current) => ({ ...current, size }))} placeholder="e.g. 295/80R22.5" required />
          <Field id="maintenance-tyre-install-date" label="Installation date" type="date" value={tyreDraft.installedAt} onChange={(installedAt) => setTyreDraft((current) => ({ ...current, installedAt }))} required />
          <Field id="maintenance-tyre-odo" label="Installation odometer (km)" type="number" min="0" step="0.1" value={tyreDraft.installedOdometerKm} onChange={(installedOdometerKm) => setTyreDraft((current) => ({ ...current, installedOdometerKm }))} required />
          <Field id="maintenance-tyre-tread" label="Initial tread depth (mm)" type="number" min="0" max="30" step="0.1" value={tyreDraft.treadDepthMm} onChange={(treadDepthMm) => setTyreDraft((current) => ({ ...current, treadDepthMm }))} required />
          <Field id="maintenance-tyre-cost" label="Purchase cost (৳)" type="number" min="0" step="0.01" value={tyreDraft.purchaseCost} onChange={(purchaseCost) => setTyreDraft((current) => ({ ...current, purchaseCost }))} />
          <div className="grid gap-1.5 md:col-span-2 xl:col-span-3">
            <Label htmlFor="maintenance-tyre-notes">Notes</Label>
            <Textarea id="maintenance-tyre-notes" value={tyreDraft.notes} onChange={(event) => setTyreDraft((current) => ({ ...current, notes: event.target.value }))} />
          </div>
          <div className="flex justify-end md:col-span-2 xl:col-span-3"><Button type="submit"><PlusIcon data-icon="inline-start" />Install tyre</Button></div>
        </form>
      </CardContent>
    </Card>
  )

  const inspectionForm = (
    <Card>
      <CardHeader>
        <CardTitle>Record tyre inspection</CardTitle>
        <CardDescription>Update tread depth; tyres at or below 3 mm are highlighted for attention.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-4" onSubmit={inspectTyre}>
          <SelectField id="maintenance-inspection-tyre" label="Installed tyre" value={inspectionDraft.tyreId} onChange={(tyreId) => {
            const tyre = installedTyres.find((item) => item.id === tyreId)
            setInspectionDraft((current) => ({ ...current, tyreId, treadDepthMm: tyre?.treadDepthMm ?? '' }))
          }} options={installedTyres.map((tyre) => ({ value: tyre.id, label: `${vehicleName(tyre.vehicleId)} · ${tyre.position} · ${tyre.serialNumber}` }))} required />
          <Field id="maintenance-inspection-depth" label="Tread depth (mm)" type="number" min="0" max="30" step="0.1" value={inspectionDraft.treadDepthMm} onChange={(treadDepthMm) => setInspectionDraft((current) => ({ ...current, treadDepthMm }))} required />
          <Field id="maintenance-inspection-notes" label="Inspection notes" value={inspectionDraft.notes} onChange={(notes) => setInspectionDraft((current) => ({ ...current, notes }))} />
          <div className="flex items-end"><Button type="submit"><SaveIcon data-icon="inline-start" />Save inspection</Button></div>
        </form>
      </CardContent>
    </Card>
  )

  const downtimeForm = (
    <Card>
      <CardHeader>
        <CardTitle>Log a vehicle breakdown</CardTitle>
        <CardDescription>Manual downtime marks the vehicle out of service; resolving it restores its previous operating status.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={saveDowntime}>
          <SelectField id="maintenance-downtime-company" label="Company" value={downtimeDraft.companyId || companies[0]?.id || ''} onChange={(companyId) => setDowntimeDraft((current) => ({ ...current, companyId, branchId: '', vehicleId: '' }))} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
          <SelectField id="maintenance-downtime-branch" label="Branch" value={downtimeDraft.branchId} onChange={(branchId) => setDowntimeDraft((current) => ({ ...current, branchId, vehicleId: '' }))} options={branches.filter((branch) => branch.companyId === (downtimeDraft.companyId || companies[0]?.id)).map((branch) => ({ value: branch.id, label: branch.name }))} required />
          <SelectField id="maintenance-downtime-vehicle" label="Vehicle" value={downtimeDraft.vehicleId} onChange={(vehicleId) => setDowntimeDraft((current) => ({ ...current, vehicleId }))} options={downtimeVehicles.map((vehicle) => ({ value: vehicle.id, label: `${vehicle.registrationNumber} · ${vehicle.operationalStatus.replaceAll('-', ' ')}` }))} required />
          <Field id="maintenance-downtime-start" label="Downtime started" type="datetime-local" value={downtimeDraft.startedAt} onChange={(startedAt) => setDowntimeDraft((current) => ({ ...current, startedAt }))} required />
          <Field id="maintenance-downtime-location" label="Location" value={downtimeDraft.location} onChange={(location) => setDowntimeDraft((current) => ({ ...current, location }))} placeholder="Breakdown location" />
          <Field id="maintenance-downtime-reason" label="Reason" value={downtimeDraft.reason} onChange={(reason) => setDowntimeDraft((current) => ({ ...current, reason }))} placeholder="Breakdown or cause" required />
          <div className="grid gap-1.5 md:col-span-2 xl:col-span-3">
            <Label htmlFor="maintenance-downtime-notes">Notes</Label>
            <Textarea id="maintenance-downtime-notes" value={downtimeDraft.notes} onChange={(event) => setDowntimeDraft((current) => ({ ...current, notes: event.target.value }))} />
          </div>
          <div className="flex justify-end md:col-span-2 xl:col-span-3"><Button type="submit"><PlusIcon data-icon="inline-start" />Log downtime</Button></div>
        </form>
      </CardContent>
    </Card>
  )

  if (pageKey === 'maintenance-dashboard') {
    const recentJobs = jobCards.slice(0, 5)
    return (
      <div className="space-y-6">
        <Header pageKey={pageKey} description="Monitor preventive schedules, active workshop jobs, tyre condition and fleet downtime." actions={<Button nativeButton={false} render={<Link href="/maintenance/job-cards" />}><PlusIcon data-icon="inline-start" />Open job card</Button>} />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Active vehicles" value={String(activeVehicles.length)} note={`${activeVehicles.filter((vehicle) => vehicle.operationalStatus === 'available').length} currently available`} icon={<TruckIcon className="size-4" />} />
          <MetricCard label="Schedules due" value={String(overdueSchedules.length + dueSoonSchedules.length)} note={`${overdueSchedules.length} overdue · ${dueSoonSchedules.length} due soon`} icon={<CalendarDaysIcon className="size-4" />} />
          <MetricCard label="Open jobs" value={String(activeJobs.length)} note={`${activeJobs.filter((job) => job.jobStatus === 'in-progress').length} currently in workshop`} icon={<WrenchIcon className="size-4" />} />
          <MetricCard label="Downtime" value={String(openDowntimes.length)} note={`${installedTyres.filter((tyre) => Number(tyre.treadDepthMm) <= 3).length} tyres at or below 3 mm tread`} icon={<Clock3Icon className="size-4" />} />
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <MetricCard label="Completed maintenance spend" value={formatMoney(maintenanceSpend)} note="Total cost of completed job cards" icon={<GaugeIcon className="size-4" />} />
          <MetricCard label="Vehicles in maintenance" value={String(activeVehicles.filter((vehicle) => vehicle.operationalStatus === 'maintenance').length)} note="Operating status is updated while a job is active" icon={<WrenchIcon className="size-4" />} />
          <MetricCard label="Out of service" value={String(activeVehicles.filter((vehicle) => vehicle.operationalStatus === 'out-of-service').length)} note="Includes manually logged breakdowns" icon={<AlertTriangleIcon className="size-4" />} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">{quickLinks}</div>
        <Card>
          <CardHeader><CardTitle>Recent job cards</CardTitle><CardDescription>Maintenance cost is posted as a draft expense when a job is completed.</CardDescription></CardHeader>
          <CardContent>
            <DataTable
              rows={recentJobs}
              columns={jobColumns.filter((column) => column.key !== 'actions')}
              searchPlaceholder="Search job cards…"
              emptyTitle="No maintenance jobs yet"
              emptyDescription="Open a job card to begin tracking repairs and preventive work."
            />
          </CardContent>
        </Card>
      </div>
    )
  }

  if (pageKey === 'maintenance-schedule') {
    return (
      <div className="space-y-6">
        <Header pageKey={pageKey} description="Create preventive service plans by date, odometer reading, or both." actions={<Button nativeButton={false} variant="outline" render={<Link href="/maintenance/job-cards" />}><WrenchIcon data-icon="inline-start" />Job cards</Button>} />
        {scheduleForm}
        <Card><CardHeader><CardTitle>Preventive maintenance register</CardTitle><CardDescription>Due soon is within 30 days or 1,000 km. Overdue schedules are highlighted.</CardDescription></CardHeader><CardContent><DataTable rows={schedules} columns={scheduleColumns} searchPlaceholder="Search maintenance schedules…" exportName="maintenance-schedules" emptyTitle="No maintenance schedules" emptyDescription="Create a preventive schedule for a vehicle above." /></CardContent></Card>
      </div>
    )
  }

  if (pageKey === 'job-cards') {
    return (
      <div className="space-y-6">
        <Header pageKey={pageKey} description="Manage workshop work orders, vehicle status, downtime and repair costs." actions={<Button nativeButton={false} variant="outline" render={<Link href="/maintenance/vehicle-downtime" />}><Clock3Icon data-icon="inline-start" />Downtime log</Button>} />
        {jobForm}
        <Card><CardHeader><CardTitle>Maintenance job cards</CardTitle><CardDescription>Start a job to take its vehicle offline. Completing it closes downtime and creates a draft expense.</CardDescription></CardHeader><CardContent><DataTable rows={jobCards} columns={jobColumns} searchPlaceholder="Search job cards…" exportName="maintenance-job-cards" emptyTitle="No job cards" emptyDescription="Open a work order to record repairs or preventive service." /></CardContent></Card>
        {finishForm}
      </div>
    )
  }

  if (pageKey === 'tyre-management') {
    return (
      <div className="space-y-6">
        <Header pageKey={pageKey} description="Track tyre fitment and life-cycle history, inspect tread depth and retire replacements." />
        {tyreForm}
        {inspectionForm}
        <Card><CardHeader><CardTitle>Tyre register</CardTitle><CardDescription>Tyres at or below 3 mm are marked for inspection or replacement.</CardDescription></CardHeader><CardContent><DataTable rows={tyres} columns={tyreColumns} searchPlaceholder="Search tyres…" exportName="vehicle-tyres" emptyTitle="No tyre records" emptyDescription="Install a tyre on a vehicle to begin tracking its condition." /></CardContent></Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Header pageKey={pageKey} description="Log breakdowns, track time out of service and restore vehicle availability when resolved." />
      {downtimeForm}
      <Card><CardHeader><CardTitle>Vehicle downtime register</CardTitle><CardDescription>Work-order downtime is closed when its job card is completed; standalone breakdowns can be resolved here.</CardDescription></CardHeader><CardContent><DataTable rows={downtimes} columns={downtimeColumns} searchPlaceholder="Search vehicle downtime…" exportName="vehicle-downtime" emptyTitle="No downtime records" emptyDescription="Log a vehicle breakdown or start a maintenance job card." /></CardContent></Card>
    </div>
  )
}

'use client'

import Link from 'next/link'
import { useState, type FormEvent, type ReactNode } from 'react'
import Decimal from 'decimal.js'
import {
  ArrowDownToLineIcon,
  ClipboardListIcon,
  FuelIcon,
  GaugeIcon,
  PlusIcon,
  ReceiptIcon,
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
import { repositories, useEntityList } from '@/lib/data/repository'
import type {
  ExpensePaymentMethod,
  FuelConsumption,
  FuelIssue,
  FuelPurchase,
  Vehicle,
} from '@/lib/data/types'

export type FuelPageKey =
  | 'fuel-dashboard'
  | 'fuel-purchase'
  | 'fuel-issue'
  | 'fuel-consumption'
  | 'fuel-variance'

const pageTitles: Record<FuelPageKey, string> = {
  'fuel-dashboard': 'Fuel Dashboard',
  'fuel-purchase': 'Fuel Purchase',
  'fuel-issue': 'Fuel Issue',
  'fuel-consumption': 'Fuel Consumption',
  'fuel-variance': 'Fuel Variance',
}

const pageLinks: Array<{ key: FuelPageKey; description: string }> = [
  { key: 'fuel-purchase', description: 'Receive fuel into branch stock and record the matching fuel expense.' },
  { key: 'fuel-issue', description: 'Issue available fuel stock to a vehicle and optionally link its trip.' },
  { key: 'fuel-consumption', description: 'Reconcile issued fuel against distance, expected usage and actual efficiency.' },
  { key: 'fuel-variance', description: 'Review vehicles and trips using more or less fuel than expected.' },
]

const paymentMethods: ExpensePaymentMethod[] = ['Cash', 'Bank transfer', 'Mobile banking', 'Card']
const fuelTypeOptions = ['Diesel', 'Petrol', 'Octane', 'CNG']
const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50'

type PurchaseDraft = {
  companyId: string
  branchId: string
  supplier: string
  fuelType: string
  purchaseDate: string
  quantityLitres: string
  unitPrice: string
  paymentMethod: ExpensePaymentMethod
  reference: string
  notes: string
}

type IssueDraft = {
  companyId: string
  branchId: string
  vehicleId: string
  tripId: string
  issuedAt: string
  fuelType: string
  quantityLitres: string
  odometerKm: string
  issuedTo: string
  reference: string
  notes: string
}

type ConsumptionDraft = {
  issueId: string
  consumptionDate: string
  startOdometerKm: string
  endOdometerKm: string
  fuelUsedLitres: string
  expectedLitres: string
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

function decimal(value: string | number | undefined) {
  if (value === undefined || value === '' || !/^-?\d+(\.\d+)?$/.test(String(value))) return new Decimal(0)
  return new Decimal(value)
}

function positiveNumber(value: string) {
  return /^\d+(\.\d+)?$/.test(value) && new Decimal(value).greaterThan(0)
}

function sameFuelType(left: string, right: string) {
  return left.trim().toLocaleLowerCase() === right.trim().toLocaleLowerCase()
}

function formatNumber(value: string | number | Decimal, maximumFractionDigits = 2) {
  const number = value instanceof Decimal ? value.toNumber() : Number(value)
  return number.toLocaleString('en-BD', { maximumFractionDigits })
}

function formatMoney(value: string | number | Decimal) {
  return `৳${formatNumber(value, 2)}`
}

function formatDate(value: string) {
  if (!value) return '—'
  const date = new Date(`${value.slice(0, 10)}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium' }).format(date)
}

function formatDateTime(value: string) {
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

function availableStock(
  purchases: FuelPurchase[],
  issues: FuelIssue[],
  companyId: string,
  branchId: string,
  fuelType: string,
) {
  const purchased = purchases
    .filter((record) => record.isActive && record.companyId === companyId && record.branchId === branchId && sameFuelType(record.fuelType, fuelType))
    .reduce((total, record) => total.plus(decimal(record.quantityLitres)), new Decimal(0))
  const issued = issues
    .filter((record) => record.isActive && record.companyId === companyId && record.branchId === branchId && sameFuelType(record.fuelType, fuelType))
    .reduce((total, record) => total.plus(decimal(record.quantityLitres)), new Decimal(0))
  return purchased.minus(issued)
}

function weightedUnitCost(
  purchases: FuelPurchase[],
  companyId: string,
  branchId: string,
  fuelType: string,
) {
  const matching = purchases.filter(
    (record) => record.isActive && record.companyId === companyId && record.branchId === branchId && sameFuelType(record.fuelType, fuelType),
  )
  const litres = matching.reduce((total, record) => total.plus(decimal(record.quantityLitres)), new Decimal(0))
  const amount = matching.reduce((total, record) => total.plus(decimal(record.totalAmount)), new Decimal(0))
  return litres.greaterThan(0) ? amount.dividedBy(litres) : new Decimal(0)
}

function getRemainingIssueLitres(issue: FuelIssue, consumptions: FuelConsumption[]) {
  const consumed = consumptions
    .filter((record) => record.isActive && record.issueId === issue.id)
    .reduce((total, record) => total.plus(decimal(record.fuelUsedLitres)), new Decimal(0))
  return decimal(issue.quantityLitres).minus(consumed)
}

function FuelHeader({
  pageKey,
  description,
  actions,
}: {
  pageKey: FuelPageKey
  description: string
  actions?: ReactNode
}) {
  return (
    <PageHeader
      title={pageTitles[pageKey]}
      description={description}
      breadcrumbs={[
        { label: 'Fuel', href: '/fuel/fuel-dashboard' },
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

function useFuelData() {
  const { user } = useCurrentUser()
  const companies = useEntityList('companies').filter(
    (company) => company.isActive && (!user?.companyIds.length || user.companyIds.includes(company.id)),
  )
  const branches = visibleCompanyRecords(useEntityList('branches'), user?.companyIds).filter((record) => record.isActive)
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds).filter((record) => record.isActive)
  const trips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds).filter(
    (record) => record.isActive && record.tripStatus !== 'cancelled',
  )
  const purchases = visibleCompanyRecords(useEntityList('fuelPurchases'), user?.companyIds)
  const issues = visibleCompanyRecords(useEntityList('fuelIssues'), user?.companyIds)
  const consumptions = visibleCompanyRecords(useEntityList('fuelConsumptions'), user?.companyIds)
  return { companies, branches, vehicles, trips, purchases, issues, consumptions }
}

function statusBadge(isActive: boolean) {
  return isActive
    ? <Badge className="border-success/30 bg-success/10 text-success" variant="outline">Active</Badge>
    : <Badge variant="outline">Voided</Badge>
}

export function FuelPages({ pageKey }: { pageKey: FuelPageKey }) {
  const { companies, branches, vehicles, trips, purchases, issues, consumptions } = useFuelData()
  const [purchaseDraft, setPurchaseDraft] = useState<PurchaseDraft>({
    companyId: '',
    branchId: '',
    supplier: '',
    fuelType: '',
    purchaseDate: localDateString(),
    quantityLitres: '',
    unitPrice: '',
    paymentMethod: 'Cash',
    reference: '',
    notes: '',
  })
  const [issueDraft, setIssueDraft] = useState<IssueDraft>({
    companyId: '',
    branchId: '',
    vehicleId: '',
    tripId: '',
    issuedAt: localDateTimeString(),
    fuelType: '',
    quantityLitres: '',
    odometerKm: '',
    issuedTo: '',
    reference: '',
    notes: '',
  })
  const [consumptionDraft, setConsumptionDraft] = useState<ConsumptionDraft>({
    issueId: '',
    consumptionDate: localDateString(),
    startOdometerKm: '',
    endOdometerKm: '',
    fuelUsedLitres: '',
    expectedLitres: '',
    notes: '',
  })

  const activePurchases = purchases.filter((record) => record.isActive)
  const activeIssues = issues.filter((record) => record.isActive)
  const activeConsumptions = consumptions.filter((record) => record.isActive)
  const activeStockLitres = activePurchases.reduce(
    (total, record) => total.plus(decimal(record.quantityLitres)),
    new Decimal(0),
  ).minus(activeIssues.reduce((total, record) => total.plus(decimal(record.quantityLitres)), new Decimal(0)))
  const totalPurchased = activePurchases.reduce((total, record) => total.plus(decimal(record.totalAmount)), new Decimal(0))
  const totalConsumed = activeConsumptions.reduce((total, record) => total.plus(decimal(record.fuelUsedLitres)), new Decimal(0))
  const totalVariance = activeConsumptions.reduce((total, record) => total.plus(decimal(record.varianceLitres)), new Decimal(0))
  const avgEfficiency = activeConsumptions.length
    ? activeConsumptions.reduce((total, record) => total.plus(decimal(record.efficiencyKmPerLitre)), new Decimal(0)).dividedBy(activeConsumptions.length)
    : new Decimal(0)

  const toggleActive = (recordType: 'purchase' | 'issue' | 'consumption', record: FuelPurchase | FuelIssue | FuelConsumption) => {
    const nextActive = !record.isActive
    if (recordType === 'purchase') {
      const purchase = record as FuelPurchase
      const projectedStock = availableStock(purchases, issues, purchase.companyId, purchase.branchId, purchase.fuelType)
        .plus(nextActive ? decimal(purchase.quantityLitres) : decimal(purchase.quantityLitres).negated())
      if (projectedStock.lessThan(0)) {
        toast.error('This purchase cannot be voided because some of its fuel has already been issued.')
        return
      }
      if (nextActive) repositories.fuelPurchases.activate(purchase.id)
      else repositories.fuelPurchases.deactivate(purchase.id)
      if (purchase.expenseId) {
        if (nextActive) repositories.expenses.activate(purchase.expenseId)
        else repositories.expenses.deactivate(purchase.expenseId)
      }
    } else if (recordType === 'issue') {
      const issue = record as FuelIssue
      if (!nextActive && consumptions.some((consumption) => consumption.isActive && consumption.issueId === issue.id)) {
        toast.error('This issue cannot be voided while active fuel consumption is linked to it.')
        return
      }
      if (nextActive) {
        const stock = availableStock(purchases, issues, issue.companyId, issue.branchId, issue.fuelType)
        if (stock.lessThan(decimal(issue.quantityLitres))) {
          toast.error('There is not enough branch stock to reactivate this issue.')
          return
        }
        repositories.fuelIssues.activate(issue.id)
      } else {
        repositories.fuelIssues.deactivate(issue.id)
      }
    } else {
      const consumption = record as FuelConsumption
      const issue = issues.find((item) => item.id === consumption.issueId)
      if (nextActive) {
        if (!issue?.isActive) {
          toast.error('Reactivate the linked fuel issue before restoring this consumption record.')
          return
        }
        if (getRemainingIssueLitres(issue, consumptions).lessThan(decimal(consumption.fuelUsedLitres))) {
          toast.error('The linked issue does not have enough unconsumed fuel.')
          return
        }
      }
      if (nextActive) repositories.fuelConsumptions.activate(consumption.id)
      else repositories.fuelConsumptions.deactivate(consumption.id)
    }
    toast.success(nextActive ? 'Fuel record restored.' : 'Fuel record voided.')
  }

  const submitPurchase = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const companyId = purchaseDraft.companyId || companies[0]?.id || ''
    const branchId = purchaseDraft.branchId || branches.find((branch) => branch.companyId === companyId)?.id || ''
    if (!companyId || !branchId || !purchaseDraft.supplier.trim() || !purchaseDraft.fuelType.trim()) {
      toast.error('Select a company and branch, then enter a supplier and fuel type.')
      return
    }
    if (!positiveNumber(purchaseDraft.quantityLitres) || !positiveNumber(purchaseDraft.unitPrice)) {
      toast.error('Quantity and unit price must be greater than zero.')
      return
    }
    const totalAmount = new Decimal(purchaseDraft.quantityLitres).times(purchaseDraft.unitPrice).toFixed(2)
    const branchName = branches.find((branch) => branch.id === branchId)?.name ?? 'Branch'
    const purchase = repositories.fuelPurchases.create({
      companyId,
      branchId,
      supplier: purchaseDraft.supplier.trim(),
      fuelType: purchaseDraft.fuelType.trim(),
      purchaseDate: purchaseDraft.purchaseDate,
      quantityLitres: new Decimal(purchaseDraft.quantityLitres).toFixed(3),
      unitPrice: new Decimal(purchaseDraft.unitPrice).toFixed(2),
      totalAmount,
      paymentMethod: purchaseDraft.paymentMethod,
      reference: purchaseDraft.reference.trim(),
      notes: purchaseDraft.notes.trim(),
    })
    const expense = repositories.expenses.create({
      companyId,
      branchId,
      expenseDate: purchaseDraft.purchaseDate,
      category: 'Fuel',
      payee: purchaseDraft.supplier.trim(),
      description: `${purchaseDraft.fuelType.trim()} fuel purchase (${purchaseDraft.quantityLitres} L)`,
      amount: totalAmount,
      paymentMethod: purchaseDraft.paymentMethod,
      reference: purchaseDraft.reference.trim() || purchase.code,
      vehicleOrTrip: `Fuel inventory - ${branchName}`,
    })
    repositories.fuelPurchases.update(purchase.id, { expenseId: expense.id })
    setPurchaseDraft((current) => ({ ...current, supplier: '', quantityLitres: '', unitPrice: '', reference: '', notes: '' }))
    toast.success(`Fuel purchase ${purchase.code} recorded; expense ${expense.code} created.`)
  }

  const submitIssue = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const vehicle = vehicles.find((item) => item.id === issueDraft.vehicleId)
    const companyId = issueDraft.companyId || vehicle?.companyId || companies[0]?.id || ''
    const branchId = issueDraft.branchId || vehicle?.branchId || ''
    const fuelType = issueDraft.fuelType.trim() || vehicle?.fuelType || ''
    if (!vehicle || !companyId || !branchId || !fuelType) {
      toast.error('Select an active vehicle and fuel type.')
      return
    }
    if (vehicle.fuelType.trim() && !sameFuelType(vehicle.fuelType, fuelType)) {
      toast.error(`This vehicle uses ${vehicle.fuelType}; issue that fuel type instead.`)
      return
    }
    if (!positiveNumber(issueDraft.quantityLitres) || !/^\d+(\.\d+)?$/.test(issueDraft.odometerKm)) {
      toast.error('Enter a positive quantity and a valid odometer reading.')
      return
    }
    if (new Decimal(issueDraft.odometerKm).lessThan(vehicle.currentOdometerKm)) {
      toast.error(`Odometer cannot be below the vehicle's current reading (${formatNumber(vehicle.currentOdometerKm)} km).`)
      return
    }
    const stock = availableStock(purchases, issues, companyId, branchId, fuelType)
    if (stock.lessThan(issueDraft.quantityLitres)) {
      toast.error(`Insufficient ${fuelType} stock. Available: ${formatNumber(stock, 3)} L.`)
      return
    }
    const unitPrice = weightedUnitCost(purchases, companyId, branchId, fuelType)
    const totalAmount = new Decimal(unitPrice.toFixed(2)).times(issueDraft.quantityLitres).toFixed(2)
    const issue = repositories.fuelIssues.create({
      companyId,
      branchId,
      vehicleId: vehicle.id,
      tripId: issueDraft.tripId || undefined,
      issuedAt: issueDraft.issuedAt,
      fuelType,
      quantityLitres: new Decimal(issueDraft.quantityLitres).toFixed(3),
      unitPrice: unitPrice.toFixed(2),
      totalAmount,
      odometerKm: new Decimal(issueDraft.odometerKm).toFixed(1),
      issuedTo: issueDraft.issuedTo.trim(),
      reference: issueDraft.reference.trim(),
      notes: issueDraft.notes.trim(),
    })
    const odometer = Number(issueDraft.odometerKm)
    if (odometer > vehicle.currentOdometerKm) repositories.vehicles.update(vehicle.id, { currentOdometerKm: odometer })
    setIssueDraft((current) => ({ ...current, tripId: '', quantityLitres: '', issuedTo: '', reference: '', notes: '' }))
    toast.success(`Fuel issue ${issue.code} recorded at weighted average cost ${formatMoney(unitPrice)} per litre.`)
  }

  const submitConsumption = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const issue = issues.find((record) => record.id === consumptionDraft.issueId && record.isActive)
    if (!issue) {
      toast.error('Select an active fuel issue to reconcile.')
      return
    }
    if (!positiveNumber(consumptionDraft.fuelUsedLitres) || !positiveNumber(consumptionDraft.expectedLitres)) {
      toast.error('Actual and expected fuel usage must be greater than zero.')
      return
    }
    if (!/^\d+(\.\d+)?$/.test(consumptionDraft.startOdometerKm) || !/^\d+(\.\d+)?$/.test(consumptionDraft.endOdometerKm)) {
      toast.error('Enter valid start and end odometer readings.')
      return
    }
    const start = new Decimal(consumptionDraft.startOdometerKm)
    const end = new Decimal(consumptionDraft.endOdometerKm)
    if (!end.greaterThan(start)) {
      toast.error('End odometer must be greater than start odometer.')
      return
    }
    const remaining = getRemainingIssueLitres(issue, consumptions)
    if (remaining.lessThan(consumptionDraft.fuelUsedLitres)) {
      toast.error(`Only ${formatNumber(remaining, 3)} L remains on this issue.`)
      return
    }
    const vehicle = vehicles.find((record) => record.id === issue.vehicleId)
    const distance = end.minus(start)
    const fuelUsed = new Decimal(consumptionDraft.fuelUsedLitres)
    const expected = new Decimal(consumptionDraft.expectedLitres)
    const record = repositories.fuelConsumptions.create({
      companyId: issue.companyId,
      branchId: issue.branchId,
      vehicleId: issue.vehicleId,
      tripId: issue.tripId,
      issueId: issue.id,
      consumptionDate: consumptionDraft.consumptionDate,
      fuelType: issue.fuelType,
      startOdometerKm: start.toFixed(1),
      endOdometerKm: end.toFixed(1),
      distanceKm: distance.toFixed(1),
      fuelUsedLitres: fuelUsed.toFixed(3),
      expectedLitres: expected.toFixed(3),
      efficiencyKmPerLitre: distance.dividedBy(fuelUsed).toFixed(2),
      varianceLitres: fuelUsed.minus(expected).toFixed(3),
      notes: consumptionDraft.notes.trim(),
    })
    if (vehicle && end.greaterThan(vehicle.currentOdometerKm)) {
      repositories.vehicles.update(vehicle.id, { currentOdometerKm: end.toNumber() })
    }
    setConsumptionDraft((current) => ({ ...current, issueId: '', fuelUsedLitres: '', expectedLitres: '', notes: '' }))
    toast.success(`Consumption ${record.code} saved. Variance: ${formatNumber(record.varianceLitres, 3)} L.`)
  }

  const purchaseColumns: Column<FuelPurchase>[] = [
    { key: 'code', header: 'Purchase #', cell: (row) => <span className="font-medium">{row.code}</span>, value: (row) => row.code, sortable: true },
    { key: 'date', header: 'Date', cell: (row) => formatDate(row.purchaseDate), value: (row) => row.purchaseDate, sortable: true },
    { key: 'branch', header: 'Branch', cell: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? 'Unknown', value: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '' },
    { key: 'supplier', header: 'Supplier', cell: (row) => row.supplier, value: (row) => row.supplier },
    { key: 'fuel', header: 'Fuel', cell: (row) => `${row.fuelType} · ${formatNumber(row.quantityLitres, 3)} L`, value: (row) => `${row.fuelType} ${row.quantityLitres}` },
    { key: 'amount', header: 'Total', cell: (row) => formatMoney(row.totalAmount), value: (row) => Number(row.totalAmount), align: 'right', sortable: true },
    { key: 'status', header: 'Status', cell: (row) => statusBadge(row.isActive), value: (row) => row.isActive ? 'Active' : 'Voided' },
    {
      key: 'actions',
      header: 'Action',
      cell: (row) => <Button size="sm" variant="outline" onClick={() => toggleActive('purchase', row)}>{row.isActive ? 'Void' : 'Restore'}</Button>,
    },
  ]

  const issueColumns: Column<FuelIssue>[] = [
    { key: 'code', header: 'Issue #', cell: (row) => <span className="font-medium">{row.code}</span>, value: (row) => row.code, sortable: true },
    { key: 'date', header: 'Issued', cell: (row) => formatDateTime(row.issuedAt), value: (row) => row.issuedAt, sortable: true },
    { key: 'vehicle', header: 'Vehicle', cell: (row) => vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? 'Unknown', value: (row) => vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? '' },
    { key: 'trip', header: 'Trip', cell: (row) => trips.find((trip) => trip.id === row.tripId)?.code ?? '—', value: (row) => trips.find((trip) => trip.id === row.tripId)?.code ?? '' },
    { key: 'fuel', header: 'Fuel issued', cell: (row) => `${row.fuelType} · ${formatNumber(row.quantityLitres, 3)} L`, value: (row) => `${row.fuelType} ${row.quantityLitres}` },
    { key: 'cost', header: 'Cost', cell: (row) => formatMoney(row.totalAmount), value: (row) => Number(row.totalAmount), align: 'right', sortable: true },
    { key: 'status', header: 'Status', cell: (row) => statusBadge(row.isActive), value: (row) => row.isActive ? 'Active' : 'Voided' },
    {
      key: 'actions',
      header: 'Action',
      cell: (row) => <Button size="sm" variant="outline" onClick={() => toggleActive('issue', row)}>{row.isActive ? 'Void' : 'Restore'}</Button>,
    },
  ]

  const consumptionColumns: Column<FuelConsumption>[] = [
    { key: 'code', header: 'Record #', cell: (row) => <span className="font-medium">{row.code}</span>, value: (row) => row.code, sortable: true },
    { key: 'date', header: 'Date', cell: (row) => formatDate(row.consumptionDate), value: (row) => row.consumptionDate, sortable: true },
    { key: 'vehicle', header: 'Vehicle', cell: (row) => vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? 'Unknown', value: (row) => vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.registrationNumber ?? '' },
    { key: 'issue', header: 'Fuel issue', cell: (row) => issues.find((issue) => issue.id === row.issueId)?.code ?? 'Unknown issue', value: (row) => issues.find((issue) => issue.id === row.issueId)?.code ?? '' },
    { key: 'distance', header: 'Distance', cell: (row) => `${formatNumber(row.distanceKm)} km`, value: (row) => Number(row.distanceKm), align: 'right', sortable: true },
    { key: 'usage', header: 'Actual / expected', cell: (row) => `${formatNumber(row.fuelUsedLitres, 3)} / ${formatNumber(row.expectedLitres, 3)} L`, value: (row) => `${row.fuelUsedLitres} / ${row.expectedLitres}` },
    { key: 'variance', header: 'Variance', cell: (row) => <span className={decimal(row.varianceLitres).greaterThan(0) ? 'font-medium text-destructive' : 'font-medium text-success'}>{decimal(row.varianceLitres).greaterThan(0) ? '+' : ''}{formatNumber(row.varianceLitres, 3)} L</span>, value: (row) => Number(row.varianceLitres), align: 'right', sortable: true },
    { key: 'efficiency', header: 'Efficiency', cell: (row) => `${formatNumber(row.efficiencyKmPerLitre)} km/L`, value: (row) => Number(row.efficiencyKmPerLitre), align: 'right', sortable: true },
    { key: 'status', header: 'Status', cell: (row) => statusBadge(row.isActive), value: (row) => row.isActive ? 'Active' : 'Voided' },
    {
      key: 'actions',
      header: 'Action',
      cell: (row) => <Button size="sm" variant="outline" onClick={() => toggleActive('consumption', row)}>{row.isActive ? 'Void' : 'Restore'}</Button>,
    },
  ]

  const purchaseForm = (
    <Card>
      <CardHeader>
        <CardTitle>Record fuel received</CardTitle>
        <CardDescription>Received litres increase branch stock. The purchase also creates a matching fuel expense.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={submitPurchase}>
          <SelectField id="fuel-purchase-company" label="Company" value={purchaseDraft.companyId || companies[0]?.id || ''} onChange={(companyId) => setPurchaseDraft((current) => ({ ...current, companyId, branchId: '' }))} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
          <SelectField id="fuel-purchase-branch" label="Receiving branch" value={purchaseDraft.branchId || branches.find((branch) => branch.companyId === (purchaseDraft.companyId || companies[0]?.id))?.id || ''} onChange={(branchId) => setPurchaseDraft((current) => ({ ...current, branchId }))} options={branches.filter((branch) => branch.companyId === (purchaseDraft.companyId || companies[0]?.id)).map((branch) => ({ value: branch.id, label: branch.name }))} required />
          <Field id="fuel-purchase-date" label="Purchase date" type="date" value={purchaseDraft.purchaseDate} onChange={(purchaseDate) => setPurchaseDraft((current) => ({ ...current, purchaseDate }))} required />
          <Field id="fuel-purchase-supplier" label="Supplier" value={purchaseDraft.supplier} onChange={(supplier) => setPurchaseDraft((current) => ({ ...current, supplier }))} placeholder="Fuel supplier / station" required />
          <Field id="fuel-purchase-type" label="Fuel type" value={purchaseDraft.fuelType} onChange={(fuelType) => setPurchaseDraft((current) => ({ ...current, fuelType }))} placeholder="e.g. Diesel" required />
          <Field id="fuel-purchase-quantity" label="Quantity (litres)" type="number" min="0.001" step="0.001" value={purchaseDraft.quantityLitres} onChange={(quantityLitres) => setPurchaseDraft((current) => ({ ...current, quantityLitres }))} required />
          <Field id="fuel-purchase-price" label="Unit price (৳/L)" type="number" min="0.01" step="0.01" value={purchaseDraft.unitPrice} onChange={(unitPrice) => setPurchaseDraft((current) => ({ ...current, unitPrice }))} required />
          <SelectField id="fuel-purchase-payment" label="Payment method" value={purchaseDraft.paymentMethod} onChange={(paymentMethod) => setPurchaseDraft((current) => ({ ...current, paymentMethod: paymentMethod as ExpensePaymentMethod }))} options={paymentMethods.map((method) => ({ value: method, label: method }))} required />
          <Field id="fuel-purchase-reference" label="Invoice / reference" value={purchaseDraft.reference} onChange={(reference) => setPurchaseDraft((current) => ({ ...current, reference }))} placeholder="Optional supplier invoice" />
          <div className="grid gap-1.5 md:col-span-2 xl:col-span-3">
            <Label htmlFor="fuel-purchase-notes">Notes</Label>
            <Textarea id="fuel-purchase-notes" value={purchaseDraft.notes} onChange={(event) => setPurchaseDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional receiving notes" />
          </div>
          <div className="flex items-center justify-between gap-3 md:col-span-2 xl:col-span-3">
            <p className="text-sm text-muted-foreground">Estimated total: <span className="font-semibold text-foreground">{formatMoney(decimal(purchaseDraft.quantityLitres).times(decimal(purchaseDraft.unitPrice)))}</span></p>
            <Button type="submit"><PlusIcon data-icon="inline-start" />Record purchase</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )

  const availableVehicles = vehicles.filter((vehicle) =>
    vehicle.companyId === (issueDraft.companyId || companies[0]?.id)
    && (!issueDraft.branchId || vehicle.branchId === issueDraft.branchId),
  )
  const selectedIssueVehicle = vehicles.find((vehicle) => vehicle.id === issueDraft.vehicleId)
  const availableTrips = trips.filter((trip) =>
    trip.vehicleId === issueDraft.vehicleId
    && trip.companyId === (issueDraft.companyId || selectedIssueVehicle?.companyId)
    && trip.branchId === (issueDraft.branchId || selectedIssueVehicle?.branchId),
  )
  const issueStock = selectedIssueVehicle
    ? availableStock(purchases, issues, selectedIssueVehicle.companyId, selectedIssueVehicle.branchId, issueDraft.fuelType || selectedIssueVehicle.fuelType)
    : new Decimal(0)

  const issueForm = (
    <Card>
      <CardHeader>
        <CardTitle>Issue fuel to a vehicle</CardTitle>
        <CardDescription>Only branch stock can be issued. Issue cost uses the branch and fuel type weighted-average purchase cost.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={submitIssue}>
          <SelectField id="fuel-issue-company" label="Company" value={issueDraft.companyId || companies[0]?.id || ''} onChange={(companyId) => setIssueDraft((current) => ({ ...current, companyId, branchId: '', vehicleId: '', tripId: '' }))} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
          <SelectField id="fuel-issue-branch" label="Branch" value={issueDraft.branchId || ''} onChange={(branchId) => setIssueDraft((current) => ({ ...current, branchId, vehicleId: '', tripId: '' }))} options={branches.filter((branch) => branch.companyId === (issueDraft.companyId || companies[0]?.id)).map((branch) => ({ value: branch.id, label: branch.name }))} required />
          <SelectField id="fuel-issue-vehicle" label="Vehicle" value={issueDraft.vehicleId} onChange={(vehicleId) => {
            const vehicle = vehicles.find((item) => item.id === vehicleId)
            setIssueDraft((current) => ({ ...current, vehicleId, fuelType: vehicle?.fuelType ?? current.fuelType, odometerKm: String(vehicle?.currentOdometerKm ?? ''), tripId: '' }))
          }} options={availableVehicles.map((vehicle) => ({ value: vehicle.id, label: `${vehicle.registrationNumber} · ${vehicle.fuelType}` }))} required />
          <SelectField id="fuel-issue-trip" label="Trip (optional)" value={issueDraft.tripId} onChange={(tripId) => setIssueDraft((current) => ({ ...current, tripId }))} options={availableTrips.map((trip) => ({ value: trip.id, label: `${trip.code} · ${trip.plannedDate}` }))} />
          <Field id="fuel-issue-time" label="Issue date and time" type="datetime-local" value={issueDraft.issuedAt} onChange={(issuedAt) => setIssueDraft((current) => ({ ...current, issuedAt }))} required />
          <Field id="fuel-issue-type" label="Fuel type" value={issueDraft.fuelType} onChange={(fuelType) => setIssueDraft((current) => ({ ...current, fuelType }))} placeholder="Vehicle fuel type" required />
          <Field id="fuel-issue-quantity" label="Quantity (litres)" type="number" min="0.001" step="0.001" value={issueDraft.quantityLitres} onChange={(quantityLitres) => setIssueDraft((current) => ({ ...current, quantityLitres }))} required />
          <Field id="fuel-issue-odometer" label="Odometer (km)" type="number" min="0" step="0.1" value={issueDraft.odometerKm} onChange={(odometerKm) => setIssueDraft((current) => ({ ...current, odometerKm }))} required />
          <Field id="fuel-issue-issued-to" label="Issued to" value={issueDraft.issuedTo} onChange={(issuedTo) => setIssueDraft((current) => ({ ...current, issuedTo }))} placeholder="Driver / attendant" />
          <Field id="fuel-issue-reference" label="Pump / voucher reference" value={issueDraft.reference} onChange={(reference) => setIssueDraft((current) => ({ ...current, reference }))} placeholder="Optional reference" />
          <div className="grid gap-1.5 md:col-span-2 xl:col-span-3">
            <Label htmlFor="fuel-issue-notes">Notes</Label>
            <Textarea id="fuel-issue-notes" value={issueDraft.notes} onChange={(event) => setIssueDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional issue notes" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2 xl:col-span-3">
            <p className="text-sm text-muted-foreground">Available: <span className="font-semibold text-foreground">{formatNumber(issueStock, 3)} L</span> · Weighted-average cost: <span className="font-semibold text-foreground">{formatMoney(selectedIssueVehicle ? weightedUnitCost(purchases, selectedIssueVehicle.companyId, selectedIssueVehicle.branchId, issueDraft.fuelType || selectedIssueVehicle.fuelType) : 0)} / L</span></p>
            <Button type="submit" disabled={!selectedIssueVehicle}><ArrowDownToLineIcon data-icon="inline-start" />Issue fuel</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )

  const selectableIssues = activeIssues.filter((issue) => getRemainingIssueLitres(issue, consumptions).greaterThan(0))
  const selectedConsumptionIssue = issues.find((issue) => issue.id === consumptionDraft.issueId)
  const consumptionVehicle = vehicles.find((vehicle) => vehicle.id === selectedConsumptionIssue?.vehicleId)
  const consumptionRemaining = selectedConsumptionIssue
    ? getRemainingIssueLitres(selectedConsumptionIssue, consumptions)
    : new Decimal(0)

  const consumptionForm = (
    <Card>
      <CardHeader>
        <CardTitle>Record actual consumption</CardTitle>
        <CardDescription>Link consumption to an active issue, then compare actual litres with expected usage.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={submitConsumption}>
          <SelectField id="fuel-consumption-issue" label="Fuel issue" value={consumptionDraft.issueId} onChange={(issueId) => {
            const issue = issues.find((item) => item.id === issueId)
            const vehicle = vehicles.find((item) => item.id === issue?.vehicleId)
            setConsumptionDraft((current) => ({
              ...current,
              issueId,
              startOdometerKm: String(vehicle?.currentOdometerKm ?? issue?.odometerKm ?? ''),
              endOdometerKm: '',
            }))
          }} options={selectableIssues.map((issue) => ({
            value: issue.id,
            label: `${issue.code} · ${vehicles.find((vehicle) => vehicle.id === issue.vehicleId)?.registrationNumber ?? 'Vehicle'} · ${formatNumber(getRemainingIssueLitres(issue, consumptions), 3)} L remaining`,
          }))} required />
          <Field id="fuel-consumption-date" label="Consumption date" type="date" value={consumptionDraft.consumptionDate} onChange={(consumptionDate) => setConsumptionDraft((current) => ({ ...current, consumptionDate }))} required />
          <Field id="fuel-consumption-start" label="Start odometer (km)" type="number" min="0" step="0.1" value={consumptionDraft.startOdometerKm} onChange={(startOdometerKm) => setConsumptionDraft((current) => ({ ...current, startOdometerKm }))} required />
          <Field id="fuel-consumption-end" label="End odometer (km)" type="number" min="0" step="0.1" value={consumptionDraft.endOdometerKm} onChange={(endOdometerKm) => setConsumptionDraft((current) => ({ ...current, endOdometerKm }))} required />
          <Field id="fuel-consumption-actual" label="Actual fuel used (L)" type="number" min="0.001" step="0.001" value={consumptionDraft.fuelUsedLitres} onChange={(fuelUsedLitres) => setConsumptionDraft((current) => ({ ...current, fuelUsedLitres }))} required />
          <Field id="fuel-consumption-expected" label="Expected fuel (L)" type="number" min="0.001" step="0.001" value={consumptionDraft.expectedLitres} onChange={(expectedLitres) => setConsumptionDraft((current) => ({ ...current, expectedLitres }))} required />
          <div className="grid gap-1.5 md:col-span-2 xl:col-span-3">
            <Label htmlFor="fuel-consumption-notes">Notes</Label>
            <Textarea id="fuel-consumption-notes" value={consumptionDraft.notes} onChange={(event) => setConsumptionDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional trip or receipt notes" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2 xl:col-span-3">
            <p className="text-sm text-muted-foreground">
              {consumptionVehicle ? `${consumptionVehicle.registrationNumber} · ${selectedConsumptionIssue?.fuelType} · ${formatNumber(consumptionRemaining, 3)} L unconsumed` : 'Select a fuel issue to see its remaining balance.'}
            </p>
            <Button type="submit" disabled={!selectedConsumptionIssue}><PlusIcon data-icon="inline-start" />Save consumption</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )

  const quickLinks = pageLinks.map(({ key, description }) => (
    <Link key={key} href={`/fuel/${key}`} className="group rounded-lg border p-4 transition-colors hover:bg-muted/50">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium group-hover:text-primary">{pageTitles[key]}</p>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <ClipboardListIcon className="size-4 shrink-0 text-muted-foreground" />
      </div>
    </Link>
  ))

  if (pageKey === 'fuel-dashboard') {
    const stockByFuel = new Map<string, Decimal>()
    const fuelTypeLabels = new Map<string, string>()
    for (const purchase of activePurchases) {
      const key = purchase.fuelType.trim().toLocaleLowerCase()
      if (!fuelTypeLabels.has(key)) fuelTypeLabels.set(key, purchase.fuelType.trim())
      stockByFuel.set(key, (stockByFuel.get(key) ?? new Decimal(0)).plus(purchase.quantityLitres))
    }
    for (const issue of activeIssues) {
      const key = issue.fuelType.trim().toLocaleLowerCase()
      stockByFuel.set(key, (stockByFuel.get(key) ?? new Decimal(0)).minus(issue.quantityLitres))
    }
    const stockRows = [...stockByFuel.entries()].map(([key, stock]) => ({
      id: key,
      fuelType: fuelTypeLabels.get(key) ?? key,
      stock,
    }))
    return (
      <div className="space-y-6">
        <FuelHeader pageKey={pageKey} description="Monitor fuel stock, purchases, issue-to-consumption reconciliation and vehicle efficiency." actions={<Button nativeButton={false} variant="outline" render={<Link href="/fuel/fuel-purchase" />}><PlusIcon data-icon="inline-start" />Record purchase</Button>} />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Available stock" value={`${formatNumber(activeStockLitres, 3)} L`} note="Purchased less fuel issued to vehicles" icon={<FuelIcon className="size-4" />} />
          <MetricCard label="Purchase value" value={formatMoney(totalPurchased)} note={`${activePurchases.length} active purchase records` } icon={<ReceiptIcon className="size-4" />} />
          <MetricCard label="Fuel consumed" value={`${formatNumber(totalConsumed, 3)} L`} note={`${activeConsumptions.length} completed consumption records`} icon={<TruckIcon className="size-4" />} />
          <MetricCard label="Average efficiency" value={`${formatNumber(avgEfficiency)} km/L`} note={`Net variance ${totalVariance.greaterThan(0) ? '+' : ''}${formatNumber(totalVariance, 3)} L`} icon={<GaugeIcon className="size-4" />} />
        </div>
        <Card>
          <CardHeader><CardTitle>Fuel stock by type</CardTitle><CardDescription>Branch inventory uses active purchases less active vehicle issues.</CardDescription></CardHeader>
          <CardContent>
            {stockRows.length ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {stockRows.map((row) => <div key={row.id} className="rounded-lg border p-4"><p className="text-sm text-muted-foreground">{row.fuelType}</p><p className="mt-1 text-xl font-semibold">{formatNumber(row.stock, 3)} L</p></div>)}
              </div>
            ) : <p className="text-sm text-muted-foreground">No fuel purchases yet. Record a purchase to start tracking stock.</p>}
          </CardContent>
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">{quickLinks}</div>
      </div>
    )
  }

  if (pageKey === 'fuel-purchase') {
    return (
      <div className="space-y-6">
        <FuelHeader pageKey={pageKey} description="Receive fuel into branch stock and create its related expense entry." actions={<Button nativeButton={false} variant="outline" render={<Link href="/fuel/fuel-dashboard" />}><FuelIcon data-icon="inline-start" />Fuel dashboard</Button>} />
        {purchaseForm}
        <Card><CardHeader><CardTitle>Purchase register</CardTitle><CardDescription>Purchase voids reverse available stock and deactivate their linked expense.</CardDescription></CardHeader><CardContent><DataTable rows={purchases} columns={purchaseColumns} searchPlaceholder="Search purchases…" exportName="fuel-purchases" emptyTitle="No fuel purchases" emptyDescription="Record the first supplier delivery above." /></CardContent></Card>
      </div>
    )
  }

  if (pageKey === 'fuel-issue') {
    return (
      <div className="space-y-6">
        <FuelHeader pageKey={pageKey} description="Issue branch fuel to a vehicle, capture its odometer and link an operational trip." actions={<Button nativeButton={false} variant="outline" render={<Link href="/fuel/fuel-dashboard" />}><FuelIcon data-icon="inline-start" />Fuel dashboard</Button>} />
        {issueForm}
        <Card><CardHeader><CardTitle>Fuel issue register</CardTitle><CardDescription>Voiding an issue returns litres to branch stock; issues with linked consumption must be reconciled first.</CardDescription></CardHeader><CardContent><DataTable rows={issues} columns={issueColumns} searchPlaceholder="Search fuel issues…" exportName="fuel-issues" emptyTitle="No fuel issues" emptyDescription="Record a vehicle issue after receiving fuel stock." /></CardContent></Card>
      </div>
    )
  }

  if (pageKey === 'fuel-consumption') {
    return (
      <div className="space-y-6">
        <FuelHeader pageKey={pageKey} description="Track actual fuel usage against odometer distance and the expected consumption target." actions={<Button nativeButton={false} variant="outline" render={<Link href="/fuel/fuel-variance" />}><GaugeIcon data-icon="inline-start" />View variance</Button>} />
        {consumptionForm}
        <Card><CardHeader><CardTitle>Consumption register</CardTitle><CardDescription>Variance is actual litres used minus expected litres; positive values indicate over-consumption.</CardDescription></CardHeader><CardContent><DataTable rows={consumptions} columns={consumptionColumns} searchPlaceholder="Search consumption…" exportName="fuel-consumption" emptyTitle="No consumption records" emptyDescription="Reconcile fuel issued to a vehicle using actual distance and litres." /></CardContent></Card>
      </div>
    )
  }

  const overConsumed = activeConsumptions.filter((record) => decimal(record.varianceLitres).greaterThan(0))
  const underConsumed = activeConsumptions.filter((record) => decimal(record.varianceLitres).lessThan(0))
  return (
    <div className="space-y-6">
      <FuelHeader pageKey={pageKey} description="Identify fuel usage above or below the expected amount and compare vehicle efficiency." actions={<Button nativeButton={false} variant="outline" render={<Link href="/fuel/fuel-consumption" />}><PlusIcon data-icon="inline-start" />Add consumption</Button>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Over expected" value={`${overConsumed.length} records`} note={`${formatNumber(overConsumed.reduce((total, record) => total.plus(record.varianceLitres), new Decimal(0)), 3)} L over target`} icon={<GaugeIcon className="size-4" />} />
        <MetricCard label="Under expected" value={`${underConsumed.length} records`} note={`${formatNumber(underConsumed.reduce((total, record) => total.plus(record.varianceLitres).abs(), new Decimal(0)), 3)} L under target`} icon={<FuelIcon className="size-4" />} />
        <MetricCard label="Reconciled distance" value={`${formatNumber(activeConsumptions.reduce((total, record) => total.plus(record.distanceKm), new Decimal(0)))} km`} note={`${activeConsumptions.length} active records`} icon={<TruckIcon className="size-4" />} />
      </div>
      <Card><CardHeader><CardTitle>Fuel variance register</CardTitle><CardDescription>All records show actual versus expected usage, distance and calculated kilometres per litre.</CardDescription></CardHeader><CardContent><DataTable rows={consumptions} columns={consumptionColumns} searchPlaceholder="Search fuel variances…" exportName="fuel-variance" emptyTitle="No variance records" emptyDescription="Save a consumption record to calculate fuel variance." /></CardContent></Card>
    </div>
  )
}

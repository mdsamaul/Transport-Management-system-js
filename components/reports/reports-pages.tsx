'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import Decimal from 'decimal.js'
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ActivityIcon,
  BarChart3Icon,
  BoxesIcon,
  CalendarDaysIcon,
  ClipboardListIcon,
  FileTextIcon,
  FuelIcon,
  LandmarkIcon,
  PackageCheckIcon,
  PiggyBankIcon,
  ReceiptIcon,
  ScaleIcon,
  TruckIcon,
  WalletIcon,
} from 'lucide-react'
import { DataTable, type Column } from '@/components/erp/data-table'
import { PageHeader } from '@/components/erp/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useCurrentUser, usePermission } from '@/lib/auth/permissions'
import { DEMO_TODAY } from '@/lib/data/seed'
import { useDb } from '@/lib/data/store'
import { useEntityList } from '@/lib/data/repository'
import type {
  AnnualBudget,
  Booking,
  Branch,
  CustomerPayment,
  DispatchRecord,
  Expense,
  ExpenseSettlement,
  FuelIssue,
  FuelPurchase,
  GoodsReceiptNote,
  InventoryItem,
  InventoryTransaction,
  JournalVoucher,
  LoadingRequest,
  MaintenanceJobCard,
  MonthlyMetric,
  PayrollRun,
  ProofOfDelivery,
  SupplierPayment,
  TransportTrip,
  Vehicle,
} from '@/lib/data/types'
import { formatBDT, formatDate, formatMonth, formatPercent, toDecimal } from '@/lib/format'

export type ReportsPageKey = 'report-center' | 'executive-reports' | 'operations-reports' | 'finance-reports'

const pageLinks: { key: ReportsPageKey; title: string }[] = [
  { key: 'report-center', title: 'Report Center' },
  { key: 'executive-reports', title: 'Executive & Management' },
  { key: 'operations-reports', title: 'Operations Reports' },
  { key: 'finance-reports', title: 'Finance Reports' },
]

const pageInfo: Record<ReportsPageKey, { title: string; description: string }> = {
  'report-center': {
    title: 'Report Center',
    description: 'Open live management, operations and finance reports with shared company, branch and date filters.',
  },
  'executive-reports': {
    title: 'Executive & Management',
    description: 'Review branch operating performance, freight activity, delivery service and monthly trends.',
  },
  'operations-reports': {
    title: 'Operations Reports',
    description: 'Explore shipment, trip, fleet, fuel, maintenance, dispatch and inventory activity.',
  },
  'finance-reports': {
    title: 'Finance Reports',
    description: 'Review posted general-ledger statements, receivables, payables, budgets and paid payroll.',
  },
}

const chartConfig = {
  revenue: { label: 'Revenue', color: 'var(--chart-1)' },
  directCost: { label: 'Direct cost', color: 'var(--chart-2)' },
  indirectCost: { label: 'Indirect cost', color: 'var(--chart-3)' },
  operatingResult: { label: 'Operating result', color: 'var(--chart-4)' },
  onTimeRate: { label: 'On-time rate', color: 'var(--chart-5)' },
} satisfies ChartConfig

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]'

interface ReportFilters {
  companyId: string
  branchId: string
  fromDate: string
  toDate: string
}

interface MonthlySummary {
  month: string
  revenue: Decimal
  directCost: Decimal
  indirectCost: Decimal
  trips: number
  bookings: number
  deliveries: number
  onTimeDeliveries: number
}

interface BranchSummary {
  id: string
  branchName: string
  revenue: Decimal
  directCost: Decimal
  indirectCost: Decimal
  operatingResult: Decimal
  trips: number
  bookings: number
  deliveries: number
  onTimeDeliveries: number
}

interface BookingReportRow {
  id: string
  date: string
  code: string
  customer: string
  lane: string
  service: string
  status: string
  packages: number
  weightKg: number
  freight: string
  branch: string
}

interface TripReportRow {
  id: string
  date: string
  code: string
  branch: string
  route: string
  vehicle: string
  driver: string
  bookingCount: number
  revenue: string
  cost: string
  costBasis: string
  status: string
}

interface FleetReportRow {
  id: string
  registration: string
  type: string
  branch: string
  ownership: string
  status: string
  currentOdometer: number
  tripCount: number
}

interface FuelReportRow {
  id: string
  date: string
  source: string
  type: string
  vehicleOrSupplier: string
  litres: string
  amount: string
  reference: string
}

interface MaintenanceReportRow {
  id: string
  date: string
  code: string
  vehicle: string
  jobType: string
  priority: string
  status: string
  provider: string
  totalCost: string
}

interface DispatchReportRow {
  id: string
  date: string
  reference: string
  trip: string
  location: string
  status: string
  detail: string
}

interface InventoryReportRow {
  id: string
  date: string
  item: string
  sku: string
  movement: string
  transactionType: string
  quantity: string
  value: string
  reference: string
}

interface AccountReportRow {
  id: string
  accountCode: string
  accountName: string
  category: string
  amount: string
  debit: string
  credit: string
}

interface ReceivableReportRow {
  id: string
  bookingCode: string
  customer: string
  invoiceDate: string
  dueDate: string
  gross: string
  paid: string
  balance: string
  aging: string
}

interface PayableReportRow {
  id: string
  date: string
  reference: string
  source: string
  supplier: string
  gross: string
  paid: string
  balance: string
}

interface BudgetReportRow {
  id: string
  period: string
  accountCode: string
  accountName: string
  category: string
  budget: string
  actual: string
  variance: string
}

interface PayrollReportRow {
  id: string
  payPeriod: string
  payrollCode: string
  branch: string
  employeeCount: number
  gross: string
  deductions: string
  net: string
  paymentDate: string
  paymentMethod: string
}

function visibleCompanyRecords<T extends { companyId?: string }>(records: T[], userCompanyIds?: string[]) {
  if (!userCompanyIds?.length) return records
  return records.filter((record) => !record.companyId || userCompanyIds.includes(record.companyId))
}

function useReportData() {
  const { user } = useCurrentUser()
  const companies = useEntityList('companies').filter(
    (company) => company.isActive && (!user?.companyIds?.length || user.companyIds.includes(company.id)),
  )
  const branches = visibleCompanyRecords(useEntityList('branches'), user?.companyIds)
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const trips = visibleCompanyRecords(useEntityList('trips'), user?.companyIds)
  const vehicles = visibleCompanyRecords(useEntityList('vehicles'), user?.companyIds)
  const drivers = visibleCompanyRecords(useEntityList('drivers'), user?.companyIds)
  const masterData = visibleCompanyRecords(useEntityList('masterData'), user?.companyIds)
  const fuelPurchases = visibleCompanyRecords(useEntityList('fuelPurchases'), user?.companyIds)
  const fuelIssues = visibleCompanyRecords(useEntityList('fuelIssues'), user?.companyIds)
  const maintenanceJobs = visibleCompanyRecords(useEntityList('maintenanceJobCards'), user?.companyIds)
  const dispatchRecords = visibleCompanyRecords(useEntityList('dispatchRecords'), user?.companyIds)
  const loadingRequests = visibleCompanyRecords(useEntityList('loadingRequests'), user?.companyIds)
  const deliveries = visibleCompanyRecords(useEntityList('proofOfDeliveries'), user?.companyIds)
  const inventoryItems = visibleCompanyRecords(useEntityList('inventoryItems'), user?.companyIds)
  const inventoryTransactions = visibleCompanyRecords(useEntityList('inventoryTransactions'), user?.companyIds)
  const accounts = visibleCompanyRecords(useEntityList('chartOfAccounts'), user?.companyIds)
  const vouchers = visibleCompanyRecords(useEntityList('journalVouchers'), user?.companyIds)
  const customerPayments = visibleCompanyRecords(useEntityList('customerPayments'), user?.companyIds)
  const supplierPayments = visibleCompanyRecords(useEntityList('supplierPayments'), user?.companyIds)
  const goodsReceipts = visibleCompanyRecords(useEntityList('goodsReceiptNotes'), user?.companyIds)
  const expenses = visibleCompanyRecords(useEntityList('expenses'), user?.companyIds)
  const expenseSettlements = visibleCompanyRecords(useEntityList('expenseSettlements'), user?.companyIds)
  const budgets = visibleCompanyRecords(useEntityList('budgets'), user?.companyIds)
  const payrollRuns = visibleCompanyRecords(useEntityList('payrollRuns'), user?.companyIds)
  const metrics = useDb((state) => state.metrics)
  return {
    user,
    companies,
    branches,
    bookings,
    trips,
    vehicles,
    drivers,
    masterData,
    fuelPurchases,
    fuelIssues,
    maintenanceJobs,
    dispatchRecords,
    loadingRequests,
    deliveries,
    inventoryItems,
    inventoryTransactions,
    accounts,
    vouchers,
    customerPayments,
    supplierPayments,
    goodsReceipts,
    expenses,
    expenseSettlements,
    budgets,
    payrollRuns,
    metrics,
  }
}

function monthStart(value: string) {
  return value ? `${value.slice(0, 7)}-01` : ''
}

function initialCompanyId(userCompanyId: string | undefined, companies: { id: string }[]) {
  if (userCompanyId && companies.some((company) => company.id === userCompanyId)) return userCompanyId
  return companies.length > 1 ? 'all' : companies[0]?.id ?? 'all'
}

function filterRows<T extends { companyId: string; branchId: string }>(
  records: T[],
  filters: ReportFilters,
  from?: (record: T) => string,
) {
  return records.filter((record) => {
    if (filters.companyId !== 'all' && record.companyId !== filters.companyId) return false
    if (filters.branchId !== 'all' && record.branchId !== filters.branchId) return false
    if (from) {
      const date = from(record).slice(0, 10)
      if (filters.fromDate && date < filters.fromDate) return false
      if (filters.toDate && date > filters.toDate) return false
    }
    return true
  })
}

function formatMoney(value: Decimal.Value) {
  return formatBDT(value, { decimals: 0 })
}

function statusBadge(status: string) {
  const normalized = status.toLowerCase().replaceAll('_', '-')
  const variant = ['completed', 'delivered', 'approved', 'paid', 'posted', 'returned'].includes(normalized)
    ? 'default'
    : ['cancelled', 'rejected', 'overdue', 'urgent'].includes(normalized)
      ? 'destructive'
      : ['planned', 'in-transit', 'pending', 'submitted', 'open', 'in-progress'].includes(normalized)
        ? 'secondary'
        : 'outline'
  return <Badge variant={variant}>{status.replaceAll('-', ' ')}</Badge>
}

function Field({
  id,
  label,
  value,
  onChange,
  type = 'text',
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}

function SelectField({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} className={selectClassName} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  )
}

function ReportFilters({
  filters,
  companies,
  branches,
  onChange,
  includeDates = true,
}: {
  filters: ReportFilters
  companies: { id: string; name: string }[]
  branches: Branch[]
  onChange: (filters: ReportFilters) => void
  includeDates?: boolean
}) {
  const scopedBranches = branches.filter((branch) => filters.companyId === 'all' || branch.companyId === filters.companyId)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><CalendarDaysIcon className="size-4" />Report filters</CardTitle>
        <CardDescription>
          {includeDates
            ? 'Use the same company, branch and date range across this report. Transaction dates are inclusive; monthly metrics include complete calendar months touched by the range.'
            : 'Choose the reporting company and branch.'}
        </CardDescription>
      </CardHeader>
      <CardContent className={`grid gap-4 sm:grid-cols-2 ${includeDates ? 'xl:grid-cols-4' : 'xl:grid-cols-2'}`}>
        <SelectField
          id="report-company"
          label="Company"
          value={filters.companyId}
          onChange={(value) => onChange({ ...filters, companyId: value, branchId: 'all' })}
          options={[
            ...(companies.length > 1 ? [{ value: 'all', label: 'All companies' }] : []),
            ...companies.map((company) => ({ value: company.id, label: company.name })),
          ]}
        />
        <SelectField
          id="report-branch"
          label="Branch"
          value={filters.branchId}
          onChange={(value) => onChange({ ...filters, branchId: value })}
          options={[
            { value: 'all', label: 'All branches' },
            ...scopedBranches.map((branch) => ({ value: branch.id, label: branch.name })),
          ]}
        />
        {includeDates && <>
          <Field id="report-from" label="From" type="date" value={filters.fromDate} onChange={(value) => onChange({ ...filters, fromDate: value })} />
          <Field id="report-to" label="To" type="date" value={filters.toDate} onChange={(value) => onChange({ ...filters, toDate: value })} />
        </>}
      </CardContent>
    </Card>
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

function ReportShell({ pageKey, children }: { pageKey: ReportsPageKey; children: ReactNode }) {
  const info = pageInfo[pageKey]
  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title={info.title}
        description={info.description}
        breadcrumbs={[{ label: 'Reports', href: '/reports/report-center' }, { label: info.title }]}
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/gp-analysis/gp-dashboard" />}>GP Analysis</Button>}
      />
      <nav aria-label="Reports pages" className="flex flex-wrap gap-2">
        {pageLinks.map((item) => (
          <Button
            key={item.key}
            nativeButton={false}
            size="sm"
            variant={item.key === pageKey ? 'default' : 'outline'}
            aria-current={item.key === pageKey ? 'page' : undefined}
            render={<Link href={`/reports/${item.key}`} />}
          >
            {item.title}
          </Button>
        ))}
      </nav>
      {children}
    </div>
  )
}

function AccessDenied() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Access restricted</CardTitle>
        <CardDescription>Your role does not have permission to view this report page.</CardDescription>
      </CardHeader>
    </Card>
  )
}

function aggregateMetrics(metrics: MonthlyMetric[], branches: Branch[], filters: ReportFilters) {
  const scopedBranches = branches.filter((branch) =>
    (filters.companyId === 'all' || branch.companyId === filters.companyId) &&
    (filters.branchId === 'all' || branch.id === filters.branchId),
  )
  const branchIds = new Set(scopedBranches.map((branch) => branch.id))
  const filtered = metrics.filter((metric) =>
    branchIds.has(metric.branchId) &&
    metric.month >= monthStart(filters.fromDate).slice(0, 7) &&
    metric.month <= monthStart(filters.toDate).slice(0, 7),
  )
  const monthMap = new Map<string, MonthlySummary>()
  const branchMap = new Map<string, BranchSummary>()
  for (const metric of filtered) {
    const month = monthMap.get(metric.month) ?? {
      month: metric.month,
      revenue: new Decimal(0),
      directCost: new Decimal(0),
      indirectCost: new Decimal(0),
      trips: 0,
      bookings: 0,
      deliveries: 0,
      onTimeDeliveries: 0,
    }
    month.revenue = month.revenue.plus(metric.revenue)
    month.directCost = month.directCost.plus(metric.directCost)
    month.indirectCost = month.indirectCost.plus(metric.indirectCost)
    month.trips += metric.trips
    month.bookings += metric.bookings
    month.deliveries += metric.deliveries
    month.onTimeDeliveries += metric.onTimeDeliveries
    monthMap.set(metric.month, month)

    const branch = branchMap.get(metric.branchId) ?? {
      id: metric.branchId,
      branchName: branches.find((item) => item.id === metric.branchId)?.name ?? 'Branch unavailable',
      revenue: new Decimal(0),
      directCost: new Decimal(0),
      indirectCost: new Decimal(0),
      operatingResult: new Decimal(0),
      trips: 0,
      bookings: 0,
      deliveries: 0,
      onTimeDeliveries: 0,
    }
    branch.revenue = branch.revenue.plus(metric.revenue)
    branch.directCost = branch.directCost.plus(metric.directCost)
    branch.indirectCost = branch.indirectCost.plus(metric.indirectCost)
    branch.trips += metric.trips
    branch.bookings += metric.bookings
    branch.deliveries += metric.deliveries
    branch.onTimeDeliveries += metric.onTimeDeliveries
    branch.operatingResult = branch.revenue.minus(branch.directCost).minus(branch.indirectCost)
    branchMap.set(metric.branchId, branch)
  }
  return {
    months: [...monthMap.values()].sort((a, b) => a.month.localeCompare(b.month)),
    branches: [...branchMap.values()].sort((a, b) => b.revenue.comparedTo(a.revenue)),
  }
}

function branchColumns(): Column<BranchSummary>[] {
  return [
    { key: 'branch', header: 'Branch', value: (row) => row.branchName, sortable: true, cell: (row) => <span className="font-medium">{row.branchName}</span> },
    { key: 'revenue', header: 'Revenue', value: (row) => row.revenue.toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(row.revenue) },
    { key: 'direct', header: 'Direct cost', value: (row) => row.directCost.toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(row.directCost) },
    { key: 'indirect', header: 'Indirect cost', value: (row) => row.indirectCost.toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(row.indirectCost) },
    { key: 'result', header: 'Operating result', value: (row) => row.operatingResult.toNumber(), sortable: true, align: 'right', cell: (row) => <span className="font-medium">{formatMoney(row.operatingResult)}</span> },
    { key: 'trips', header: 'Trips', value: (row) => row.trips, sortable: true, align: 'right', cell: (row) => row.trips.toLocaleString('en-BD') },
    { key: 'bookings', header: 'Bookings', value: (row) => row.bookings, sortable: true, align: 'right', cell: (row) => row.bookings.toLocaleString('en-BD') },
    { key: 'onTime', header: 'On-time rate', value: (row) => row.deliveries ? row.onTimeDeliveries / row.deliveries * 100 : 0, sortable: true, align: 'right', cell: (row) => formatPercent(row.deliveries ? row.onTimeDeliveries / row.deliveries * 100 : 0, 1) },
  ]
}

function ReportCenter({
  filters,
  onFiltersChange,
  data,
}: {
  filters: ReportFilters
  onFiltersChange: (filters: ReportFilters) => void
  data: ReturnType<typeof useReportData>
}) {
  const summary = aggregateMetrics(data.metrics, data.branches, filters)
  const totals = summary.months.reduce((sum, month) => ({
    revenue: sum.revenue.plus(month.revenue),
    directCost: sum.directCost.plus(month.directCost),
    indirectCost: sum.indirectCost.plus(month.indirectCost),
    trips: sum.trips + month.trips,
    bookings: sum.bookings + month.bookings,
    deliveries: sum.deliveries + month.deliveries,
    onTimeDeliveries: sum.onTimeDeliveries + month.onTimeDeliveries,
  }), {
    revenue: new Decimal(0),
    directCost: new Decimal(0),
    indirectCost: new Decimal(0),
    trips: 0,
    bookings: 0,
    deliveries: 0,
    onTimeDeliveries: 0,
  })
  const scopedVehicles = filterRows(data.vehicles, filters).filter((vehicle) => vehicle.isActive)
  const scopedBookings = filterRows(data.bookings, filters, (booking) => booking.pickupDate)
  const openMaintenance = filterRows(data.maintenanceJobs, filters).filter((job) => ['open', 'in-progress'].includes(job.jobStatus))
  const postedVoucherCount = filterRows(
    data.vouchers.filter((voucher) => voucher.isActive && ['posted', 'reversed'].includes(voucher.voucherStatus)),
    filters,
    (voucher) => voucher.voucherDate,
  ).length
  const catalog = [
    {
      href: '/reports/executive-reports',
      title: 'Executive & Management',
      description: 'Branch revenue, contribution, delivery performance and monthly operating trends.',
      icon: <BarChart3Icon className="size-5" />,
      tags: 'KPIs · trend · branch comparison',
    },
    {
      href: '/reports/operations-reports',
      title: 'Operations Reports',
      description: 'Bookings, trips, fleet status, fuel movements, maintenance, dispatch and inventory.',
      icon: <TruckIcon className="size-5" />,
      tags: 'Shipment · fleet · supply',
    },
    {
      href: '/reports/finance-reports',
      title: 'Finance Reports',
      description: 'GL statements, AR/AP aging, approved budget variance, expenses and paid payroll.',
      icon: <LandmarkIcon className="size-5" />,
      tags: 'P&L · balances · subledgers',
    },
  ]
  const monthlyRows = summary.months.map((month) => ({
    id: month.month,
    month: month.month,
    revenue: month.revenue.toFixed(2),
    directCost: month.directCost.toFixed(2),
    indirectCost: month.indirectCost.toFixed(2),
    trips: month.trips,
    bookings: month.bookings,
    deliveries: month.deliveries,
    onTimeRate: month.deliveries ? (month.onTimeDeliveries / month.deliveries * 100).toFixed(2) : '0',
  }))
  const columns: Column<(typeof monthlyRows)[number]>[] = [
    { key: 'month', header: 'Month', value: (row) => row.month, sortable: true, cell: (row) => formatMonth(row.month) },
    { key: 'revenue', header: 'Revenue', value: (row) => Number(row.revenue), align: 'right', cell: (row) => formatMoney(row.revenue) },
    { key: 'direct', header: 'Direct cost', value: (row) => Number(row.directCost), align: 'right', cell: (row) => formatMoney(row.directCost) },
    { key: 'indirect', header: 'Indirect cost', value: (row) => Number(row.indirectCost), align: 'right', cell: (row) => formatMoney(row.indirectCost) },
    { key: 'trips', header: 'Trips', value: (row) => row.trips, align: 'right', cell: (row) => row.trips.toLocaleString('en-BD') },
    { key: 'bookings', header: 'Bookings', value: (row) => row.bookings, align: 'right', cell: (row) => row.bookings.toLocaleString('en-BD') },
    { key: 'onTime', header: 'On-time rate', value: (row) => Number(row.onTimeRate), align: 'right', cell: (row) => formatPercent(row.onTimeRate, 1) },
  ]
  const invalidRange = filters.fromDate > filters.toDate

  return (
    <>
      <ReportFilters filters={filters} companies={data.companies} branches={data.branches} onChange={onFiltersChange} />
      {invalidRange && <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">The start date must be on or before the end date.</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Operating revenue" value={formatMoney(totals.revenue)} note="Seeded monthly management metrics for the selected range." icon={<WalletIcon className="size-5" />} />
        <MetricCard label="Operating result" value={formatMoney(totals.revenue.minus(totals.directCost).minus(totals.indirectCost))} note="Monthly revenue less direct and indirect costs." icon={<ActivityIcon className="size-5" />} />
        <MetricCard label="Trips / bookings" value={`${totals.trips.toLocaleString('en-BD')} / ${totals.bookings.toLocaleString('en-BD')}`} note="Aggregated operating metrics." icon={<PackageCheckIcon className="size-5" />} />
        <MetricCard label="Active fleet / open jobs" value={`${scopedVehicles.length} / ${openMaintenance.length}`} note={`${scopedBookings.length} booking records in date range; ${postedVoucherCount} posted GL vouchers.`} icon={<TruckIcon className="size-5" />} />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {catalog.map((item) => (
          <Card key={item.href} className="flex flex-col">
            <CardHeader className="flex flex-row items-start gap-3">
              <span className="rounded-md bg-primary/10 p-2 text-primary">{item.icon}</span>
              <div><CardTitle className="text-base">{item.title}</CardTitle><CardDescription className="mt-1">{item.description}</CardDescription></div>
            </CardHeader>
            <CardContent className="mt-auto space-y-3">
              <p className="text-xs text-muted-foreground">{item.tags}</p>
              <Button className="w-full" nativeButton={false} render={<Link href={item.href} />}>Open reports</Button>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader><CardTitle>Monthly operating snapshot</CardTitle><CardDescription>Management metrics are a seeded planning/operating dataset; a touched calendar month is shown in full, and figures are not a substitute for posted GL statements.</CardDescription></CardHeader>
        <CardContent>
          <DataTable rows={invalidRange ? [] : monthlyRows} columns={columns} exportName="report-center-monthly-summary" searchPlaceholder="Search months" emptyTitle="No operating metrics" emptyDescription="No monthly metrics are available for this range." />
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">Each report page uses live saved records and provides CSV export. Financial statements include posted and reversed vouchers only; operational subledgers are shown separately.</p>
    </>
  )
}

function ExecutiveReports({
  filters,
  onFiltersChange,
  data,
}: {
  filters: ReportFilters
  onFiltersChange: (filters: ReportFilters) => void
  data: ReturnType<typeof useReportData>
}) {
  const summary = aggregateMetrics(data.metrics, data.branches, filters)
  const totals = summary.months.reduce((sum, month) => ({
    revenue: sum.revenue.plus(month.revenue),
    directCost: sum.directCost.plus(month.directCost),
    indirectCost: sum.indirectCost.plus(month.indirectCost),
    trips: sum.trips + month.trips,
    bookings: sum.bookings + month.bookings,
    deliveries: sum.deliveries + month.deliveries,
    onTimeDeliveries: sum.onTimeDeliveries + month.onTimeDeliveries,
  }), {
    revenue: new Decimal(0),
    directCost: new Decimal(0),
    indirectCost: new Decimal(0),
    trips: 0,
    bookings: 0,
    deliveries: 0,
    onTimeDeliveries: 0,
  })
  const chartRows = summary.months.map((month) => {
    const operatingResult = month.revenue.minus(month.directCost).minus(month.indirectCost)
    return {
      month: month.month,
      revenue: month.revenue.toNumber(),
      directCost: month.directCost.toNumber(),
      indirectCost: month.indirectCost.toNumber(),
      operatingResult: operatingResult.toNumber(),
      onTimeRate: month.deliveries ? month.onTimeDeliveries / month.deliveries * 100 : 0,
    }
  })
  const branchRows = summary.branches
  const monthlyRows = summary.months.map((month) => ({
    id: month.month,
    month: month.month,
    revenue: month.revenue.toFixed(2),
    directCost: month.directCost.toFixed(2),
    indirectCost: month.indirectCost.toFixed(2),
    operatingResult: month.revenue.minus(month.directCost).minus(month.indirectCost).toFixed(2),
    trips: month.trips,
    bookings: month.bookings,
    deliveries: month.deliveries,
    onTimeDeliveries: month.onTimeDeliveries,
    onTimeRate: month.deliveries ? month.onTimeDeliveries / month.deliveries * 100 : 0,
  }))
  const monthlyColumns: Column<(typeof monthlyRows)[number]>[] = [
    { key: 'month', header: 'Month', value: (row) => row.month, sortable: true, cell: (row) => formatMonth(row.month) },
    { key: 'revenue', header: 'Revenue', value: (row) => Number(row.revenue), sortable: true, align: 'right', cell: (row) => formatMoney(row.revenue) },
    { key: 'directCost', header: 'Direct cost', value: (row) => Number(row.directCost), align: 'right', cell: (row) => formatMoney(row.directCost) },
    { key: 'indirectCost', header: 'Indirect cost', value: (row) => Number(row.indirectCost), align: 'right', cell: (row) => formatMoney(row.indirectCost) },
    { key: 'result', header: 'Operating result', value: (row) => Number(row.operatingResult), align: 'right', cell: (row) => formatMoney(row.operatingResult) },
    { key: 'trips', header: 'Trips', value: (row) => row.trips, align: 'right', cell: (row) => row.trips.toLocaleString('en-BD') },
    { key: 'deliveries', header: 'Deliveries', value: (row) => row.deliveries, align: 'right', cell: (row) => row.deliveries.toLocaleString('en-BD') },
    { key: 'onTimeRate', header: 'On-time rate', value: (row) => row.onTimeRate, align: 'right', cell: (row) => formatPercent(row.onTimeRate, 1) },
  ]
  const invalidRange = filters.fromDate > filters.toDate
  return (
    <>
      <ReportFilters filters={filters} companies={data.companies} branches={data.branches} onChange={onFiltersChange} />
      {invalidRange && <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">The start date must be on or before the end date.</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Revenue" value={formatMoney(totals.revenue)} note="Branch monthly operating metrics." icon={<WalletIcon className="size-5" />} />
        <MetricCard label="Operating result" value={formatMoney(totals.revenue.minus(totals.directCost).minus(totals.indirectCost))} note="Revenue minus direct and indirect cost." icon={<ActivityIcon className="size-5" />} />
        <MetricCard label="Volume" value={`${totals.bookings.toLocaleString('en-BD')} bookings`} note={`${totals.trips.toLocaleString('en-BD')} trips in the selected months.`} icon={<PackageCheckIcon className="size-5" />} />
        <MetricCard label="On-time delivery" value={formatPercent(totals.deliveries ? totals.onTimeDeliveries / totals.deliveries * 100 : 0, 1)} note={`${totals.onTimeDeliveries.toLocaleString('en-BD')} of ${totals.deliveries.toLocaleString('en-BD')} metric deliveries.`} icon={<ClipboardListIcon className="size-5" />} />
      </div>
      <Card>
        <CardHeader><CardTitle>Operating performance trend</CardTitle><CardDescription>{formatDate(filters.fromDate)} – {formatDate(filters.toDate)} · Full monthly operating metrics for months touched by the range, separate from posted GL.</CardDescription></CardHeader>
        <CardContent>
          {chartRows.length ? (
            <ChartContainer config={chartConfig} className="aspect-auto h-80 w-full">
              <ComposedChart data={chartRows} margin={{ left: 8, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(value: string) => formatMonth(value).split('-')[0]} />
                <YAxis yAxisId="money" tickLine={false} axisLine={false} width={78} tickFormatter={(value: number) => formatBDT(value, { decimals: 0 })} />
                <YAxis yAxisId="rate" orientation="right" tickLine={false} axisLine={false} width={48} tickFormatter={(value: number) => `${value}%`} />
                <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, payload) => formatMonth(String(payload?.[0]?.payload?.month ?? ''))} formatter={(value, name) => <span className="font-mono">{name === 'onTimeRate' ? `${Number(value).toFixed(1)}%` : formatBDT(Number(value), { decimals: 0 })}</span>} />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar yAxisId="money" dataKey="revenue" fill="var(--color-revenue)" maxBarSize={24} radius={[3, 3, 0, 0]} />
                <Bar yAxisId="money" dataKey="directCost" fill="var(--color-directCost)" maxBarSize={24} radius={[3, 3, 0, 0]} />
                <Bar yAxisId="money" dataKey="indirectCost" fill="var(--color-indirectCost)" maxBarSize={24} radius={[3, 3, 0, 0]} />
                <Line yAxisId="money" dataKey="operatingResult" type="monotone" stroke="var(--color-operatingResult)" strokeWidth={2} dot={false} />
                <Line yAxisId="rate" dataKey="onTimeRate" type="monotone" stroke="var(--color-onTimeRate)" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ChartContainer>
          ) : <p className="py-12 text-center text-sm text-muted-foreground">No monthly management metrics are available for this scope and date range.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Branch performance</CardTitle><CardDescription>Operating result is monthly revenue less direct and indirect operating costs.</CardDescription></CardHeader>
        <CardContent><DataTable rows={branchRows} columns={branchColumns()} exportName="executive-branch-performance" emptyTitle="No branch performance" emptyDescription="No monthly metrics are available for the selected scope." /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Monthly management detail</CardTitle><CardDescription>On-time rate is calculated from monthly metric deliveries; no rate is inferred when delivery count is zero.</CardDescription></CardHeader>
        <CardContent><DataTable rows={invalidRange ? [] : monthlyRows} columns={monthlyColumns} exportName="executive-monthly-management" emptyTitle="No monthly detail" emptyDescription="Adjust the reporting scope or date range." /></CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">These executive trends use the application's monthly operating metrics. For transaction-level freight profit and trip cost coverage, open GP Analysis.</p>
    </>
  )
}

function latestBookingStatus(booking: Booking) {
  if (booking.status === 'cancelled') return 'cancelled'
  if (booking.actualDeliveryAt || booking.proofOfDeliveryId) return 'delivered'
  const latestEvent = [...(booking.trackingEvents ?? [])].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]
  return latestEvent?.status ?? (booking.tripId ? 'scheduled' : 'confirmed')
}

function sumTripCosts(trip: TransportTrip) {
  const costKeys = ['fuel', 'roadFees', 'vehicle', 'driver', 'loadingUnloading', 'handling', 'insurance', 'other'] as const
  const actual = costKeys.reduce((sum, key) => sum.plus(trip.actualCosts?.[key]), new Decimal(0))
  if (actual.greaterThan(0)) return { amount: actual, basis: 'Actual' }
  const estimated = costKeys.reduce((sum, key) => sum.plus(trip.estimatedCosts?.[key]), new Decimal(0))
  if (estimated.greaterThan(0)) return { amount: estimated, basis: 'Estimated' }
  return { amount: new Decimal(0), basis: 'Not recorded' }
}

function OperationsReports({
  filters,
  onFiltersChange,
  data,
}: {
  filters: ReportFilters
  onFiltersChange: (filters: ReportFilters) => void
  data: ReturnType<typeof useReportData>
}) {
  const [section, setSection] = useState('shipments')
  const branchNames = new Map(data.branches.map((branch) => [branch.id, branch.name]))
  const vehicleNames = new Map(data.vehicles.map((vehicle) => [vehicle.id, vehicle.registrationNumber]))
  const driverNames = new Map(data.drivers.map((driver) => [driver.id, driver.name]))
  const routes = data.masterData.filter((record) => record.kind === 'routes')
  const routeNames = new Map(routes.map((route) => [route.id, route.name]))
  const itemNames = new Map(data.inventoryItems.map((item: InventoryItem) => [item.id, item]))
  const trips = filterRows(data.trips, filters, (trip) => trip.plannedDate)
  const tripById = new Map(data.trips.map((trip) => [trip.id, trip]))
  const bookings = filterRows(data.bookings, filters, (booking) => booking.pickupDate)
  const activeTrips = trips.filter((trip) => trip.tripStatus !== 'cancelled')
  const tripRevenue = activeTrips.reduce((sum, trip) => sum.plus(
    trip.bookingIds.reduce((bookingSum, id) => {
      const booking = data.bookings.find((item) => item.id === id && item.status !== 'cancelled')
      return booking ? bookingSum.plus(booking.freightCharge) : bookingSum
    }, new Decimal(0)),
  ), new Decimal(0))
  const costsRecorded = activeTrips.filter((trip) => sumTripCosts(trip).basis !== 'Not recorded').length
  const bookingRows: BookingReportRow[] = bookings.map((booking) => ({
    id: booking.id,
    date: booking.pickupDate,
    code: booking.code,
    customer: booking.customerName,
    lane: `${booking.originCity} → ${booking.destinationCity}`,
    service: booking.service,
    status: latestBookingStatus(booking),
    packages: booking.packageCount,
    weightKg: booking.weightKg,
    freight: booking.freightCharge,
    branch: branchNames.get(booking.branchId) ?? 'Branch unavailable',
  })).sort((a, b) => b.date.localeCompare(a.date))
  const tripRows: TripReportRow[] = trips.map((trip) => {
    const linkedBookings = trip.bookingIds
      .map((id) => data.bookings.find((booking) => booking.id === id))
      .filter((booking): booking is Booking => Boolean(booking && booking.status !== 'cancelled'))
    const revenue = linkedBookings.reduce((sum, booking) => sum.plus(booking.freightCharge), new Decimal(0))
    const cost = sumTripCosts(trip)
    return {
      id: trip.id,
      date: trip.plannedDate,
      code: trip.code,
      branch: branchNames.get(trip.branchId) ?? 'Branch unavailable',
      route: routeNames.get(trip.routeId) ?? 'Route unavailable',
      vehicle: vehicleNames.get(trip.vehicleId) ?? 'Unassigned',
      driver: driverNames.get(trip.driverId) ?? 'Unassigned',
      bookingCount: linkedBookings.length,
      revenue: revenue.toFixed(2),
      cost: cost.amount.toFixed(2),
      costBasis: cost.basis,
      status: trip.tripStatus,
    }
  }).sort((a, b) => b.date.localeCompare(a.date))
  const usedVehicles = new Set(activeTrips.map((trip) => trip.vehicleId).filter(Boolean))
  const fleetRows: FleetReportRow[] = filterRows(data.vehicles, filters).map((vehicle: Vehicle) => ({
    id: vehicle.id,
    registration: vehicle.registrationNumber,
    type: `${vehicle.make} ${vehicle.model} ${vehicle.vehicleType}`.trim(),
    branch: branchNames.get(vehicle.branchId) ?? 'Branch unavailable',
    ownership: vehicle.ownershipType,
    status: vehicle.operationalStatus,
    currentOdometer: vehicle.currentOdometerKm,
    tripCount: trips.filter((trip) => trip.vehicleId === vehicle.id && trip.tripStatus !== 'cancelled').length,
  }))
  const purchaseRows: FuelReportRow[] = filterRows(data.fuelPurchases, filters, (record) => record.purchaseDate).map((purchase: FuelPurchase) => ({
    id: `purchase:${purchase.id}`,
    date: purchase.purchaseDate,
    source: 'Purchase',
    type: purchase.fuelType,
    vehicleOrSupplier: purchase.supplier,
    litres: purchase.quantityLitres,
    amount: purchase.totalAmount,
    reference: purchase.reference || purchase.code,
  }))
  const issueRows: FuelReportRow[] = filterRows(data.fuelIssues, filters, (record) => record.issuedAt).map((issue: FuelIssue) => ({
    id: `issue:${issue.id}`,
    date: issue.issuedAt.slice(0, 10),
    source: 'Issue',
    type: issue.fuelType,
    vehicleOrSupplier: `${vehicleNames.get(issue.vehicleId) ?? 'Vehicle unavailable'} · ${issue.issuedTo}`,
    litres: issue.quantityLitres,
    amount: issue.totalAmount,
    reference: issue.reference || issue.code,
  }))
  const fuelRows = [...purchaseRows, ...issueRows].sort((a, b) => b.date.localeCompare(a.date))
  const fuelSpend = purchaseRows.reduce((sum, row) => sum.plus(row.amount), new Decimal(0))
  const maintenanceRows: MaintenanceReportRow[] = filterRows(data.maintenanceJobs, filters, (job) => job.openedAt).map((job: MaintenanceJobCard) => ({
    id: job.id,
    date: job.openedAt.slice(0, 10),
    code: job.code,
    vehicle: vehicleNames.get(job.vehicleId) ?? 'Vehicle unavailable',
    jobType: job.jobType,
    priority: job.priority,
    status: job.jobStatus,
    provider: job.serviceProvider,
    totalCost: job.totalCost,
  })).sort((a, b) => b.date.localeCompare(a.date))
  const dispatchRows: DispatchReportRow[] = [
    ...filterRows(data.loadingRequests, filters, (request) => request.scheduledDate).map((request: LoadingRequest) => ({
      id: `loading:${request.id}`,
      date: request.scheduledDate,
      reference: request.code,
      trip: tripById.get(request.tripId)?.code ?? 'Trip unavailable',
      location: request.loadingBay,
      status: request.loadingStatus,
      detail: `Loading supervisor: ${request.supervisor || '—'}`,
    })),
    ...filterRows(data.dispatchRecords, filters, (record) => record.dispatchDate).map((record: DispatchRecord) => ({
      id: `dispatch:${record.id}`,
      date: record.dispatchDate,
      reference: record.code,
      trip: tripById.get(record.tripId)?.code ?? 'Trip unavailable',
      location: record.dispatchLocation,
      status: 'dispatched',
      detail: `Odometer ${record.odometerKm || '—'} km`,
    })),
    ...filterRows(data.deliveries, filters, (delivery) => delivery.deliveryDate).map((delivery: ProofOfDelivery) => ({
      id: `delivery:${delivery.id}`,
      date: delivery.deliveryDate,
      reference: delivery.proofReference || delivery.code,
      trip: delivery.tripId ? tripById.get(delivery.tripId)?.code ?? 'Trip unavailable' : '—',
      location: delivery.receiverName,
      status: delivery.deliveryCondition.toLowerCase(),
      detail: `${delivery.deliveredPackageCount} packages · ${delivery.receiverPhone || 'No receiver phone'}`,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date))
  const movementRows: InventoryReportRow[] = filterRows(data.inventoryTransactions, filters, (record) => record.transactionDate).map((transaction: InventoryTransaction) => {
    const item = itemNames.get(transaction.itemId)
    return {
      id: transaction.id,
      date: transaction.transactionDate,
      item: item?.name ?? 'Item unavailable',
      sku: item?.sku ?? '',
      movement: transaction.movement,
      transactionType: transaction.transactionType,
      quantity: transaction.quantity,
      value: transaction.totalCost,
      reference: transaction.reference || transaction.code,
    }
  }).sort((a, b) => b.date.localeCompare(a.date))
  const invalidRange = filters.fromDate > filters.toDate

  const bookingColumns: Column<BookingReportRow>[] = [
    { key: 'date', header: 'Pickup date', value: (row) => row.date, sortable: true, cell: (row) => formatDate(row.date) },
    { key: 'code', header: 'Booking', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono">{row.code}</span> },
    { key: 'customer', header: 'Customer', value: (row) => row.customer, sortable: true, cell: (row) => row.customer },
    { key: 'lane', header: 'Lane', value: (row) => row.lane, cell: (row) => row.lane },
    { key: 'service', header: 'Service', value: (row) => row.service, cell: (row) => row.service },
    { key: 'status', header: 'Status', value: (row) => row.status, cell: (row) => statusBadge(row.status) },
    { key: 'packages', header: 'Packages', value: (row) => row.packages, align: 'right', cell: (row) => row.packages.toLocaleString('en-BD') },
    { key: 'weight', header: 'Weight (kg)', value: (row) => row.weightKg, align: 'right', cell: (row) => row.weightKg.toLocaleString('en-BD') },
    { key: 'freight', header: 'Freight', value: (row) => Number(row.freight), align: 'right', cell: (row) => formatMoney(row.freight) },
    { key: 'branch', header: 'Branch', value: (row) => row.branch, cell: (row) => row.branch },
  ]
  const tripColumns: Column<TripReportRow>[] = [
    { key: 'date', header: 'Trip date', value: (row) => row.date, sortable: true, cell: (row) => formatDate(row.date) },
    { key: 'code', header: 'Trip', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono">{row.code}</span> },
    { key: 'route', header: 'Route', value: (row) => row.route, cell: (row) => row.route },
    { key: 'vehicle', header: 'Vehicle', value: (row) => row.vehicle, cell: (row) => row.vehicle },
    { key: 'driver', header: 'Driver', value: (row) => row.driver, cell: (row) => row.driver },
    { key: 'bookings', header: 'Bookings', value: (row) => row.bookingCount, align: 'right', cell: (row) => row.bookingCount },
    { key: 'revenue', header: 'Freight linked', value: (row) => Number(row.revenue), align: 'right', cell: (row) => formatMoney(row.revenue) },
    { key: 'cost', header: 'Recorded trip cost', value: (row) => Number(row.cost), align: 'right', cell: (row) => <div>{formatMoney(row.cost)}<div className="text-xs text-muted-foreground">{row.costBasis}</div></div> },
    { key: 'status', header: 'Status', value: (row) => row.status, cell: (row) => statusBadge(row.status) },
    { key: 'branch', header: 'Branch', value: (row) => row.branch, cell: (row) => row.branch },
  ]
  const fleetColumns: Column<FleetReportRow>[] = [
    { key: 'registration', header: 'Vehicle', value: (row) => row.registration, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.registration}</span> },
    { key: 'type', header: 'Type', value: (row) => row.type, cell: (row) => row.type },
    { key: 'status', header: 'Operational status', value: (row) => row.status, cell: (row) => statusBadge(row.status) },
    { key: 'ownership', header: 'Ownership', value: (row) => row.ownership, cell: (row) => row.ownership },
    { key: 'odometer', header: 'Odometer (km)', value: (row) => row.currentOdometer, align: 'right', cell: (row) => row.currentOdometer.toLocaleString('en-BD') },
    { key: 'trips', header: 'Trips in period', value: (row) => row.tripCount, align: 'right', cell: (row) => row.tripCount },
    { key: 'branch', header: 'Branch', value: (row) => row.branch, cell: (row) => row.branch },
  ]
  const fuelColumns: Column<FuelReportRow>[] = [
    { key: 'date', header: 'Date', value: (row) => row.date, sortable: true, cell: (row) => formatDate(row.date) },
    { key: 'source', header: 'Movement', value: (row) => row.source, cell: (row) => row.source },
    { key: 'type', header: 'Fuel', value: (row) => row.type, cell: (row) => row.type },
    { key: 'target', header: 'Supplier / vehicle', value: (row) => row.vehicleOrSupplier, cell: (row) => row.vehicleOrSupplier },
    { key: 'litres', header: 'Litres', value: (row) => Number(row.litres), align: 'right', cell: (row) => `${toDecimal(row.litres).toFixed(2)} L` },
    { key: 'amount', header: 'Amount', value: (row) => Number(row.amount), align: 'right', cell: (row) => formatMoney(row.amount) },
    { key: 'reference', header: 'Reference', value: (row) => row.reference, cell: (row) => row.reference },
  ]
  const maintenanceColumns: Column<MaintenanceReportRow>[] = [
    { key: 'date', header: 'Opened', value: (row) => row.date, sortable: true, cell: (row) => formatDate(row.date) },
    { key: 'code', header: 'Job card', value: (row) => row.code, cell: (row) => <span className="font-mono">{row.code}</span> },
    { key: 'vehicle', header: 'Vehicle', value: (row) => row.vehicle, cell: (row) => row.vehicle },
    { key: 'jobType', header: 'Job type', value: (row) => row.jobType, cell: (row) => row.jobType },
    { key: 'priority', header: 'Priority', value: (row) => row.priority, cell: (row) => statusBadge(row.priority) },
    { key: 'status', header: 'Status', value: (row) => row.status, cell: (row) => statusBadge(row.status) },
    { key: 'provider', header: 'Provider', value: (row) => row.provider, cell: (row) => row.provider || '—' },
    { key: 'cost', header: 'Total cost', value: (row) => Number(row.totalCost), align: 'right', cell: (row) => formatMoney(row.totalCost) },
  ]
  const dispatchColumns: Column<DispatchReportRow>[] = [
    { key: 'date', header: 'Date', value: (row) => row.date, sortable: true, cell: (row) => formatDate(row.date) },
    { key: 'reference', header: 'Reference', value: (row) => row.reference, cell: (row) => <span className="font-mono">{row.reference}</span> },
    { key: 'trip', header: 'Trip', value: (row) => row.trip, cell: (row) => row.trip },
    { key: 'location', header: 'Location / receiver', value: (row) => row.location, cell: (row) => row.location || '—' },
    { key: 'status', header: 'Status / condition', value: (row) => row.status, cell: (row) => statusBadge(row.status) },
    { key: 'detail', header: 'Details', value: (row) => row.detail, cell: (row) => row.detail },
  ]
  const inventoryColumns: Column<InventoryReportRow>[] = [
    { key: 'date', header: 'Date', value: (row) => row.date, sortable: true, cell: (row) => formatDate(row.date) },
    { key: 'item', header: 'Item', value: (row) => row.item, cell: (row) => row.item },
    { key: 'sku', header: 'SKU', value: (row) => row.sku, cell: (row) => row.sku },
    { key: 'movement', header: 'Movement', value: (row) => row.movement, cell: (row) => row.movement },
    { key: 'type', header: 'Transaction', value: (row) => row.transactionType, cell: (row) => row.transactionType },
    { key: 'quantity', header: 'Quantity', value: (row) => Number(row.quantity), align: 'right', cell: (row) => row.quantity },
    { key: 'value', header: 'Value', value: (row) => Number(row.value), align: 'right', cell: (row) => formatMoney(row.value) },
    { key: 'reference', header: 'Reference', value: (row) => row.reference, cell: (row) => row.reference },
  ]

  return (
    <>
      <ReportFilters filters={filters} companies={data.companies} branches={data.branches} onChange={onFiltersChange} />
      {invalidRange && <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">The start date must be on or before the end date.</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Bookings" value={String(bookings.filter((booking) => latestBookingStatus(booking) !== 'cancelled').length)} note="Bookings by pickup date." icon={<PackageCheckIcon className="size-5" />} />
        <MetricCard label="Trips" value={`${activeTrips.length} active`} note={`${trips.length - activeTrips.length} cancelled in the selected period.`} icon={<TruckIcon className="size-5" />} />
        <MetricCard label="Linked freight" value={formatMoney(tripRevenue)} note="Non-cancelled booking freight linked to active trips." icon={<WalletIcon className="size-5" />} />
        <MetricCard label="Fuel / cost coverage" value={`${formatMoney(fuelSpend)} / ${costsRecorded}/${activeTrips.length}`} note="Fuel purchase value; trips with actual or estimated costs entered." icon={<FuelIcon className="size-5" />} />
      </div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Operations report groups">
        {[
          ['shipments', 'Shipments & trips'],
          ['fleet', 'Fleet & fuel'],
          ['maintenance', 'Maintenance & dispatch'],
          ['inventory', 'Inventory movements'],
        ].map(([key, title]) => (
          <Button key={key} role="tab" aria-selected={section === key} variant={section === key ? 'default' : 'outline'} size="sm" onClick={() => setSection(key)}>{title}</Button>
        ))}
      </div>
      {section === 'shipments' && <>
        <Card>
          <CardHeader><CardTitle>Shipment register</CardTitle><CardDescription>Shipment status is derived from its latest tracking event, proof of delivery or booking assignment.</CardDescription></CardHeader>
          <CardContent><DataTable rows={invalidRange ? [] : bookingRows} columns={bookingColumns} exportName="operations-shipment-register" searchPlaceholder="Search booking, customer, lane…" emptyTitle="No shipments" emptyDescription="Bookings in the selected pickup-date range will appear here." /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Trip operations</CardTitle><CardDescription>Linked freight is booking value; recorded cost prefers actual costs, then estimates. Missing cost is not treated as zero GP.</CardDescription></CardHeader>
          <CardContent><DataTable rows={invalidRange ? [] : tripRows} columns={tripColumns} exportName="operations-trip-report" searchPlaceholder="Search trip, route, vehicle, driver…" emptyTitle="No trips" emptyDescription="Trips in the selected planned-date range will appear here." /></CardContent>
        </Card>
      </>}
      {section === 'fleet' && <>
        <Card>
          <CardHeader><CardTitle>Fleet status</CardTitle><CardDescription>Current operational status with trip assignments in the selected date range.</CardDescription></CardHeader>
          <CardContent><DataTable rows={fleetRows} columns={fleetColumns} exportName="operations-fleet-status" searchPlaceholder="Search registration, vehicle type…" emptyTitle="No fleet records" emptyDescription="Vehicle records in this scope will appear here." /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Fuel purchases and issues</CardTitle><CardDescription>Purchases and vehicle issues are displayed as separate movements. The total shown above counts purchases only.</CardDescription></CardHeader>
          <CardContent><DataTable rows={invalidRange ? [] : fuelRows} columns={fuelColumns} exportName="operations-fuel-register" searchPlaceholder="Search supplier, vehicle, reference…" emptyTitle="No fuel activity" emptyDescription="Fuel purchases and issues in the selected date range will appear here." /></CardContent>
        </Card>
      </>}
      {section === 'maintenance' && <>
        <Card>
          <CardHeader><CardTitle>Maintenance job cards</CardTitle><CardDescription>Recorded job-card labor, parts and total cost by opening date.</CardDescription></CardHeader>
          <CardContent><DataTable rows={invalidRange ? [] : maintenanceRows} columns={maintenanceColumns} exportName="operations-maintenance-jobs" searchPlaceholder="Search job, vehicle, service provider…" emptyTitle="No maintenance jobs" emptyDescription="Job cards opened in this date range will appear here." /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Loading, dispatch and delivery events</CardTitle><CardDescription>Operational milestones from loading requests, dispatch records and proof-of-delivery records.</CardDescription></CardHeader>
          <CardContent><DataTable rows={invalidRange ? [] : dispatchRows} columns={dispatchColumns} exportName="operations-dispatch-delivery" searchPlaceholder="Search trip, reference, location…" emptyTitle="No dispatch or delivery events" emptyDescription="Matching loading, dispatch and delivery events will appear here." /></CardContent>
        </Card>
      </>}
      {section === 'inventory' && (
        <Card>
          <CardHeader><CardTitle>Inventory movement ledger</CardTitle><CardDescription>Quantity and transaction value are taken from the saved inventory transaction records.</CardDescription></CardHeader>
          <CardContent><DataTable rows={invalidRange ? [] : movementRows} columns={inventoryColumns} exportName="operations-inventory-movements" searchPlaceholder="Search item, SKU, reference…" emptyTitle="No inventory movements" emptyDescription="Inventory transactions in the selected date range will appear here." /></CardContent>
        </Card>
      )}
    </>
  )
}

function postedVoucher(voucher: JournalVoucher) {
  return voucher.isActive && ['posted', 'reversed'].includes(voucher.voucherStatus)
}

function debitLessCredit(accountId: string, vouchers: JournalVoucher[]) {
  return vouchers.flatMap((voucher) => voucher.lines)
    .filter((line) => line.accountId === accountId)
    .reduce((sum, line) => sum.plus(line.debit).minus(line.credit), new Decimal(0))
}

function daysBetween(start: string, end: string) {
  if (!start || !end || start >= end) return 0
  return Math.floor((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000)
}

function customerDueDate(booking: Booking, creditDays: string | undefined, invoiceDate: string) {
  const baseDate = booking.paymentTerm === 'Prepaid' ? booking.pickupDate : booking.deliveryDate || booking.pickupDate
  if (booking.paymentTerm !== 'Credit' || !baseDate) return baseDate || invoiceDate
  const days = Number(creditDays ?? '30')
  const due = new Date(`${baseDate}T00:00:00Z`)
  due.setUTCDate(due.getUTCDate() + (Number.isFinite(days) ? Math.max(0, Math.trunc(days)) : 30))
  return due.toISOString().slice(0, 10)
}

function FinanceReports({
  filters,
  onFiltersChange,
  data,
}: {
  filters: ReportFilters
  onFiltersChange: (filters: ReportFilters) => void
  data: ReturnType<typeof useReportData>
}) {
  const [section, setSection] = useState('statements')
  const scopedAccounts = data.accounts.filter((account) => filters.companyId === 'all' || account.companyId === filters.companyId)
  const branchNames = new Map(data.branches.map((branch) => [branch.id, branch.name]))
  const customerRecords = data.masterData.filter((record) => record.kind === 'customers')
  const scopedVouchers = data.vouchers.filter((voucher) =>
    postedVoucher(voucher) &&
    (filters.companyId === 'all' || voucher.companyId === filters.companyId) &&
    (filters.branchId === 'all' || voucher.branchId === filters.branchId),
  )
  const periodVouchers = scopedVouchers.filter((voucher) => voucher.voucherDate >= filters.fromDate && voucher.voucherDate <= filters.toDate)
  const balanceVouchers = scopedVouchers.filter((voucher) => voucher.voucherDate <= filters.toDate)
  const pnlAccounts = scopedAccounts.filter((account) => ['revenue', 'cost-of-sales', 'expense'].includes(account.category))
  const pnlRows: AccountReportRow[] = pnlAccounts.map((account) => {
    const netDebit = debitLessCredit(account.id, periodVouchers)
    const amount = account.category === 'revenue' ? netDebit.negated() : netDebit
    return {
      id: account.id,
      accountCode: account.accountCode,
      accountName: account.name,
      category: account.category,
      amount: amount.toFixed(2),
      debit: amount.greaterThan(0) ? amount.toFixed(2) : '0',
      credit: amount.lessThan(0) ? amount.abs().toFixed(2) : '0',
    }
  }).filter((row) => !toDecimal(row.amount).isZero())
  const revenue = pnlRows.filter((row) => row.category === 'revenue').reduce((sum, row) => sum.plus(row.amount), new Decimal(0))
  const costOfSales = pnlRows.filter((row) => row.category === 'cost-of-sales').reduce((sum, row) => sum.plus(row.amount), new Decimal(0))
  const operatingExpenses = pnlRows.filter((row) => row.category === 'expense').reduce((sum, row) => sum.plus(row.amount), new Decimal(0))
  const netProfit = revenue.minus(costOfSales).minus(operatingExpenses)
  const trialRows: AccountReportRow[] = scopedAccounts.map((account) => {
    const net = debitLessCredit(account.id, balanceVouchers)
    return {
      id: account.id,
      accountCode: account.accountCode,
      accountName: account.name,
      category: account.category,
      amount: net.toFixed(2),
      debit: net.greaterThan(0) ? net.toFixed(2) : '0',
      credit: net.lessThan(0) ? net.abs().toFixed(2) : '0',
    }
  }).filter((row) => !toDecimal(row.debit).isZero() || !toDecimal(row.credit).isZero())
  const totalDebits = trialRows.reduce((sum, row) => sum.plus(row.debit), new Decimal(0))
  const totalCredits = trialRows.reduce((sum, row) => sum.plus(row.credit), new Decimal(0))
  const trialDifference = totalDebits.minus(totalCredits).abs()

  const receivableRows: ReceivableReportRow[] = filterRows(data.bookings, { ...filters, fromDate: '', toDate: filters.toDate }, (booking) => booking.createdAt)
    .filter((booking) => booking.isActive && booking.status !== 'cancelled')
    .flatMap((booking) => {
      const customer = customerRecords.find((record) => record.id === booking.customerId)
        ?? customerRecords.find((record) => record.name.toLocaleLowerCase() === booking.customerName.toLocaleLowerCase() && (!record.companyId || record.companyId === booking.companyId))
      const invoiceDate = booking.createdAt.slice(0, 10)
      const receipts = data.customerPayments.filter((payment: CustomerPayment) =>
        payment.isActive && payment.bookingId === booking.id && payment.paymentDate <= filters.toDate,
      ).reduce((sum, payment) => sum.plus(payment.amount), new Decimal(0))
      const advance = toDecimal(booking.advanceAmount)
      const balance = Decimal.max(toDecimal(booking.freightCharge).minus(advance).minus(receipts), 0)
      if (!balance.greaterThan(0)) return []
      const dueDate = customerDueDate(booking, customer?.creditDays, invoiceDate)
      const overdueDays = daysBetween(dueDate, filters.toDate)
      const aging = overdueDays === 0 ? 'Current' : overdueDays <= 30 ? '1–30 days' : overdueDays <= 60 ? '31–60 days' : overdueDays <= 90 ? '61–90 days' : '90+ days'
      return [{
        id: booking.id,
        bookingCode: booking.code,
        customer: customer?.name ?? booking.customerName,
        invoiceDate,
        dueDate,
        gross: toDecimal(booking.freightCharge).toFixed(2),
        paid: advance.plus(receipts).toFixed(2),
        balance: balance.toFixed(2),
        aging,
      }]
    })
  const receivableTotal = receivableRows.reduce((sum, row) => sum.plus(row.balance), new Decimal(0))
  const approvedExpenses = filterRows(data.expenses, { ...filters, fromDate: '', toDate: filters.toDate }, (expense) => expense.expenseDate)
    .filter((expense) => expense.isActive && expense.status === 'approved')
  const expensePayableRows: PayableReportRow[] = approvedExpenses.flatMap((expense: Expense) => {
    const paid = data.expenseSettlements.filter((settlement: ExpenseSettlement) =>
      settlement.isActive && settlement.expenseId === expense.id && settlement.settlementDate <= filters.toDate,
    ).reduce((sum, settlement) => sum.plus(settlement.amount), new Decimal(0))
    const balance = Decimal.max(toDecimal(expense.amount).minus(paid), 0)
    return balance.greaterThan(0) ? [{
      id: `expense:${expense.id}`,
      date: expense.expenseDate,
      reference: expense.code,
      source: 'Approved expense',
      supplier: expense.payee,
      gross: toDecimal(expense.amount).toFixed(2),
      paid: paid.toFixed(2),
      balance: balance.toFixed(2),
    }] : []
  })
  const receivedGoods = filterRows(data.goodsReceipts, { ...filters, fromDate: '', toDate: filters.toDate }, (receipt) => receipt.receiptDate)
    .filter((receipt) => receipt.isActive && receipt.receiptStatus === 'posted')
  const receiptPayableRows: PayableReportRow[] = receivedGoods.flatMap((receipt: GoodsReceiptNote) => {
    const paid = data.supplierPayments.filter((payment: SupplierPayment) =>
      payment.isActive && payment.goodsReceiptNoteId === receipt.id && payment.paymentDate <= filters.toDate,
    ).reduce((sum, payment) => sum.plus(payment.amount), new Decimal(0))
    const balance = Decimal.max(toDecimal(receipt.totalValue).minus(paid), 0)
    return balance.greaterThan(0) ? [{
      id: `receipt:${receipt.id}`,
      date: receipt.receiptDate,
      reference: receipt.code,
      source: 'Goods receipt',
      supplier: receipt.supplierName,
      gross: toDecimal(receipt.totalValue).toFixed(2),
      paid: paid.toFixed(2),
      balance: balance.toFixed(2),
    }] : []
  })
  const payableRows = [...expensePayableRows, ...receiptPayableRows].sort((a, b) => b.date.localeCompare(a.date))
  const payableTotal = payableRows.reduce((sum, row) => sum.plus(row.balance), new Decimal(0))

  const selectedBudgets = data.budgets.filter((budget: AnnualBudget) =>
    budget.budgetStatus === 'approved' &&
    (filters.companyId === 'all' || budget.companyId === filters.companyId) &&
    (filters.branchId === 'all' || budget.branchId === filters.branchId),
  )
  const budgetRows: BudgetReportRow[] = selectedBudgets.flatMap((budget) =>
    budget.monthlyAllocations.filter((allocation) => allocation.period >= filters.fromDate.slice(0, 7) && allocation.period <= filters.toDate.slice(0, 7)).map((allocation) => {
      const account = data.accounts.find((item) => item.id === budget.accountId)
      const monthVouchers = scopedVouchers.filter((voucher) =>
        voucher.companyId === budget.companyId &&
        voucher.branchId === budget.branchId &&
        voucher.voucherDate.startsWith(allocation.period),
      )
      const rawActual = debitLessCredit(budget.accountId, monthVouchers)
      const actual = account?.category === 'revenue' ? rawActual.negated() : rawActual
      const budgetAmount = toDecimal(allocation.amount)
      const favorableVariance = account?.category === 'revenue' ? actual.minus(budgetAmount) : budgetAmount.minus(actual)
      return {
        id: `${budget.id}:${allocation.period}`,
        period: allocation.period,
        accountCode: account?.accountCode ?? '—',
        accountName: account?.name ?? 'Account unavailable',
        category: account?.category ?? 'unknown',
        budget: budgetAmount.toFixed(2),
        actual: actual.toFixed(2),
        variance: favorableVariance.toFixed(2),
      }
    }),
  ).sort((a, b) => a.period.localeCompare(b.period) || a.accountCode.localeCompare(b.accountCode))
  const paidPayrollRows: PayrollReportRow[] = data.payrollRuns.filter((run: PayrollRun) =>
    run.payrollStatus === 'paid' &&
    (filters.companyId === 'all' || run.companyId === filters.companyId) &&
    (filters.branchId === 'all' || run.branchId === filters.branchId) &&
    run.payPeriod >= filters.fromDate.slice(0, 7) &&
    run.payPeriod <= filters.toDate.slice(0, 7),
  ).map((run) => ({
    id: run.id,
    payPeriod: run.payPeriod,
    payrollCode: run.code,
    branch: branchNames.get(run.branchId) ?? 'Branch unavailable',
    employeeCount: run.lines.length,
    gross: run.grossTotal,
    deductions: run.deductionTotal,
    net: run.netTotal,
    paymentDate: run.paymentDate ?? '',
    paymentMethod: run.paymentMethod ?? '—',
  })).sort((a, b) => b.payPeriod.localeCompare(a.payPeriod))
  const expenseRows = approvedExpenses.filter((expense) => expense.expenseDate >= filters.fromDate && expense.expenseDate <= filters.toDate)
  const expenseByCategory = new Map<string, { id: string; category: string; count: number; total: Decimal }>()
  for (const expense of expenseRows) {
    const summary = expenseByCategory.get(expense.category) ?? { id: expense.category, category: expense.category, count: 0, total: new Decimal(0) }
    summary.count += 1
    summary.total = summary.total.plus(expense.amount)
    expenseByCategory.set(expense.category, summary)
  }
  const expenseCategoryRows = [...expenseByCategory.values()].sort((a, b) => b.total.comparedTo(a.total))
  const invalidRange = filters.fromDate > filters.toDate

  const accountColumns: Column<AccountReportRow>[] = [
    { key: 'code', header: 'Account code', value: (row) => row.accountCode, sortable: true, cell: (row) => <span className="font-mono">{row.accountCode}</span> },
    { key: 'account', header: 'Account', value: (row) => row.accountName, sortable: true, cell: (row) => row.accountName },
    { key: 'category', header: 'Category', value: (row) => row.category, cell: (row) => row.category.replaceAll('-', ' ') },
    { key: 'amount', header: 'Amount', value: (row) => Number(row.amount), align: 'right', cell: (row) => formatMoney(row.amount) },
  ]
  const trialColumns: Column<AccountReportRow>[] = [
    ...accountColumns.slice(0, 3),
    { key: 'debit', header: 'Debit', value: (row) => Number(row.debit), align: 'right', cell: (row) => toDecimal(row.debit).isZero() ? '—' : formatMoney(row.debit) },
    { key: 'credit', header: 'Credit', value: (row) => Number(row.credit), align: 'right', cell: (row) => toDecimal(row.credit).isZero() ? '—' : formatMoney(row.credit) },
  ]
  const receivableColumns: Column<ReceivableReportRow>[] = [
    { key: 'booking', header: 'Booking', value: (row) => row.bookingCode, sortable: true, cell: (row) => <span className="font-mono">{row.bookingCode}</span> },
    { key: 'customer', header: 'Customer', value: (row) => row.customer, sortable: true, cell: (row) => row.customer },
    { key: 'invoiceDate', header: 'Invoice date', value: (row) => row.invoiceDate, cell: (row) => formatDate(row.invoiceDate) },
    { key: 'dueDate', header: 'Due date', value: (row) => row.dueDate, cell: (row) => formatDate(row.dueDate) },
    { key: 'gross', header: 'Gross', value: (row) => Number(row.gross), align: 'right', cell: (row) => formatMoney(row.gross) },
    { key: 'paid', header: 'Paid', value: (row) => Number(row.paid), align: 'right', cell: (row) => formatMoney(row.paid) },
    { key: 'balance', header: 'Outstanding', value: (row) => Number(row.balance), sortable: true, align: 'right', cell: (row) => formatMoney(row.balance) },
    { key: 'aging', header: 'Aging', value: (row) => row.aging, cell: (row) => statusBadge(row.aging === 'Current' ? 'current' : 'overdue') },
  ]
  const payableColumns: Column<PayableReportRow>[] = [
    { key: 'date', header: 'Date', value: (row) => row.date, sortable: true, cell: (row) => formatDate(row.date) },
    { key: 'reference', header: 'Reference', value: (row) => row.reference, cell: (row) => <span className="font-mono">{row.reference}</span> },
    { key: 'source', header: 'Source', value: (row) => row.source, cell: (row) => row.source },
    { key: 'supplier', header: 'Supplier / payee', value: (row) => row.supplier, cell: (row) => row.supplier },
    { key: 'gross', header: 'Gross', value: (row) => Number(row.gross), align: 'right', cell: (row) => formatMoney(row.gross) },
    { key: 'paid', header: 'Paid', value: (row) => Number(row.paid), align: 'right', cell: (row) => formatMoney(row.paid) },
    { key: 'balance', header: 'Outstanding', value: (row) => Number(row.balance), align: 'right', cell: (row) => formatMoney(row.balance) },
  ]
  const budgetColumns: Column<BudgetReportRow>[] = [
    { key: 'period', header: 'Period', value: (row) => row.period, sortable: true, cell: (row) => formatMonth(row.period) },
    { key: 'account', header: 'Account', value: (row) => `${row.accountCode} ${row.accountName}`, cell: (row) => `${row.accountCode} · ${row.accountName}` },
    { key: 'category', header: 'Category', value: (row) => row.category, cell: (row) => row.category.replaceAll('-', ' ') },
    { key: 'budget', header: 'Budget', value: (row) => Number(row.budget), align: 'right', cell: (row) => formatMoney(row.budget) },
    { key: 'actual', header: 'Actual', value: (row) => Number(row.actual), align: 'right', cell: (row) => formatMoney(row.actual) },
    { key: 'variance', header: 'Favorable variance', value: (row) => Number(row.variance), align: 'right', cell: (row) => formatMoney(row.variance) },
  ]
  const payrollColumns: Column<PayrollReportRow>[] = [
    { key: 'period', header: 'Period', value: (row) => row.payPeriod, sortable: true, cell: (row) => formatMonth(row.payPeriod) },
    { key: 'code', header: 'Payroll run', value: (row) => row.payrollCode, cell: (row) => <span className="font-mono">{row.payrollCode}</span> },
    { key: 'branch', header: 'Branch', value: (row) => row.branch, cell: (row) => row.branch },
    { key: 'employees', header: 'Employees', value: (row) => row.employeeCount, align: 'right', cell: (row) => row.employeeCount },
    { key: 'gross', header: 'Gross', value: (row) => Number(row.gross), align: 'right', cell: (row) => formatMoney(row.gross) },
    { key: 'deductions', header: 'Deductions', value: (row) => Number(row.deductions), align: 'right', cell: (row) => formatMoney(row.deductions) },
    { key: 'net', header: 'Net paid', value: (row) => Number(row.net), align: 'right', cell: (row) => formatMoney(row.net) },
    { key: 'paidDate', header: 'Payment date', value: (row) => row.paymentDate, cell: (row) => formatDate(row.paymentDate) },
    { key: 'method', header: 'Method', value: (row) => row.paymentMethod, cell: (row) => row.paymentMethod },
  ]
  const expenseColumns: Column<(typeof expenseCategoryRows)[number]>[] = [
    { key: 'category', header: 'Expense category', value: (row) => row.category, sortable: true, cell: (row) => row.category },
    { key: 'count', header: 'Records', value: (row) => row.count, align: 'right', cell: (row) => row.count },
    { key: 'total', header: 'Approved value', value: (row) => row.total.toNumber(), align: 'right', cell: (row) => formatMoney(row.total) },
  ]
  const invalidReportRows = invalidRange ? [] : undefined

  return (
    <>
      <ReportFilters filters={filters} companies={data.companies} branches={data.branches} onChange={onFiltersChange} />
      {invalidRange && <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">The start date must be on or before the end date.</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="GL net profit / (loss)" value={formatMoney(netProfit)} note="Posted revenue less cost of sales and operating expenses." icon={<LandmarkIcon className="size-5" />} />
        <MetricCard label="Trial balance difference" value={formatMoney(trialDifference)} note={`As of ${formatDate(filters.toDate)} · total debit less total credit.`} icon={<ScaleIcon className="size-5" />} />
        <MetricCard label="Open receivables" value={formatMoney(receivableTotal)} note={`${receivableRows.length} open booking balances as of period end.`} icon={<WalletIcon className="size-5" />} />
        <MetricCard label="Open payables" value={formatMoney(payableTotal)} note={`${payableRows.length} approved expense / receipt balances as of period end.`} icon={<ReceiptIcon className="size-5" />} />
      </div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Finance report groups">
        {[
          ['statements', 'GL statements'],
          ['subledgers', 'Receivables & payables'],
          ['management', 'Budget, expenses & payroll'],
        ].map(([key, title]) => (
          <Button key={key} role="tab" aria-selected={section === key} variant={section === key ? 'default' : 'outline'} size="sm" onClick={() => setSection(key)}>{title}</Button>
        ))}
      </div>
      {section === 'statements' && <>
        <Card>
          <CardHeader><CardTitle>Profit &amp; Loss</CardTitle><CardDescription>{formatDate(filters.fromDate)} – {formatDate(filters.toDate)} · posted and reversed journal vouchers only.</CardDescription></CardHeader>
          <CardContent>
            <div className="mb-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border p-3"><div className="text-sm text-muted-foreground">Revenue</div><div className="font-semibold">{formatMoney(revenue)}</div></div>
              <div className="rounded-lg border p-3"><div className="text-sm text-muted-foreground">Cost of sales + expenses</div><div className="font-semibold">{formatMoney(costOfSales.plus(operatingExpenses))}</div></div>
              <div className="rounded-lg border p-3"><div className="text-sm text-muted-foreground">Net profit / (loss)</div><div className="font-semibold">{formatMoney(netProfit)}</div></div>
            </div>
            <DataTable rows={invalidRange ? [] : pnlRows} columns={accountColumns} exportName="reports-profit-and-loss" searchPlaceholder="Search account or category…" emptyTitle="No P&L activity" emptyDescription="Post vouchers to revenue, direct-cost or expense accounts." />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Trial balance</CardTitle><CardDescription>Posted and reversed account balances as of {formatDate(filters.toDate)}.</CardDescription></CardHeader>
          <CardContent>
            <DataTable rows={trialRows} columns={trialColumns} exportName="reports-trial-balance" searchPlaceholder="Search account code or name…" emptyTitle="No trial-balance activity" emptyDescription="Posted voucher balances will appear here." />
            <div className="mt-4 flex flex-wrap justify-between gap-2 border-t pt-3 text-sm font-medium"><span>Debit {formatMoney(totalDebits)}</span><span>Credit {formatMoney(totalCredits)}</span><span className={trialDifference.greaterThan('0.01') ? 'text-destructive' : 'text-primary'}>{trialDifference.greaterThan('0.01') ? `Difference ${formatMoney(trialDifference)}` : 'Balanced'}</span></div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Balance sheet shortcut</CardTitle><CardDescription>Review account balances and current earnings using the accounting statement page.</CardDescription></CardHeader>
          <CardContent><Button nativeButton={false} variant="outline" render={<Link href="/accounting/balance-sheet" />}><LandmarkIcon data-icon="inline-start" />Open Balance Sheet</Button></CardContent>
        </Card>
      </>}
      {section === 'subledgers' && <>
        <Card>
          <CardHeader><CardTitle>Accounts receivable aging</CardTitle><CardDescription>Open booking charges net of advances and receipts through the selected end date. Aging uses each customer's configured credit days.</CardDescription></CardHeader>
          <CardContent><DataTable rows={invalidReportRows ?? receivableRows} columns={receivableColumns} exportName="reports-accounts-receivable" searchPlaceholder="Search booking or customer…" emptyTitle="No open receivables" emptyDescription="Open booking balances will appear here." /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Accounts payable</CardTitle><CardDescription>Approved expenses and posted goods receipts net of their linked settlements through the selected end date.</CardDescription></CardHeader>
          <CardContent><DataTable rows={invalidReportRows ?? payableRows} columns={payableColumns} exportName="reports-accounts-payable" searchPlaceholder="Search reference, supplier, source…" emptyTitle="No open payables" emptyDescription="Approved expenses and posted goods receipts with balances will appear here." /></CardContent>
        </Card>
      </>}
      {section === 'management' && <>
        <Card>
          <CardHeader><CardTitle>Approved budget vs actual</CardTitle><CardDescription>Actuals come from posted vouchers for the matching account, company, branch and month. Positive variance is favorable.</CardDescription></CardHeader>
          <CardContent><DataTable rows={invalidReportRows ?? budgetRows} columns={budgetColumns} exportName="reports-budget-vs-actual" searchPlaceholder="Search account or period…" emptyTitle="No approved budget allocations" emptyDescription="Approved budget allocations in the selected period will appear here." /></CardContent>
        </Card>
        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Approved expense summary</CardTitle><CardDescription>Approved subledger expenses by category in the selected date range; distinct from posted GL balances.</CardDescription></CardHeader>
            <CardContent><DataTable rows={invalidRange ? [] : expenseCategoryRows} columns={expenseColumns} exportName="reports-approved-expenses" emptyTitle="No approved expenses" emptyDescription="Approved expenses in this period will appear here." /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Paid payroll summary</CardTitle><CardDescription>Completed payroll runs are shown separately because payroll is not auto-posted to the GL.</CardDescription></CardHeader>
            <CardContent><DataTable rows={invalidRange ? [] : paidPayrollRows} columns={payrollColumns} exportName="reports-paid-payroll" searchPlaceholder="Search payroll run or branch…" emptyTitle="No paid payroll runs" emptyDescription="Payroll runs marked as paid in this period will appear here." /></CardContent>
          </Card>
        </div>
      </>}
      <p className="text-xs text-muted-foreground">Subledger balances are operational source reports, not GL balances. To reconcile, post the corresponding journals in Accounting; the report center does not create accounting entries.</p>
    </>
  )
}

export function ReportsPages({ pageKey }: { pageKey: ReportsPageKey }) {
  const data = useReportData()
  const canView = usePermission(`reports.${pageKey}.view`)
  const [filters, setFilters] = useState<ReportFilters>(() => ({
    companyId: initialCompanyId(data.user?.defaultCompanyId, data.companies),
    branchId: 'all',
    fromDate: `${DEMO_TODAY.slice(0, 4)}-01-01`,
    toDate: DEMO_TODAY,
  }))
  const page = pageInfo[pageKey]

  if (!canView) return <ReportShell pageKey={pageKey}><AccessDenied /></ReportShell>
  let content: ReactNode
  if (pageKey === 'report-center') content = <ReportCenter filters={filters} onFiltersChange={setFilters} data={data} />
  else if (pageKey === 'executive-reports') content = <ExecutiveReports filters={filters} onFiltersChange={setFilters} data={data} />
  else if (pageKey === 'operations-reports') content = <OperationsReports filters={filters} onFiltersChange={setFilters} data={data} />
  else content = <FinanceReports filters={filters} onFiltersChange={setFilters} data={data} />

  return <ReportShell pageKey={pageKey}>{content}<span className="sr-only">{page.title}</span></ReportShell>
}

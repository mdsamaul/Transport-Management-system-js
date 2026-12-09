'use client'

import Link from 'next/link'
import { useState, type FormEvent, type ReactNode } from 'react'
import Decimal from 'decimal.js'
import { Bar, CartesianGrid, ComposedChart, XAxis, YAxis } from 'recharts'
import {
  BarChart3Icon,
  CalendarDaysIcon,
  CheckCircle2Icon,
  CircleAlertIcon,
  ClipboardCheckIcon,
  FileTextIcon,
  PiggyBankIcon,
  PlusIcon,
  SendIcon,
  WalletIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column } from '@/components/erp/data-table'
import { PageHeader } from '@/components/erp/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser, usePermission } from '@/lib/auth/permissions'
import { canApproveWorkflow } from '@/lib/approvals'
import { useSession } from '@/lib/auth/session'
import { nextDocumentNumber, repositories, useEntityList } from '@/lib/data/repository'
import { DEMO_TODAY } from '@/lib/data/seed'
import type { AnnualBudget, BudgetMonthAllocation, BudgetWorkflowStatus, ChartOfAccount, JournalVoucher } from '@/lib/data/types'
import { formatBDT, formatBDTCompact, formatMonth, formatPercent, toDecimal } from '@/lib/format'

export type BudgetPageKey = 'budget-dashboard' | 'annual-budget' | 'budget-vs-actual' | 'forecasting'

const pageTitles: Record<BudgetPageKey, string> = {
  'budget-dashboard': 'Budget Dashboard',
  'annual-budget': 'Annual Budget',
  'budget-vs-actual': 'Budget vs Actual',
  forecasting: 'Forecasting',
}

const pageDescriptions: Record<BudgetPageKey, string> = {
  'budget-dashboard': 'Track approved budgets, posted actuals, favorable variance and pending approvals.',
  'annual-budget': 'Create account-level annual plans, allocate monthly amounts and manage their approval workflow.',
  'budget-vs-actual': 'Compare approved monthly and annual budgets with posted general-ledger actuals.',
  forecasting: 'Project year-end results using posted actuals to date and budget allocations for remaining months.',
}

const pageLinks: BudgetPageKey[] = ['budget-dashboard', 'annual-budget', 'budget-vs-actual', 'forecasting']
const chartConfig = {
  revenueBudget: { label: 'Revenue budget', color: 'var(--chart-1)' },
  revenueActual: { label: 'Revenue actual', color: 'var(--chart-2)' },
  costBudget: { label: 'Cost budget', color: 'var(--chart-3)' },
  costActual: { label: 'Cost actual', color: 'var(--chart-4)' },
} satisfies ChartConfig

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]'

interface BudgetMonthComparison {
  period: string
  budget: Decimal
  actual: Decimal
}

interface BudgetAnalysis {
  id: string
  budget: AnnualBudget
  account: ChartOfAccount
  branchName: string
  annualBudget: Decimal
  annualActual: Decimal
  budgetToDate: Decimal
  actualToDate: Decimal
  remainingPlan: Decimal
  yearEndForecast: Decimal
  favorableVariance: Decimal
  ytdFavorableVariance: Decimal
  forecastFavorableVariance: Decimal
  monthly: BudgetMonthComparison[]
}

interface BudgetDraft {
  companyId: string
  branchId: string
  fiscalYearStart: string
  accountId: string
  department: string
  monthlyAllocations: BudgetMonthAllocation[]
  notes: string
}

function fiscalYearStart(date: string) {
  const [year, month] = date.split('-').map(Number)
  return month >= 7 ? year : year - 1
}

function fiscalYearLabel(year: number) {
  return `FY ${year}-${String(year + 1).slice(-2)}`
}

function fiscalPeriods(year: number) {
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(year, 6 + index, 1)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
  })
}

function formatMoney(value: Decimal.Value) {
  return formatBDT(value, { decimals: 0 })
}

function isBudgetAccount(account: ChartOfAccount) {
  return account.isActive && ['revenue', 'cost-of-sales', 'expense'].includes(account.category)
}

function isRevenueAccount(account: ChartOfAccount) {
  return account.category === 'revenue'
}

function favorableVariance(account: ChartOfAccount, budget: Decimal, actual: Decimal) {
  return isRevenueAccount(account) ? actual.minus(budget) : budget.minus(actual)
}

function actualForPeriod(
  budget: AnnualBudget,
  account: ChartOfAccount,
  vouchers: JournalVoucher[],
  period: string,
  asOfDate?: string,
) {
  let debit = new Decimal(0)
  let credit = new Decimal(0)
  for (const voucher of vouchers) {
    if (
      voucher.voucherStatus !== 'posted' ||
      voucher.companyId !== budget.companyId ||
      voucher.branchId !== budget.branchId ||
      !voucher.voucherDate.startsWith(period) ||
      (asOfDate && voucher.voucherDate > asOfDate)
    ) continue
    for (const line of voucher.lines) {
      if (line.accountId !== account.id) continue
      debit = debit.plus(toDecimal(line.debit))
      credit = credit.plus(toDecimal(line.credit))
    }
  }
  return isRevenueAccount(account) ? credit.minus(debit) : debit.minus(credit)
}

function analyzeBudget(
  budget: AnnualBudget,
  account: ChartOfAccount,
  branchName: string,
  vouchers: JournalVoucher[],
  asOfDate = DEMO_TODAY,
): BudgetAnalysis {
  const planByPeriod = new Map(budget.monthlyAllocations.map((item) => [item.period, toDecimal(item.amount)]))
  const currentPeriod = asOfDate.slice(0, 7)
  const monthly = fiscalPeriods(budget.fiscalYearStart).map((period) => ({
    period,
    budget: planByPeriod.get(period) ?? new Decimal(0),
    actual: actualForPeriod(budget, account, vouchers, period),
  }))
  const annualBudget = monthly.reduce((total, item) => total.plus(item.budget), new Decimal(0))
  const annualActual = monthly.reduce((total, item) => total.plus(item.actual), new Decimal(0))
  const budgetToDate = monthly
    .filter((item) => item.period <= currentPeriod)
    .reduce((total, item) => total.plus(item.budget), new Decimal(0))
  const actualToDate = monthly
    .filter((item) => item.period <= currentPeriod)
    .reduce((total, item) => total.plus(actualForPeriod(budget, account, vouchers, item.period, asOfDate)), new Decimal(0))
  const futurePlan = monthly
    .filter((item) => item.period > currentPeriod)
    .reduce((total, item) => total.plus(item.budget), new Decimal(0))
  const currentMonthPlan = monthly.find((item) => item.period === currentPeriod)?.budget ?? new Decimal(0)
  const currentMonthActual = actualForPeriod(budget, account, vouchers, currentPeriod, asOfDate)
  const currentMonthRemainingPlan = Decimal.max(currentMonthPlan.minus(currentMonthActual), 0)
  const remainingPlan = futurePlan.plus(currentMonthRemainingPlan)
  const yearEndForecast = budget.fiscalYearStart < fiscalYearStart(asOfDate)
    ? annualActual
    : budget.fiscalYearStart > fiscalYearStart(asOfDate)
      ? annualBudget
      : actualToDate.plus(remainingPlan)
  return {
    id: budget.id,
    budget,
    account,
    branchName,
    annualBudget,
    annualActual,
    budgetToDate,
    actualToDate,
    remainingPlan,
    yearEndForecast,
    favorableVariance: favorableVariance(account, annualBudget, annualActual),
    ytdFavorableVariance: favorableVariance(account, budgetToDate, actualToDate),
    forecastFavorableVariance: favorableVariance(account, annualBudget, yearEndForecast),
    monthly,
  }
}

function createDraft(companyId: string, branchId: string, fiscalYear: number): BudgetDraft {
  return {
    companyId,
    branchId,
    fiscalYearStart: String(fiscalYear),
    accountId: '',
    department: '',
    monthlyAllocations: fiscalPeriods(fiscalYear).map((period) => ({ period, amount: '' })),
    notes: '',
  }
}

function visibleCompanyRecords<T extends { companyId?: string }>(records: T[], userCompanyIds?: string[]) {
  if (!userCompanyIds?.length) return records
  return records.filter((record) => !record.companyId || userCompanyIds.includes(record.companyId))
}

function statusVariant(status: BudgetWorkflowStatus): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (status === 'approved') return 'default'
  if (status === 'rejected') return 'destructive'
  if (status === 'draft') return 'secondary'
  return 'outline'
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
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} required={required} className={selectClassName}>
        {!required && <option value="">Select {label.toLowerCase()}</option>}
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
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

function ModuleHeader({ pageKey }: { pageKey: BudgetPageKey }) {
  return (
    <>
      <PageHeader
        title={pageTitles[pageKey]}
        description={pageDescriptions[pageKey]}
        breadcrumbs={[
          { label: 'Finance', href: '/accounting/profit-loss' },
          { label: 'Budget', href: '/budget/budget-dashboard' },
          { label: pageTitles[pageKey] },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            {pageKey !== 'annual-budget' && <Button nativeButton={false} render={<Link href="/budget/annual-budget" />}><PlusIcon data-icon="inline-start" />Annual Budget</Button>}
            <Button nativeButton={false} variant="outline" render={<Link href="/accounting/profit-loss" />}>Profit &amp; Loss</Button>
          </div>
        }
      />
      <nav aria-label="Budget pages" className="flex flex-wrap gap-2">
        {pageLinks.map((key) => (
          <Button
            key={key}
            nativeButton={false}
            size="sm"
            variant={key === pageKey ? 'default' : 'outline'}
            aria-current={key === pageKey ? 'page' : undefined}
            render={<Link href={`/budget/${key}`} />}
          >
            {pageTitles[key]}
          </Button>
        ))}
      </nav>
    </>
  )
}

function ScopeFilters({
  companies,
  branches,
  companyId,
  branchId,
  fiscalYear,
  years,
  onCompanyChange,
  onBranchChange,
  onYearChange,
}: {
  companies: Array<{ id: string; name: string }>
  branches: Array<{ id: string; name: string }>
  companyId: string
  branchId: string
  fiscalYear: number
  years: number[]
  onCompanyChange: (value: string) => void
  onBranchChange: (value: string) => void
  onYearChange: (value: number) => void
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><CalendarDaysIcon className="size-4" />Budget scope</CardTitle>
        <CardDescription>Actuals include posted vouchers only. Choose a company, branch and Bangladesh fiscal year (July–June).</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <SelectField
          id="budget-company"
          label="Company"
          value={companyId}
          onChange={onCompanyChange}
          options={[
            ...(companies.length > 1 ? [{ value: 'all', label: 'All companies' }] : []),
            ...companies.map((company) => ({ value: company.id, label: company.name })),
          ]}
        />
        <SelectField
          id="budget-branch"
          label="Branch"
          value={branchId}
          onChange={onBranchChange}
          options={[
            { value: 'all', label: 'All branches' },
            ...branches.map((branch) => ({ value: branch.id, label: branch.name })),
          ]}
        />
        <SelectField
          id="budget-year"
          label="Fiscal year"
          value={String(fiscalYear)}
          onChange={(value) => onYearChange(Number(value))}
          options={years.map((year) => ({ value: String(year), label: fiscalYearLabel(year) }))}
          required
        />
      </CardContent>
    </Card>
  )
}

function comparisonChartRows(analyses: BudgetAnalysis[]) {
  const periods = fiscalPeriods(analyses[0]?.budget.fiscalYearStart ?? fiscalYearStart(DEMO_TODAY))
  return periods.map((period) => {
    const values = analyses.reduce((totals, analysis) => {
      const month = analysis.monthly.find((item) => item.period === period)
      if (!month) return totals
      if (isRevenueAccount(analysis.account)) {
        totals.revenueBudget = totals.revenueBudget.plus(month.budget)
        totals.revenueActual = totals.revenueActual.plus(month.actual)
      } else {
        totals.costBudget = totals.costBudget.plus(month.budget)
        totals.costActual = totals.costActual.plus(month.actual)
      }
      return totals
    }, {
      revenueBudget: new Decimal(0),
      revenueActual: new Decimal(0),
      costBudget: new Decimal(0),
      costActual: new Decimal(0),
    })
    return {
      period,
      revenueBudget: values.revenueBudget.toNumber(),
      revenueActual: values.revenueActual.toNumber(),
      costBudget: values.costBudget.toNumber(),
      costActual: values.costActual.toNumber(),
    }
  })
}

function BudgetChart({ analyses, title }: { analyses: BudgetAnalysis[]; title: string }) {
  const rows = comparisonChartRows(analyses)
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle><CardDescription>Revenue and cost accounts are shown separately to preserve variance direction.</CardDescription></CardHeader>
      <CardContent>
        {analyses.length ? (
          <ChartContainer config={chartConfig} className="aspect-auto h-72 w-full">
            <ComposedChart data={rows} margin={{ left: 8, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="period" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(value: string) => formatMonth(value).split('-')[0]} />
              <YAxis tickLine={false} axisLine={false} width={78} tickFormatter={(value: number) => formatBDTCompact(value)} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, payload) => formatMonth(String(payload?.[0]?.payload?.period ?? ''))} formatter={(value, name) => <span className="font-mono">{formatMoney(Number(value))} · {chartConfig[name as keyof typeof chartConfig]?.label}</span>} />} />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar dataKey="revenueBudget" fill="var(--color-revenueBudget)" maxBarSize={20} radius={[3, 3, 0, 0]} />
              <Bar dataKey="revenueActual" fill="var(--color-revenueActual)" maxBarSize={20} radius={[3, 3, 0, 0]} />
              <Bar dataKey="costBudget" fill="var(--color-costBudget)" maxBarSize={20} radius={[3, 3, 0, 0]} />
              <Bar dataKey="costActual" fill="var(--color-costActual)" maxBarSize={20} radius={[3, 3, 0, 0]} />
            </ComposedChart>
          </ChartContainer>
        ) : <p className="py-12 text-center text-sm text-muted-foreground">No approved budget lines are available for this scope.</p>}
      </CardContent>
    </Card>
  )
}

function BudgetDashboard({
  analyses,
  allBudgets,
  branchNames,
}: {
  analyses: BudgetAnalysis[]
  allBudgets: AnnualBudget[]
  branchNames: Map<string, string>
}) {
  const revenueRows = analyses.filter((row) => isRevenueAccount(row.account))
  const costRows = analyses.filter((row) => !isRevenueAccount(row.account))
  const revenuePlan = revenueRows.reduce((total, row) => total.plus(row.annualBudget), new Decimal(0))
  const revenueActual = revenueRows.reduce((total, row) => total.plus(row.actualToDate), new Decimal(0))
  const costPlan = costRows.reduce((total, row) => total.plus(row.annualBudget), new Decimal(0))
  const costActual = costRows.reduce((total, row) => total.plus(row.actualToDate), new Decimal(0))
  const favorable = analyses.reduce((total, row) => total.plus(row.ytdFavorableVariance), new Decimal(0))
  const waiting = allBudgets.filter((budget) => budget.budgetStatus === 'submitted').length
  const drafts = allBudgets.filter((budget) => budget.budgetStatus === 'draft' || budget.budgetStatus === 'rejected').length
  const branchTotals = new Map<string, { revenueBudget: Decimal; revenueActual: Decimal; costBudget: Decimal; costActual: Decimal; variance: Decimal; lines: number }>()
  for (const row of analyses) {
    const total = branchTotals.get(row.budget.branchId) ?? {
      revenueBudget: new Decimal(0),
      revenueActual: new Decimal(0),
      costBudget: new Decimal(0),
      costActual: new Decimal(0),
      variance: new Decimal(0),
      lines: 0,
    }
    if (isRevenueAccount(row.account)) {
      total.revenueBudget = total.revenueBudget.plus(row.budgetToDate)
      total.revenueActual = total.revenueActual.plus(row.actualToDate)
    } else {
      total.costBudget = total.costBudget.plus(row.budgetToDate)
      total.costActual = total.costActual.plus(row.actualToDate)
    }
    total.variance = total.variance.plus(row.ytdFavorableVariance)
    total.lines += 1
    branchTotals.set(row.budget.branchId, total)
  }
  const branchRows = [...branchTotals.entries()].map(([id, totals]) => ({
    id,
    name: branchNames.get(id) ?? 'Branch unavailable',
    ...totals,
  }))
  const columns: Column<(typeof branchRows)[number]>[] = [
    { key: 'name', header: 'Branch', value: (row) => row.name, sortable: true, cell: (row) => <span className="font-medium">{row.name}</span> },
    { key: 'revenueBudget', header: 'Revenue budget YTD', value: (row) => row.revenueBudget.toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(row.revenueBudget) },
    { key: 'revenueActual', header: 'Revenue actual YTD', value: (row) => row.revenueActual.toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(row.revenueActual) },
    { key: 'costBudget', header: 'Cost budget YTD', value: (row) => row.costBudget.toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(row.costBudget) },
    { key: 'costActual', header: 'Cost actual YTD', value: (row) => row.costActual.toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(row.costActual) },
    { key: 'variance', header: 'Favorable variance', value: (row) => row.variance.toNumber(), sortable: true, align: 'right', cell: (row) => <span className="font-medium">{formatMoney(row.variance)}</span> },
    { key: 'lines', header: 'Approved lines', value: (row) => row.lines, sortable: true, align: 'right', cell: (row) => row.lines },
  ]
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Revenue budget" value={formatMoney(revenuePlan)} note="Approved annual revenue plans." icon={<WalletIcon className="size-5" />} />
        <MetricCard label="Revenue actual YTD" value={formatMoney(revenueActual)} note="Posted revenue vouchers through today." icon={<BarChart3Icon className="size-5" />} />
        <MetricCard label="Cost budget" value={formatMoney(costPlan)} note="Approved cost-of-sales and expense plans." icon={<PiggyBankIcon className="size-5" />} />
        <MetricCard label="Cost actual YTD" value={formatMoney(costActual)} note="Posted cost and expense vouchers through today." icon={<FileTextIcon className="size-5" />} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <MetricCard label="Favorable variance YTD" value={formatMoney(favorable)} note="Revenue above plan plus costs below plan." icon={<CheckCircle2Icon className="size-5" />} />
        <MetricCard label="Awaiting approval" value={waiting.toLocaleString('en-BD')} note={`${drafts.toLocaleString('en-BD')} draft or rejected budget lines need attention.`} icon={<ClipboardCheckIcon className="size-5" />} />
      </div>
      <BudgetChart analyses={analyses} title="Monthly budget vs actual" />
      <Card>
        <CardHeader><CardTitle>Branch budget summary</CardTitle><CardDescription>Year-to-date actuals compared with approved monthly allocations.</CardDescription></CardHeader>
        <CardContent><DataTable rows={branchRows} columns={columns} exportName="budget-branch-summary" searchPlaceholder="Search branches" emptyTitle="No approved budgets" emptyDescription="Approve annual budget lines to see branch totals." /></CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">Approved operational expenses are not included until posted to the General Ledger. Draft and submitted budgets are excluded from actual variance reports.</p>
    </div>
  )
}

function AnnualBudgetPage({
  budgets,
  allBudgets,
  analyses,
  companies,
  branches,
  accounts,
  selectedCompanyId,
  selectedBranchId,
  fiscalYear,
  years,
  userName,
  canCreate,
  canEdit,
  canApprove,
  userRoleId,
  approvalRules,
}: {
  budgets: AnnualBudget[]
  allBudgets: AnnualBudget[]
  analyses: BudgetAnalysis[]
  companies: Array<{ id: string; name: string }>
  branches: ReturnType<typeof useEntityList<'branches'>>
  accounts: ChartOfAccount[]
  selectedCompanyId: string
  selectedBranchId: string
  fiscalYear: number
  years: number[]
  userName: string
  canCreate: boolean
  canEdit: boolean
  canApprove: boolean
  userRoleId?: string
  approvalRules: ReturnType<typeof useEntityList<'approvalMatrixRules'>>
}) {
  const defaultCompanyId = selectedCompanyId === 'all' ? companies[0]?.id ?? '' : selectedCompanyId
  const defaultBranchId = branches.find((branch) =>
    branch.companyId === defaultCompanyId && (selectedBranchId === 'all' || branch.id === selectedBranchId),
  )?.id ?? branches.find((branch) => branch.companyId === defaultCompanyId)?.id ?? ''
  const [draft, setDraft] = useState<BudgetDraft>(() => createDraft(defaultCompanyId, defaultBranchId, fiscalYear))
  const [editingId, setEditingId] = useState<string | null>(null)
  const [rejectingBudget, setRejectingBudget] = useState<AnnualBudget | null>(null)
  const [rejectionNote, setRejectionNote] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const availableBranches = branches.filter((branch) => branch.companyId === draft.companyId && branch.isActive)
  const availableAccounts = accounts.filter((account) => account.companyId === draft.companyId && isBudgetAccount(account))
  const monthlyTotal = draft.monthlyAllocations.reduce((total, item) => total.plus(toDecimal(item.amount)), new Decimal(0))
  const analysisByBudgetId = new Map(analyses.map((analysis) => [analysis.budget.id, analysis]))
  const allowedCompanyIds = new Set(companies.map((company) => company.id))

  const setDraftField = <K extends keyof BudgetDraft>(key: K, value: BudgetDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: '' }))
  }

  const resetForm = () => {
    setDraft(createDraft(defaultCompanyId, defaultBranchId, fiscalYear))
    setEditingId(null)
    setErrors({})
  }

  const validate = () => {
    const nextErrors: Record<string, string> = {}
    if (!allowedCompanyIds.has(draft.companyId)) nextErrors.companyId = 'Select an accessible company.'
    if (!availableBranches.some((branch) => branch.id === draft.branchId)) nextErrors.branchId = 'Select a branch in the chosen company.'
    const selectedAccount = accounts.find((account) => account.id === draft.accountId)
    if (!selectedAccount || selectedAccount.companyId !== draft.companyId || !isBudgetAccount(selectedAccount)) {
      nextErrors.accountId = 'Select a revenue, cost-of-sales or expense account for this company.'
    }
    if (!/^\d{4}$/.test(draft.fiscalYearStart) || !years.includes(Number(draft.fiscalYearStart))) {
      nextErrors.fiscalYearStart = 'Select a valid fiscal year.'
    }
    if (draft.monthlyAllocations.length !== 12 || draft.monthlyAllocations.some((item, index) =>
      item.period !== fiscalPeriods(Number(draft.fiscalYearStart))[index] ||
      (item.amount !== '' && !/^\d+(\.\d{1,2})?$/.test(item.amount)),
    )) {
      nextErrors.monthlyAllocations = 'Enter valid non-negative monthly amounts with up to two decimals.'
    }
    if (monthlyTotal.isZero()) nextErrors.monthlyAllocations = 'Enter a total annual budget greater than zero.'
    const duplicate = allBudgets.find((budget) =>
      budget.isActive &&
      budget.id !== editingId &&
      budget.companyId === draft.companyId &&
      budget.branchId === draft.branchId &&
      budget.fiscalYearStart === Number(draft.fiscalYearStart) &&
      budget.accountId === draft.accountId,
    )
    if (duplicate) nextErrors.accountId = `An active budget line already exists for ${duplicate.code}. Edit that line instead.`
    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const saveBudget = (nextStatus: 'draft' | 'submitted') => {
    if (nextStatus === 'draft' && !(editingId ? canEdit : canCreate)) {
      toast.error('You do not have permission to save this budget.')
      return
    }
    if (nextStatus === 'submitted' && !(editingId ? canEdit : canCreate)) {
      toast.error('You do not have permission to submit this budget.')
      return
    }
    if (!validate()) {
      toast.error('Review the highlighted budget details before saving.')
      return
    }
    const now = new Date().toISOString()
    const monthlyAllocations = draft.monthlyAllocations.map((item) => ({
      period: item.period,
      amount: toDecimal(item.amount).toFixed(2),
    }))
    const values = {
      companyId: draft.companyId,
      branchId: draft.branchId,
      fiscalYearStart: Number(draft.fiscalYearStart),
      accountId: draft.accountId,
      department: draft.department.trim(),
      annualAmount: monthlyTotal.toFixed(2),
      monthlyAllocations,
      budgetStatus: nextStatus,
      notes: draft.notes.trim(),
      status: nextStatus,
      submittedAt: nextStatus === 'submitted' ? now : undefined,
      reviewedAt: undefined,
      reviewedBy: undefined,
      rejectionNote: undefined,
    } as const
    const saved = editingId
      ? repositories.budgets.update(editingId, values)
      : repositories.budgets.create({
          ...values,
          code: nextDocumentNumber('BUD', new Date(), draft.companyId),
        })
    if (!saved) {
      toast.error('The budget could not be saved. Refresh the page and try again.')
      return
    }
    toast.success(nextStatus === 'submitted' ? `${saved.code} submitted for approval.` : `${saved.code} saved as a draft.`)
    resetForm()
  }

  const editBudget = (budget: AnnualBudget) => {
    if (!canEdit || !['draft', 'rejected'].includes(budget.budgetStatus)) return
    const periods = fiscalPeriods(budget.fiscalYearStart)
    const source = new Map(budget.monthlyAllocations.map((item) => [item.period, item.amount]))
    setDraft({
      companyId: budget.companyId,
      branchId: budget.branchId,
      fiscalYearStart: String(budget.fiscalYearStart),
      accountId: budget.accountId,
      department: budget.department,
      monthlyAllocations: periods.map((period) => ({ period, amount: source.get(period) ?? '' })),
      notes: budget.notes,
    })
    setEditingId(budget.id)
    setErrors({})
  }

  const approveBudget = (budget: AnnualBudget) => {
    if (!canApprove || budget.budgetStatus !== 'submitted' || !canApproveWorkflow(userRoleId, budget.companyId, 'annual-budget', budget.annualAmount, approvalRules)) {
      toast.error('You do not have permission to approve this budget.')
      return
    }
    const reviewedAt = new Date().toISOString()
    const updated = repositories.budgets.update(budget.id, {
      budgetStatus: 'approved',
      status: 'approved',
      reviewedAt,
      reviewedBy: userName,
      rejectionNote: undefined,
    })
    if (!updated) {
      toast.error('The budget could not be approved.')
      return
    }
    repositories.approvalDecisions.create({
      companyId: budget.companyId,
      branchId: budget.branchId,
      workflowType: 'annual-budget',
      targetId: budget.id,
      targetCode: budget.code,
      subject: `${budget.department || 'General'} · FY ${budget.fiscalYearStart}`,
      decision: 'approved',
      amount: budget.annualAmount,
      decidedBy: userName,
      decisionNote: 'Approved',
      decidedAt: reviewedAt,
    })
    toast.success(`${budget.code} approved.`)
  }

  const rejectBudget = () => {
    if (!rejectingBudget || !canApprove || !canApproveWorkflow(userRoleId, rejectingBudget.companyId, 'annual-budget', rejectingBudget.annualAmount, approvalRules) || !rejectionNote.trim()) {
      toast.error('Enter a reason before returning this budget.')
      return
    }
    const reviewedAt = new Date().toISOString()
    const updated = repositories.budgets.update(rejectingBudget.id, {
      budgetStatus: 'rejected',
      status: 'rejected',
      reviewedAt,
      reviewedBy: userName,
      rejectionNote: rejectionNote.trim(),
    })
    if (!updated) {
      toast.error('The budget could not be returned for revision.')
      return
    }
    repositories.approvalDecisions.create({
      companyId: rejectingBudget.companyId,
      branchId: rejectingBudget.branchId,
      workflowType: 'annual-budget',
      targetId: rejectingBudget.id,
      targetCode: rejectingBudget.code,
      subject: `${rejectingBudget.department || 'General'} · FY ${rejectingBudget.fiscalYearStart}`,
      decision: 'rejected',
      amount: rejectingBudget.annualAmount,
      decidedBy: userName,
      decisionNote: rejectionNote.trim(),
      decidedAt: reviewedAt,
    })
    toast.success(`${rejectingBudget.code} returned for revision.`)
    setRejectingBudget(null)
    setRejectionNote('')
  }

  const cancelBudget = (budget: AnnualBudget) => {
    if (!canEdit || !['draft', 'rejected'].includes(budget.budgetStatus)) return
    const updated = repositories.budgets.update(budget.id, {
      budgetStatus: 'cancelled',
      status: 'cancelled',
      isActive: false,
    })
    if (!updated) {
      toast.error('The draft budget could not be cancelled.')
      return
    }
    toast.success(`${budget.code} cancelled.`)
  }

  const columns: Column<AnnualBudget>[] = [
    { key: 'code', header: 'Budget ref', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'branch', header: 'Branch', value: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '', sortable: true, cell: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '—' },
    { key: 'account', header: 'Account', value: (row) => {
      const account = accounts.find((item) => item.id === row.accountId)
      return `${account?.accountCode ?? ''} ${account?.name ?? 'Account unavailable'}`
    }, sortable: true, cell: (row) => {
      const account = accounts.find((item) => item.id === row.accountId)
      return <div><span className="font-mono">{account?.accountCode ?? '—'}</span><p className="text-xs text-muted-foreground">{account?.name ?? 'Account unavailable'}</p></div>
    } },
    { key: 'department', header: 'Department', value: (row) => row.department, sortable: true, cell: (row) => row.department || '—' },
    { key: 'fiscalYear', header: 'Fiscal year', value: (row) => row.fiscalYearStart, sortable: true, cell: (row) => fiscalYearLabel(row.fiscalYearStart) },
    { key: 'annualBudget', header: 'Annual budget', value: (row) => Number(row.annualAmount), sortable: true, align: 'right', cell: (row) => <span className="font-medium">{formatMoney(row.annualAmount)}</span> },
    { key: 'actual', header: 'FY actual', value: (row) => analysisByBudgetId.get(row.id)?.annualActual.toNumber() ?? '', sortable: true, align: 'right', cell: (row) => {
      const analysis = analysisByBudgetId.get(row.id)
      return analysis ? formatMoney(analysis.annualActual) : '—'
    } },
    { key: 'status', header: 'Status', value: (row) => row.budgetStatus, cell: (row) => <div className="space-y-1"><Badge variant={statusVariant(row.budgetStatus)}>{row.budgetStatus}</Badge>{row.rejectionNote && <p className="max-w-48 text-xs text-destructive">{row.rejectionNote}</p>}</div> },
    { key: 'actions', header: 'Actions', cell: (row) => (
      <div className="flex flex-wrap gap-1">
        {canEdit && ['draft', 'rejected'].includes(row.budgetStatus) && <Button size="xs" variant="outline" onClick={() => editBudget(row)}>Edit</Button>}
        {canEdit && ['draft', 'rejected'].includes(row.budgetStatus) && <Button size="xs" onClick={() => {
          if (editingId === row.id) {
            toast.error('Save or cancel the open edit before submitting this line.')
            return
          }
          const updated = repositories.budgets.update(row.id, {
            budgetStatus: 'submitted',
            status: 'submitted',
            submittedAt: new Date().toISOString(),
            rejectionNote: undefined,
          })
          if (updated) toast.success(`${row.code} submitted for approval.`)
          else toast.error('The budget could not be submitted.')
        }}>Submit</Button>}
        {canApprove && canApproveWorkflow(userRoleId, row.companyId, 'annual-budget', row.annualAmount, approvalRules) && row.budgetStatus === 'submitted' && <Button size="xs" onClick={() => approveBudget(row)}>Approve</Button>}
        {canApprove && canApproveWorkflow(userRoleId, row.companyId, 'annual-budget', row.annualAmount, approvalRules) && row.budgetStatus === 'submitted' && <Button size="xs" variant="outline" onClick={() => {
          setRejectingBudget(row)
          setRejectionNote('')
        }}>Return</Button>}
        {canEdit && ['draft', 'rejected'].includes(row.budgetStatus) && <Button size="xs" variant="ghost" onClick={() => cancelBudget(row)}>Cancel</Button>}
      </div>
    ) },
  ]

  return (
    <div className="space-y-6">
      {(canCreate || canEdit) && (
        <Card id="budget-editor">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><PlusIcon className="size-4" />{editingId ? 'Edit annual budget line' : 'Create annual budget line'}</CardTitle>
            <CardDescription>Plan one general-ledger account per branch and fiscal year. The annual total is calculated from the 12 monthly allocations.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault()
              saveBudget('draft')
            }} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <SelectField id="budget-line-company" label="Company" required value={draft.companyId} onChange={(value) => {
                  const firstBranchId = branches.find((branch) => branch.companyId === value && branch.isActive)?.id ?? ''
                  setDraft((current) => ({ ...current, companyId: value, branchId: firstBranchId, accountId: '' }))
                  setErrors((current) => ({ ...current, companyId: '', branchId: '', accountId: '' }))
                }} options={companies.map((company) => ({ value: company.id, label: company.name }))} />
                <SelectField id="budget-line-branch" label="Branch" required value={draft.branchId} onChange={(value) => setDraftField('branchId', value)} options={availableBranches.map((branch) => ({ value: branch.id, label: branch.name }))} />
                <SelectField id="budget-line-year" label="Fiscal year" required value={draft.fiscalYearStart} onChange={(value) => {
                  const periods = fiscalPeriods(Number(value))
                  setDraft((current) => ({
                    ...current,
                    fiscalYearStart: value,
                    monthlyAllocations: periods.map((period, index) => ({ period, amount: current.monthlyAllocations[index]?.amount ?? '' })),
                  }))
                }} options={years.map((year) => ({ value: String(year), label: fiscalYearLabel(year) }))} />
                <SelectField id="budget-line-account" label="P&amp;L account" required value={draft.accountId} onChange={(value) => setDraftField('accountId', value)} options={availableAccounts.map((account) => ({ value: account.id, label: `${account.accountCode} · ${account.name} (${account.category.replace(/-/g, ' ')})` }))} />
                <div className="grid content-start gap-1.5">
                  <Label htmlFor="budget-line-department">Department / cost center</Label>
                  <Input id="budget-line-department" value={draft.department} onChange={(event) => setDraftField('department', event.target.value)} maxLength={100} placeholder="Optional" className="bg-background" />
                </div>
                <div className="grid content-start gap-1.5 sm:col-span-2 xl:col-span-3">
                  <Label htmlFor="budget-line-notes">Notes</Label>
                  <Input id="budget-line-notes" value={draft.notes} onChange={(event) => setDraftField('notes', event.target.value)} maxLength={500} placeholder="Planning assumptions or approval context" className="bg-background" />
                </div>
              </div>
              <div>
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                  <div><h3 className="font-semibold">Monthly allocation</h3><p className="text-sm text-muted-foreground">Fiscal year months run from July through June.</p></div>
                  <p className="text-sm font-semibold">Annual total: {formatMoney(monthlyTotal)}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                  {draft.monthlyAllocations.map((item, index) => (
                    <div className="grid gap-1.5" key={item.period}>
                      <Label htmlFor={`budget-month-${item.period}`}>{formatMonth(item.period)}</Label>
                      <Input
                        id={`budget-month-${item.period}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.amount}
                        onChange={(event) => {
                          const monthlyAllocations = draft.monthlyAllocations.map((allocation, allocationIndex) =>
                            allocationIndex === index ? { ...allocation, amount: event.target.value } : allocation,
                          )
                          setDraftField('monthlyAllocations', monthlyAllocations)
                        }}
                        aria-invalid={Boolean(errors.monthlyAllocations)}
                        className="bg-background"
                      />
                    </div>
                  ))}
                </div>
                {(errors.monthlyAllocations || errors.companyId || errors.branchId || errors.accountId || errors.fiscalYearStart) && (
                  <p role="alert" className="mt-3 text-sm text-destructive">
                    {[errors.companyId, errors.branchId, errors.fiscalYearStart, errors.accountId, errors.monthlyAllocations].filter(Boolean).join(' ')}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={editingId ? !canEdit : !canCreate}><PiggyBankIcon data-icon="inline-start" />{editingId ? 'Save draft' : 'Save as draft'}</Button>
                <Button type="button" variant="outline" disabled={editingId ? !canEdit : !canCreate} onClick={() => saveBudget('submitted')}><SendIcon data-icon="inline-start" />Submit for approval</Button>
                {editingId && <Button type="button" variant="ghost" onClick={resetForm}>Cancel editing</Button>}
              </div>
            </form>
          </CardContent>
        </Card>
      )}
      {!canCreate && !canEdit && (
        <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
          {canApprove ? 'You can review submitted budgets, but cannot create or edit budget lines.' : 'You have read-only access to annual budgets.'}
        </p>
      )}
      {rejectingBudget && (
        <Card>
          <CardHeader><CardTitle>Return {rejectingBudget.code} for revision</CardTitle><CardDescription>Provide a reason so the budget owner can correct and resubmit it.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <Textarea value={rejectionNote} onChange={(event) => setRejectionNote(event.target.value)} maxLength={500} placeholder="Explain what needs to change" aria-label="Reason for returning budget" />
            <div className="flex gap-2">
              <Button onClick={rejectBudget} disabled={!rejectionNote.trim()}>Return for revision</Button>
              <Button variant="outline" onClick={() => setRejectingBudget(null)}>Keep submitted</Button>
            </div>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader><CardTitle>Annual budget register</CardTitle><CardDescription>Draft, submitted, approved and returned budget lines for the selected scope.</CardDescription></CardHeader>
        <CardContent>
          <DataTable rows={budgets} columns={columns} exportName="annual-budget-register" searchPlaceholder="Search account, branch, department or status" emptyTitle="No budget lines yet" emptyDescription="Create a budget line above, allocate the fiscal year by month, then submit it for approval." />
        </CardContent>
      </Card>
    </div>
  )
}

function BudgetVsActual({ analyses }: { analyses: BudgetAnalysis[] }) {
  const revenueRows = analyses.filter((row) => isRevenueAccount(row.account))
  const costRows = analyses.filter((row) => !isRevenueAccount(row.account))
  const revenueBudget = revenueRows.reduce((total, row) => total.plus(row.annualBudget), new Decimal(0))
  const revenueActual = revenueRows.reduce((total, row) => total.plus(row.annualActual), new Decimal(0))
  const costBudget = costRows.reduce((total, row) => total.plus(row.annualBudget), new Decimal(0))
  const costActual = costRows.reduce((total, row) => total.plus(row.annualActual), new Decimal(0))
  const variance = analyses.reduce((total, row) => total.plus(row.favorableVariance), new Decimal(0))
  const columns: Column<BudgetAnalysis>[] = [
    { key: 'account', header: 'Budget line', value: (row) => `${row.account.accountCode} ${row.account.name} ${row.budget.department}`, sortable: true, cell: (row) => <div><span className="font-mono font-medium">{row.account.accountCode}</span><p className="font-medium">{row.account.name}</p><p className="text-xs text-muted-foreground">{row.budget.department || 'No department'}</p></div> },
    { key: 'branch', header: 'Branch', value: (row) => row.branchName, sortable: true, cell: (row) => row.branchName },
    { key: 'category', header: 'Account type', value: (row) => row.account.category, sortable: true, cell: (row) => row.account.category.replace(/-/g, ' ') },
    { key: 'budget', header: 'FY budget', value: (row) => row.annualBudget.toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(row.annualBudget) },
    { key: 'actual', header: 'FY actual', value: (row) => row.annualActual.toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(row.annualActual) },
    { key: 'variance', header: 'Favorable variance', value: (row) => row.favorableVariance.toNumber(), sortable: true, align: 'right', cell: (row) => <span className={row.favorableVariance.isNegative() ? 'font-medium text-destructive' : 'font-medium'}>{formatMoney(row.favorableVariance)}</span> },
    { key: 'attainment', header: 'Budget used / attained', value: (row) => row.annualBudget.isZero() ? 0 : row.annualActual.div(row.annualBudget).times(100).toNumber(), sortable: true, align: 'right', cell: (row) => row.annualBudget.isZero() ? '—' : formatPercent(row.annualActual.div(row.annualBudget).times(100), 1) },
  ]
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Revenue budget" value={formatMoney(revenueBudget)} note="Approved annual revenue lines." icon={<WalletIcon className="size-5" />} />
        <MetricCard label="Revenue actual" value={formatMoney(revenueActual)} note="Posted GL actuals in the fiscal year." icon={<BarChart3Icon className="size-5" />} />
        <MetricCard label="Cost budget" value={formatMoney(costBudget)} note="Approved direct-cost and expense lines." icon={<PiggyBankIcon className="size-5" />} />
        <MetricCard label="Cost actual" value={formatMoney(costActual)} note="Posted direct-cost and expense actuals." icon={<FileTextIcon className="size-5" />} />
      </div>
      <MetricCard label="Favorable variance" value={formatMoney(variance)} note="Revenue actual less budget, plus cost budget less actual." icon={<CheckCircle2Icon className="size-5" />} />
      <BudgetChart analyses={analyses} title="Monthly budget and actual" />
      <Card>
        <CardHeader><CardTitle>Budget vs actual detail</CardTitle><CardDescription>Variance is favorable when revenue exceeds budget or costs are below budget.</CardDescription></CardHeader>
        <CardContent><DataTable rows={analyses} columns={columns} exportName="budget-vs-actual" searchPlaceholder="Search account, branch or department" emptyTitle="No approved budgets for comparison" emptyDescription="Approved annual budget lines and posted voucher activity will appear here." /></CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">Annual actuals are calculated from posted journal voucher lines for the budget account and branch. Reversed vouchers are excluded; their posted reversal entries are included.</p>
    </div>
  )
}

function ForecastingPage({ analyses }: { analyses: BudgetAnalysis[] }) {
  const revenueRows = analyses.filter((row) => isRevenueAccount(row.account))
  const costRows = analyses.filter((row) => !isRevenueAccount(row.account))
  const revenueForecast = revenueRows.reduce((total, row) => total.plus(row.yearEndForecast), new Decimal(0))
  const costForecast = costRows.reduce((total, row) => total.plus(row.yearEndForecast), new Decimal(0))
  const revenueBudget = revenueRows.reduce((total, row) => total.plus(row.annualBudget), new Decimal(0))
  const costBudget = costRows.reduce((total, row) => total.plus(row.annualBudget), new Decimal(0))
  const favorable = analyses.reduce((total, row) => total.plus(row.forecastFavorableVariance), new Decimal(0))
  const columns: Column<BudgetAnalysis>[] = [
    { key: 'account', header: 'Budget line', value: (row) => `${row.account.accountCode} ${row.account.name} ${row.budget.department}`, sortable: true, cell: (row) => <div><span className="font-mono font-medium">{row.account.accountCode}</span><p className="font-medium">{row.account.name}</p><p className="text-xs text-muted-foreground">{row.budget.department || 'No department'}</p></div> },
    { key: 'branch', header: 'Branch', value: (row) => row.branchName, sortable: true, cell: (row) => row.branchName },
    { key: 'annualBudget', header: 'Annual budget', value: (row) => row.annualBudget.toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(row.annualBudget) },
    { key: 'actualToDate', header: 'Actual to date', value: (row) => row.actualToDate.toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(row.actualToDate) },
    { key: 'remainingPlan', header: 'Remaining plan', value: (row) => row.remainingPlan.toNumber(), sortable: true, align: 'right', cell: (row) => formatMoney(row.remainingPlan) },
    { key: 'forecast', header: 'Year-end forecast', value: (row) => row.yearEndForecast.toNumber(), sortable: true, align: 'right', cell: (row) => <span className="font-medium">{formatMoney(row.yearEndForecast)}</span> },
    { key: 'variance', header: 'Forecast variance', value: (row) => row.forecastFavorableVariance.toNumber(), sortable: true, align: 'right', cell: (row) => <span className={row.forecastFavorableVariance.isNegative() ? 'font-medium text-destructive' : 'font-medium'}>{formatMoney(row.forecastFavorableVariance)}</span> },
  ]
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Revenue plan" value={formatMoney(revenueBudget)} note="Approved annual revenue budgets." icon={<WalletIcon className="size-5" />} />
        <MetricCard label="Revenue forecast" value={formatMoney(revenueForecast)} note="Posted actuals to date plus remaining plan." icon={<BarChart3Icon className="size-5" />} />
        <MetricCard label="Cost plan" value={formatMoney(costBudget)} note="Approved direct-cost and expense budgets." icon={<PiggyBankIcon className="size-5" />} />
        <MetricCard label="Cost forecast" value={formatMoney(costForecast)} note="Posted actuals to date plus remaining plan." icon={<CircleAlertIcon className="size-5" />} />
      </div>
      <MetricCard label="Forecast favorable variance" value={formatMoney(favorable)} note="Revenue forecast above plan and cost forecast below plan are favorable." icon={<CheckCircle2Icon className="size-5" />} />
      <BudgetChart analyses={analyses} title="Budget phasing by fiscal month" />
      <Card>
        <CardHeader><CardTitle>Plan-based year-end outlook</CardTitle><CardDescription>Forecast uses posted vouchers through {DEMO_TODAY}, then planned allocations for remaining fiscal months. It is not a run-rate extrapolation.</CardDescription></CardHeader>
        <CardContent><DataTable rows={analyses} columns={columns} exportName="budget-forecast" searchPlaceholder="Search account, branch or department" emptyTitle="No approved budgets to forecast" emptyDescription="Approve annual budget lines to see the year-end outlook." /></CardContent>
      </Card>
    </div>
  )
}

export function BudgetPages({ pageKey }: { pageKey: BudgetPageKey }) {
  const { user } = useCurrentUser()
  const activeCompanyId = useSession((state) => state.activeCompanyId)
  const activeBranchId = useSession((state) => state.activeBranchId)
  const companies = useEntityList('companies').filter((company) =>
    (!user?.companyIds.length || user.companyIds.includes(company.id)) && company.isActive,
  )
  const branches = visibleCompanyRecords(useEntityList('branches'), user?.companyIds).filter((branch) => branch.isActive)
  const accounts = visibleCompanyRecords(useEntityList('chartOfAccounts'), user?.companyIds)
  const budgets = visibleCompanyRecords(useEntityList('budgets'), user?.companyIds)
  const vouchers = visibleCompanyRecords(useEntityList('journalVouchers'), user?.companyIds)
  const [companyOverride, setCompanyOverride] = useState<string | null>(null)
  const [branchOverride, setBranchOverride] = useState<string | null>(null)
  const [fiscalYear, setFiscalYear] = useState(() => fiscalYearStart(DEMO_TODAY))
  const defaultCompany = activeCompanyId && companies.some((company) => company.id === activeCompanyId)
    ? activeCompanyId
    : user?.defaultCompanyId && companies.some((company) => company.id === user.defaultCompanyId)
      ? user.defaultCompanyId
      : companies[0]?.id ?? 'all'
  const companyId = companyOverride && (companyOverride === 'all' || companies.some((company) => company.id === companyOverride))
    ? companyOverride
    : defaultCompany
  const branchesInScope = branches.filter((branch) => companyId === 'all' || branch.companyId === companyId)
  const defaultBranch = activeBranchId !== 'all' && branchesInScope.some((branch) => branch.id === activeBranchId)
    ? activeBranchId
    : 'all'
  const branchId = branchOverride && (branchOverride === 'all' || branchesInScope.some((branch) => branch.id === branchOverride))
    ? branchOverride
    : defaultBranch
  const currentYear = fiscalYearStart(DEMO_TODAY)
  const years = [...new Set([
    currentYear - 2,
    currentYear - 1,
    currentYear,
    currentYear + 1,
    currentYear + 2,
    ...budgets.map((budget) => budget.fiscalYearStart),
  ])].sort((a, b) => a - b)
  const fiscalYearBudgets = budgets.filter((budget) =>
    budget.isActive &&
    budget.budgetStatus !== 'cancelled' &&
    budget.fiscalYearStart === fiscalYear &&
    (companyId === 'all' || budget.companyId === companyId) &&
    (branchId === 'all' || budget.branchId === branchId),
  )
  const reportBudgets = fiscalYearBudgets.filter((budget) => budget.budgetStatus === 'approved')
  const branchNames = new Map(branches.map((branch) => [branch.id, branch.name]))
  const accountsById = new Map(accounts.map((account) => [account.id, account]))
  const analyses = reportBudgets.flatMap((budget) => {
    const account = accountsById.get(budget.accountId)
    if (!account || !isBudgetAccount(account)) return []
    return [analyzeBudget(budget, account, branchNames.get(budget.branchId) ?? 'Branch unavailable', vouchers)]
  })
  const pendingBudgets = fiscalYearBudgets.filter((budget) => budget.budgetStatus === 'submitted')
  const canCreate = usePermission('budget.annual-budget.create')
  const canEdit = usePermission('budget.annual-budget.edit')
  const canApprove = usePermission('budget.annual-budget.approve')
  const userName = user?.name ?? 'Current user'
  const approvalRules = useEntityList('approvalMatrixRules')

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <ModuleHeader pageKey={pageKey} />
      <ScopeFilters
        companies={companies}
        branches={branchesInScope}
        companyId={companyId}
        branchId={branchId}
        fiscalYear={fiscalYear}
        years={years}
        onCompanyChange={(value) => {
          setCompanyOverride(value)
          setBranchOverride('all')
        }}
        onBranchChange={setBranchOverride}
        onYearChange={setFiscalYear}
      />
      {pageKey === 'budget-dashboard' ? (
        <BudgetDashboard analyses={analyses} allBudgets={fiscalYearBudgets} branchNames={branchNames} />
      ) : pageKey === 'annual-budget' ? (
        <AnnualBudgetPage
          budgets={fiscalYearBudgets}
          allBudgets={budgets}
          analyses={analyses}
          companies={companies}
          branches={branches}
          accounts={accounts}
          selectedCompanyId={companyId}
          selectedBranchId={branchId}
          fiscalYear={fiscalYear}
          years={years}
          userName={userName}
          canCreate={canCreate}
          canEdit={canEdit}
          canApprove={canApprove}
          userRoleId={user?.roleId}
          approvalRules={approvalRules}
        />
      ) : pageKey === 'budget-vs-actual' ? (
        <BudgetVsActual analyses={analyses} />
      ) : (
        <ForecastingPage analyses={analyses} />
      )}
      {pageKey === 'budget-dashboard' && pendingBudgets.length > 0 && (
        <p className="text-xs text-muted-foreground">{pendingBudgets.length} budget line(s) await approval. Open Annual Budget to review them.</p>
      )}
    </div>
  )
}

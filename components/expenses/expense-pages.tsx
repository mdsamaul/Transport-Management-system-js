'use client'

import Link from 'next/link'
import { useState } from 'react'
import Decimal from 'decimal.js'
import {
  ArrowDownToLineIcon,
  CheckCircle2Icon,
  ClipboardListIcon,
  PackageCheckIcon,
  PlusIcon,
  ReceiptIcon,
  TruckIcon,
  WalletIcon,
  XCircleIcon,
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
import { useCurrentUser, usePermission } from '@/lib/auth/permissions'
import { canApproveWorkflow } from '@/lib/approvals'
import { nextDocumentNumber, repositories, useEntityList } from '@/lib/data/repository'
import type {
  Expense,
  ExpenseAllocation,
  ExpenseCostCenter,
  ExpensePaymentMethod,
  ExpenseSettlement,
} from '@/lib/data/types'

const categories = [
  'Fuel',
  'Toll & ferry',
  'Vehicle maintenance',
  'Driver & crew',
  'Loading & unloading',
  'Accommodation',
  'Meals',
  'Office supplies',
  'Communication',
  'Insurance',
  'Other',
]

const paymentMethods: ExpensePaymentMethod[] = ['Cash', 'Bank transfer', 'Mobile banking', 'Card']
const costCenters: ExpenseCostCenter[] = ['Trip', 'Vehicle', 'Branch', 'Overhead']

type ExpenseDraft = {
  companyId: string
  branchId: string
  expenseDate: string
  category: string
  payee: string
  description: string
  amount: string
  paymentMethod: ExpensePaymentMethod
  reference: string
  vehicleOrTrip: string
}

function today() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function formatMoney(value: Decimal | string | number) {
  const amount = value instanceof Decimal ? value.toNumber() : Number(value)
  return `৳${amount.toLocaleString('en-BD', { maximumFractionDigits: 2 })}`
}

function formatDate(value: string) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium' }).format(new Date(`${value}T00:00:00`))
}

function getExpenseBalance(expense: Expense, settlements: ExpenseSettlement[]) {
  const settled = settlements
    .filter((settlement) => settlement.expenseId === expense.id)
    .reduce((total, settlement) => total.plus(settlement.amount), new Decimal(0))
  const balance = new Decimal(expense.amount).minus(settled)
  return balance.greaterThan(0) ? balance : new Decimal(0)
}

function getAllocatedAmount(expense: Expense, allocations: ExpenseAllocation[]) {
  return allocations
    .filter((allocation) => allocation.expenseId === expense.id)
    .reduce((total, allocation) => total.plus(allocation.amount), new Decimal(0))
}

function getAllocationBalance(expense: Expense, allocations: ExpenseAllocation[]) {
  const balance = new Decimal(expense.amount).minus(getAllocatedAmount(expense, allocations))
  return balance.greaterThan(0) ? balance : new Decimal(0)
}

function createExpenseDraft(companyId: string, branchId: string, paymentMethod: ExpensePaymentMethod = 'Cash'): ExpenseDraft {
  return {
    companyId,
    branchId,
    expenseDate: today(),
    category: categories[0],
    payee: '',
    description: '',
    amount: '',
    paymentMethod,
    reference: '',
    vehicleOrTrip: '',
  }
}

function ExpenseField({
  id,
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  min,
  step,
  error,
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
  error?: string
  required?: boolean
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        min={min}
        step={step}
        aria-invalid={Boolean(error)}
        className="bg-background"
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

function ExpenseSelect({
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
      <Label htmlFor={id}>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

function ExpenseStatus({ status }: { status: string }) {
  const variant = status === 'rejected' ? 'destructive' : status === 'draft' ? 'secondary' : 'outline'
  const color =
    status === 'approved'
      ? 'border-success/30 bg-success/10 text-success'
      : status === 'pending'
        ? 'border-warning/30 bg-warning/10 text-warning'
        : ''
  const label = status === 'pending' ? 'Awaiting approval' : status.charAt(0).toUpperCase() + status.slice(1)
  return <Badge variant={variant} className={color}>{label}</Badge>
}

function SummaryCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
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

function expenseColumns(branches: ReturnType<typeof useEntityList<'branches'>>): Column<Expense>[] {
  return [
    { key: 'code', header: 'Expense ref', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'date', header: 'Date', value: (row) => row.expenseDate, sortable: true, cell: (row) => formatDate(row.expenseDate) },
    { key: 'category', header: 'Category', value: (row) => row.category, sortable: true, cell: (row) => row.category },
    { key: 'payee', header: 'Payee / details', value: (row) => `${row.payee} ${row.description} ${row.vehicleOrTrip}`, sortable: true, cell: (row) => <div><p className="font-medium">{row.payee}</p><p className="max-w-md truncate text-xs text-muted-foreground">{row.description || row.vehicleOrTrip || '—'}</p></div> },
    { key: 'branch', header: 'Branch', value: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '', cell: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '—' },
    { key: 'payment', header: 'Payment method', value: (row) => row.paymentMethod, cell: (row) => row.paymentMethod },
    { key: 'amount', header: 'Amount', value: (row) => Number(row.amount), sortable: true, align: 'right', cell: (row) => <span className="font-medium">{formatMoney(row.amount)}</span> },
    { key: 'status', header: 'Status', value: (row) => row.status, cell: (row) => <ExpenseStatus status={row.status} /> },
  ]
}

function expenseByCode(expenses: Expense[], id: string) {
  return expenses.find((expense) => expense.id === id)?.code ?? '—'
}

export function ExpensesDashboard() {
  const expenses = useEntityList('expenses')
  const settlements = useEntityList('expenseSettlements')
  const branches = useEntityList('branches')
  const month = today().slice(0, 7)
  const monthSubmitted = expenses.filter((expense) => expense.expenseDate.startsWith(month) && expense.status !== 'draft' && expense.status !== 'rejected')
  const pending = expenses.filter((expense) => expense.status === 'pending')
  const approved = expenses.filter((expense) => expense.status === 'approved')
  const outstanding = approved.reduce((total, expense) => total.plus(getExpenseBalance(expense, settlements)), new Decimal(0))
  const settledThisMonth = settlements
    .filter((settlement) => settlement.settlementDate.startsWith(month))
    .reduce((total, settlement) => total.plus(settlement.amount), new Decimal(0))

  const categoryTotals = new Map<string, Decimal>()
  for (const expense of expenses.filter((item) => item.status === 'approved' || item.status === 'pending')) {
    categoryTotals.set(expense.category, (categoryTotals.get(expense.category) ?? new Decimal(0)).plus(expense.amount))
  }
  const categoryRows = [...categoryTotals.entries()].sort((a, b) => b[1].comparedTo(a[1])).slice(0, 8)
  const maxCategoryTotal = categoryRows[0]?.[1] ?? new Decimal(1)
  const recent = [...expenses].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8)

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Expense dashboard"
        description="Monitor submitted expenses, approvals, settlements, and cost allocations."
        breadcrumbs={[{ label: 'Expenses' }, { label: 'Expense Dashboard' }]}
        actions={
          <>
            <Button nativeButton={false} variant="outline" render={<Link href="/expenses/trip-expenses" />}>
              <ReceiptIcon data-icon="inline-start" />
              Trip expenses
            </Button>
            <Button nativeButton={false} render={<Link href="/expenses/trip-expenses#new-expense" />}>
              <PlusIcon data-icon="inline-start" />
              New expense
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        <SummaryCard label="Submitted this month" value={formatMoney(monthSubmitted.reduce((total, expense) => total.plus(expense.amount), new Decimal(0)))} icon={<ReceiptIcon />} />
        <SummaryCard label="Awaiting approval" value={String(pending.length)} icon={<ClipboardListIcon />} />
        <SummaryCard label="Approved to settle" value={formatMoney(outstanding)} icon={<WalletIcon />} />
        <SummaryCard label="Settled this month" value={formatMoney(settledThisMonth)} icon={<CheckCircle2Icon />} />
      </div>

      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1.25fr)_minmax(20rem,0.75fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Recent expenses</CardTitle>
            <CardDescription>Latest requests across all companies and branches.</CardDescription>
          </CardHeader>
          <CardContent>
            {recent.length ? (
              <DataTable
                rows={recent}
                columns={expenseColumns(branches)}
                pageSize={8}
                searchPlaceholder="Search expenses…"
                exportName="expense-dashboard"
                emptyTitle="No expenses yet"
                emptyDescription="Create a trip expense to start tracking costs."
              />
            ) : (
              <div className="rounded-lg border border-dashed py-12 text-center">
                <ReceiptIcon className="mx-auto mb-2 size-8 text-muted-foreground" />
                <p className="font-medium">No expenses recorded</p>
                <p className="mt-1 text-sm text-muted-foreground">New expense requests will appear here.</p>
                <Button nativeButton={false} className="mt-4" render={<Link href="/expenses/trip-expenses#new-expense" />}>
                  <PlusIcon data-icon="inline-start" />
                  Record an expense
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Expense by category</CardTitle>
            <CardDescription>Submitted and approved values, excluding drafts and rejected requests.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {categoryRows.length ? categoryRows.map(([category, total]) => (
              <div key={category} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="truncate">{category}</span>
                  <span className="shrink-0 font-medium tabular-nums">{formatMoney(total)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(4, total.dividedBy(maxCategoryTotal).times(100).toNumber())}%` }} />
                </div>
              </div>
            )) : (
              <p className="py-8 text-center text-sm text-muted-foreground">Category totals appear when an expense is submitted.</p>
            )}
            <div className="grid gap-2 border-t pt-4 sm:grid-cols-2">
              <Button nativeButton={false} variant="outline" render={<Link href="/expenses/expense-approval" />}>
                <ClipboardListIcon data-icon="inline-start" />
                Review approvals ({pending.length})
              </Button>
              <Button nativeButton={false} variant="outline" render={<Link href="/expenses/expense-settlement" />}>
                <WalletIcon data-icon="inline-start" />
                Manage settlements
              </Button>
              <Button nativeButton={false} variant="outline" className="sm:col-span-2" render={<Link href="/expenses/expense-allocation" />}>
                <ArrowDownToLineIcon data-icon="inline-start" />
                Allocate approved expenses
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export function TripExpensesPage() {
  const { user } = useCurrentUser()
  const companies = useEntityList('companies').filter((company) => company.isActive)
  const branches = useEntityList('branches').filter((branch) => branch.isActive)
  const expenses = useEntityList('expenses')
  const masterData = useEntityList('masterData')
  const companyId = companies.find((company) => company.id === user?.defaultCompanyId)?.id ?? companies[0]?.id ?? ''
  const branchId = branches.find((branch) => branch.id === user?.defaultBranchId && branch.companyId === companyId)?.id
    ?? branches.find((branch) => branch.companyId === companyId)?.id
    ?? ''
  const defaultPayment = masterData.find(
    (record) => record.kind === 'payment-methods' && record.isActive && record.isDefault && record.companyId === companyId,
  ) ?? masterData.find(
    (record) => record.kind === 'payment-methods' && record.isActive && record.isDefault && !record.companyId,
  )
  const [draft, setDraft] = useState(() => createExpenseDraft(companyId, branchId, defaultPayment?.name ?? 'Cash'))
  const [errors, setErrors] = useState<Partial<Record<keyof ExpenseDraft, string>>>({})

  const availableBranches = branches.filter((branch) => branch.companyId === draft.companyId)
  const configuredCategories = masterData
    .filter((record) => record.kind === 'expense-categories' && record.isActive && (!record.companyId || record.companyId === draft.companyId))
    .map((record) => record.name)
  const expenseCategories = [...new Set([...categories, ...configuredCategories])]
  const configuredPaymentRecords = masterData.filter(
    (record) => record.kind === 'payment-methods' && record.isActive && (!record.companyId || record.companyId === draft.companyId),
  )
  const expensePaymentOptions = [...new Set([...paymentMethods, ...configuredPaymentRecords.map((record) => record.name)])].map((method) => {
    const configured = configuredPaymentRecords.find((record) => record.name === method)
    const typeLabel = configured?.methodType ? ` (${configured.methodType})` : ''
    return { value: method, label: `${method}${typeLabel}${configured?.isDefault ? ' · Default' : ''}` }
  })
  const update = <K extends keyof ExpenseDraft>(key: K, value: ExpenseDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const saveExpense = (submitForApproval: boolean) => {
    const nextErrors: Partial<Record<keyof ExpenseDraft, string>> = {}
    if (!draft.companyId) nextErrors.companyId = 'Select a company.'
    if (!draft.branchId) nextErrors.branchId = 'Select a branch.'
    if (!draft.expenseDate) nextErrors.expenseDate = 'Choose an expense date.'
    if (!draft.payee.trim()) nextErrors.payee = 'Enter who received the payment.'
    if (!draft.description.trim()) nextErrors.description = 'Describe the expense.'
    if (!Number.isFinite(Number(draft.amount)) || Number(draft.amount) <= 0) nextErrors.amount = 'Enter an amount greater than zero.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) {
      toast.error('Complete the required expense details.')
      return
    }

    const expense = repositories.expenses.create({
      ...draft,
      payee: draft.payee.trim(),
      description: draft.description.trim(),
      amount: new Decimal(draft.amount).toFixed(2),
      reference: draft.reference.trim(),
      vehicleOrTrip: draft.vehicleOrTrip.trim(),
      code: nextDocumentNumber('EXP'),
      status: submitForApproval ? 'pending' : 'draft',
    })
    toast.success(submitForApproval ? `Expense ${expense.code} submitted for approval.` : `Expense ${expense.code} saved as a draft.`)
    setDraft(createExpenseDraft(companyId, branchId))
  }

  const columns = expenseColumns(branches).map((column) =>
    column.key === 'status'
      ? {
          ...column,
          cell: (expense: Expense) => (
            <div className="flex flex-wrap items-center gap-2">
              <ExpenseStatus status={expense.status} />
              {expense.status === 'draft' && (
                <Button
                  size="xs"
                  onClick={() => {
                    const updated = repositories.expenses.update(expense.id, { status: 'pending' })
                    if (updated) toast.success(`${expense.code} submitted for approval.`)
                    else toast.error('This expense could not be submitted.')
                  }}
                >
                  Submit
                </Button>
              )}
            </div>
          ),
        }
      : column,
  )

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Trip expenses"
        description="Record trip and operating expenses, then submit them for approval."
        breadcrumbs={[{ label: 'Expenses' }, { label: 'Trip Expenses' }]}
        actions={
          <>
            <Button nativeButton={false} variant="outline" render={<Link href="/expenses/expense-dashboard" />}>
              <PackageCheckIcon data-icon="inline-start" />
              Expense dashboard
            </Button>
            <Button nativeButton={false} render={<Link href="/expenses/expense-approval" />}>
              <ClipboardListIcon data-icon="inline-start" />
              Approval queue
            </Button>
          </>
        }
      />

      <Card id="new-expense">
        <CardHeader>
          <CardTitle>Record an expense</CardTitle>
          <CardDescription>Save as a draft or submit it immediately for approval. Amounts are in BDT.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <ExpenseSelect
            id="expense-company"
            label="Company"
            required
            value={draft.companyId}
            onChange={(value) => {
              const nextBranchId = branches.find((branch) => branch.companyId === value)?.id ?? ''
              setDraft((current) => ({ ...current, companyId: value, branchId: nextBranchId }))
              setErrors((current) => ({ ...current, companyId: undefined, branchId: undefined }))
            }}
            options={companies.map((company) => ({ value: company.id, label: company.name }))}
          />
          <ExpenseSelect
            id="expense-branch"
            label="Branch"
            required
            value={draft.branchId}
            onChange={(value) => update('branchId', value)}
            options={availableBranches.map((branch) => ({ value: branch.id, label: branch.name }))}
          />
          <ExpenseField id="expense-date" label="Expense date" type="date" required value={draft.expenseDate} onChange={(value) => update('expenseDate', value)} error={errors.expenseDate} />
          <ExpenseSelect id="expense-category" label="Category" value={draft.category} onChange={(value) => update('category', value)} options={expenseCategories.map((category) => ({ value: category, label: category }))} />
          <ExpenseField id="expense-payee" label="Paid to / vendor" required value={draft.payee} onChange={(value) => update('payee', value)} placeholder="Vendor, driver, or employee" error={errors.payee} />
          <ExpenseField id="expense-amount" label="Amount (BDT)" required type="number" min="0.01" step="0.01" value={draft.amount} onChange={(value) => update('amount', value)} placeholder="0.00" error={errors.amount} />
          <ExpenseSelect id="expense-payment" label="Payment method" value={draft.paymentMethod} onChange={(value) => update('paymentMethod', value as ExpensePaymentMethod)} options={expensePaymentOptions} />
          <ExpenseField id="expense-trip" label="Trip / vehicle reference" value={draft.vehicleOrTrip} onChange={(value) => update('vehicleOrTrip', value)} placeholder="Optional" />
          <ExpenseField id="expense-reference" label="Receipt / reference no." value={draft.reference} onChange={(value) => update('reference', value)} placeholder="Optional" />
          <div className="grid gap-1.5 sm:col-span-2 xl:col-span-3">
            <Label htmlFor="expense-description">Description <span className="text-destructive">*</span></Label>
            <Textarea
              id="expense-description"
              value={draft.description}
              onChange={(event) => update('description', event.target.value)}
              placeholder="Explain what the expense was for"
              aria-invalid={Boolean(errors.description)}
              className="min-h-10 bg-background"
            />
            {errors.description && <p className="text-xs text-destructive">{errors.description}</p>}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Button variant="outline" onClick={() => saveExpense(false)}>Save draft</Button>
            <Button onClick={() => saveExpense(true)}>
              <ArrowDownToLineIcon data-icon="inline-start" />
              Submit for approval
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Expense register</CardTitle>
          <CardDescription>Search, filter, and export recorded expenses. Drafts can be submitted from the status column.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={expenses}
            columns={columns}
            searchPlaceholder="Search expense ref, payee, category, or trip…"
            exportName="trip-expenses"
            emptyTitle="No expenses recorded"
            emptyDescription="Use the form above to record your first expense."
          />
        </CardContent>
      </Card>
    </div>
  )
}

export function ExpenseApprovalPage() {
  const expenses = useEntityList('expenses')
  const pending = expenses.filter((expense) => expense.status === 'pending')
  const history = expenses.filter((expense) => expense.status === 'approved' || expense.status === 'rejected')
  const { user } = useCurrentUser()
  const branches = useEntityList('branches')
  const approvalRules = useEntityList('approvalMatrixRules')
  const canApprove = usePermission('approvals.my-approvals.approve')

  const decide = (expense: Expense, approve: boolean) => {
    if (!canApprove || !canApproveWorkflow(user?.roleId, expense.companyId, 'expense', expense.amount, approvalRules)) {
      toast.error('Your role is not authorized by the approval matrix to decide this expense.')
      return
    }
    const reviewedAt = new Date().toISOString()
    const decisionNote = approve ? 'Approved' : 'Rejected during review'
    const updated = repositories.expenses.update(expense.id, {
      status: approve ? 'approved' : 'rejected',
      approvalNote: decisionNote,
      reviewedBy: user?.name ?? 'Current user',
      reviewedAt,
    })
    if (!updated) {
      toast.error('This expense could not be updated.')
      return
    }
    repositories.approvalDecisions.create({
      companyId: expense.companyId,
      branchId: expense.branchId,
      workflowType: 'expense',
      targetId: expense.id,
      targetCode: expense.code,
      subject: `${expense.category} · ${expense.payee}`,
      decision: approve ? 'approved' : 'rejected',
      amount: expense.amount,
      decidedBy: user?.name ?? 'Current user',
      decisionNote,
      decidedAt: reviewedAt,
    })
    toast.success(approve ? `${expense.code} approved.` : `${expense.code} rejected.`)
  }

  const pendingColumns: Column<Expense>[] = [
    ...expenseColumns(branches).filter((column) => column.key !== 'status'),
    {
      key: 'decision',
      header: 'Review',
      cell: (expense) => {
        const authorized = canApprove && canApproveWorkflow(user?.roleId, expense.companyId, 'expense', expense.amount, approvalRules)
        return (
          <div className="flex gap-2">
            <Button size="xs" onClick={() => decide(expense, true)} aria-label={`Approve ${expense.code}`} disabled={!authorized}>
              <CheckCircle2Icon data-icon="inline-start" />
              Approve
            </Button>
            <Button size="xs" variant="destructive" onClick={() => decide(expense, false)} aria-label={`Reject ${expense.code}`} disabled={!authorized}>
              <XCircleIcon data-icon="inline-start" />
              Reject
            </Button>
          </div>
        )
      },
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Expense approval"
        description="Review submitted expenses and approve them for settlement or reject them."
        breadcrumbs={[{ label: 'Expenses' }, { label: 'Expense Approval' }]}
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/expenses/trip-expenses" />}><ReceiptIcon data-icon="inline-start" />Trip expenses</Button>}
      />
      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        <SummaryCard label="Awaiting review" value={String(pending.length)} icon={<ClipboardListIcon />} />
        <SummaryCard label="Approved" value={String(expenses.filter((expense) => expense.status === 'approved').length)} icon={<CheckCircle2Icon />} />
        <SummaryCard label="Rejected" value={String(expenses.filter((expense) => expense.status === 'rejected').length)} icon={<XCircleIcon />} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Pending approval</CardTitle>
          <CardDescription>Approve expenses before they can be settled or allocated.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={pending}
            columns={pendingColumns}
            searchPlaceholder="Search pending expenses…"
            exportName="pending-expense-approvals"
            emptyTitle="Nothing awaiting approval"
            emptyDescription="New requests submitted from Trip Expenses will appear here."
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Decision history</CardTitle>
          <CardDescription>Approved and rejected requests, including the reviewer and decision.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={history}
            columns={[
              ...expenseColumns(branches),
              { key: 'reviewer', header: 'Reviewed by', value: (row) => row.reviewedBy ?? '', cell: (row) => row.reviewedBy ?? '—' },
              { key: 'decision-note', header: 'Decision note', value: (row) => row.approvalNote ?? '', cell: (row) => row.approvalNote ?? '—' },
            ]}
            searchPlaceholder="Search approval history…"
            exportName="expense-approval-history"
            emptyTitle="No decisions yet"
            emptyDescription="Approval decisions will appear here."
          />
        </CardContent>
      </Card>
    </div>
  )
}

export function ExpenseSettlementPage() {
  const expenses = useEntityList('expenses')
  const settlements = useEntityList('expenseSettlements')
  const branches = useEntityList('branches')
  const masterData = useEntityList('masterData')
  const approvedExpenses = expenses.filter((expense) => expense.status === 'approved' && getExpenseBalance(expense, settlements).greaterThan(0))
  const defaultSettlementMethod = masterData.find(
    (record) => record.kind === 'payment-methods' && record.isActive && record.isDefault && !record.companyId,
  )
  const [selectedId, setSelectedId] = useState('')
  const [settlementAmount, setSettlementAmount] = useState('')
  const [settlementDate, setSettlementDate] = useState(today())
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>(defaultSettlementMethod?.name ?? 'Bank transfer')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const selectedExpense = approvedExpenses.find((expense) => expense.id === selectedId)
  const settlementMethods = masterData.filter(
    (record) =>
      record.kind === 'payment-methods' &&
      record.isActive &&
      (!record.companyId || !selectedExpense || record.companyId === selectedExpense.companyId),
  )
  const settlementMethodOptions = [...new Set([...paymentMethods, ...settlementMethods.map((record) => record.name)])].map((method) => {
    const configured = settlementMethods.find((record) => record.name === method)
    const typeLabel = configured?.methodType ? ` (${configured.methodType})` : ''
    return { value: method, label: `${method}${typeLabel}${configured?.isDefault ? ' · Default' : ''}` }
  })
  const selectedBalance = selectedExpense ? getExpenseBalance(selectedExpense, settlements) : null
  const outstandingTotal = approvedExpenses.reduce((total, expense) => total.plus(getExpenseBalance(expense, settlements)), new Decimal(0))

  const recordSettlement = () => {
    if (!selectedExpense || !settlementDate || !Number.isFinite(Number(settlementAmount)) || Number(settlementAmount) <= 0) {
      toast.error('Choose an approved expense and enter a valid settlement amount.')
      return
    }
    const amount = new Decimal(settlementAmount)
    const balance = getExpenseBalance(selectedExpense, settlements)
    if (amount.greaterThan(balance)) {
      toast.error(`Settlement cannot exceed the remaining ${formatMoney(balance)}.`)
      return
    }
    repositories.expenseSettlements.create({
      expenseId: selectedExpense.id,
      companyId: selectedExpense.companyId,
      branchId: selectedExpense.branchId,
      settlementDate,
      amount: amount.toFixed(2),
      paymentMethod,
      reference: reference.trim(),
      note: note.trim(),
      code: nextDocumentNumber('SET'),
      status: 'completed',
    })
    toast.success(`${formatMoney(amount)} settlement recorded for ${selectedExpense.code}.`)
    setSettlementAmount('')
    setReference('')
    setNote('')
  }

  const settlementColumns: Column<ExpenseSettlement>[] = [
    { key: 'code', header: 'Settlement ref', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono">{row.code}</span> },
    { key: 'expense', header: 'Expense', value: (row) => expenseByCode(expenses, row.expenseId), sortable: true, cell: (row) => expenseByCode(expenses, row.expenseId) },
    { key: 'date', header: 'Date', value: (row) => row.settlementDate, sortable: true, cell: (row) => formatDate(row.settlementDate) },
    { key: 'method', header: 'Method', value: (row) => row.paymentMethod, cell: (row) => row.paymentMethod },
    { key: 'reference', header: 'Reference', value: (row) => row.reference, cell: (row) => row.reference || '—' },
    { key: 'amount', header: 'Amount', value: (row) => Number(row.amount), sortable: true, align: 'right', cell: (row) => formatMoney(row.amount) },
  ]

  const expenseBalanceColumns: Column<Expense>[] = [
    ...expenseColumns(branches).filter((column) => column.key !== 'status'),
    {
      key: 'settled',
      header: 'Settled',
      value: (row) => new Decimal(row.amount).minus(getExpenseBalance(row, settlements)).toNumber(),
      align: 'right',
      cell: (row) => formatMoney(new Decimal(row.amount).minus(getExpenseBalance(row, settlements))),
    },
    {
      key: 'balance',
      header: 'Remaining',
      value: (row) => getExpenseBalance(row, settlements).toNumber(),
      sortable: true,
      align: 'right',
      cell: (row) => formatMoney(getExpenseBalance(row, settlements)),
    },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Expense settlement"
        description="Record full or partial payments against approved expenses and track outstanding balances."
        breadcrumbs={[{ label: 'Expenses' }, { label: 'Expense Settlement' }]}
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/expenses/expense-approval" />}><ClipboardListIcon data-icon="inline-start" />Approval queue</Button>}
      />
      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        <SummaryCard label="Approved expenses" value={String(approvedExpenses.length)} icon={<ClipboardListIcon />} />
        <SummaryCard label="Outstanding amount" value={formatMoney(outstandingTotal)} icon={<WalletIcon />} />
        <SummaryCard label="Settlement records" value={String(settlements.length)} icon={<CheckCircle2Icon />} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Record a settlement</CardTitle>
          <CardDescription>Partial payments are supported. The remaining balance updates automatically.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <ExpenseSelect
            id="settlement-expense"
            label="Approved expense"
            value={selectedId}
            onChange={(value) => {
              setSelectedId(value)
              const item = approvedExpenses.find((expense) => expense.id === value)
              setSettlementAmount(item ? getExpenseBalance(item, settlements).toFixed(2) : '')
            }}
            options={[{ value: '', label: 'Select an expense' }, ...approvedExpenses.map((expense) => ({ value: expense.id, label: `${expense.code} · ${expense.payee} · remaining ${formatMoney(getExpenseBalance(expense, settlements))}` }))]}
          />
          <ExpenseField id="settlement-amount" label="Settlement amount (BDT)" type="number" min="0.01" step="0.01" value={settlementAmount} onChange={setSettlementAmount} />
          <ExpenseField id="settlement-date" label="Payment date" type="date" value={settlementDate} onChange={setSettlementDate} />
          <ExpenseSelect id="settlement-method" label="Payment method" value={paymentMethod} onChange={(value) => setPaymentMethod(value as ExpensePaymentMethod)} options={settlementMethodOptions} />
          <ExpenseField id="settlement-reference" label="Payment reference" value={reference} onChange={setReference} placeholder="Transaction / voucher no." />
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="settlement-note">Note</Label>
            <Textarea id="settlement-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional settlement note" className="min-h-10 bg-background" />
          </div>
          <div className="flex items-end">
            <Button onClick={recordSettlement} disabled={!selectedExpense || !selectedBalance}>
              <CheckCircle2Icon data-icon="inline-start" />
              Record payment
            </Button>
          </div>
          {selectedExpense && selectedBalance && (
            <p className="text-sm text-muted-foreground sm:col-span-2 xl:col-span-4">
              Remaining on {selectedExpense.code}: <span className="font-semibold text-foreground">{formatMoney(selectedBalance)}</span>
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Approved expense balances</CardTitle>
          <CardDescription>Paid and outstanding totals per approved expense.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={expenses.filter((expense) => expense.status === 'approved')}
            columns={expenseBalanceColumns}
            searchPlaceholder="Search approved expenses…"
            exportName="expense-balances"
            emptyTitle="No approved expenses"
            emptyDescription="Approve expenses before recording their settlement."
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Settlement history</CardTitle>
          <CardDescription>Every payment recorded against an expense.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={settlements}
            columns={settlementColumns}
            searchPlaceholder="Search settlement reference or expense…"
            exportName="expense-settlements"
            emptyTitle="No settlements recorded"
            emptyDescription="Payments against approved expenses will appear here."
          />
        </CardContent>
      </Card>
    </div>
  )
}

export function ExpenseAllocationPage() {
  const expenses = useEntityList('expenses')
  const allocations = useEntityList('expenseAllocations')
  const branches = useEntityList('branches')
  const eligible = expenses.filter((expense) => expense.status === 'approved' && getAllocationBalance(expense, allocations).greaterThan(0))
  const [selectedId, setSelectedId] = useState('')
  const [costCenter, setCostCenter] = useState<ExpenseCostCenter>('Trip')
  const [allocationReference, setAllocationReference] = useState('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const selectedExpense = eligible.find((expense) => expense.id === selectedId)
  const remaining = selectedExpense ? getAllocationBalance(selectedExpense, allocations) : null
  const unallocatedTotal = eligible.reduce((total, expense) => total.plus(getAllocationBalance(expense, allocations)), new Decimal(0))

  const allocate = () => {
    if (!selectedExpense || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      toast.error('Choose an expense and enter a valid allocation amount.')
      return
    }
    const allocationAmount = new Decimal(amount)
    const available = getAllocationBalance(selectedExpense, allocations)
    if (allocationAmount.greaterThan(available)) {
      toast.error(`Allocation cannot exceed the unallocated ${formatMoney(available)}.`)
      return
    }
    repositories.expenseAllocations.create({
      expenseId: selectedExpense.id,
      companyId: selectedExpense.companyId,
      branchId: selectedExpense.branchId,
      costCenter,
      allocationReference: allocationReference.trim(),
      amount: allocationAmount.toFixed(2),
      note: note.trim(),
      code: nextDocumentNumber('ALC'),
      status: 'completed',
    })
    toast.success(`${formatMoney(allocationAmount)} allocated from ${selectedExpense.code}.`)
    setAmount('')
    setAllocationReference('')
    setNote('')
  }

  const allocationColumns: Column<ExpenseAllocation>[] = [
    { key: 'code', header: 'Allocation ref', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono">{row.code}</span> },
    { key: 'expense', header: 'Expense', value: (row) => expenseByCode(expenses, row.expenseId), sortable: true, cell: (row) => expenseByCode(expenses, row.expenseId) },
    { key: 'center', header: 'Cost center', value: (row) => row.costCenter, cell: (row) => row.costCenter },
    { key: 'reference', header: 'Reference', value: (row) => row.allocationReference, cell: (row) => row.allocationReference || '—' },
    { key: 'branch', header: 'Branch', value: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '', cell: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '—' },
    { key: 'amount', header: 'Allocated', value: (row) => Number(row.amount), sortable: true, align: 'right', cell: (row) => formatMoney(row.amount) },
    { key: 'note', header: 'Note', value: (row) => row.note, cell: (row) => row.note || '—' },
  ]

  const expenseAllocationColumns: Column<Expense>[] = [
    ...expenseColumns(branches).filter((column) => column.key !== 'status'),
    { key: 'allocated', header: 'Allocated', value: (row) => getAllocatedAmount(row, allocations).toNumber(), align: 'right', cell: (row) => formatMoney(getAllocatedAmount(row, allocations)) },
    { key: 'unallocated', header: 'Unallocated', value: (row) => getAllocationBalance(row, allocations).toNumber(), align: 'right', cell: (row) => formatMoney(getAllocationBalance(row, allocations)) },
  ]

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Expense allocation"
        description="Split approved expenses across trips, vehicles, branches, or overhead cost centers."
        breadcrumbs={[{ label: 'Expenses' }, { label: 'Expense Allocation' }]}
        actions={<Button nativeButton={false} variant="outline" render={<Link href="/expenses/expense-settlement" />}><WalletIcon data-icon="inline-start" />Expense settlement</Button>}
      />
      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        <SummaryCard label="Approved expenses to allocate" value={String(eligible.length)} icon={<ClipboardListIcon />} />
        <SummaryCard label="Unallocated amount" value={formatMoney(unallocatedTotal)} icon={<ArrowDownToLineIcon />} />
        <SummaryCard label="Allocation records" value={String(allocations.length)} icon={<CheckCircle2Icon />} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Allocate an expense</CardTitle>
          <CardDescription>You can split one approved expense across multiple cost centers; total allocations cannot exceed the expense.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <ExpenseSelect
            id="allocation-expense"
            label="Approved expense"
            value={selectedId}
            onChange={(value) => {
              setSelectedId(value)
              const item = eligible.find((expense) => expense.id === value)
              setAmount(item ? getAllocationBalance(item, allocations).toFixed(2) : '')
              setAllocationReference(item?.vehicleOrTrip ?? '')
            }}
            options={[{ value: '', label: 'Select an expense' }, ...eligible.map((expense) => ({ value: expense.id, label: `${expense.code} · ${expense.payee} · ${formatMoney(getAllocationBalance(expense, allocations))} left` }))]}
          />
          <ExpenseSelect id="allocation-center" label="Cost center" value={costCenter} onChange={(value) => setCostCenter(value as ExpenseCostCenter)} options={costCenters.map((center) => ({ value: center, label: center }))} />
          <ExpenseField id="allocation-reference" label="Trip / vehicle / branch ref" value={allocationReference} onChange={setAllocationReference} placeholder="Optional reference" />
          <ExpenseField id="allocation-amount" label="Allocation amount (BDT)" type="number" min="0.01" step="0.01" value={amount} onChange={setAmount} />
          <div className="grid gap-1.5 sm:col-span-2 xl:col-span-3">
            <Label htmlFor="allocation-note">Allocation note</Label>
            <Textarea id="allocation-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional allocation detail" className="min-h-10 bg-background" />
          </div>
          <div className="flex items-end">
            <Button onClick={allocate} disabled={!selectedExpense || !remaining}>
              <PlusIcon data-icon="inline-start" />
              Add allocation
            </Button>
          </div>
          {selectedExpense && remaining && (
            <p className="text-sm text-muted-foreground sm:col-span-2 xl:col-span-4">
              Unallocated from {selectedExpense.code}: <span className="font-semibold text-foreground">{formatMoney(remaining)}</span>
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Approved expense balances</CardTitle>
          <CardDescription>Review how much of each expense has and has not been allocated.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={expenses.filter((expense) => expense.status === 'approved')}
            columns={expenseAllocationColumns}
            searchPlaceholder="Search approved expenses…"
            exportName="expense-allocation-balances"
            emptyTitle="No approved expenses"
            emptyDescription="Approve expenses before allocating them to cost centers."
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Allocation register</CardTitle>
          <CardDescription>All cost-center splits recorded to date.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={allocations}
            columns={allocationColumns}
            searchPlaceholder="Search allocation ref, expense, or cost center…"
            exportName="expense-allocations"
            emptyTitle="No allocations recorded"
            emptyDescription="Allocations will appear here after you split an approved expense."
          />
        </CardContent>
      </Card>
    </div>
  )
}

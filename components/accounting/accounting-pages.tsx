'use client'

import Link from 'next/link'
import { useState, type FormEvent, type ReactNode } from 'react'
import Decimal from 'decimal.js'
import {
  ArrowRightIcon,
  CalendarDaysIcon,
  CheckIcon,
  FileTextIcon,
  LandmarkIcon,
  PlusIcon,
  RotateCcwIcon,
  ScaleIcon,
  WalletIcon,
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
import { nextDocumentNumber, repositories, useEntityList } from '@/lib/data/repository'
import type {
  AccountCategory,
  Booking,
  ChartOfAccount,
  CustomerPayment,
  Expense,
  ExpensePaymentMethod,
  ExpenseSettlement,
  GoodsReceiptNote,
  JournalVoucher,
  JournalVoucherLine,
  JournalVoucherType,
  MasterDataRecord,
  OrganizationSetup,
  SupplierPayment,
} from '@/lib/data/types'

export type AccountingPageKey =
  | 'chart-of-accounts'
  | 'vouchers'
  | 'general-ledger'
  | 'trial-balance'
  | 'receivables'
  | 'payables'
  | 'profit-loss'
  | 'balance-sheet'

const pageTitles: Record<AccountingPageKey, string> = {
  'chart-of-accounts': 'Chart of Accounts',
  vouchers: 'Voucher Register',
  'general-ledger': 'General Ledger',
  'trial-balance': 'Trial Balance',
  receivables: 'Accounts Receivable',
  payables: 'Accounts Payable',
  'profit-loss': 'Profit & Loss',
  'balance-sheet': 'Balance Sheet',
}

const pageLinks: Array<{ key: AccountingPageKey; description: string }> = [
  { key: 'chart-of-accounts', description: 'Maintain company accounts and control accounts.' },
  { key: 'vouchers', description: 'Create balanced journals, receipts, payments and contra entries.' },
  { key: 'general-ledger', description: 'Review account activity and running balances.' },
  { key: 'trial-balance', description: 'Check debit and credit balances as of a date.' },
  { key: 'receivables', description: 'Track booking balances, receipts and aging.' },
  { key: 'payables', description: 'Track approved expenses and received supplier goods.' },
  { key: 'profit-loss', description: 'Report revenue, direct costs, expenses and net income.' },
  { key: 'balance-sheet', description: 'Review assets, liabilities, equity and current earnings.' },
]

const categoryOptions: Array<{ value: AccountCategory; label: string }> = [
  { value: 'asset', label: 'Asset' },
  { value: 'liability', label: 'Liability' },
  { value: 'equity', label: 'Equity' },
  { value: 'revenue', label: 'Revenue' },
  { value: 'cost-of-sales', label: 'Cost of sales' },
  { value: 'expense', label: 'Expense' },
]
const voucherTypeOptions: Array<{ value: JournalVoucherType; label: string }> = [
  { value: 'journal', label: 'Journal' },
  { value: 'receipt', label: 'Receipt' },
  { value: 'payment', label: 'Payment' },
  { value: 'contra', label: 'Contra' },
]
const paymentMethods: ExpensePaymentMethod[] = ['Cash', 'Bank transfer', 'Mobile banking', 'Card']
const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50'

type AccountDraft = {
  companyId: string
  accountCode: string
  name: string
  category: AccountCategory
  subcategory: string
  isControlAccount: boolean
  description: string
}
type VoucherLineDraft = { accountId: string; description: string; debit: string; credit: string }
type VoucherDraft = {
  companyId: string
  branchId: string
  voucherDate: string
  voucherType: JournalVoucherType
  reference: string
  narration: string
  lines: VoucherLineDraft[]
}
type LedgerRow = {
  id: string
  date: string
  voucherCode: string
  voucherType: string
  reference: string
  description: string
  debit: string
  credit: string
  balance: string
}
type BalanceRow = {
  id: string
  accountCode: string
  name: string
  category: AccountCategory
  debit: string
  credit: string
  balance: string
}
type ReceivableRow = {
  id: string
  booking: Booking
  customer: string
  invoiceDate: string
  dueDate: string
  gross: Decimal
  advance: Decimal
  receipts: Decimal
  balance: Decimal
  overdueDays: number
}
type PayableRow = {
  id: string
  sourceId: string
  sourceType: 'expense' | 'receipt'
  code: string
  companyId: string
  branchId: string
  supplier: string
  date: string
  amount: Decimal
  paid: Decimal
  balance: Decimal
}

function localDateString(date = new Date()) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 10)
}

function startOfYear(value: string) {
  return `${value.slice(0, 4)}-01-01`
}

function decimal(value: string | number | undefined) {
  if (value === undefined || value === '' || !/^-?\d+(\.\d+)?$/.test(String(value))) return new Decimal(0)
  return new Decimal(value)
}

function validAmount(value: string) {
  return /^\d+(\.\d{1,2})?$/.test(value)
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

function normalBalance(category: AccountCategory): 'debit' | 'credit' {
  return category === 'asset' || category === 'cost-of-sales' || category === 'expense' ? 'debit' : 'credit'
}

function visibleCompanyRecords<T extends { companyId?: string }>(records: T[], userCompanyIds?: string[]) {
  if (!userCompanyIds?.length) return records
  return records.filter((record) => !record.companyId || userCompanyIds.includes(record.companyId))
}

function statusVariant(status: string): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (status === 'posted' || status === 'open' || status === 'paid') return 'default'
  if (status === 'reversed' || status === 'voided' || status === 'closed' || status === 'overdue') return 'destructive'
  if (status === 'draft' || status === 'partial') return 'secondary'
  return 'outline'
}

function StatusBadge({ status }: { status: string }) {
  return <Badge variant={statusVariant(status)}>{status.replace(/-/g, ' ')}</Badge>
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
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} required={required} className={selectClassName}>
        <option value="">Select {label.toLowerCase()}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  )
}

function Header({
  pageKey,
  description,
  actions,
}: {
  pageKey: AccountingPageKey
  description: string
  actions?: ReactNode
}) {
  return (
    <PageHeader
      title={pageTitles[pageKey]}
      description={description}
      breadcrumbs={[
        { label: 'Accounting & Finance', href: '/accounting/chart-of-accounts' },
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

function accountNet(account: ChartOfAccount, lines: JournalVoucherLine[]) {
  const accountLines = lines.filter((line) => line.accountId === account.id)
  return accountLines.reduce(
    (total, line) => total.plus(decimal(line.debit)).minus(line.credit),
    new Decimal(0),
  )
}

function posted(voucher: JournalVoucher) {
  return voucher.voucherStatus === 'posted' || voucher.voucherStatus === 'reversed'
}

function daysPastDue(dueDate: string, today: string) {
  const due = new Date(`${dueDate}T00:00:00`)
  const current = new Date(`${today}T00:00:00`)
  if (Number.isNaN(due.getTime()) || due >= current) return 0
  return Math.floor((current.getTime() - due.getTime()) / 86_400_000)
}

function ageLabel(days: number) {
  if (days === 0) return 'Current'
  if (days <= 30) return '1–30 days'
  if (days <= 60) return '31–60 days'
  if (days <= 90) return '61–90 days'
  return '90+ days'
}

function createAccountDraft(companyId: string): AccountDraft {
  return {
    companyId,
    accountCode: '',
    name: '',
    category: 'expense',
    subcategory: '',
    isControlAccount: false,
    description: '',
  }
}

function createVoucherDraft(companyId: string, branchId: string): VoucherDraft {
  return {
    companyId,
    branchId,
    voucherDate: localDateString(),
    voucherType: 'journal',
    reference: '',
    narration: '',
    lines: [
      { accountId: '', description: '', debit: '', credit: '' },
      { accountId: '', description: '', debit: '', credit: '' },
    ],
  }
}

export function AccountingPages({ pageKey }: { pageKey: AccountingPageKey }) {
  const { user } = useCurrentUser()
  const allCompanies = useEntityList('companies')
  const companies = allCompanies.filter(
    (company) => company.isActive && (!user?.companyIds.length || user.companyIds.includes(company.id)),
  )
  const branches = visibleCompanyRecords(useEntityList('branches'), user?.companyIds).filter((branch) => branch.isActive)
  const accounts = visibleCompanyRecords(useEntityList('chartOfAccounts'), user?.companyIds)
  const vouchers = visibleCompanyRecords(useEntityList('journalVouchers'), user?.companyIds)
  const periods = visibleCompanyRecords(useEntityList('organizationSetups'), user?.companyIds)
    .filter((record) => record.kind === 'accounting-period')
  const bookings = visibleCompanyRecords(useEntityList('bookings'), user?.companyIds)
  const customerPayments = visibleCompanyRecords(useEntityList('customerPayments'), user?.companyIds)
  const masterData = visibleCompanyRecords(useEntityList('masterData'), user?.companyIds)
  const expenses = visibleCompanyRecords(useEntityList('expenses'), user?.companyIds)
  const expenseSettlements = visibleCompanyRecords(useEntityList('expenseSettlements'), user?.companyIds)
  const receipts = visibleCompanyRecords(useEntityList('goodsReceiptNotes'), user?.companyIds)
  const supplierPayments = visibleCompanyRecords(useEntityList('supplierPayments'), user?.companyIds)
  const activeAccounts = accounts.filter((account) => account.isActive)
  const activeVouchers = vouchers.filter((voucher) => voucher.isActive)
  const activeCompanies = companies
  const today = localDateString()
  const [accountDraft, setAccountDraft] = useState<AccountDraft>(() => createAccountDraft(companies[0]?.id ?? ''))
  const [editingAccountId, setEditingAccountId] = useState('')
  const [voucherDraft, setVoucherDraft] = useState<VoucherDraft>(() =>
    createVoucherDraft(companies[0]?.id ?? '', branches.find((branch) => branch.companyId === companies[0]?.id)?.id ?? ''),
  )
  const [editingVoucherId, setEditingVoucherId] = useState('')
  const [ledgerCompanyId, setLedgerCompanyId] = useState(companies[0]?.id ?? '')
  const [ledgerAccountId, setLedgerAccountId] = useState('')
  const [ledgerFrom, setLedgerFrom] = useState(startOfYear(today))
  const [ledgerTo, setLedgerTo] = useState(today)
  const [trialCompanyId, setTrialCompanyId] = useState(companies[0]?.id ?? '')
  const [trialDate, setTrialDate] = useState(today)
  const [profitCompanyId, setProfitCompanyId] = useState(companies[0]?.id ?? '')
  const [profitFrom, setProfitFrom] = useState(startOfYear(today))
  const [profitTo, setProfitTo] = useState(today)
  const [balanceCompanyId, setBalanceCompanyId] = useState(companies[0]?.id ?? '')
  const [balanceDate, setBalanceDate] = useState(today)
  const [receivableCompanyId, setReceivableCompanyId] = useState(companies[0]?.id ?? '')
  const [selectedReceivableId, setSelectedReceivableId] = useState('')
  const [receivableAmount, setReceivableAmount] = useState('')
  const [receivableDate, setReceivableDate] = useState(today)
  const [receivableMethod, setReceivableMethod] = useState<ExpensePaymentMethod>('Bank transfer')
  const [receivableReference, setReceivableReference] = useState('')
  const [receivableNote, setReceivableNote] = useState('')
  const [payableCompanyId, setPayableCompanyId] = useState(companies[0]?.id ?? '')
  const [selectedPayableId, setSelectedPayableId] = useState('')
  const [payableAmount, setPayableAmount] = useState('')
  const [payableDate, setPayableDate] = useState(today)
  const [payableMethod, setPayableMethod] = useState<ExpensePaymentMethod>('Bank transfer')
  const [payableReference, setPayableReference] = useState('')
  const [payableNote, setPayableNote] = useState('')

  const companyName = (companyId: string) => allCompanies.find((company) => company.id === companyId)?.name ?? 'Unknown company'
  const branchName = (branchId: string) => branches.find((branch) => branch.id === branchId)?.name ?? 'Unknown branch'
  const companyBranches = (companyId: string) => branches.filter((branch) => branch.companyId === companyId)
  const accountsFor = (companyId: string, includeInactive = false) =>
    accounts.filter((account) => account.companyId === companyId && (includeInactive || account.isActive))
  const postedVouchers = activeVouchers.filter(posted)
  const postedLines = postedVouchers.flatMap((voucher) => voucher.lines)
  const companyAccounts = accountsFor(accountDraft.companyId)
  const voucherAccounts = accountsFor(voucherDraft.companyId)

  const periodMatches = (companyId: string, date: string) =>
    periods.filter((period) => period.companyId === companyId && period.startDate && period.endDate && period.startDate <= date && period.endDate >= date)
  const periodError = (companyId: string, date: string) => {
    const companyPeriods = periods.filter((period) => period.companyId === companyId)
    if (!companyPeriods.length) return ''
    const matching = periodMatches(companyId, date)
    if (matching.length === 0) return 'This date is outside the configured accounting periods.'
    if (matching.length > 1) return 'More than one accounting period covers this date. Resolve the overlapping periods first.'
    if (!matching[0].isActive || matching[0].status === 'closed') return `${matching[0].name} is closed or inactive.`
    return ''
  }
  const companyPeriodRows = (companyId: string) =>
    periods.filter((period) => period.companyId === companyId).sort((a, b) => (a.startDate ?? '').localeCompare(b.startDate ?? ''))

  const saveAccount = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const companyId = accountDraft.companyId
    const accountCode = accountDraft.accountCode.trim()
    const name = accountDraft.name.trim()
    if (!activeCompanies.some((company) => company.id === companyId) || !name || !accountDraft.subcategory.trim()) {
      toast.error('Choose a company and complete the account name and subcategory.')
      return
    }
    if (!/^\d{3,10}$/.test(accountCode)) {
      toast.error('Account code must contain 3 to 10 digits.')
      return
    }
    if (accounts.some((account) =>
      account.companyId === companyId && account.accountCode === accountCode && account.id !== editingAccountId,
    )) {
      toast.error('That account code already exists for the selected company.')
      return
    }
    const payload = {
      companyId,
      accountCode,
      name,
      category: accountDraft.category,
      subcategory: accountDraft.subcategory.trim(),
      normalBalance: normalBalance(accountDraft.category),
      isControlAccount: accountDraft.isControlAccount,
      isSystem: false,
      description: accountDraft.description.trim(),
    }
    const saved = editingAccountId
      ? repositories.chartOfAccounts.update(editingAccountId, payload)
      : repositories.chartOfAccounts.create(payload)
    if (!saved) {
      toast.error('The chart account could not be saved.')
      return
    }
    toast.success(editingAccountId ? `${saved.accountCode} updated.` : `${saved.accountCode} created.`)
    setEditingAccountId('')
    setAccountDraft(createAccountDraft(companyId))
  }

  const editAccount = (account: ChartOfAccount) => {
    if (account.isSystem || vouchers.some((voucher) => voucher.lines.some((line) => line.accountId === account.id))) {
      toast.error('System accounts or accounts already used in a voucher cannot be edited.')
      return
    }
    setEditingAccountId(account.id)
    setAccountDraft({
      companyId: account.companyId,
      accountCode: account.accountCode,
      name: account.name,
      category: account.category,
      subcategory: account.subcategory,
      isControlAccount: account.isControlAccount,
      description: account.description,
    })
  }

  const toggleAccount = (account: ChartOfAccount) => {
    if (account.isSystem) {
      toast.error('Standard chart accounts cannot be deactivated.')
      return
    }
    if (account.isActive && vouchers.some((voucher) => voucher.lines.some((line) => line.accountId === account.id))) {
      toast.error('An account used by a voucher cannot be deactivated.')
      return
    }
    if (account.isActive) repositories.chartOfAccounts.deactivate(account.id)
    else repositories.chartOfAccounts.activate(account.id)
    toast.success(account.isActive ? `${account.accountCode} deactivated.` : `${account.accountCode} activated.`)
  }

  const closePeriod = (period: OrganizationSetup) => {
    const draftInPeriod = activeVouchers.some((voucher) =>
      voucher.companyId === period.companyId
      && voucher.voucherStatus === 'draft'
      && voucher.voucherDate >= (period.startDate ?? '')
      && voucher.voucherDate <= (period.endDate ?? ''),
    )
    if (draftInPeriod) {
      toast.error('Post or void all draft vouchers dated in this period before closing it.')
      return
    }
    const updated = repositories.organizationSetups.update(period.id, { status: 'closed' })
    if (!updated) {
      toast.error('The accounting period could not be closed.')
      return
    }
    toast.success(`${period.name} closed; new vouchers can no longer be posted to it.`)
  }

  const reopenPeriod = (period: OrganizationSetup) => {
    const updated = repositories.organizationSetups.update(period.id, { status: 'active' })
    if (!updated) {
      toast.error('The accounting period could not be reopened.')
      return
    }
    toast.success(`${period.name} reopened.`)
  }

  const setVoucherCompany = (companyId: string) => {
    const firstBranchId = companyBranches(companyId)[0]?.id ?? ''
    setVoucherDraft((current) => ({ ...current, companyId, branchId: firstBranchId }))
  }

  const updateVoucherLine = (index: number, patch: Partial<VoucherLineDraft>) => {
    setVoucherDraft((current) => ({
      ...current,
      lines: current.lines.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line),
    }))
  }

  const validateVoucher = (draft: VoucherDraft) => {
    const branch = branches.find((record) => record.id === draft.branchId && record.companyId === draft.companyId)
    if (!activeCompanies.some((company) => company.id === draft.companyId) || !branch) {
      toast.error('Choose a branch belonging to the selected company.')
      return undefined
    }
    if (!draft.voucherDate || draft.voucherDate > today) {
      toast.error('Voucher date must be today or earlier.')
      return undefined
    }
    if (!draft.narration.trim()) {
      toast.error('Enter a narration for the voucher.')
      return undefined
    }
    if (draft.lines.length < 2) {
      toast.error('A journal voucher needs at least two lines.')
      return undefined
    }
    const lines: JournalVoucherLine[] = []
    for (const draftLine of draft.lines) {
      const account = activeAccounts.find(
        (record) => record.id === draftLine.accountId && record.companyId === draft.companyId,
      )
      if (!account || !validAmount(draftLine.debit || '0') || !validAmount(draftLine.credit || '0')) {
        toast.error('Select an active company account and enter valid amounts on every voucher line.')
        return undefined
      }
      const debit = decimal(draftLine.debit)
      const credit = decimal(draftLine.credit)
      if (debit.isNegative() || credit.isNegative() || (debit.isZero() && credit.isZero()) || (debit.greaterThan(0) && credit.greaterThan(0))) {
        toast.error('Each voucher line must have either a positive debit or a positive credit, never both.')
        return undefined
      }
      lines.push({
        id: `jvl_${crypto.randomUUID().slice(0, 8)}`,
        accountId: account.id,
        accountCode: account.accountCode,
        accountName: account.name,
        description: draftLine.description.trim(),
        debit: debit.toFixed(2),
        credit: credit.toFixed(2),
      })
    }
    const debitTotal = lines.reduce((total, line) => total.plus(line.debit), new Decimal(0))
    const creditTotal = lines.reduce((total, line) => total.plus(line.credit), new Decimal(0))
    if (!debitTotal.greaterThan(0) || !debitTotal.equals(creditTotal)) {
      toast.error(`Voucher must balance. Debits: ${formatMoney(debitTotal)}; credits: ${formatMoney(creditTotal)}.`)
      return undefined
    }
    return {
      companyId: draft.companyId,
      branchId: branch.id,
      voucherDate: draft.voucherDate,
      voucherType: draft.voucherType,
      reference: draft.reference.trim(),
      narration: draft.narration.trim(),
      debitTotal: debitTotal.toFixed(2),
      creditTotal: creditTotal.toFixed(2),
      lines,
    }
  }

  const saveVoucher = (voucherStatus: 'draft' | 'posted') => {
    const payload = validateVoucher(voucherDraft)
    if (!payload) return
    if (voucherStatus === 'posted') {
      const error = periodError(payload.companyId, payload.voucherDate)
      if (error) {
        toast.error(error)
        return
      }
    }
    const saved = editingVoucherId
      ? repositories.journalVouchers.update(editingVoucherId, { ...payload, voucherStatus, status: voucherStatus })
      : repositories.journalVouchers.create({
          ...payload,
          code: nextDocumentNumber('JV', new Date(`${payload.voucherDate}T00:00:00`), payload.companyId),
          voucherStatus,
          status: voucherStatus,
        })
    if (!saved) {
      toast.error('The voucher could not be saved.')
      return
    }
    toast.success(`${saved.code} ${voucherStatus === 'posted' ? 'posted' : 'saved as a draft'}.`)
    setEditingVoucherId('')
    setVoucherDraft(createVoucherDraft(payload.companyId, payload.branchId))
  }

  const editVoucher = (voucher: JournalVoucher) => {
    if (voucher.voucherStatus !== 'draft') {
      toast.error('Only draft vouchers can be edited.')
      return
    }
    setEditingVoucherId(voucher.id)
    setVoucherDraft({
      companyId: voucher.companyId,
      branchId: voucher.branchId,
      voucherDate: voucher.voucherDate,
      voucherType: voucher.voucherType,
      reference: voucher.reference,
      narration: voucher.narration,
      lines: voucher.lines.map((line) => ({
        accountId: line.accountId,
        description: line.description,
        debit: line.debit,
        credit: line.credit,
      })),
    })
  }

  const postDraftVoucher = (voucher: JournalVoucher) => {
    const error = periodError(voucher.companyId, voucher.voucherDate)
    if (error) {
      toast.error(error)
      return
    }
    const lineAccounts = voucher.lines.map((line) => activeAccounts.find(
      (account) => account.id === line.accountId && account.companyId === voucher.companyId,
    ))
    if (lineAccounts.some((account) => !account)) {
      toast.error('A voucher account is no longer active. Edit the draft and select active accounts.')
      return
    }
    const debitTotal = voucher.lines.reduce((total, line) => total.plus(line.debit), new Decimal(0))
    const creditTotal = voucher.lines.reduce((total, line) => total.plus(line.credit), new Decimal(0))
    if (!debitTotal.greaterThan(0) || !debitTotal.equals(creditTotal)) {
      toast.error('This draft is not balanced and cannot be posted.')
      return
    }
    const updated = repositories.journalVouchers.update(voucher.id, {
      voucherStatus: 'posted',
      status: 'posted',
      debitTotal: debitTotal.toFixed(2),
      creditTotal: creditTotal.toFixed(2),
      lines: voucher.lines.map((line, index) => ({
        ...line,
        accountCode: lineAccounts[index]!.accountCode,
        accountName: lineAccounts[index]!.name,
      })),
    })
    if (!updated) {
      toast.error('This draft voucher could not be posted.')
      return
    }
    toast.success(`${voucher.code} posted.`)
  }

  const voidDraftVoucher = (voucher: JournalVoucher) => {
    if (voucher.voucherStatus !== 'draft') {
      toast.error('Only draft vouchers can be voided.')
      return
    }
    const updated = repositories.journalVouchers.update(voucher.id, { voucherStatus: 'voided', status: 'voided' })
    if (!updated) {
      toast.error('This draft voucher could not be voided.')
      return
    }
    toast.success(`${voucher.code} voided.`)
  }

  const reverseVoucher = (voucher: JournalVoucher) => {
    if (voucher.voucherStatus !== 'posted') {
      toast.error('Only a posted voucher can be reversed.')
      return
    }
    const error = periodError(voucher.companyId, today)
    if (error) {
      toast.error(`A reversal cannot be posted today: ${error}`)
      return
    }
    const reversalLines = voucher.lines.map((line) => ({
      ...line,
      id: `jvl_${crypto.randomUUID().slice(0, 8)}`,
      description: `Reversal · ${line.description || voucher.code}`,
      debit: line.credit,
      credit: line.debit,
    }))
    const total = reversalLines.reduce((sum, line) => sum.plus(line.debit), new Decimal(0))
    const reversal = repositories.journalVouchers.create({
      companyId: voucher.companyId,
      branchId: voucher.branchId,
      voucherDate: today,
      voucherType: 'journal',
      reference: `REV-${voucher.code}`,
      narration: `Reversal of ${voucher.code}: ${voucher.narration}`,
      voucherStatus: 'posted',
      debitTotal: total.toFixed(2),
      creditTotal: total.toFixed(2),
      reversalOfId: voucher.id,
      lines: reversalLines,
      code: nextDocumentNumber('JV', new Date(), voucher.companyId),
      status: 'posted',
    })
    const original = repositories.journalVouchers.update(voucher.id, { voucherStatus: 'reversed', status: 'reversed' })
    if (!original) {
      toast.error(`${reversal.code} was created, but the original voucher could not be marked reversed.`)
      return
    }
    toast.success(`${voucher.code} reversed by ${reversal.code}.`)
  }

  const accountColumns: Column<ChartOfAccount>[] = [
    { key: 'accountCode', header: 'Account code', value: (row) => row.accountCode, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.accountCode}</span> },
    { key: 'name', header: 'Account name', value: (row) => row.name, sortable: true, cell: (row) => <div><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{row.description || row.subcategory}</p></div> },
    { key: 'company', header: 'Company', value: (row) => companyName(row.companyId), cell: (row) => companyName(row.companyId) },
    { key: 'category', header: 'Category', value: (row) => row.category, cell: (row) => row.category.replace(/-/g, ' ') },
    { key: 'normal', header: 'Normal balance', value: (row) => row.normalBalance, cell: (row) => row.normalBalance.toUpperCase() },
    { key: 'control', header: 'Control', value: (row) => row.isControlAccount ? 'Yes' : 'No', cell: (row) => row.isControlAccount ? 'Yes' : '—' },
    { key: 'status', header: 'Status', value: (row) => row.isActive ? 'Active' : 'Inactive', cell: (row) => <StatusBadge status={row.isActive ? 'active' : 'inactive'} /> },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {!row.isSystem && <Button size="sm" variant="outline" onClick={() => editAccount(row)}>Edit</Button>}
          <Button size="sm" variant="ghost" disabled={row.isSystem} onClick={() => toggleAccount(row)}>
            {row.isActive ? 'Deactivate' : 'Activate'}
          </Button>
        </div>
      ),
    },
  ]

  const voucherColumns: Column<JournalVoucher>[] = [
    { key: 'code', header: 'Voucher', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'date', header: 'Date', value: (row) => row.voucherDate, sortable: true, cell: (row) => formatDate(row.voucherDate) },
    { key: 'company', header: 'Company / branch', value: (row) => `${companyName(row.companyId)} ${branchName(row.branchId)}`, cell: (row) => <div><p>{companyName(row.companyId)}</p><p className="text-xs text-muted-foreground">{branchName(row.branchId)}</p></div> },
    { key: 'type', header: 'Type', value: (row) => row.voucherType, cell: (row) => row.voucherType },
    { key: 'reference', header: 'Reference / narration', value: (row) => `${row.reference} ${row.narration}`, cell: (row) => <div><p>{row.reference || '—'}</p><p className="max-w-xs truncate text-xs text-muted-foreground">{row.narration}</p></div> },
    { key: 'debit', header: 'Debit', value: (row) => Number(row.debitTotal), align: 'right', cell: (row) => formatMoney(row.debitTotal) },
    { key: 'credit', header: 'Credit', value: (row) => Number(row.creditTotal), align: 'right', cell: (row) => formatMoney(row.creditTotal) },
    { key: 'status', header: 'Status', value: (row) => row.voucherStatus, cell: (row) => <StatusBadge status={row.voucherStatus} /> },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.voucherStatus === 'draft' && (
            <>
              <Button size="sm" variant="outline" onClick={() => editVoucher(row)}>Edit</Button>
              <Button size="sm" onClick={() => postDraftVoucher(row)}><CheckIcon data-icon="inline-start" />Post</Button>
              <Button size="sm" variant="ghost" onClick={() => voidDraftVoucher(row)}>Void</Button>
            </>
          )}
          {row.voucherStatus === 'posted' && (
            <Button size="sm" variant="outline" onClick={() => reverseVoucher(row)}><RotateCcwIcon data-icon="inline-start" />Reverse</Button>
          )}
          {row.voucherStatus === 'reversed' && <StatusBadge status="reversed" />}
        </div>
      ),
    },
  ]

  const allCompanyVoucherLines = (companyId: string, throughDate = '9999-12-31') =>
    postedVouchers
      .filter((voucher) => voucher.companyId === companyId && voucher.voucherDate <= throughDate)
      .flatMap((voucher) => voucher.lines)

  if (pageKey === 'chart-of-accounts') {
    const accountCount = activeAccounts.length
    const postedCount = postedVouchers.length
    const journalTotal = postedVouchers.reduce((total, voucher) => total.plus(voucher.debitTotal), new Decimal(0))
    const openPeriods = periods.filter((period) => period.isActive && period.status !== 'closed').length
    const companyPeriods = companyPeriodRows(accountDraft.companyId)
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <Header pageKey={pageKey} description="Maintain a company chart of accounts and review the current state of double-entry accounting." actions={<Button nativeButton={false} variant="outline" render={<Link href="/accounting/vouchers" />}><FileTextIcon data-icon="inline-start" />Voucher register</Button>} />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Active accounts" value={String(accountCount)} note={`${activeCompanies.length} active companies.`} icon={<LandmarkIcon className="size-5" />} />
          <MetricCard label="Posted vouchers" value={String(postedCount)} note="Draft and void vouchers are excluded from reports." icon={<FileTextIcon className="size-5" />} />
          <MetricCard label="Posted journal value" value={formatMoney(journalTotal)} note="Total debits across posted vouchers." icon={<WalletIcon className="size-5" />} />
          <MetricCard label="Open periods" value={String(openPeriods)} note="Manage dates in Organization → Accounting Periods." icon={<CalendarDaysIcon className="size-5" />} />
        </div>
        <Card>
          <CardHeader><CardTitle>{editingAccountId ? 'Edit chart account' : 'Add chart account'}</CardTitle><CardDescription>Each company starts with a standard transport chart. Account codes must be unique within the company.</CardDescription></CardHeader>
          <CardContent>
            <form className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" onSubmit={saveAccount}>
              <SelectField id="account-company" label="Company" value={accountDraft.companyId} onChange={(value) => {
                setAccountDraft(createAccountDraft(value))
                setEditingAccountId('')
              }} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
              <Field id="account-code" label="Account code" value={accountDraft.accountCode} onChange={(value) => setAccountDraft((current) => ({ ...current, accountCode: value }))} required placeholder="e.g. 6400" />
              <Field id="account-name" label="Account name" value={accountDraft.name} onChange={(value) => setAccountDraft((current) => ({ ...current, name: value }))} required />
              <SelectField id="account-category" label="Category" value={accountDraft.category} onChange={(value) => setAccountDraft((current) => ({ ...current, category: value as AccountCategory }))} options={categoryOptions} required />
              <Field id="account-subcategory" label="Subcategory" value={accountDraft.subcategory} onChange={(value) => setAccountDraft((current) => ({ ...current, subcategory: value }))} required placeholder="Current asset, operating cost…" />
              <SelectField id="account-control" label="Control account" value={accountDraft.isControlAccount ? 'yes' : 'no'} onChange={(value) => setAccountDraft((current) => ({ ...current, isControlAccount: value === 'yes' }))} options={[{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }]} />
              <div className="grid content-start gap-1.5"><Label>Normal balance</Label><div className="flex h-9 items-center rounded-md border bg-muted px-3 text-sm capitalize">{normalBalance(accountDraft.category)}</div></div>
              <Field id="account-description" label="Description" value={accountDraft.description} onChange={(value) => setAccountDraft((current) => ({ ...current, description: value }))} />
              <div className="flex flex-wrap items-end gap-2">
                <Button type="submit"><PlusIcon data-icon="inline-start" />{editingAccountId ? 'Save changes' : 'Create account'}</Button>
                {editingAccountId && <Button type="button" variant="outline" onClick={() => { setEditingAccountId(''); setAccountDraft(createAccountDraft(accountDraft.companyId)) }}>Cancel edit</Button>}
              </div>
            </form>
          </CardContent>
        </Card>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
          <Card>
            <CardHeader><CardTitle>Company chart of accounts</CardTitle><CardDescription>System accounts are retained for consistent receivable, payable and inventory reporting.</CardDescription></CardHeader>
            <CardContent><DataTable rows={accounts.filter((account) => account.companyId === accountDraft.companyId)} columns={accountColumns} exportName="chart-of-accounts" searchPlaceholder="Search code, name or category" emptyTitle="No accounts for this company" emptyDescription="Add a chart account to get started." /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Accounting periods</CardTitle><CardDescription>Voucher posting is restricted to open periods when periods are configured.</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              {companyPeriods.length === 0 ? (
                <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">No periods configured. Vouchers may be posted until an accounting period is defined.</p>
              ) : (
                companyPeriods.map((period) => (
                  <div key={period.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                    <div><p className="font-medium">{period.name}</p><p className="text-xs text-muted-foreground">{period.startDate} – {period.endDate}</p></div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={!period.isActive ? 'inactive' : period.status === 'closed' ? 'closed' : 'open'} />
                      {period.status === 'closed'
                        ? <Button size="sm" variant="outline" onClick={() => reopenPeriod(period)}>Reopen</Button>
                        : <Button size="sm" variant="outline" onClick={() => closePeriod(period)} disabled={!period.isActive}>Close</Button>}
                    </div>
                  </div>
                ))
              )}
              <Button nativeButton={false} variant="outline" render={<Link href="/organization/accounting-periods" />}>Configure periods</Button>
            </CardContent>
          </Card>
        </div>
        <Card>
          <CardHeader><CardTitle>Accounting workspace</CardTitle><CardDescription>Open an operational subledger or financial report.</CardDescription></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {pageLinks.filter((link) => link.key !== 'chart-of-accounts').map((link) => (
              <Link key={link.key} href={`/accounting/${link.key}`} className="group rounded-lg border p-4 transition-colors hover:bg-muted/50">
                <div className="mb-3 flex items-center justify-between"><span className="rounded-md bg-primary/10 p-2 text-primary"><ArrowRightIcon className="size-4" /></span><ArrowRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1" /></div>
                <p className="font-medium">{pageTitles[link.key]}</p><p className="mt-1 text-sm text-muted-foreground">{link.description}</p>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    )
  }

  if (pageKey === 'vouchers') {
    const activeBranches = companyBranches(voucherDraft.companyId)
    const debitPreview = voucherDraft.lines.reduce((sum, line) => sum.plus(decimal(line.debit)), new Decimal(0))
    const creditPreview = voucherDraft.lines.reduce((sum, line) => sum.plus(decimal(line.credit)), new Decimal(0))
    const periodsForDraft = companyPeriodRows(voucherDraft.companyId)
    const setLine = (index: number, patch: Partial<VoucherLineDraft>) => updateVoucherLine(index, patch)
    const periodColumns: Column<OrganizationSetup>[] = [
      { key: 'name', header: 'Period', value: (row) => row.name, sortable: true, cell: (row) => <div><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{row.startDate} – {row.endDate}</p></div> },
      { key: 'company', header: 'Company', value: (row) => companyName(row.companyId), cell: (row) => companyName(row.companyId) },
      { key: 'status', header: 'Posting status', value: (row) => !row.isActive ? 'inactive' : row.status === 'closed' ? 'closed' : 'open', cell: (row) => <StatusBadge status={!row.isActive ? 'inactive' : row.status === 'closed' ? 'closed' : 'open'} /> },
      { key: 'action', header: 'Action', cell: (row) => row.status === 'closed' ? <Button size="sm" variant="outline" onClick={() => reopenPeriod(row)}>Reopen</Button> : <Button size="sm" variant="outline" onClick={() => closePeriod(row)} disabled={!row.isActive}>Close period</Button> },
    ]
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <Header pageKey={pageKey} description="Create balanced double-entry vouchers, keep drafts editable, and reverse posted entries with an auditable counter-voucher." actions={<Button nativeButton={false} variant="outline" render={<Link href="/accounting/general-ledger" />}><ScaleIcon data-icon="inline-start" />General ledger</Button>} />
        <Card>
          <CardHeader><CardTitle>{editingVoucherId ? 'Edit draft voucher' : 'New voucher'}</CardTitle><CardDescription>Debit and credit totals must match before a voucher can be posted. Drafts do not affect reports.</CardDescription></CardHeader>
          <CardContent>
            <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); saveVoucher('draft') }}>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <SelectField id="voucher-company" label="Company" value={voucherDraft.companyId} onChange={setVoucherCompany} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
                <SelectField id="voucher-branch" label="Branch" value={voucherDraft.branchId} onChange={(value) => setVoucherDraft((current) => ({ ...current, branchId: value }))} options={activeBranches.map((branch) => ({ value: branch.id, label: branch.name }))} required />
                <Field id="voucher-date" label="Voucher date" type="date" max={today} value={voucherDraft.voucherDate} onChange={(value) => setVoucherDraft((current) => ({ ...current, voucherDate: value }))} required />
                <SelectField id="voucher-type" label="Voucher type" value={voucherDraft.voucherType} onChange={(value) => setVoucherDraft((current) => ({ ...current, voucherType: value as JournalVoucherType }))} options={voucherTypeOptions} required />
                <Field id="voucher-reference" label="Reference" value={voucherDraft.reference} onChange={(value) => setVoucherDraft((current) => ({ ...current, reference: value }))} placeholder="Invoice, receipt or source reference" />
                <div className="grid content-start gap-1.5 sm:col-span-2"><Label htmlFor="voucher-narration">Narration <span className="text-destructive">*</span></Label><Textarea id="voucher-narration" value={voucherDraft.narration} onChange={(event) => setVoucherDraft((current) => ({ ...current, narration: event.target.value }))} required /></div>
              </div>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-medium">Voucher lines</h3>
                  <Button type="button" size="sm" variant="outline" onClick={() => setVoucherDraft((current) => ({ ...current, lines: [...current.lines, { accountId: '', description: '', debit: '', credit: '' }] }))}><PlusIcon data-icon="inline-start" />Add line</Button>
                </div>
                {voucherDraft.lines.map((line, index) => (
                  <div key={index} className="grid gap-3 rounded-lg border p-3 md:grid-cols-[minmax(190px,1.1fr)_minmax(160px,1fr)_140px_140px_auto] md:items-end">
                    <SelectField id={`voucher-account-${index}`} label="Account" value={line.accountId} onChange={(value) => setLine(index, { accountId: value })} options={voucherAccounts.map((account) => ({ value: account.id, label: `${account.accountCode} · ${account.name}` }))} required />
                    <Field id={`voucher-line-description-${index}`} label="Line description" value={line.description} onChange={(value) => setLine(index, { description: value })} />
                    <Field id={`voucher-debit-${index}`} label="Debit (৳)" type="number" min="0" step="0.01" value={line.debit} onChange={(value) => setLine(index, { debit: value, credit: value ? '' : line.credit })} />
                    <Field id={`voucher-credit-${index}`} label="Credit (৳)" type="number" min="0" step="0.01" value={line.credit} onChange={(value) => setLine(index, { credit: value, debit: value ? '' : line.debit })} />
                    <Button type="button" variant="ghost" size="icon" aria-label="Remove voucher line" disabled={voucherDraft.lines.length <= 2} onClick={() => setVoucherDraft((current) => ({ ...current, lines: current.lines.filter((_, lineIndex) => lineIndex !== index) }))}><XIcon className="size-4" /></Button>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/50 p-3">
                <p className="text-sm">Debits <strong>{formatMoney(debitPreview)}</strong> · Credits <strong>{formatMoney(creditPreview)}</strong> · Difference <strong>{formatMoney(debitPreview.minus(creditPreview).abs())}</strong></p>
                <div className="flex gap-2">
                  {editingVoucherId && <Button type="button" variant="outline" onClick={() => { setEditingVoucherId(''); setVoucherDraft(createVoucherDraft(voucherDraft.companyId, voucherDraft.branchId)) }}>Cancel edit</Button>}
                  <Button type="submit" variant="outline">Save draft</Button>
                  <Button type="button" onClick={() => saveVoucher('posted')}><CheckIcon data-icon="inline-start" />Post voucher</Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Voucher register</CardTitle><CardDescription>Posted and reversed vouchers feed the general ledger and financial statements.</CardDescription></CardHeader>
          <CardContent><DataTable rows={activeVouchers} columns={voucherColumns} exportName="voucher-register" searchPlaceholder="Search voucher, narration or reference" emptyTitle="No vouchers" emptyDescription="Create a balanced voucher above to begin." /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Period control</CardTitle><CardDescription>Close periods to prevent new postings to a completed accounting date range.</CardDescription></CardHeader>
          <CardContent>
            {periodsForDraft.length === 0
              ? <div className="space-y-3"><p className="text-sm text-muted-foreground">No periods are configured for this company. Posting remains available until a period is added.</p><Button nativeButton={false} variant="outline" render={<Link href="/organization/accounting-periods" />}>Configure accounting periods</Button></div>
              : <DataTable rows={periodsForDraft} columns={periodColumns} searchPlaceholder="Search periods" emptyTitle="No periods" emptyDescription="Configure an accounting period in Organization." />}
          </CardContent>
        </Card>
      </div>
    )
  }

  if (pageKey === 'general-ledger') {
    const selectedAccount = activeAccounts.find((account) => account.id === ledgerAccountId && account.companyId === ledgerCompanyId)
    const companyTransactions = postedVouchers
      .filter((voucher) => voucher.companyId === ledgerCompanyId)
      .sort((a, b) => a.voucherDate.localeCompare(b.voucherDate) || a.createdAt.localeCompare(b.createdAt))
    const openingBalance = companyTransactions
      .filter((voucher) => voucher.voucherDate < ledgerFrom)
      .flatMap((voucher) => voucher.lines)
      .filter((line) => line.accountId === ledgerAccountId)
      .reduce((total, line) => total.plus(line.debit).minus(line.credit), new Decimal(0))
    let runningBalance = openingBalance
    const ledgerRows: LedgerRow[] = selectedAccount
      ? companyTransactions
          .filter((voucher) => voucher.voucherDate >= ledgerFrom && voucher.voucherDate <= ledgerTo)
          .flatMap((voucher) => voucher.lines
            .filter((line) => line.accountId === selectedAccount.id)
            .map((line) => {
              runningBalance = runningBalance.plus(line.debit).minus(line.credit)
              return {
                id: `${voucher.id}-${line.id}`,
                date: voucher.voucherDate,
                voucherCode: voucher.code,
                voucherType: voucher.voucherType,
                reference: voucher.reference,
                description: line.description || voucher.narration,
                debit: line.debit,
                credit: line.credit,
                balance: runningBalance.toFixed(2),
              }
            }))
      : []
    const sideFor = (balance: string) => decimal(balance).isNegative() ? 'Cr' : 'Dr'
    const ledgerColumns: Column<LedgerRow>[] = [
      { key: 'date', header: 'Date', value: (row) => row.date, sortable: true, cell: (row) => formatDate(row.date) },
      { key: 'voucher', header: 'Voucher', value: (row) => row.voucherCode, sortable: true, cell: (row) => <span className="font-mono">{row.voucherCode}</span> },
      { key: 'type', header: 'Type', value: (row) => row.voucherType, cell: (row) => row.voucherType },
      { key: 'reference', header: 'Reference / details', value: (row) => `${row.reference} ${row.description}`, cell: (row) => <div><p>{row.reference || '—'}</p><p className="max-w-sm truncate text-xs text-muted-foreground">{row.description}</p></div> },
      { key: 'debit', header: 'Debit', value: (row) => Number(row.debit), align: 'right', cell: (row) => decimal(row.debit).isZero() ? '—' : formatMoney(row.debit) },
      { key: 'credit', header: 'Credit', value: (row) => Number(row.credit), align: 'right', cell: (row) => decimal(row.credit).isZero() ? '—' : formatMoney(row.credit) },
      { key: 'balance', header: 'Balance', value: (row) => Number(row.balance), align: 'right', cell: (row) => <span className="font-medium">{formatMoney(decimal(row.balance).abs())} {sideFor(row.balance)}</span> },
    ]
    const periodCheck = ledgerFrom && ledgerTo && ledgerFrom > ledgerTo
    const totalDebits = ledgerRows.reduce((total, row) => total.plus(row.debit), new Decimal(0))
    const totalCredits = ledgerRows.reduce((total, row) => total.plus(row.credit), new Decimal(0))
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <Header pageKey={pageKey} description="Trace posted voucher activity by account, date range and running balance." actions={<Button nativeButton={false} variant="outline" render={<Link href="/accounting/vouchers" />}><FileTextIcon data-icon="inline-start" />Voucher register</Button>} />
        <Card>
          <CardHeader><CardTitle>Ledger filters</CardTitle><CardDescription>Only posted and reversed vouchers are included.</CardDescription></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SelectField id="ledger-company" label="Company" value={ledgerCompanyId} onChange={(value) => { setLedgerCompanyId(value); setLedgerAccountId('') }} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
            <SelectField id="ledger-account" label="Account" value={ledgerAccountId} onChange={setLedgerAccountId} options={accountsFor(ledgerCompanyId, true).map((account) => ({ value: account.id, label: `${account.accountCode} · ${account.name}${account.isActive ? '' : ' (inactive)'}` }))} required />
            <Field id="ledger-from" label="From" type="date" value={ledgerFrom} onChange={setLedgerFrom} required />
            <Field id="ledger-to" label="To" type="date" value={ledgerTo} onChange={setLedgerTo} required />
          </CardContent>
        </Card>
        {periodCheck && <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">The start date must be on or before the end date.</p>}
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard label="Opening balance" value={selectedAccount ? `${formatMoney(openingBalance.abs())} ${sideFor(openingBalance.toFixed(2))}` : '—'} note={selectedAccount?.name ?? 'Select an account.'} icon={<WalletIcon className="size-5" />} />
          <MetricCard label="Period debits" value={formatMoney(totalDebits)} note={`${ledgerRows.length} posted account movements.`} icon={<PlusIcon className="size-5" />} />
          <MetricCard label="Period credits" value={formatMoney(totalCredits)} note={`Closing balance ${selectedAccount ? `${formatMoney(runningBalance.abs())} ${sideFor(runningBalance.toFixed(2))}` : '—'}.`} icon={<ScaleIcon className="size-5" />} />
        </div>
        <Card>
          <CardHeader><CardTitle>{selectedAccount ? `${selectedAccount.accountCode} · ${selectedAccount.name}` : 'Account ledger'}</CardTitle><CardDescription>Opening balance is calculated from earlier posted entries; the running balance is debit less credit.</CardDescription></CardHeader>
          <CardContent><DataTable rows={periodCheck ? [] : ledgerRows} columns={ledgerColumns} exportName="general-ledger" searchPlaceholder="Search voucher or reference" emptyTitle="No account activity" emptyDescription="Choose an account with posted vouchers in this date range." /></CardContent>
        </Card>
      </div>
    )
  }

  if (pageKey === 'trial-balance') {
    const trialLines = allCompanyVoucherLines(trialCompanyId, trialDate)
    const rows: BalanceRow[] = accountsFor(trialCompanyId, true).map((account) => {
      const rawBalance = accountNet(account, trialLines)
      const debitBalance = rawBalance.greaterThan(0) ? rawBalance : new Decimal(0)
      const creditBalance = rawBalance.lessThan(0) ? rawBalance.abs() : new Decimal(0)
      return {
        id: account.id,
        accountCode: account.accountCode,
        name: account.name,
        category: account.category,
        debit: debitBalance.toFixed(2),
        credit: creditBalance.toFixed(2),
        balance: rawBalance.toFixed(2),
      }
    }).filter((row) => !decimal(row.debit).isZero() || !decimal(row.credit).isZero())
    const debitTotal = rows.reduce((total, row) => total.plus(row.debit), new Decimal(0))
    const creditTotal = rows.reduce((total, row) => total.plus(row.credit), new Decimal(0))
    const columns: Column<BalanceRow>[] = [
      { key: 'accountCode', header: 'Account code', value: (row) => row.accountCode, sortable: true, cell: (row) => <span className="font-mono">{row.accountCode}</span> },
      { key: 'name', header: 'Account', value: (row) => row.name, sortable: true, cell: (row) => <div><p className="font-medium">{row.name}</p><p className="text-xs capitalize text-muted-foreground">{row.category.replace(/-/g, ' ')}</p></div> },
      { key: 'debit', header: 'Debit balance', value: (row) => Number(row.debit), align: 'right', cell: (row) => decimal(row.debit).isZero() ? '—' : formatMoney(row.debit) },
      { key: 'credit', header: 'Credit balance', value: (row) => Number(row.credit), align: 'right', cell: (row) => decimal(row.credit).isZero() ? '—' : formatMoney(row.credit) },
    ]
    const balanced = debitTotal.equals(creditTotal)
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <Header pageKey={pageKey} description="Summarize posted account balances and confirm total debits equal total credits." />
        <Card>
          <CardHeader><CardTitle>Trial balance filters</CardTitle><CardDescription>Balances include all posted entries up to the selected date.</CardDescription></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <SelectField id="trial-company" label="Company" value={trialCompanyId} onChange={setTrialCompanyId} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
            <Field id="trial-date" label="As of date" type="date" max={today} value={trialDate} onChange={setTrialDate} required />
          </CardContent>
        </Card>
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard label="Debit balances" value={formatMoney(debitTotal)} note={`${rows.length} accounts with activity.`} icon={<PlusIcon className="size-5" />} />
          <MetricCard label="Credit balances" value={formatMoney(creditTotal)} note="Net credit balances after offsetting debit entries." icon={<ScaleIcon className="size-5" />} />
          <MetricCard label="Trial balance" value={balanced ? 'Balanced' : 'Out of balance'} note={balanced ? 'Double-entry totals agree.' : `Difference ${formatMoney(debitTotal.minus(creditTotal).abs())}.`} icon={balanced ? <CheckIcon className="size-5" /> : <XIcon className="size-5" />} />
        </div>
        <Card>
          <CardHeader><CardTitle>{companyName(trialCompanyId)} · {formatDate(trialDate)}</CardTitle><CardDescription>Only accounts with non-zero posted balances are displayed.</CardDescription></CardHeader>
          <CardContent><DataTable rows={rows} columns={columns} exportName="trial-balance" searchPlaceholder="Search account code or name" emptyTitle="No posted balances" emptyDescription="Post a balanced voucher to populate the trial balance." /></CardContent>
        </Card>
      </div>
    )
  }

  if (pageKey === 'receivables') {
    const customerRecords = masterData.filter((record) => record.kind === 'customers')
    const relevantBookings = bookings.filter((booking) =>
      booking.isActive && booking.status !== 'cancelled' && booking.companyId === receivableCompanyId,
    )
    const receivableRows: ReceivableRow[] = relevantBookings.flatMap((booking) => {
      const customer = customerRecords.find((record) => record.id === booking.customerId)
        ?? customerRecords.find((record) => record.name.toLocaleLowerCase() === booking.customerName.toLocaleLowerCase() && (!record.companyId || record.companyId === booking.companyId))
      const invoiceDate = booking.createdAt.slice(0, 10)
      const baseDueDate = booking.paymentTerm === 'Prepaid' ? booking.pickupDate : booking.deliveryDate || booking.pickupDate
      const configuredCreditDays = Number(customer?.creditDays ?? '30')
      const creditDays = Number.isFinite(configuredCreditDays) ? Math.max(0, Math.trunc(configuredCreditDays)) : 30
      const creditDueDate = baseDueDate ? new Date(`${baseDueDate}T00:00:00Z`) : undefined
      creditDueDate?.setUTCDate(creditDueDate.getUTCDate() + creditDays)
      const dueDate = booking.paymentTerm === 'Credit' && creditDueDate
        ? creditDueDate.toISOString().slice(0, 10)
        : baseDueDate || invoiceDate
      const linkedReceipts = customerPayments.filter((payment) => payment.isActive && payment.bookingId === booking.id)
      const receiptsTotal = linkedReceipts.reduce((total, payment) => total.plus(payment.amount), new Decimal(0))
      const gross = decimal(booking.freightCharge)
      const advance = decimal(booking.advanceAmount)
      const balance = Decimal.max(gross.minus(advance).minus(receiptsTotal), 0)
      if (!balance.greaterThan(0)) return []
      return [{
        id: booking.id,
        booking,
        customer: customer?.name ?? booking.customerName,
        invoiceDate,
        dueDate,
        gross,
        advance,
        receipts: receiptsTotal,
        balance,
        overdueDays: daysPastDue(dueDate, today),
      }]
    })
    const selectedReceivable = receivableRows.find((row) => row.id === selectedReceivableId)
    const outstanding = receivableRows.reduce((total, row) => total.plus(row.balance), new Decimal(0))
    const overdueTotal = receivableRows.filter((row) => row.overdueDays > 0).reduce((total, row) => total.plus(row.balance), new Decimal(0))
    const recordCustomerReceipt = (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      if (!selectedReceivable || !validAmount(receivableAmount) || !decimal(receivableAmount).greaterThan(0)) {
        toast.error('Choose an open booking and enter a positive receipt amount.')
        return
      }
      const amount = decimal(receivableAmount)
      if (amount.greaterThan(selectedReceivable.balance)) {
        toast.error(`Receipt cannot exceed the remaining ${formatMoney(selectedReceivable.balance)}.`)
        return
      }
      if (!receivableDate || receivableDate < selectedReceivable.invoiceDate || receivableDate > today) {
        toast.error('Receipt date must be between the booking date and today.')
        return
      }
      const closedPeriod = periodError(selectedReceivable.booking.companyId, receivableDate)
      if (closedPeriod) {
        toast.error(closedPeriod)
        return
      }
      const customerId = selectedReceivable.booking.customerId
        ?? customerRecords.find((record) => record.name.toLocaleLowerCase() === selectedReceivable.customer.toLocaleLowerCase() && (!record.companyId || record.companyId === selectedReceivable.booking.companyId))?.id
      if (!customerId) {
        toast.error('Link this booking to a customer master record before recording a receipt.')
        return
      }
      const payment: CustomerPayment = repositories.customerPayments.create({
        customerId,
        companyId: selectedReceivable.booking.companyId,
        bookingId: selectedReceivable.booking.id,
        paymentDate: receivableDate,
        amount: amount.toFixed(2),
        paymentMethod: receivableMethod,
        reference: receivableReference.trim(),
        note: receivableNote.trim(),
        code: nextDocumentNumber('CRP', new Date(`${receivableDate}T00:00:00`), selectedReceivable.booking.companyId),
        status: 'completed',
      })
      toast.success(`${formatMoney(payment.amount)} received for ${selectedReceivable.booking.code}.`)
      setSelectedReceivableId('')
      setReceivableAmount('')
      setReceivableReference('')
      setReceivableNote('')
    }
    const columns: Column<ReceivableRow>[] = [
      { key: 'booking', header: 'Booking / invoice', value: (row) => row.booking.code, sortable: true, cell: (row) => <div><p className="font-mono font-medium">{row.booking.code}</p><p className="text-xs text-muted-foreground">{row.booking.originCity} → {row.booking.destinationCity}</p></div> },
      { key: 'customer', header: 'Customer', value: (row) => row.customer, sortable: true, cell: (row) => <div><p className="font-medium">{row.customer}</p><p className="text-xs text-muted-foreground">{companyName(row.booking.companyId)}</p></div> },
      { key: 'invoiceDate', header: 'Invoice date', value: (row) => row.invoiceDate, sortable: true, cell: (row) => formatDate(row.invoiceDate) },
      { key: 'dueDate', header: 'Due date', value: (row) => row.dueDate, sortable: true, cell: (row) => formatDate(row.dueDate) },
      { key: 'gross', header: 'Gross', value: (row) => row.gross.toNumber(), align: 'right', cell: (row) => formatMoney(row.gross) },
      { key: 'paid', header: 'Advance / receipts', value: (row) => row.advance.plus(row.receipts).toNumber(), align: 'right', cell: (row) => formatMoney(row.advance.plus(row.receipts)) },
      { key: 'balance', header: 'Outstanding', value: (row) => row.balance.toNumber(), align: 'right', cell: (row) => <span className="font-medium">{formatMoney(row.balance)}</span> },
      { key: 'age', header: 'Aging', value: (row) => row.overdueDays, cell: (row) => <StatusBadge status={row.overdueDays ? 'overdue' : 'current'} /> },
    ]
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <Header pageKey={pageKey} description="Track outstanding booking charges net of advances and receipts, review aging, and record customer payments against a booking." />
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard label="Open invoices" value={String(receivableRows.length)} note="Bookings with a positive remaining balance." icon={<FileTextIcon className="size-5" />} />
          <MetricCard label="Total receivables" value={formatMoney(outstanding)} note="Net of booking advances and linked receipts." icon={<WalletIcon className="size-5" />} />
          <MetricCard label="Past due" value={formatMoney(overdueTotal)} note={`${receivableRows.filter((row) => row.overdueDays > 0).length} overdue bookings.`} icon={<CalendarDaysIcon className="size-5" />} />
        </div>
        <Card>
          <CardHeader><CardTitle>Record customer receipt</CardTitle><CardDescription>Receipts are linked to a booking and cannot exceed its remaining balance.</CardDescription></CardHeader>
          <CardContent>
            {receivableRows.length === 0 ? <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">There are no open booking balances for this company.</p> : (
              <form className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" onSubmit={recordCustomerReceipt}>
                <SelectField id="ar-company" label="Company" value={receivableCompanyId} onChange={(value) => { setReceivableCompanyId(value); setSelectedReceivableId(''); setReceivableAmount('') }} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
                <SelectField id="ar-booking" label="Open booking" value={selectedReceivableId} onChange={(value) => { setSelectedReceivableId(value); setReceivableAmount('') }} options={receivableRows.map((row) => ({ value: row.id, label: `${row.booking.code} · ${row.customer} · ${formatMoney(row.balance)} due` }))} required />
                <Field id="ar-date" label="Receipt date" type="date" max={today} value={receivableDate} onChange={setReceivableDate} required />
                <Field id="ar-amount" label="Amount (৳)" type="number" min="0.01" max={selectedReceivable?.balance.toFixed(2)} step="0.01" value={receivableAmount} onChange={setReceivableAmount} required />
                <SelectField id="ar-method" label="Payment method" value={receivableMethod} onChange={(value) => setReceivableMethod(value as ExpensePaymentMethod)} options={paymentMethods.map((method) => ({ value: method, label: method }))} required />
                <Field id="ar-reference" label="Receipt reference" value={receivableReference} onChange={setReceivableReference} />
                <Field id="ar-note" label="Note" value={receivableNote} onChange={setReceivableNote} />
                <div className="flex items-end"><Button type="submit" disabled={!selectedReceivable}><WalletIcon data-icon="inline-start" />Record receipt</Button></div>
              </form>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Accounts receivable aging</CardTitle><CardDescription>Due date follows the booking's pickup/delivery date and customer credit days.</CardDescription></CardHeader>
          <CardContent>
            <div className="mb-4 max-w-sm"><SelectField id="ar-report-company" label="Report company" value={receivableCompanyId} onChange={(value) => { setReceivableCompanyId(value); setSelectedReceivableId('') }} options={companies.map((company) => ({ value: company.id, label: company.name }))} required /></div>
            <DataTable rows={receivableRows} columns={columns} exportName="accounts-receivable" searchPlaceholder="Search booking or customer" emptyTitle="No outstanding receivables" emptyDescription="Open booking balances will appear here." />
          </CardContent>
        </Card>
        <p className="text-xs text-muted-foreground">Receivable balances are sourced from bookings, advances and the customer payment register. General Ledger balances are based on posted vouchers.</p>
      </div>
    )
  }

  if (pageKey === 'payables') {
    const companyExpenses = expenses.filter((expense) =>
      expense.isActive && expense.status === 'approved' && expense.companyId === payableCompanyId,
    )
    const companyReceipts = receipts.filter((receipt) =>
      receipt.isActive && receipt.receiptStatus === 'posted' && receipt.companyId === payableCompanyId,
    )
    const payableRows: PayableRow[] = [
      ...companyExpenses.flatMap((expense: Expense) => {
        const payments = expenseSettlements.filter((settlement: ExpenseSettlement) => settlement.isActive && settlement.expenseId === expense.id)
        const paid = payments.reduce((total, payment) => total.plus(payment.amount), new Decimal(0))
        const amount = decimal(expense.amount)
        const balance = Decimal.max(amount.minus(paid), 0)
        return balance.greaterThan(0) ? [{
          id: `expense:${expense.id}`,
          sourceId: expense.id,
          sourceType: 'expense' as const,
          code: expense.code,
          companyId: expense.companyId,
          branchId: expense.branchId,
          supplier: expense.payee,
          date: expense.expenseDate,
          amount,
          paid,
          balance,
        }] : []
      }),
      ...companyReceipts.flatMap((receipt: GoodsReceiptNote) => {
        const payments = supplierPayments.filter((payment: SupplierPayment) => payment.isActive && payment.goodsReceiptNoteId === receipt.id)
        const paid = payments.reduce((total, payment) => total.plus(payment.amount), new Decimal(0))
        const amount = decimal(receipt.totalValue)
        const balance = Decimal.max(amount.minus(paid), 0)
        return balance.greaterThan(0) ? [{
          id: `receipt:${receipt.id}`,
          sourceId: receipt.id,
          sourceType: 'receipt' as const,
          code: receipt.code,
          companyId: receipt.companyId,
          branchId: receipt.branchId,
          supplier: receipt.supplierName,
          date: receipt.receiptDate,
          amount,
          paid,
          balance,
        }] : []
      }),
    ].sort((a, b) => a.date.localeCompare(b.date))
    const selectedPayable = payableRows.find((row) => row.id === selectedPayableId)
    const payableTotal = payableRows.reduce((total, row) => total.plus(row.balance), new Decimal(0))
    const recordPayablePayment = (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      if (!selectedPayable || !validAmount(payableAmount) || !decimal(payableAmount).greaterThan(0)) {
        toast.error('Select an open payable and enter a positive payment amount.')
        return
      }
      const amount = decimal(payableAmount)
      if (amount.greaterThan(selectedPayable.balance)) {
        toast.error(`Payment cannot exceed the remaining ${formatMoney(selectedPayable.balance)}.`)
        return
      }
      if (!payableDate || payableDate < selectedPayable.date || payableDate > today) {
        toast.error('Payment date must be between the source date and today.')
        return
      }
      const closedPeriod = periodError(selectedPayable.companyId, payableDate)
      if (closedPeriod) {
        toast.error(closedPeriod)
        return
      }
      if (selectedPayable.sourceType === 'expense') {
        const expense = companyExpenses.find((record) => record.id === selectedPayable.sourceId)
        if (!expense) {
          toast.error('The approved expense is no longer available for settlement.')
          return
        }
        repositories.expenseSettlements.create({
          expenseId: expense.id,
          companyId: expense.companyId,
          branchId: expense.branchId,
          settlementDate: payableDate,
          amount: amount.toFixed(2),
          paymentMethod: payableMethod,
          reference: payableReference.trim(),
          note: payableNote.trim(),
          code: nextDocumentNumber('SET', new Date(`${payableDate}T00:00:00`), expense.companyId),
          status: 'completed',
        })
      } else {
        const receipt = companyReceipts.find((record) => record.id === selectedPayable.sourceId)
        if (!receipt) {
          toast.error('The goods receipt is no longer available for settlement.')
          return
        }
        repositories.supplierPayments.create({
          goodsReceiptNoteId: receipt.id,
          companyId: receipt.companyId,
          branchId: receipt.branchId,
          paymentDate: payableDate,
          amount: amount.toFixed(2),
          paymentMethod: payableMethod,
          reference: payableReference.trim(),
          note: payableNote.trim(),
          code: nextDocumentNumber('SPM', new Date(`${payableDate}T00:00:00`), receipt.companyId),
          status: 'completed',
        })
      }
      toast.success(`${formatMoney(amount)} payment recorded for ${selectedPayable.code}.`)
      setSelectedPayableId('')
      setPayableAmount('')
      setPayableReference('')
      setPayableNote('')
    }
    const columns: Column<PayableRow>[] = [
      { key: 'code', header: 'Source reference', value: (row) => row.code, sortable: true, cell: (row) => <div><p className="font-mono font-medium">{row.code}</p><p className="text-xs text-muted-foreground">{row.sourceType === 'expense' ? 'Approved expense' : 'Supplier goods receipt'}</p></div> },
      { key: 'supplier', header: 'Payee / supplier', value: (row) => row.supplier, sortable: true, cell: (row) => <div><p>{row.supplier}</p><p className="text-xs text-muted-foreground">{companyName(row.companyId)} · {branchName(row.branchId)}</p></div> },
      { key: 'date', header: 'Source date', value: (row) => row.date, sortable: true, cell: (row) => formatDate(row.date) },
      { key: 'amount', header: 'Amount', value: (row) => row.amount.toNumber(), align: 'right', cell: (row) => formatMoney(row.amount) },
      { key: 'paid', header: 'Paid', value: (row) => row.paid.toNumber(), align: 'right', cell: (row) => formatMoney(row.paid) },
      { key: 'balance', header: 'Outstanding', value: (row) => row.balance.toNumber(), align: 'right', cell: (row) => <span className="font-medium">{formatMoney(row.balance)}</span> },
    ]
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <Header pageKey={pageKey} description="Review unpaid approved expenses and received supplier goods, and record controlled full or partial settlements." />
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard label="Open payables" value={String(payableRows.length)} note="Approved expenses and received supplier receipts." icon={<FileTextIcon className="size-5" />} />
          <MetricCard label="Outstanding" value={formatMoney(payableTotal)} note="Net of expense settlements and supplier payments." icon={<WalletIcon className="size-5" />} />
          <MetricCard label="Due source value" value={formatMoney(payableRows.reduce((total, row) => total.plus(row.amount), new Decimal(0)))} note="Gross value of the open source records." icon={<ScaleIcon className="size-5" />} />
        </div>
        <Card>
          <CardHeader><CardTitle>Record payable settlement</CardTitle><CardDescription>Payments are linked to one approved expense or goods receipt and cannot exceed its remaining balance.</CardDescription></CardHeader>
          <CardContent>
            {payableRows.length === 0 ? <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">There are no open payables for this company.</p> : (
              <form className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" onSubmit={recordPayablePayment}>
                <SelectField id="ap-company" label="Company" value={payableCompanyId} onChange={(value) => { setPayableCompanyId(value); setSelectedPayableId(''); setPayableAmount('') }} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
                <SelectField id="ap-source" label="Open payable" value={selectedPayableId} onChange={(value) => { setSelectedPayableId(value); setPayableAmount('') }} options={payableRows.map((row) => ({ value: row.id, label: `${row.code} · ${row.supplier} · ${formatMoney(row.balance)} due` }))} required />
                <Field id="ap-date" label="Payment date" type="date" max={today} value={payableDate} onChange={setPayableDate} required />
                <Field id="ap-amount" label="Amount (৳)" type="number" min="0.01" max={selectedPayable?.balance.toFixed(2)} step="0.01" value={payableAmount} onChange={setPayableAmount} required />
                <SelectField id="ap-method" label="Payment method" value={payableMethod} onChange={(value) => setPayableMethod(value as ExpensePaymentMethod)} options={paymentMethods.map((method) => ({ value: method, label: method }))} required />
                <Field id="ap-reference" label="Payment reference" value={payableReference} onChange={setPayableReference} />
                <Field id="ap-note" label="Note" value={payableNote} onChange={setPayableNote} />
                <div className="flex items-end"><Button type="submit" disabled={!selectedPayable}><WalletIcon data-icon="inline-start" />Record payment</Button></div>
              </form>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Accounts payable register</CardTitle><CardDescription>Includes approved expenses from Expense Settlement and received purchase goods from Procurement.</CardDescription></CardHeader>
          <CardContent>
            <div className="mb-4 max-w-sm"><SelectField id="ap-report-company" label="Report company" value={payableCompanyId} onChange={(value) => { setPayableCompanyId(value); setSelectedPayableId('') }} options={companies.map((company) => ({ value: company.id, label: company.name }))} required /></div>
            <DataTable rows={payableRows} columns={columns} exportName="accounts-payable" searchPlaceholder="Search payable or supplier" emptyTitle="No outstanding payables" emptyDescription="Approved expense and supplier receipt balances will appear here." />
          </CardContent>
        </Card>
        <p className="text-xs text-muted-foreground">Payable balances are sourced from approved expenses, expense settlements, goods receipts and supplier payments. General Ledger balances are based on posted vouchers.</p>
      </div>
    )
  }

  if (pageKey === 'profit-loss') {
    const companyVouchers = postedVouchers.filter((voucher) =>
      voucher.companyId === profitCompanyId && voucher.voucherDate >= profitFrom && voucher.voucherDate <= profitTo,
    )
    const periodLines = companyVouchers.flatMap((voucher) => voucher.lines)
    const reportAccounts = accountsFor(profitCompanyId, true).filter((account) =>
      ['revenue', 'cost-of-sales', 'expense'].includes(account.category),
    )
    const getStatementAmount = (account: ChartOfAccount, sourceLines: JournalVoucherLine[]) => {
      const netDebit = accountNet(account, sourceLines)
      return account.category === 'revenue' ? netDebit.negated() : netDebit
    }
    const rows: BalanceRow[] = reportAccounts.map((account) => ({
      id: account.id,
      accountCode: account.accountCode,
      name: account.name,
      category: account.category,
      debit: getStatementAmount(account, periodLines).toFixed(2),
      credit: '0',
      balance: getStatementAmount(account, periodLines).toFixed(2),
    })).filter((row) => !decimal(row.balance).isZero())
    const revenue = reportAccounts.filter((account) => account.category === 'revenue')
      .reduce((total, account) => total.plus(getStatementAmount(account, periodLines)), new Decimal(0))
    const costOfSales = reportAccounts.filter((account) => account.category === 'cost-of-sales')
      .reduce((total, account) => total.plus(getStatementAmount(account, periodLines)), new Decimal(0))
    const operatingExpenses = reportAccounts.filter((account) => account.category === 'expense')
      .reduce((total, account) => total.plus(getStatementAmount(account, periodLines)), new Decimal(0))
    const grossProfit = revenue.minus(costOfSales)
    const netProfit = grossProfit.minus(operatingExpenses)
    const columns: Column<BalanceRow>[] = [
      { key: 'accountCode', header: 'Account', value: (row) => `${row.accountCode} ${row.name}`, sortable: true, cell: (row) => <div><span className="font-mono">{row.accountCode}</span><span className="ml-3">{row.name}</span></div> },
      { key: 'category', header: 'Statement section', value: (row) => row.category, cell: (row) => row.category.replace(/-/g, ' ') },
      { key: 'amount', header: 'Amount', value: (row) => Number(row.balance), align: 'right', cell: (row) => formatMoney(row.balance) },
    ]
    const invalidRange = profitFrom > profitTo
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <Header pageKey={pageKey} description="Summarize posted operating revenue, cost of sales and expenses for a selected period." />
        <Card>
          <CardHeader><CardTitle>Report filters</CardTitle><CardDescription>Financial statements use posted vouchers only.</CardDescription></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <SelectField id="pl-company" label="Company" value={profitCompanyId} onChange={setProfitCompanyId} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
            <Field id="pl-from" label="From" type="date" value={profitFrom} onChange={setProfitFrom} required />
            <Field id="pl-to" label="To" type="date" max={today} value={profitTo} onChange={setProfitTo} required />
          </CardContent>
        </Card>
        {invalidRange && <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">The start date must be on or before the end date.</p>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Operating revenue" value={formatMoney(revenue)} note="Credit balances on revenue accounts." icon={<ArrowRightIcon className="size-5" />} />
          <MetricCard label="Cost of sales" value={formatMoney(costOfSales)} note="Debit balances on direct-cost accounts." icon={<ScaleIcon className="size-5" />} />
          <MetricCard label="Gross profit" value={formatMoney(grossProfit)} note="Revenue less direct costs." icon={<WalletIcon className="size-5" />} />
          <MetricCard label="Net profit / (loss)" value={formatMoney(netProfit)} note="Gross profit less operating expenses." icon={<FileTextIcon className="size-5" />} />
        </div>
        <Card>
          <CardHeader><CardTitle>{companyName(profitCompanyId)} · {formatDate(profitFrom)} – {formatDate(profitTo)}</CardTitle><CardDescription>{companyVouchers.length} posted vouchers included.</CardDescription></CardHeader>
          <CardContent><DataTable rows={invalidRange ? [] : rows} columns={columns} exportName="profit-and-loss" searchPlaceholder="Search account or statement section" emptyTitle="No statement activity" emptyDescription="Post vouchers to revenue, direct-cost or expense accounts." /></CardContent>
        </Card>
        <p className="text-xs text-muted-foreground">P&amp;L figures are calculated from vouchers in the selected date range. Subledger activity is not automatically posted to the general ledger.</p>
      </div>
    )
  }

  const balanceLines = allCompanyVoucherLines(balanceCompanyId, balanceDate)
  const balanceAccounts = accountsFor(balanceCompanyId, true)
  const assetRows = balanceAccounts.filter((account) => account.category === 'asset').map((account) => ({
    id: account.id,
    accountCode: account.accountCode,
    name: account.name,
    category: account.category,
    amount: accountNet(account, balanceLines),
  })).filter((row) => !row.amount.isZero())
  const liabilityRows = balanceAccounts.filter((account) => account.category === 'liability').map((account) => ({
    id: account.id,
    accountCode: account.accountCode,
    name: account.name,
    category: account.category,
    amount: accountNet(account, balanceLines).negated(),
  })).filter((row) => !row.amount.isZero())
  const equityRows = balanceAccounts.filter((account) => account.category === 'equity').map((account) => ({
    id: account.id,
    accountCode: account.accountCode,
    name: account.name,
    category: account.category,
    amount: accountNet(account, balanceLines).negated(),
  })).filter((row) => !row.amount.isZero())
  const revenueUpToDate = balanceAccounts.filter((account) => account.category === 'revenue')
    .reduce((total, account) => total.plus(accountNet(account, balanceLines).negated()), new Decimal(0))
  const costsUpToDate = balanceAccounts.filter((account) => account.category === 'cost-of-sales' || account.category === 'expense')
    .reduce((total, account) => total.plus(accountNet(account, balanceLines)), new Decimal(0))
  const currentEarnings = revenueUpToDate.minus(costsUpToDate)
  const totalAssets = assetRows.reduce((total, row) => total.plus(row.amount), new Decimal(0))
  const totalLiabilities = liabilityRows.reduce((total, row) => total.plus(row.amount), new Decimal(0))
  const totalEquity = equityRows.reduce((total, row) => total.plus(row.amount), new Decimal(0)).plus(currentEarnings)
  const liabilitiesAndEquity = totalLiabilities.plus(totalEquity)
  const statementColumns: Column<{ id: string; accountCode: string; name: string; category: AccountCategory; amount: Decimal }>[] = [
    { key: 'accountCode', header: 'Account', value: (row) => `${row.accountCode} ${row.name}`, sortable: true, cell: (row) => <div><span className="font-mono">{row.accountCode}</span><span className="ml-3">{row.name}</span></div> },
    { key: 'category', header: 'Category', value: (row) => row.category, cell: (row) => row.category },
    { key: 'amount', header: 'Balance', value: (row) => row.amount.toNumber(), align: 'right', cell: (row) => formatMoney(row.amount) },
  ]
  const balanceSections = [
    { key: 'assets', title: 'Assets', rows: assetRows, total: totalAssets },
    { key: 'liabilities', title: 'Liabilities', rows: liabilityRows, total: totalLiabilities },
    { key: 'equity', title: 'Equity', rows: equityRows, total: totalEquity },
  ]
  const balanceIsBalanced = totalAssets.minus(liabilitiesAndEquity).abs().lessThanOrEqualTo('0.01')
  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <Header pageKey={pageKey} description="Review posted asset, liability and equity balances, including current earnings through the selected date." />
      <Card>
        <CardHeader><CardTitle>Statement filters</CardTitle><CardDescription>Balances are calculated from posted vouchers as of the selected date.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <SelectField id="bs-company" label="Company" value={balanceCompanyId} onChange={setBalanceCompanyId} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
          <Field id="bs-date" label="As of date" type="date" max={today} value={balanceDate} onChange={setBalanceDate} required />
        </CardContent>
      </Card>
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Total assets" value={formatMoney(totalAssets)} note="Debit balances on asset accounts." icon={<LandmarkIcon className="size-5" />} />
        <MetricCard label="Liabilities + equity" value={formatMoney(liabilitiesAndEquity)} note="Includes cumulative current earnings." icon={<ScaleIcon className="size-5" />} />
        <MetricCard label="Balance check" value={balanceIsBalanced ? 'Balanced' : 'Difference'} note={balanceIsBalanced ? 'Assets equal liabilities and equity.' : formatMoney(totalAssets.minus(liabilitiesAndEquity).abs())} icon={balanceIsBalanced ? <CheckIcon className="size-5" /> : <XIcon className="size-5" />} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        {balanceSections.map((section) => (
          <Card key={section.key}>
            <CardHeader><CardTitle>{section.title}</CardTitle><CardDescription>As of {formatDate(balanceDate)}</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              <DataTable rows={section.rows} columns={statementColumns} exportName={`balance-sheet-${section.key}`} searchPlaceholder={`Search ${section.title.toLowerCase()}`} emptyTitle={`No ${section.title.toLowerCase()} balances`} emptyDescription="No posted balances in this section." />
              <div className="flex justify-between border-t pt-3 font-semibold"><span>Total {section.title}</span><span>{formatMoney(section.total)}</span></div>
              {section.key === 'equity' && <div className="flex justify-between text-sm"><span>Current earnings</span><span>{formatMoney(currentEarnings)}</span></div>}
            </CardContent>
          </Card>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Current earnings are calculated from all posted revenue, cost-of-sales and expense vouchers up to the selected date. Subledger activity is not automatically posted to the general ledger.</p>
    </div>
  )
}

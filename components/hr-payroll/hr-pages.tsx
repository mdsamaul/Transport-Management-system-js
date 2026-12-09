'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import Decimal from 'decimal.js'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { DataTable, type Column } from '@/components/erp/data-table'
import { PageHeader } from '@/components/erp/page-header'
import { useCurrentUser, usePermission } from '@/lib/auth/permissions'
import { canApproveWorkflow } from '@/lib/approvals'
import { repositories, useEntityList } from '@/lib/data/repository'
import { DEMO_TODAY } from '@/lib/data/seed'
import type {
  AttendanceStatus,
  CrewMember,
  Driver,
  Employee,
  EmployeeAttendance,
  EmployeeEmploymentType,
  EmployeeLeaveRequest,
  EmployeeStaffType,
  ExpensePaymentMethod,
  LeaveType,
  PayrollLine,
  PayrollRun,
  PayrollWorkflowStatus,
} from '@/lib/data/types'
import { formatBDT, formatDate, formatMonth, toDecimal } from '@/lib/format'
import { toast } from 'sonner'

export type HrPageKey =
  | 'hr-dashboard'
  | 'employee-register'
  | 'attendance'
  | 'leave-management'
  | 'payroll-processing'
  | 'payslips'

const pageLinks: { key: HrPageKey; title: string }[] = [
  { key: 'hr-dashboard', title: 'HR Dashboard' },
  { key: 'employee-register', title: 'Employee Register' },
  { key: 'attendance', title: 'Attendance' },
  { key: 'leave-management', title: 'Leave Management' },
  { key: 'payroll-processing', title: 'Payroll Processing' },
  { key: 'payslips', title: 'Payslips' },
]

const pageInfo: Record<HrPageKey, { title: string; description: string }> = {
  'hr-dashboard': {
    title: 'HR Dashboard',
    description: 'Review workforce activity, attendance, pending leave and payroll status.',
  },
  'employee-register': {
    title: 'Employee Register',
    description: 'Maintain employee profiles, employment details and monthly salary components.',
  },
  attendance: {
    title: 'Attendance',
    description: 'Record employee attendance and overtime independently from driver trip attendance.',
  },
  'leave-management': {
    title: 'Leave Management',
    description: 'Register employee leave requests and track their approval decisions.',
  },
  'payroll-processing': {
    title: 'Payroll Processing',
    description: 'Prepare monthly payroll, review attendance, approve a frozen run and record payment.',
  },
  payslips: {
    title: 'Payslips',
    description: 'Review and print employee payslips for completed payroll payments.',
  },
}

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]'
const inputClassName = 'w-full'
const attendanceStatuses: AttendanceStatus[] = ['present', 'absent', 'half-day', 'leave', 'off-duty']
const leaveTypes: { value: LeaveType; label: string }[] = [
  { value: 'annual', label: 'Annual leave' },
  { value: 'sick', label: 'Sick leave' },
  { value: 'casual', label: 'Casual leave' },
  { value: 'unpaid', label: 'Unpaid leave' },
  { value: 'maternity-paternity', label: 'Maternity / paternity' },
  { value: 'other', label: 'Other' },
]
const employmentTypes: { value: EmployeeEmploymentType; label: string }[] = [
  { value: 'permanent', label: 'Permanent' },
  { value: 'contract', label: 'Contract' },
  { value: 'part-time', label: 'Part-time' },
  { value: 'casual', label: 'Casual' },
]

type EmployeeDraft = Omit<Employee, 'id' | 'code' | 'status' | 'isActive' | 'createdBy' | 'createdAt' | 'updatedAt' | 'updatedBy'>
type AttendanceDraft = Omit<EmployeeAttendance, 'id' | 'code' | 'status' | 'isActive' | 'createdBy' | 'createdAt' | 'updatedAt' | 'updatedBy'>
type LeaveDraft = Omit<EmployeeLeaveRequest, 'id' | 'code' | 'status' | 'isActive' | 'createdBy' | 'createdAt' | 'updatedAt' | 'updatedBy'>

function blankEmployee(companyId = '', branchId = ''): EmployeeDraft {
  return {
    companyId,
    branchId,
    staffType: 'office',
    linkedPersonType: undefined,
    linkedPersonId: undefined,
    name: '',
    phone: '',
    email: '',
    nationalId: '',
    dateOfBirth: '',
    address: '',
    joiningDate: DEMO_TODAY,
    designation: '',
    department: '',
    employmentType: 'permanent',
    baseSalary: '',
    housingAllowance: '0',
    transportAllowance: '0',
    otherAllowance: '0',
    incomeTax: '0',
    providentFund: '0',
    bankName: '',
    bankAccount: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    notes: '',
  }
}

function blankAttendance(companyId = '', branchId = '', attendanceDate = DEMO_TODAY): AttendanceDraft {
  return {
    companyId,
    branchId,
    employeeId: '',
    attendanceDate,
    attendanceStatus: 'present',
    checkInTime: '',
    checkOutTime: '',
    overtimeHours: '0',
    notes: '',
  }
}

function blankLeave(companyId = '', branchId = ''): LeaveDraft {
  return {
    companyId,
    branchId,
    employeeId: '',
    leaveType: 'annual',
    startDate: DEMO_TODAY,
    endDate: DEMO_TODAY,
    requestedDays: '1',
    reason: '',
    leaveStatus: 'submitted',
  }
}

function visibleCompanyRecords<T extends { companyId?: string }>(records: T[], userCompanyIds?: string[]) {
  if (!userCompanyIds?.length) return records
  return records.filter((record) => !record.companyId || userCompanyIds.includes(record.companyId))
}

function useHrData() {
  const { user } = useCurrentUser()
  const companies = useEntityList('companies').filter(
    (company) => company.isActive && (!user?.companyIds?.length || user.companyIds.includes(company.id)),
  )
  const branches = visibleCompanyRecords(useEntityList('branches'), user?.companyIds)
  const employees = visibleCompanyRecords(useEntityList('employees'), user?.companyIds)
  const attendances = visibleCompanyRecords(useEntityList('employeeAttendances'), user?.companyIds)
  const leaveRequests = visibleCompanyRecords(useEntityList('leaveRequests'), user?.companyIds)
  const payrollRuns = visibleCompanyRecords(useEntityList('payrollRuns'), user?.companyIds)
  const drivers = visibleCompanyRecords(useEntityList('drivers'), user?.companyIds)
  const crewMembers = visibleCompanyRecords(useEntityList('crewMembers'), user?.companyIds)
  return { user, companies, branches, employees, attendances, leaveRequests, payrollRuns, drivers, crewMembers }
}

function money(value: Decimal.Value) {
  return formatBDT(value, { decimals: 2 })
}

function fieldLabel(id: string, label: string, required = false) {
  return <Label htmlFor={id}>{label}{required ? ' *' : ''}</Label>
}

function TextField({
  id,
  label,
  value,
  onChange,
  type = 'text',
  required = false,
  min,
  step,
  placeholder,
  disabled = false,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  required?: boolean
  min?: string
  step?: string
  placeholder?: string
  disabled?: boolean
}) {
  return (
    <div className="space-y-1.5">
      {fieldLabel(id, label, required)}
      <Input
        id={id}
        className={inputClassName}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        min={min}
        step={step}
        placeholder={placeholder}
        disabled={disabled}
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
  disabled = false,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  required?: boolean
  disabled?: boolean
}) {
  return (
    <div className="space-y-1.5">
      {fieldLabel(id, label, required)}
      <select
        id={id}
        className={selectClassName}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        disabled={disabled}
      >
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  )
}

function PageShell({ pageKey, children }: { pageKey: HrPageKey; children: ReactNode }) {
  const page = pageInfo[pageKey]
  return (
    <div className="space-y-6">
      <PageHeader
        title={page.title}
        description={page.description}
        breadcrumbs={[{ label: 'HR & Payroll', href: '/hr-payroll/hr-dashboard' }, { label: page.title }]}
      />
      <nav className="flex gap-1 overflow-x-auto border-b pb-2" aria-label="HR and payroll pages">
        {pageLinks.map((item) => (
          <Link
            key={item.key}
            href={`/hr-payroll/${item.key}`}
            aria-current={item.key === pageKey ? 'page' : undefined}
            className={`shrink-0 rounded-md px-3 py-2 text-sm ${item.key === pageKey ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
          >
            {item.title}
          </Link>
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
        <CardDescription>Your role does not have permission to view this HR & Payroll page.</CardDescription>
      </CardHeader>
    </Card>
  )
}

function ScopeFields({
  companies,
  branches,
  companyId,
  branchId,
  onCompanyChange,
  onBranchChange,
}: {
  companies: { id: string; name: string }[]
  branches: { id: string; companyId: string; name: string }[]
  companyId: string
  branchId: string
  onCompanyChange: (value: string) => void
  onBranchChange: (value: string) => void
}) {
  const branchOptions = branches.filter((branch) => !companyId || branch.companyId === companyId)
  return (
    <>
      <SelectField
        id="scope-company"
        label="Company"
        value={companyId}
        onChange={onCompanyChange}
        options={[{ value: '', label: 'All companies' }, ...companies.map((company) => ({ value: company.id, label: company.name }))]}
      />
      <SelectField
        id="scope-branch"
        label="Branch"
        value={branchId}
        onChange={onBranchChange}
        options={[{ value: '', label: 'All branches' }, ...branchOptions.map((branch) => ({ value: branch.id, label: branch.name }))]}
      />
    </>
  )
}

function scope<T extends { companyId: string; branchId: string }>(items: T[], companyId: string, branchId: string) {
  return items.filter((item) => (!companyId || item.companyId === companyId) && (!branchId || item.branchId === branchId))
}

function employeeMap(employees: Employee[]) {
  return new Map(employees.map((employee) => [employee.id, employee]))
}

function companyMap(companies: { id: string; name: string }[]) {
  return new Map(companies.map((company) => [company.id, company.name]))
}

function branchMap(branches: { id: string; name: string }[]) {
  return new Map(branches.map((branch) => [branch.id, branch.name]))
}

function statusBadge(status: string) {
  const variant = status === 'approved' || status === 'paid' || status === 'present'
    ? 'default'
    : status === 'rejected' || status === 'cancelled' || status === 'absent'
      ? 'destructive'
      : status === 'draft' || status === 'returned' || status === 'submitted' || status === 'half-day'
        ? 'secondary'
        : 'outline'
  return <Badge variant={variant}>{status.replaceAll('-', ' ')}</Badge>
}

function dateRangeDays(start: string, end: string) {
  if (!start || !end || start > end) return 0
  const startMs = Date.parse(`${start}T00:00:00Z`)
  const endMs = Date.parse(`${end}T00:00:00Z`)
  return Math.floor((endMs - startMs) / 86_400_000) + 1
}

function periodBounds(period: string) {
  const [year, month] = period.split('-').map(Number)
  const start = `${period}-01`
  const end = `${year}-${String(month).padStart(2, '0')}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`
  return { start, end }
}

function leaveDaysInPeriod(leave: EmployeeLeaveRequest, period: string) {
  const { start, end } = periodBounds(period)
  const overlapStart = leave.startDate > start ? leave.startDate : start
  const overlapEnd = leave.endDate < end ? leave.endDate : end
  const overlapDays = dateRangeDays(overlapStart, overlapEnd)
  const requestCalendarDays = dateRangeDays(leave.startDate, leave.endDate)
  if (!overlapDays || !requestCalendarDays) return new Decimal(0)
  return toDecimal(leave.requestedDays).times(overlapDays).div(requestCalendarDays)
}

function makePayrollLine(
  employee: Employee,
  attendances: EmployeeAttendance[],
  leaves: EmployeeLeaveRequest[],
  period: string,
): PayrollLine {
  const attendance = attendances.filter((record) => record.employeeId === employee.id && record.attendanceDate.startsWith(period))
  const employeeLeaves = leaves.filter(
    (leave) => leave.employeeId === employee.id && leave.leaveStatus === 'approved' && leave.startDate <= periodBounds(period).end && leave.endDate >= periodBounds(period).start,
  )
  const approvedLeaveDays = employeeLeaves.reduce((sum, leave) => sum.plus(leaveDaysInPeriod(leave, period)), new Decimal(0))
  const present = attendance.filter((record) => record.attendanceStatus === 'present').length
  const half = attendance.filter((record) => record.attendanceStatus === 'half-day').length
  const absent = attendance.filter((record) => record.attendanceStatus === 'absent').length
  const leaveDays = attendance.filter((record) => record.attendanceStatus === 'leave').length
  const offDuty = attendance.filter((record) => record.attendanceStatus === 'off-duty').length
  const line: PayrollLine = {
    id: employee.id,
    employeeId: employee.id,
    employeeCode: employee.code,
    employeeName: employee.name,
    designation: employee.designation,
    department: employee.department,
    baseSalary: employee.baseSalary,
    housingAllowance: employee.housingAllowance,
    transportAllowance: employee.transportAllowance,
    otherAllowance: employee.otherAllowance,
    bonus: '0',
    overtimePay: '0',
    incomeTax: employee.incomeTax,
    providentFund: employee.providentFund,
    otherDeduction: '0',
    grossPay: '0',
    totalDeductions: '0',
    netPay: '0',
    attendance: {
      presentDays: String(present + half / 2),
      halfDays: String(half),
      absentDays: String(absent),
      leaveDays: String(leaveDays),
      offDutyDays: String(offDuty),
      approvedLeaveDays: approvedLeaveDays.toDecimalPlaces(2).toFixed(2),
    },
  }
  return recalculateLine(line)
}

function recalculateLine(line: PayrollLine): PayrollLine {
  const gross = toDecimal(line.baseSalary)
    .plus(line.housingAllowance)
    .plus(line.transportAllowance)
    .plus(line.otherAllowance)
    .plus(line.bonus)
    .plus(line.overtimePay)
  const deductions = toDecimal(line.incomeTax).plus(line.providentFund).plus(line.otherDeduction)
  return {
    ...line,
    grossPay: gross.toFixed(2),
    totalDeductions: deductions.toFixed(2),
    netPay: gross.minus(deductions).toFixed(2),
  }
}

function calculateTotals(lines: PayrollLine[]) {
  return lines.reduce(
    (totals, line) => ({
      gross: totals.gross.plus(line.grossPay),
      deductions: totals.deductions.plus(line.totalDeductions),
      net: totals.net.plus(line.netPay),
    }),
    { gross: new Decimal(0), deductions: new Decimal(0), net: new Decimal(0) },
  )
}

function workflowStatus(status: PayrollWorkflowStatus) {
  return statusBadge(status)
}

function HrDashboard() {
  const { user, companies, branches, employees, attendances, leaveRequests, payrollRuns } = useHrData()
  const canView = usePermission('hr-payroll.hr-dashboard.view')
  const [companyId, setCompanyId] = useState(user?.defaultCompanyId ?? '')
  const [branchId, setBranchId] = useState(user?.defaultBranchId ?? '')
  const [period, setPeriod] = useState(DEMO_TODAY.slice(0, 7))
  if (!canView) return <PageShell pageKey="hr-dashboard"><AccessDenied /></PageShell>
  const currentEmployees = scope(employees, companyId, branchId)
  const activeEmployees = currentEmployees.filter((employee) => employee.isActive)
  const periodAttendance = scope(attendances, companyId, branchId).filter((record) => record.attendanceDate.startsWith(period))
  const pendingLeaves = scope(leaveRequests, companyId, branchId).filter((leave) => leave.leaveStatus === 'submitted')
  const paidRuns = scope(payrollRuns, companyId, branchId).filter((run) => run.payPeriod === period && run.payrollStatus === 'paid')
  const paidAmount = paidRuns.reduce((total, run) => total.plus(run.netTotal), new Decimal(0))
  const latestLeaves = [...pendingLeaves].sort((a, b) => b.startDate.localeCompare(a.startDate)).slice(0, 6)
  const employeeNames = employeeMap(employees)
  const columns: Column<EmployeeLeaveRequest>[] = [
    { key: 'code', header: 'Request', cell: (row) => row.code, value: (row) => row.code },
    { key: 'employee', header: 'Employee', cell: (row) => employeeNames.get(row.employeeId)?.name ?? 'Unknown employee', value: (row) => employeeNames.get(row.employeeId)?.name ?? '' },
    { key: 'type', header: 'Type', cell: (row) => leaveTypes.find((type) => type.value === row.leaveType)?.label ?? row.leaveType, value: (row) => row.leaveType },
    { key: 'dates', header: 'Dates', cell: (row) => `${formatDate(row.startDate)} – ${formatDate(row.endDate)}`, value: (row) => row.startDate },
    { key: 'days', header: 'Days', cell: (row) => row.requestedDays, value: (row) => Number(row.requestedDays), align: 'right', sortable: true },
  ]
  return (
    <PageShell pageKey="hr-dashboard">
      <Card>
        <CardHeader><CardTitle>Reporting scope</CardTitle><CardDescription>Choose which company, branch and payroll month to review.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ScopeFields
            companies={companies}
            branches={branches}
            companyId={companyId}
            branchId={branchId}
            onCompanyChange={(value) => { setCompanyId(value); setBranchId('') }}
            onBranchChange={setBranchId}
          />
          <TextField id="dashboard-period" label="Month" type="month" value={period} onChange={setPeriod} required />
        </CardContent>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { title: 'Active employees', value: String(activeEmployees.length), detail: 'In selected scope' },
          { title: 'Attendance records', value: String(periodAttendance.length), detail: formatMonth(period) },
          { title: 'Leave awaiting review', value: String(pendingLeaves.length), detail: 'Submitted requests' },
          { title: 'Payroll paid', value: money(paidAmount), detail: `${paidRuns.length} run${paidRuns.length === 1 ? '' : 's'} in ${formatMonth(period)}` },
        ].map((item) => (
          <Card key={item.title}>
            <CardHeader className="pb-2"><CardDescription>{item.title}</CardDescription><CardTitle className="text-2xl">{item.value}</CardTitle></CardHeader>
            <CardContent className="text-sm text-muted-foreground">{item.detail}</CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div><CardTitle>Pending leave requests</CardTitle><CardDescription>Review requests from employees in the selected scope.</CardDescription></div>
          <Link
            href="/hr-payroll/leave-management"
            className="inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-3 text-sm font-medium shadow-xs transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            Open leave management
          </Link>
        </CardHeader>
        <CardContent>
          <DataTable rows={latestLeaves} columns={columns} exportName="pending-hr-leave" emptyTitle="No pending leave" emptyDescription="New requests awaiting review will appear here." />
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Payroll policy</CardTitle><CardDescription>Payroll runs are operational records and do not automatically post journal vouchers.</CardDescription></CardHeader>
        <CardContent className="text-sm text-muted-foreground">Attendance and approved leave are included for review only. No absence or unpaid-leave deduction is applied automatically; payroll deductions must be entered and reviewed by an authorized user.</CardContent>
      </Card>
    </PageShell>
  )
}

function EmployeeRegister() {
  const { user, companies, branches, employees, drivers, crewMembers } = useHrData()
  const canView = usePermission('hr-payroll.employee-register.view')
  const canCreate = usePermission('hr-payroll.employee-register.create')
  const canEdit = usePermission('hr-payroll.employee-register.edit')
  const [companyId, setCompanyId] = useState(user?.defaultCompanyId ?? '')
  const [branchId, setBranchId] = useState(user?.defaultBranchId ?? '')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<EmployeeDraft>(() => blankEmployee(user?.defaultCompanyId ?? '', user?.defaultBranchId ?? ''))
  const filtered = scope(employees, companyId, branchId)
  const draftBranches = branches.filter((branch) => branch.companyId === draft.companyId && branch.isActive)
  const roster: (Driver | CrewMember)[] = draft.staffType === 'driver' ? drivers : crewMembers
  const alreadyLinked = new Set(employees.filter((employee) => employee.id !== editingId && employee.linkedPersonType === draft.staffType).map((employee) => employee.linkedPersonId))
  const linkOptions = roster.filter((person) => person.isActive && person.companyId === draft.companyId && (!alreadyLinked.has(person.id) || person.id === draft.linkedPersonId))
  const updateDraft = <K extends keyof EmployeeDraft>(key: K, value: EmployeeDraft[K]) => setDraft((current) => ({ ...current, [key]: value }))

  function startEdit(employee: Employee) {
    setEditingId(employee.id)
    setDraft({ ...blankEmployee(employee.companyId, employee.branchId), ...employee })
  }

  function resetForm(nextCompanyId = companyId, nextBranchId = branchId) {
    setEditingId(null)
    setDraft(blankEmployee(nextCompanyId || companies[0]?.id || '', nextBranchId || ''))
  }

  function handleCompanyChange(value: string) {
    const firstBranch = branches.find((branch) => branch.companyId === value && branch.isActive)
    setDraft((current) => ({ ...current, companyId: value, branchId: firstBranch?.id ?? '', linkedPersonId: undefined }))
  }

  function handleTypeChange(value: EmployeeStaffType) {
    setDraft((current) => ({
      ...current,
      staffType: value,
      linkedPersonType: value === 'office' ? undefined : value,
      linkedPersonId: undefined,
    }))
  }

  function handleLinkedPersonChange(id: string) {
    const person = roster.find((record) => record.id === id)
    if (!person) {
      updateDraft('linkedPersonId', undefined)
      return
    }
    setDraft((current) => ({
      ...current,
      linkedPersonId: person.id,
      companyId: person.companyId,
      branchId: person.branchId,
      name: person.name,
      phone: person.phone,
      email: person.email,
      nationalId: person.nationalId,
      address: person.address,
      joiningDate: person.joiningDate,
      emergencyContactName: person.emergencyContactName,
      emergencyContactPhone: person.emergencyContactPhone,
    }))
  }

  function saveEmployee(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft.companyId || !draft.branchId || !draft.name.trim() || !draft.designation.trim() || !draft.baseSalary) {
      toast.error('Complete the required employee and salary fields.')
      return
    }
    const branch = branches.find((record) => record.id === draft.branchId && record.companyId === draft.companyId)
    if (!branch) {
      toast.error('Select a branch that belongs to the selected company.')
      return
    }
    const amounts = [draft.baseSalary, draft.housingAllowance, draft.transportAllowance, draft.otherAllowance, draft.incomeTax, draft.providentFund]
    if (amounts.some((amount) => !Number.isFinite(Number(amount)) || Number(amount) < 0)) {
      toast.error('Salary components must be valid non-negative amounts.')
      return
    }
    const gross = amounts.slice(0, 4).reduce((sum, amount) => sum.plus(amount), new Decimal(0))
    const deductions = toDecimal(draft.incomeTax).plus(draft.providentFund)
    if (gross.lte(0) || deductions.gt(gross)) {
      toast.error('Salary must be greater than zero and fixed deductions cannot exceed gross salary.')
      return
    }
    const duplicateNationalId = employees.some(
      (record) => record.companyId === draft.companyId && record.nationalId && record.nationalId === draft.nationalId && record.id !== editingId,
    )
    if (draft.nationalId && duplicateNationalId) {
      toast.error('This National ID is already registered for the selected company.')
      return
    }
    if (editingId) {
      repositories.employees.update(editingId, draft)
      toast.success('Employee profile updated.')
    } else {
      repositories.employees.create(draft)
      toast.success('Employee registered.')
    }
    setCompanyId(draft.companyId)
    setBranchId(draft.branchId)
    resetForm(draft.companyId, draft.branchId)
  }

  const companyNames = companyMap(companies)
  const branchNames = branchMap(branches)
  const columns: Column<Employee>[] = [
    { key: 'code', header: 'Employee ID', cell: (row) => row.code, value: (row) => row.code },
    { key: 'name', header: 'Employee', cell: (row) => <div><div className="font-medium">{row.name}</div><div className="text-xs text-muted-foreground">{row.designation}</div></div>, value: (row) => row.name },
    { key: 'type', header: 'Type', cell: (row) => row.staffType, value: (row) => row.staffType },
    { key: 'location', header: 'Company / branch', cell: (row) => `${companyNames.get(row.companyId) ?? 'Unknown'} / ${branchNames.get(row.branchId) ?? 'Unknown'}`, value: (row) => `${companyNames.get(row.companyId) ?? ''} ${branchNames.get(row.branchId) ?? ''}` },
    { key: 'department', header: 'Department', cell: (row) => row.department || '—', value: (row) => row.department },
    { key: 'salary', header: 'Base salary', cell: (row) => money(row.baseSalary), value: (row) => Number(row.baseSalary), align: 'right', sortable: true },
    { key: 'status', header: 'Status', cell: (row) => statusBadge(row.isActive ? 'active' : 'inactive'), value: (row) => row.isActive ? 'active' : 'inactive' },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex gap-2">
          {canEdit && <Button size="sm" variant="outline" onClick={() => startEdit(row)}>Edit</Button>}
          {canEdit && <Button size="sm" variant={row.isActive ? 'destructive' : 'outline'} onClick={() => {
            if (row.isActive) repositories.employees.deactivate(row.id)
            else repositories.employees.activate(row.id)
            toast.success(row.isActive ? 'Employee deactivated.' : 'Employee reactivated.')
          }}>{row.isActive ? 'Deactivate' : 'Reactivate'}</Button>}
        </div>
      ),
      value: (row) => row.isActive ? 'Active' : 'Inactive',
    },
  ]

  if (!canView) return <PageShell pageKey="employee-register"><AccessDenied /></PageShell>
  return (
    <PageShell pageKey="employee-register">
      <Card>
        <CardHeader><CardTitle>{editingId ? 'Edit employee' : 'Register employee'}</CardTitle><CardDescription>Employee salary is stored as monthly BDT components. Linked driver and crew details are copied into an HR profile.</CardDescription></CardHeader>
        <CardContent>
          {canCreate || (editingId && canEdit) ? (
            <form onSubmit={saveEmployee} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <SelectField id="emp-company" label="Company" value={draft.companyId} onChange={handleCompanyChange} required options={[{ value: '', label: 'Select company' }, ...companies.map((company) => ({ value: company.id, label: company.name }))]} />
                <SelectField id="emp-branch" label="Branch" value={draft.branchId} onChange={(value) => updateDraft('branchId', value)} required options={[{ value: '', label: 'Select branch' }, ...draftBranches.map((branch) => ({ value: branch.id, label: branch.name }))]} />
                <SelectField id="emp-type" label="Employee type" value={draft.staffType} onChange={(value) => handleTypeChange(value as EmployeeStaffType)} options={[{ value: 'office', label: 'Office employee' }, { value: 'driver', label: 'Driver' }, { value: 'crew', label: 'Crew member' }]} />
                {draft.staffType !== 'office' && <SelectField id="emp-linked-person" label={`Link ${draft.staffType}`} value={draft.linkedPersonId ?? ''} onChange={handleLinkedPersonChange} options={[{ value: '', label: `Select ${draft.staffType} (optional)` }, ...linkOptions.map((person) => ({ value: person.id, label: `${person.name} — ${person.code}` }))]} />}
                <TextField id="emp-name" label="Full name" value={draft.name} onChange={(value) => updateDraft('name', value)} required />
                <TextField id="emp-designation" label="Designation" value={draft.designation} onChange={(value) => updateDraft('designation', value)} required />
                <TextField id="emp-department" label="Department" value={draft.department} onChange={(value) => updateDraft('department', value)} />
                <SelectField id="emp-employment-type" label="Employment type" value={draft.employmentType} onChange={(value) => updateDraft('employmentType', value as EmployeeEmploymentType)} options={employmentTypes} />
                <TextField id="emp-joining-date" label="Joining date" type="date" value={draft.joiningDate} onChange={(value) => updateDraft('joiningDate', value)} required />
                <TextField id="emp-dob" label="Date of birth" type="date" value={draft.dateOfBirth} onChange={(value) => updateDraft('dateOfBirth', value)} />
                <TextField id="emp-phone" label="Phone" value={draft.phone} onChange={(value) => updateDraft('phone', value)} />
                <TextField id="emp-email" label="Email" type="email" value={draft.email} onChange={(value) => updateDraft('email', value)} />
                <TextField id="emp-nid" label="National ID" value={draft.nationalId} onChange={(value) => updateDraft('nationalId', value)} />
                <TextField id="emp-base-salary" label="Monthly base salary (BDT)" type="number" min="0" step="0.01" value={draft.baseSalary} onChange={(value) => updateDraft('baseSalary', value)} required />
                <TextField id="emp-housing" label="Housing allowance (BDT)" type="number" min="0" step="0.01" value={draft.housingAllowance} onChange={(value) => updateDraft('housingAllowance', value)} />
                <TextField id="emp-transport" label="Transport allowance (BDT)" type="number" min="0" step="0.01" value={draft.transportAllowance} onChange={(value) => updateDraft('transportAllowance', value)} />
                <TextField id="emp-other-allowance" label="Other allowance (BDT)" type="number" min="0" step="0.01" value={draft.otherAllowance} onChange={(value) => updateDraft('otherAllowance', value)} />
                <TextField id="emp-tax" label="Monthly income tax (BDT)" type="number" min="0" step="0.01" value={draft.incomeTax} onChange={(value) => updateDraft('incomeTax', value)} />
                <TextField id="emp-pf" label="Monthly provident fund (BDT)" type="number" min="0" step="0.01" value={draft.providentFund} onChange={(value) => updateDraft('providentFund', value)} />
                <TextField id="emp-bank" label="Bank name" value={draft.bankName} onChange={(value) => updateDraft('bankName', value)} />
                <TextField id="emp-account" label="Bank account" value={draft.bankAccount} onChange={(value) => updateDraft('bankAccount', value)} />
                <TextField id="emp-emergency-name" label="Emergency contact" value={draft.emergencyContactName} onChange={(value) => updateDraft('emergencyContactName', value)} />
                <TextField id="emp-emergency-phone" label="Emergency phone" value={draft.emergencyContactPhone} onChange={(value) => updateDraft('emergencyContactPhone', value)} />
              </div>
              <div className="space-y-1.5">
                {fieldLabel('emp-address', 'Address')}
                <Textarea id="emp-address" value={draft.address} onChange={(event) => updateDraft('address', event.target.value)} />
              </div>
              <div className="space-y-1.5">
                {fieldLabel('emp-notes', 'Notes')}
                <Textarea id="emp-notes" value={draft.notes} onChange={(event) => updateDraft('notes', event.target.value)} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={editingId ? !canEdit : !canCreate}>{editingId ? 'Save employee' : 'Register employee'}</Button>
                {editingId && <Button type="button" variant="outline" onClick={() => resetForm()}>Cancel edit</Button>}
              </div>
            </form>
          ) : <p className="text-sm text-muted-foreground">Your role can view employee records but cannot create or edit them.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Employee register</CardTitle><CardDescription>{filtered.length} employee profile{filtered.length === 1 ? '' : 's'} in the selected scope.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <ScopeFields
              companies={companies}
              branches={branches}
              companyId={companyId}
              branchId={branchId}
              onCompanyChange={(value) => { setCompanyId(value); setBranchId('') }}
              onBranchChange={setBranchId}
            />
          </div>
          <DataTable rows={filtered} columns={columns} exportName="employee-register" searchPlaceholder="Search employee, ID, department…" emptyTitle="No employees registered" emptyDescription="Register employees or link a driver or crew member to begin." />
        </CardContent>
      </Card>
    </PageShell>
  )
}

function AttendancePage() {
  const { user, companies, branches, employees, attendances } = useHrData()
  const canView = usePermission('hr-payroll.attendance.view')
  const canCreate = usePermission('hr-payroll.attendance.create')
  const canEdit = usePermission('hr-payroll.attendance.edit')
  const [companyId, setCompanyId] = useState(user?.defaultCompanyId ?? '')
  const [branchId, setBranchId] = useState(user?.defaultBranchId ?? '')
  const [attendanceDate, setAttendanceDate] = useState(DEMO_TODAY)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<AttendanceDraft>(() => blankAttendance(user?.defaultCompanyId ?? '', user?.defaultBranchId ?? ''))
  const activeEmployees = scope(employees, companyId, branchId).filter((employee) => employee.isActive)
  const visible = scope(attendances, companyId, branchId).filter((record) => record.attendanceDate === attendanceDate)
  const updateDraft = <K extends keyof AttendanceDraft>(key: K, value: AttendanceDraft[K]) => setDraft((current) => ({ ...current, [key]: value }))

  function resetForm(nextCompanyId = companyId, nextBranchId = branchId, nextDate = attendanceDate) {
    setEditingId(null)
    setDraft(blankAttendance(nextCompanyId, nextBranchId, nextDate))
  }

  function startEdit(record: EmployeeAttendance) {
    setEditingId(record.id)
    setDraft({
      companyId: record.companyId,
      branchId: record.branchId,
      employeeId: record.employeeId,
      attendanceDate: record.attendanceDate,
      attendanceStatus: record.attendanceStatus,
      checkInTime: record.checkInTime,
      checkOutTime: record.checkOutTime,
      overtimeHours: record.overtimeHours,
      notes: record.notes,
    })
  }

  function saveAttendance(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const employee = employees.find((record) => record.id === draft.employeeId && record.isActive)
    if (!employee || employee.companyId !== draft.companyId || employee.branchId !== draft.branchId) {
      toast.error('Select an active employee in the selected company and branch.')
      return
    }
    if (draft.checkInTime && draft.checkOutTime && draft.checkOutTime <= draft.checkInTime) {
      toast.error('Check-out time must be later than check-in time.')
      return
    }
    const overtime = Number(draft.overtimeHours)
    if (!Number.isFinite(overtime) || overtime < 0) {
      toast.error('Overtime hours must be a non-negative number.')
      return
    }
    const duplicate = attendances.some(
      (record) => record.employeeId === draft.employeeId && record.attendanceDate === draft.attendanceDate && record.id !== editingId,
    )
    if (duplicate) {
      toast.error('Attendance is already recorded for this employee and date.')
      return
    }
    if (editingId) {
      repositories.employeeAttendances.update(editingId, draft)
      toast.success('Attendance updated.')
    } else {
      repositories.employeeAttendances.create(draft)
      toast.success('Attendance recorded.')
    }
    setCompanyId(draft.companyId)
    setBranchId(draft.branchId)
    setAttendanceDate(draft.attendanceDate)
    resetForm(draft.companyId, draft.branchId, draft.attendanceDate)
  }

  const employeeNames = employeeMap(employees)
  const columns: Column<EmployeeAttendance>[] = [
    { key: 'employee', header: 'Employee', cell: (row) => <div><div className="font-medium">{employeeNames.get(row.employeeId)?.name ?? 'Unknown employee'}</div><div className="text-xs text-muted-foreground">{employeeNames.get(row.employeeId)?.code ?? ''}</div></div>, value: (row) => employeeNames.get(row.employeeId)?.name ?? '' },
    { key: 'status', header: 'Status', cell: (row) => statusBadge(row.attendanceStatus), value: (row) => row.attendanceStatus },
    { key: 'checkin', header: 'Check in', cell: (row) => row.checkInTime || '—', value: (row) => row.checkInTime },
    { key: 'checkout', header: 'Check out', cell: (row) => row.checkOutTime || '—', value: (row) => row.checkOutTime },
    { key: 'overtime', header: 'Overtime (hours)', cell: (row) => row.overtimeHours || '0', value: (row) => Number(row.overtimeHours), align: 'right', sortable: true },
    { key: 'notes', header: 'Notes', cell: (row) => row.notes || '—', value: (row) => row.notes },
    { key: 'actions', header: 'Actions', cell: (row) => canEdit ? <Button size="sm" variant="outline" onClick={() => startEdit(row)}>Edit</Button> : '—', value: (row) => row.code },
  ]

  if (!canView) return <PageShell pageKey="attendance"><AccessDenied /></PageShell>
  return (
    <PageShell pageKey="attendance">
      <Card>
        <CardHeader><CardTitle>{editingId ? 'Edit attendance record' : 'Record attendance'}</CardTitle><CardDescription>Each employee can have one attendance record per day. These records do not change driver trip attendance or automatically alter salary.</CardDescription></CardHeader>
        <CardContent>
          {canCreate || (editingId && canEdit) ? (
            <form onSubmit={saveAttendance} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <SelectField id="att-company" label="Company" value={draft.companyId} onChange={(value) => {
                  const first = branches.find((branch) => branch.companyId === value && branch.isActive)
                  setDraft((current) => ({ ...current, companyId: value, branchId: first?.id ?? '', employeeId: '' }))
                }} required options={[{ value: '', label: 'Select company' }, ...companies.map((company) => ({ value: company.id, label: company.name }))]} />
                <SelectField id="att-branch" label="Branch" value={draft.branchId} onChange={(value) => setDraft((current) => ({ ...current, branchId: value, employeeId: '' }))} required options={[{ value: '', label: 'Select branch' }, ...branches.filter((branch) => branch.companyId === draft.companyId && branch.isActive).map((branch) => ({ value: branch.id, label: branch.name }))]} />
                <SelectField id="att-employee" label="Employee" value={draft.employeeId} onChange={(value) => updateDraft('employeeId', value)} required options={[{ value: '', label: 'Select employee' }, ...scope(employees, draft.companyId, draft.branchId).filter((employee) => employee.isActive).map((employee) => ({ value: employee.id, label: `${employee.name} — ${employee.code}` }))]} />
                <TextField id="att-date" label="Attendance date" type="date" value={draft.attendanceDate} onChange={(value) => updateDraft('attendanceDate', value)} required />
                <SelectField id="att-status" label="Status" value={draft.attendanceStatus} onChange={(value) => updateDraft('attendanceStatus', value as AttendanceStatus)} options={attendanceStatuses.map((status) => ({ value: status, label: status.replaceAll('-', ' ') }))} />
                <TextField id="att-checkin" label="Check-in time" type="time" value={draft.checkInTime} onChange={(value) => updateDraft('checkInTime', value)} />
                <TextField id="att-checkout" label="Check-out time" type="time" value={draft.checkOutTime} onChange={(value) => updateDraft('checkOutTime', value)} />
                <TextField id="att-overtime" label="Overtime hours" type="number" min="0" step="0.25" value={draft.overtimeHours} onChange={(value) => updateDraft('overtimeHours', value)} />
              </div>
              <div className="space-y-1.5">{fieldLabel('att-notes', 'Notes')}<Textarea id="att-notes" value={draft.notes} onChange={(event) => updateDraft('notes', event.target.value)} /></div>
              <div className="flex gap-2"><Button type="submit" disabled={editingId ? !canEdit : !canCreate}>{editingId ? 'Save attendance' : 'Record attendance'}</Button>{editingId && <Button type="button" variant="outline" onClick={() => resetForm()}>Cancel edit</Button>}</div>
            </form>
          ) : <p className="text-sm text-muted-foreground">Your role can view attendance but cannot add or edit records.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Daily attendance register</CardTitle><CardDescription>{visible.length} record{visible.length === 1 ? '' : 's'} for {formatDate(attendanceDate)}.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <ScopeFields companies={companies} branches={branches} companyId={companyId} branchId={branchId} onCompanyChange={(value) => { setCompanyId(value); setBranchId('') }} onBranchChange={setBranchId} />
            <TextField id="att-filter-date" label="Filter date" type="date" value={attendanceDate} onChange={(value) => { setAttendanceDate(value); if (!editingId) setDraft((current) => ({ ...current, attendanceDate: value })) }} required />
          </div>
          <DataTable rows={visible} columns={columns} exportName="employee-attendance" searchPlaceholder="Search employee, status, notes…" emptyTitle="No attendance records" emptyDescription="Record attendance above for employees on this date." />
        </CardContent>
      </Card>
    </PageShell>
  )
}

function LeaveManagement() {
  const { user, companies, branches, employees, leaveRequests } = useHrData()
  const canView = usePermission('hr-payroll.leave-management.view')
  const canCreate = usePermission('hr-payroll.leave-management.create')
  const canEdit = usePermission('hr-payroll.leave-management.edit')
  const canApprove = usePermission('hr-payroll.leave-management.approve')
  const canReject = usePermission('hr-payroll.leave-management.reject')
  const approvalRules = useEntityList('approvalMatrixRules')
  const [companyId, setCompanyId] = useState(user?.defaultCompanyId ?? '')
  const [branchId, setBranchId] = useState(user?.defaultBranchId ?? '')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [rejectingId, setRejectingId] = useState<string | null>(null)
  const [reviewNote, setReviewNote] = useState('')
  const [draft, setDraft] = useState<LeaveDraft>(() => blankLeave(user?.defaultCompanyId ?? '', user?.defaultBranchId ?? ''))
  const visible = scope(leaveRequests, companyId, branchId)
  const employeeNames = employeeMap(employees)
  const updateDraft = <K extends keyof LeaveDraft>(key: K, value: LeaveDraft[K]) => setDraft((current) => ({ ...current, [key]: value }))

  function resetForm(nextCompanyId = companyId, nextBranchId = branchId) {
    setEditingId(null)
    setDraft(blankLeave(nextCompanyId, nextBranchId))
  }

  function startEdit(record: EmployeeLeaveRequest) {
    setEditingId(record.id)
    setDraft({
      companyId: record.companyId,
      branchId: record.branchId,
      employeeId: record.employeeId,
      leaveType: record.leaveType,
      startDate: record.startDate,
      endDate: record.endDate,
      requestedDays: record.requestedDays,
      reason: record.reason,
      leaveStatus: 'submitted',
      reviewNote: record.reviewNote,
    })
  }

  function saveRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const employee = employees.find((record) => record.id === draft.employeeId && record.isActive)
    if (!employee || employee.companyId !== draft.companyId || employee.branchId !== draft.branchId) {
      toast.error('Select an active employee in the selected company and branch.')
      return
    }
    if (draft.startDate > draft.endDate || !Number.isFinite(Number(draft.requestedDays)) || Number(draft.requestedDays) <= 0 || !draft.reason.trim()) {
      toast.error('Enter a valid date range, positive leave days and a reason.')
      return
    }
    const conflicts = leaveRequests.some((leave) =>
      leave.id !== editingId &&
      leave.employeeId === draft.employeeId &&
      ['submitted', 'approved'].includes(leave.leaveStatus) &&
      leave.startDate <= draft.endDate &&
      leave.endDate >= draft.startDate,
    )
    if (conflicts) {
      toast.error('This employee already has a submitted or approved request covering part of these dates.')
      return
    }
    if (editingId) {
      repositories.leaveRequests.update(editingId, { ...draft, leaveStatus: 'submitted', reviewNote: '' })
      toast.success('Leave request resubmitted for review.')
    } else {
      repositories.leaveRequests.create(draft)
      toast.success('Leave request submitted.')
    }
    setCompanyId(draft.companyId)
    setBranchId(draft.branchId)
    resetForm(draft.companyId, draft.branchId)
  }

  function reviewRequest(record: EmployeeLeaveRequest, status: 'approved' | 'rejected') {
    if (
      !(status === 'approved' ? canApprove : canReject) ||
      !canApproveWorkflow(user?.roleId, record.companyId, 'leave-request', 0, approvalRules)
    ) {
      toast.error('Your role is not authorized by the approval matrix to decide this leave request.')
      return
    }
    if (status === 'rejected' && !reviewNote.trim()) {
      toast.error('Add a review note before rejecting the request.')
      return
    }
    const actor = user?.name ?? 'HR reviewer'
    const reviewedAt = new Date().toISOString()
    const decisionNote = reviewNote.trim()
    const updated = repositories.leaveRequests.update(record.id, {
      leaveStatus: status,
      status,
      reviewedAt,
      reviewedBy: actor,
      reviewNote: decisionNote,
    })
    if (!updated) {
      toast.error('The leave request could not be updated.')
      return
    }
    repositories.approvalDecisions.create({
      companyId: record.companyId,
      branchId: record.branchId,
      workflowType: 'leave-request',
      targetId: record.id,
      targetCode: record.code,
      subject: `${record.leaveType} · ${employeeNames.get(record.employeeId)?.name ?? record.employeeId}`,
      decision: status,
      amount: '0',
      decidedBy: actor,
      decisionNote,
      decidedAt: reviewedAt,
    })
    setRejectingId(null)
    setReviewNote('')
    toast.success(status === 'approved' ? 'Leave request approved.' : 'Leave request rejected.')
  }

  const columns: Column<EmployeeLeaveRequest>[] = [
    { key: 'code', header: 'Request ID', cell: (row) => row.code, value: (row) => row.code },
    { key: 'employee', header: 'Employee', cell: (row) => <div><div className="font-medium">{employeeNames.get(row.employeeId)?.name ?? 'Unknown employee'}</div><div className="text-xs text-muted-foreground">{employeeNames.get(row.employeeId)?.code ?? ''}</div></div>, value: (row) => employeeNames.get(row.employeeId)?.name ?? '' },
    { key: 'type', header: 'Leave type', cell: (row) => leaveTypes.find((item) => item.value === row.leaveType)?.label ?? row.leaveType, value: (row) => row.leaveType },
    { key: 'period', header: 'Period', cell: (row) => `${formatDate(row.startDate)} – ${formatDate(row.endDate)}`, value: (row) => row.startDate },
    { key: 'days', header: 'Days', cell: (row) => row.requestedDays, value: (row) => Number(row.requestedDays), align: 'right', sortable: true },
    { key: 'reason', header: 'Reason', cell: (row) => row.reason, value: (row) => row.reason },
    { key: 'status', header: 'Status', cell: (row) => <div>{statusBadge(row.leaveStatus)}{row.reviewNote && <div className="mt-1 max-w-48 text-xs text-muted-foreground">{row.reviewNote}</div>}</div>, value: (row) => row.leaveStatus },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex min-w-48 flex-col gap-2">
          {canEdit && ['submitted', 'rejected'].includes(row.leaveStatus) && <Button size="sm" variant="outline" onClick={() => startEdit(row)}>Edit / resubmit</Button>}
          {row.leaveStatus === 'submitted' && canApprove && canApproveWorkflow(user?.roleId, row.companyId, 'leave-request', 0, approvalRules) && <Button size="sm" onClick={() => reviewRequest(row, 'approved')}>Approve</Button>}
          {row.leaveStatus === 'submitted' && canReject && canApproveWorkflow(user?.roleId, row.companyId, 'leave-request', 0, approvalRules) && (
            rejectingId === row.id ? (
              <div className="space-y-2">
                <Input value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Reason for rejection" aria-label="Reason for rejection" />
                <div className="flex gap-2"><Button size="sm" variant="destructive" onClick={() => reviewRequest(row, 'rejected')}>Confirm</Button><Button size="sm" variant="outline" onClick={() => { setRejectingId(null); setReviewNote('') }}>Cancel</Button></div>
              </div>
            ) : <Button size="sm" variant="destructive" onClick={() => setRejectingId(row.id)}>Reject</Button>
          )}
        </div>
      ),
      value: (row) => row.leaveStatus,
    },
  ]

  if (!canView) return <PageShell pageKey="leave-management"><AccessDenied /></PageShell>
  return (
    <PageShell pageKey="leave-management">
      <Card>
        <CardHeader><CardTitle>{editingId ? 'Edit leave request' : 'Submit leave request'}</CardTitle><CardDescription>Leave dates and days are recorded for review. Approval does not automatically deduct salary or modify attendance.</CardDescription></CardHeader>
        <CardContent>
          {canCreate || (editingId && canEdit) ? (
            <form onSubmit={saveRequest} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <SelectField id="leave-company" label="Company" value={draft.companyId} onChange={(value) => {
                  const first = branches.find((branch) => branch.companyId === value && branch.isActive)
                  setDraft((current) => ({ ...current, companyId: value, branchId: first?.id ?? '', employeeId: '' }))
                }} required options={[{ value: '', label: 'Select company' }, ...companies.map((company) => ({ value: company.id, label: company.name }))]} />
                <SelectField id="leave-branch" label="Branch" value={draft.branchId} onChange={(value) => setDraft((current) => ({ ...current, branchId: value, employeeId: '' }))} required options={[{ value: '', label: 'Select branch' }, ...branches.filter((branch) => branch.companyId === draft.companyId && branch.isActive).map((branch) => ({ value: branch.id, label: branch.name }))]} />
                <SelectField id="leave-employee" label="Employee" value={draft.employeeId} onChange={(value) => updateDraft('employeeId', value)} required options={[{ value: '', label: 'Select employee' }, ...scope(employees, draft.companyId, draft.branchId).filter((employee) => employee.isActive).map((employee) => ({ value: employee.id, label: `${employee.name} — ${employee.code}` }))]} />
                <SelectField id="leave-type" label="Leave type" value={draft.leaveType} onChange={(value) => updateDraft('leaveType', value as LeaveType)} options={leaveTypes} />
                <TextField id="leave-start" label="Start date" type="date" value={draft.startDate} onChange={(value) => setDraft((current) => ({ ...current, startDate: value, requestedDays: String(dateRangeDays(value, current.endDate)) }))} required />
                <TextField id="leave-end" label="End date" type="date" value={draft.endDate} onChange={(value) => setDraft((current) => ({ ...current, endDate: value, requestedDays: String(dateRangeDays(current.startDate, value)) }))} required />
                <TextField id="leave-days" label="Requested days" type="number" min="0.5" step="0.5" value={draft.requestedDays} onChange={(value) => updateDraft('requestedDays', value)} required />
              </div>
              <div className="space-y-1.5">{fieldLabel('leave-reason', 'Reason', true)}<Textarea id="leave-reason" value={draft.reason} onChange={(event) => updateDraft('reason', event.target.value)} required /></div>
              <div className="flex gap-2"><Button type="submit" disabled={editingId ? !canEdit : !canCreate}>{editingId ? 'Resubmit request' : 'Submit request'}</Button>{editingId && <Button type="button" variant="outline" onClick={() => resetForm()}>Cancel edit</Button>}</div>
            </form>
          ) : <p className="text-sm text-muted-foreground">Your role can view leave requests but cannot create or edit them.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Leave request register</CardTitle><CardDescription>Submitted requests need an authorized reviewer before they affect HR reports.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2"><ScopeFields companies={companies} branches={branches} companyId={companyId} branchId={branchId} onCompanyChange={(value) => { setCompanyId(value); setBranchId('') }} onBranchChange={setBranchId} /></div>
          <DataTable rows={visible} columns={columns} exportName="employee-leave-requests" searchPlaceholder="Search employee, status, reason…" emptyTitle="No leave requests" emptyDescription="Submit a request above to start the leave approval workflow." />
        </CardContent>
      </Card>
    </PageShell>
  )
}

function PayrollProcessing() {
  const { user, companies, branches, employees, attendances, leaveRequests, payrollRuns } = useHrData()
  const canView = usePermission('hr-payroll.payroll-processing.view')
  const canCreate = usePermission('hr-payroll.payroll-processing.create')
  const canEdit = usePermission('hr-payroll.payroll-processing.edit')
  const canApprove = usePermission('hr-payroll.payroll-processing.approve')
  const approvalRules = useEntityList('approvalMatrixRules')
  const [companyId, setCompanyId] = useState(user?.defaultCompanyId && user.defaultCompanyId !== 'all' ? user.defaultCompanyId : '')
  const [branchId, setBranchId] = useState(user?.defaultBranchId && user.defaultBranchId !== 'all' ? user.defaultBranchId : '')
  const [period, setPeriod] = useState(DEMO_TODAY.slice(0, 7))
  const [selectedRunId, setSelectedRunId] = useState('')
  const [draftLines, setDraftLines] = useState<PayrollLine[]>([])
  const [paymentDate, setPaymentDate] = useState(DEMO_TODAY)
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('Bank transfer')
  const [paymentReference, setPaymentReference] = useState('')
  const [notes, setNotes] = useState('')
  const matchingRuns = scope(payrollRuns, companyId, branchId)
    .filter((run) => run.payPeriod === period)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const selectedRun = matchingRuns.find((run) => run.id === selectedRunId) ?? matchingRuns[0]
  const selectedLines = selectedRun ? draftLines : []
  const totals = calculateTotals(selectedLines)
  const companyNames = companyMap(companies)
  const branchNames = branchMap(branches)

  useEffect(() => {
    if (selectedRun) {
      setSelectedRunId(selectedRun.id)
      setDraftLines(selectedRun.lines)
      setNotes(selectedRun.notes)
      setPaymentDate(selectedRun.paymentDate ?? DEMO_TODAY)
      setPaymentMethod(selectedRun.paymentMethod ?? 'Bank transfer')
      setPaymentReference(selectedRun.paymentReference ?? '')
    } else {
      setSelectedRunId('')
      setDraftLines([])
      setNotes('')
      setPaymentDate(DEMO_TODAY)
      setPaymentReference('')
    }
  }, [selectedRun?.id])

  function generateRun() {
    if (!canCreate) {
      toast.error('You do not have permission to create payroll runs.')
      return
    }
    if (!companyId || !branchId || !period) {
      toast.error('Select a company, branch and payroll month.')
      return
    }
    const existing = payrollRuns.find((run) => run.companyId === companyId && run.branchId === branchId && run.payPeriod === period && run.payrollStatus !== 'cancelled')
    if (existing) {
      setSelectedRunId(existing.id)
      toast.error(`Payroll already exists for this branch and month (${existing.code}).`)
      return
    }
    const eligible = scope(employees, companyId, branchId).filter((employee) => employee.isActive && toDecimal(employee.baseSalary).gt(0))
    if (!eligible.length) {
      toast.error('No active employees with a positive base salary are available for this branch.')
      return
    }
    const lines = eligible.map((employee) => makePayrollLine(employee, attendances, leaveRequests, period))
    const total = calculateTotals(lines)
    if (lines.some((line) => toDecimal(line.netPay).isNegative())) {
      toast.error('Fixed salary deductions exceed gross pay for at least one employee.')
      return
    }
    const created = repositories.payrollRuns.create({
      companyId,
      branchId,
      payPeriod: period,
      payrollStatus: 'draft',
      lines,
      grossTotal: total.gross.toFixed(2),
      deductionTotal: total.deductions.toFixed(2),
      netTotal: total.net.toFixed(2),
      preparedBy: user?.name ?? 'Payroll preparer',
      notes: '',
    })
    setSelectedRunId(created.id)
    toast.success(`Draft payroll ${created.code} generated with ${lines.length} employee(s).`)
  }

  function updateLine(employeeId: string, field: 'bonus' | 'overtimePay' | 'incomeTax' | 'providentFund' | 'otherDeduction', value: string) {
    setDraftLines((current) => current.map((line) => line.employeeId === employeeId ? recalculateLine({ ...line, [field]: value }) : line))
  }

  function persistDraft(): boolean {
    if (!selectedRun || !['draft', 'returned'].includes(selectedRun.payrollStatus) || !canEdit) {
      toast.error('Only an authorized user can edit a draft payroll run.')
      return false
    }
    const invalid = draftLines.some((line) =>
      [line.baseSalary, line.housingAllowance, line.transportAllowance, line.otherAllowance, line.bonus, line.overtimePay, line.incomeTax, line.providentFund, line.otherDeduction]
        .some((value) => !Number.isFinite(Number(value)) || Number(value) < 0) || toDecimal(line.netPay).isNegative(),
    )
    if (invalid) {
      toast.error('All payroll amounts must be valid, non-negative values and deductions cannot exceed gross pay.')
      return false
    }
    const total = calculateTotals(draftLines)
    const updated = repositories.payrollRuns.update(selectedRun.id, {
      payrollStatus: 'draft',
      lines: draftLines,
      grossTotal: total.gross.toFixed(2),
      deductionTotal: total.deductions.toFixed(2),
      netTotal: total.net.toFixed(2),
      notes,
      reviewedAt: undefined,
      reviewedBy: undefined,
      reviewNote: undefined,
    })
    if (!updated) {
      toast.error('The payroll draft could not be saved.')
      return false
    }
    return true
  }

  function approveRun() {
    const matrixAmount = totals.net.toFixed(2)
    if (
      !selectedRun ||
      !['draft', 'returned'].includes(selectedRun.payrollStatus) ||
      !canApprove ||
      !canApproveWorkflow(user?.roleId, selectedRun.companyId, 'payroll', matrixAmount, approvalRules)
    ) {
      toast.error('You do not have permission to approve this draft.')
      return
    }
    if (canEdit && !persistDraft()) return
    const reviewedAt = new Date().toISOString()
    const reviewer = user?.name ?? 'Payroll approver'
    const updated = repositories.payrollRuns.update(selectedRun.id, {
      payrollStatus: 'approved',
      approvedAt: reviewedAt,
      approvedBy: reviewer,
      reviewedAt,
      reviewedBy: reviewer,
      reviewNote: notes,
    })
    if (!updated) {
      toast.error('The payroll run could not be approved.')
      return
    }
    repositories.approvalDecisions.create({
      companyId: selectedRun.companyId,
      branchId: selectedRun.branchId,
      workflowType: 'payroll',
      targetId: selectedRun.id,
      targetCode: selectedRun.code,
      subject: `Payroll · ${selectedRun.payPeriod}`,
      decision: 'approved',
      amount: matrixAmount,
      decidedBy: reviewer,
      decisionNote: notes,
      decidedAt: reviewedAt,
    })
    toast.success('Payroll approved. The run is now locked for payment.')
  }

  function payRun() {
    if (!selectedRun || selectedRun.payrollStatus !== 'approved' || !canApprove) {
      toast.error('Only approved payroll can be marked as paid by an authorized user.')
      return
    }
    if (!paymentDate) {
      toast.error('Enter the payment date.')
      return
    }
    repositories.payrollRuns.update(selectedRun.id, {
      payrollStatus: 'paid',
      paidAt: new Date().toISOString(),
      paymentDate,
      paymentMethod,
      paymentReference: paymentReference.trim(),
      notes,
    })
    toast.success('Payroll marked as paid.')
  }

  function cancelDraft() {
    if (!selectedRun || !['draft', 'returned'].includes(selectedRun.payrollStatus) || !canEdit) return
    repositories.payrollRuns.update(selectedRun.id, { payrollStatus: 'cancelled' })
    toast.success('Draft payroll cancelled.')
  }

  const runColumns: Column<PayrollRun>[] = [
    { key: 'code', header: 'Run ID', cell: (run) => run.code, value: (run) => run.code },
    { key: 'location', header: 'Branch', cell: (run) => `${companyNames.get(run.companyId) ?? ''} / ${branchNames.get(run.branchId) ?? ''}`, value: (run) => `${companyNames.get(run.companyId) ?? ''} ${branchNames.get(run.branchId) ?? ''}` },
    { key: 'period', header: 'Period', cell: (run) => formatMonth(run.payPeriod), value: (run) => run.payPeriod },
    { key: 'employees', header: 'Employees', cell: (run) => String(run.lines.length), value: (run) => run.lines.length, align: 'right' },
    { key: 'net', header: 'Net pay', cell: (run) => money(run.netTotal), value: (run) => Number(run.netTotal), align: 'right', sortable: true },
    { key: 'status', header: 'Status', cell: (run) => workflowStatus(run.payrollStatus), value: (run) => run.payrollStatus },
    { key: 'actions', header: 'Action', cell: (run) => <Button size="sm" variant="outline" onClick={() => setSelectedRunId(run.id)}>Open</Button>, value: (run) => run.code },
  ]

  if (!canView) return <PageShell pageKey="payroll-processing"><AccessDenied /></PageShell>
  return (
    <PageShell pageKey="payroll-processing">
      <Card>
        <CardHeader><CardTitle>Payroll period</CardTitle><CardDescription>Generate one payroll run per company, branch and month. New runs freeze employee salary and attendance figures into a draft snapshot.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <ScopeFields companies={companies} branches={branches} companyId={companyId} branchId={branchId} onCompanyChange={(value) => { setCompanyId(value); setBranchId(''); setSelectedRunId('') }} onBranchChange={(value) => { setBranchId(value); setSelectedRunId('') }} />
          <TextField id="pay-period" label="Payroll month" type="month" value={period} onChange={(value) => { setPeriod(value); setSelectedRunId('') }} required />
          <div className="flex items-end"><Button onClick={generateRun} disabled={!canCreate || !companyId || !branchId || !period}>Generate draft payroll</Button></div>
        </CardContent>
      </Card>
      {selectedRun ? (
        <>
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
              <div><CardTitle>{selectedRun.code} · {formatMonth(selectedRun.payPeriod)}</CardTitle><CardDescription>{companyNames.get(selectedRun.companyId) ?? 'Company'} / {branchNames.get(selectedRun.branchId) ?? 'Branch'} · Prepared by {selectedRun.preparedBy}</CardDescription></div>
              {workflowStatus(selectedRun.payrollStatus)}
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-3">
                {[{ label: 'Gross pay', value: totals.gross }, { label: 'Deductions', value: totals.deductions }, { label: 'Net pay', value: totals.net }].map((total) => (
                  <div key={total.label} className="rounded-lg border p-4"><div className="text-sm text-muted-foreground">{total.label}</div><div className="mt-1 text-xl font-semibold">{money(total.value)}</div></div>
                ))}
              </div>
              <div className="space-y-3">
                {selectedLines.map((line) => {
                  const editable = ['draft', 'returned'].includes(selectedRun.payrollStatus) && canEdit
                  return (
                    <div key={line.id} className="rounded-lg border p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div><div className="font-medium">{line.employeeName} <span className="text-muted-foreground">· {line.employeeCode}</span></div><div className="text-sm text-muted-foreground">{line.designation} {line.department ? `· ${line.department}` : ''}</div></div>
                        <div className="text-right"><div className="text-sm text-muted-foreground">Net pay</div><div className="font-semibold">{money(line.netPay)}</div></div>
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                        <div className="text-sm"><div className="text-muted-foreground">Base + fixed allowances</div><div>{money(toDecimal(line.baseSalary).plus(line.housingAllowance).plus(line.transportAllowance).plus(line.otherAllowance))}</div></div>
                        <TextField id={`bonus-${line.id}`} label="Bonus" type="number" min="0" step="0.01" value={line.bonus} onChange={(value) => updateLine(line.employeeId, 'bonus', value)} disabled={!editable} />
                        <TextField id={`overtime-${line.id}`} label="Overtime pay" type="number" min="0" step="0.01" value={line.overtimePay} onChange={(value) => updateLine(line.employeeId, 'overtimePay', value)} disabled={!editable} />
                        <TextField id={`tax-${line.id}`} label="Income tax" type="number" min="0" step="0.01" value={line.incomeTax} onChange={(value) => updateLine(line.employeeId, 'incomeTax', value)} disabled={!editable} />
                        <TextField id={`pf-${line.id}`} label="Provident fund" type="number" min="0" step="0.01" value={line.providentFund} onChange={(value) => updateLine(line.employeeId, 'providentFund', value)} disabled={!editable} />
                        <TextField id={`other-deduction-${line.id}`} label="Other deduction" type="number" min="0" step="0.01" value={line.otherDeduction} onChange={(value) => updateLine(line.employeeId, 'otherDeduction', value)} disabled={!editable} />
                      </div>
                      <p className="mt-3 text-xs text-muted-foreground">Attendance: {line.attendance.presentDays} present days · {line.attendance.halfDays} half days · {line.attendance.absentDays} absent · {line.attendance.leaveDays} leave · {line.attendance.approvedLeaveDays} approved leave days. Attendance does not calculate deductions.</p>
                    </div>
                  )
                })}
              </div>
              {selectedRun.payrollStatus === 'returned' && selectedRun.reviewNote && <p className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm">Returned for revision: {selectedRun.reviewNote}</p>}
              <div className="space-y-1.5">{fieldLabel('payroll-notes', 'Payroll notes')}<Textarea id="payroll-notes" value={notes} onChange={(event) => setNotes(event.target.value)} disabled={!['draft', 'returned'].includes(selectedRun.payrollStatus) || !canEdit} /></div>
              {['draft', 'returned'].includes(selectedRun.payrollStatus) && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => { if (persistDraft()) toast.success('Payroll draft saved.') }} disabled={!canEdit}>Save changes</Button>
                  {selectedRun.payrollStatus === 'draft' && <Button onClick={approveRun} disabled={!canApprove || !canApproveWorkflow(user?.roleId, selectedRun.companyId, 'payroll', totals.net.toFixed(2), approvalRules)}>Approve payroll</Button>}
                  {selectedRun.payrollStatus === 'returned' && <Button variant="outline" onClick={() => { if (persistDraft()) toast.success('Payroll resubmitted for approval.') }} disabled={!canEdit}>Resubmit for approval</Button>}
                  <Button variant="destructive" onClick={cancelDraft} disabled={!canEdit}>Cancel draft</Button>
                </div>
              )}
              {selectedRun.payrollStatus === 'approved' && (
                <div className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4">
                  <TextField id="pay-date" label="Payment date" type="date" value={paymentDate} onChange={setPaymentDate} required />
                  <SelectField id="pay-method" label="Payment method" value={paymentMethod} onChange={(value) => setPaymentMethod(value as ExpensePaymentMethod)} options={['Bank transfer', 'Cash', 'Mobile banking', 'Card'].map((method) => ({ value: method, label: method }))} />
                  <TextField id="pay-reference" label="Payment reference" value={paymentReference} onChange={setPaymentReference} />
                  <div className="flex items-end"><Button onClick={payRun} disabled={!canApprove}>Mark as paid</Button></div>
                </div>
              )}
              {selectedRun.payrollStatus === 'paid' && <p className="text-sm text-muted-foreground">Paid on {formatDate(selectedRun.paymentDate)} by {selectedRun.paymentMethod ?? 'payment'}{selectedRun.paymentReference ? ` · Ref: ${selectedRun.paymentReference}` : ''}.</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Payroll line export</CardTitle><CardDescription>Export the frozen run details for external payment or accounting processing.</CardDescription></CardHeader>
            <CardContent><DataTable rows={selectedLines} columns={[
              { key: 'employee', header: 'Employee', cell: (line) => `${line.employeeName} (${line.employeeCode})`, value: (line) => line.employeeName },
              { key: 'base', header: 'Base salary', cell: (line) => money(line.baseSalary), value: (line) => Number(line.baseSalary), align: 'right' },
              { key: 'gross', header: 'Gross', cell: (line) => money(line.grossPay), value: (line) => Number(line.grossPay), align: 'right' },
              { key: 'deductions', header: 'Deductions', cell: (line) => money(line.totalDeductions), value: (line) => Number(line.totalDeductions), align: 'right' },
              { key: 'net', header: 'Net pay', cell: (line) => money(line.netPay), value: (line) => Number(line.netPay), align: 'right' },
            ]} exportName={`payroll-${selectedRun.payPeriod}`} emptyTitle="No payroll lines" /></CardContent>
          </Card>
        </>
      ) : <Card><CardHeader><CardTitle>No payroll run for {period ? formatMonth(period) : 'selected month'}</CardTitle><CardDescription>Choose a company and branch, then generate a draft when employee salary profiles are ready.</CardDescription></CardHeader></Card>}
      <Card>
        <CardHeader><CardTitle>Payroll run register</CardTitle><CardDescription>Runs are unique per company, branch and period. Approved runs cannot be edited; payment status is recorded separately.</CardDescription></CardHeader>
        <CardContent><DataTable rows={matchingRuns} columns={runColumns} exportName="payroll-runs" emptyTitle="No payroll runs" emptyDescription="Generated payroll runs for this period will appear here." /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Accounting integration</CardTitle><CardDescription>No journal voucher is posted automatically.</CardDescription></CardHeader>
        <CardContent className="text-sm text-muted-foreground">Record the payroll liability and payment in Accounting using your company’s chart of accounts after reviewing this approved payroll. This avoids silently choosing liability accounts or posting rules.</CardContent>
      </Card>
    </PageShell>
  )
}

interface PayslipRow extends PayrollLine {
  id: string
  payPeriod: string
  runCode: string
  paymentDate: string
  paymentReference: string
  paymentMethod: ExpensePaymentMethod
}

function Payslips() {
  const { user, companies, branches, payrollRuns } = useHrData()
  const canView = usePermission('hr-payroll.payslips.view')
  const canPrint = usePermission('hr-payroll.payslips.print')
  const [companyId, setCompanyId] = useState(user?.defaultCompanyId ?? '')
  const [branchId, setBranchId] = useState(user?.defaultBranchId ?? '')
  const [period, setPeriod] = useState(DEMO_TODAY.slice(0, 7))
  const [selectedSlipId, setSelectedSlipId] = useState('')
  const runs = scope(payrollRuns, companyId, branchId).filter((run) => run.payPeriod === period && run.payrollStatus === 'paid')
  const rows: PayslipRow[] = runs.flatMap((run) => run.lines.map((line) => ({
    ...line,
    id: `${run.id}:${line.employeeId}`,
    payPeriod: run.payPeriod,
    runCode: run.code,
    paymentDate: run.paymentDate ?? '',
    paymentReference: run.paymentReference ?? '',
    paymentMethod: run.paymentMethod ?? 'Bank transfer',
  })))
  const selectedSlip = rows.find((row) => row.id === selectedSlipId) ?? rows[0]
  const columns: Column<PayslipRow>[] = [
    { key: 'employee', header: 'Employee', cell: (row) => <div><div className="font-medium">{row.employeeName}</div><div className="text-xs text-muted-foreground">{row.employeeCode}</div></div>, value: (row) => row.employeeName },
    { key: 'designation', header: 'Designation', cell: (row) => row.designation, value: (row) => row.designation },
    { key: 'run', header: 'Payroll run', cell: (row) => row.runCode, value: (row) => row.runCode },
    { key: 'gross', header: 'Gross pay', cell: (row) => money(row.grossPay), value: (row) => Number(row.grossPay), align: 'right' },
    { key: 'deductions', header: 'Deductions', cell: (row) => money(row.totalDeductions), value: (row) => Number(row.totalDeductions), align: 'right' },
    { key: 'net', header: 'Net pay', cell: (row) => money(row.netPay), value: (row) => Number(row.netPay), align: 'right', sortable: true },
    { key: 'action', header: 'Payslip', cell: (row) => <Button size="sm" variant="outline" onClick={() => setSelectedSlipId(row.id)}>View</Button>, value: (row) => row.id },
  ]
  if (!canView) return <PageShell pageKey="payslips"><AccessDenied /></PageShell>
  return (
    <PageShell pageKey="payslips">
      <Card>
        <CardHeader><CardTitle>Paid payroll period</CardTitle><CardDescription>Only payroll runs marked as paid are available as payslips.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ScopeFields companies={companies} branches={branches} companyId={companyId} branchId={branchId} onCompanyChange={(value) => { setCompanyId(value); setBranchId(''); setSelectedSlipId('') }} onBranchChange={(value) => { setBranchId(value); setSelectedSlipId('') }} />
          <TextField id="payslip-period" label="Payroll month" type="month" value={period} onChange={(value) => { setPeriod(value); setSelectedSlipId('') }} required />
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Payslip register</CardTitle><CardDescription>{rows.length} paid payslip{rows.length === 1 ? '' : 's'} for {formatMonth(period)}.</CardDescription></CardHeader>
        <CardContent><DataTable rows={rows} columns={columns} exportName={`payslips-${period}`} searchPlaceholder="Search employee or payroll run…" emptyTitle="No paid payslips" emptyDescription="Approve and mark a payroll run as paid before viewing payslips." /></CardContent>
      </Card>
      {selectedSlip && (
        <Card id="payslip-print">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
            <div><CardTitle>Payslip · {formatMonth(selectedSlip.payPeriod)}</CardTitle><CardDescription>{selectedSlip.employeeName} · {selectedSlip.employeeCode} · {selectedSlip.designation}</CardDescription></div>
            {canPrint && <Button variant="outline" onClick={() => window.print()}>Print payslip</Button>}
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <div><div className="text-sm text-muted-foreground">Payroll run</div><div className="font-medium">{selectedSlip.runCode}</div></div>
              <div><div className="text-sm text-muted-foreground">Payment date</div><div className="font-medium">{formatDate(selectedSlip.paymentDate)}</div></div>
              <div><div className="text-sm text-muted-foreground">Payment method / reference</div><div className="font-medium">{selectedSlip.paymentMethod}{selectedSlip.paymentReference ? ` · ${selectedSlip.paymentReference}` : ''}</div></div>
            </div>
            <div className="grid gap-5 md:grid-cols-2">
              <div className="rounded-lg border p-4">
                <h3 className="mb-3 font-semibold">Earnings</h3>
                <div className="space-y-2 text-sm">
                  {[['Base salary', selectedSlip.baseSalary], ['Housing allowance', selectedSlip.housingAllowance], ['Transport allowance', selectedSlip.transportAllowance], ['Other allowance', selectedSlip.otherAllowance], ['Bonus', selectedSlip.bonus], ['Overtime pay', selectedSlip.overtimePay]].map(([label, value]) => <div key={label} className="flex justify-between gap-2"><span>{label}</span><span>{money(value)}</span></div>)}
                  <div className="flex justify-between border-t pt-2 font-semibold"><span>Gross pay</span><span>{money(selectedSlip.grossPay)}</span></div>
                </div>
              </div>
              <div className="rounded-lg border p-4">
                <h3 className="mb-3 font-semibold">Deductions and net pay</h3>
                <div className="space-y-2 text-sm">
                  {[['Income tax', selectedSlip.incomeTax], ['Provident fund', selectedSlip.providentFund], ['Other deduction', selectedSlip.otherDeduction]].map(([label, value]) => <div key={label} className="flex justify-between gap-2"><span>{label}</span><span>{money(value)}</span></div>)}
                  <div className="flex justify-between border-t pt-2"><span>Total deductions</span><span>{money(selectedSlip.totalDeductions)}</span></div>
                  <div className="flex justify-between border-t pt-2 text-base font-semibold"><span>Net pay</span><span>{money(selectedSlip.netPay)}</span></div>
                </div>
              </div>
            </div>
            <div className="rounded-lg border p-4">
              <h3 className="mb-2 font-semibold">Attendance summary</h3>
              <p className="text-sm text-muted-foreground">{selectedSlip.attendance.presentDays} present days · {selectedSlip.attendance.halfDays} half days · {selectedSlip.attendance.absentDays} absent · {selectedSlip.attendance.leaveDays} leave · {selectedSlip.attendance.offDutyDays} off duty · {selectedSlip.attendance.approvedLeaveDays} approved leave days</p>
              <p className="mt-2 text-xs text-muted-foreground">Attendance and leave are shown for reference only and are not deducted from this payslip automatically.</p>
            </div>
          </CardContent>
        </Card>
      )}
    </PageShell>
  )
}

export function HrPages({ pageKey }: { pageKey: HrPageKey }) {
  if (pageKey === 'hr-dashboard') return <HrDashboard />
  if (pageKey === 'employee-register') return <EmployeeRegister />
  if (pageKey === 'attendance') return <AttendancePage />
  if (pageKey === 'leave-management') return <LeaveManagement />
  if (pageKey === 'payroll-processing') return <PayrollProcessing />
  return <Payslips />
}

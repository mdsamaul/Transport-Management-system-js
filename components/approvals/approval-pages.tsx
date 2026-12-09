'use client'

import Link from 'next/link'
import { useMemo, useState, type FormEvent } from 'react'
import Decimal from 'decimal.js'
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  ClipboardCheckIcon,
  Clock3Icon,
  FileCheck2Icon,
  HistoryIcon,
  PlusIcon,
  RotateCcwIcon,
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
import { repositories, useEntityList } from '@/lib/data/repository'
import type {
  ApprovalDecision,
  ApprovalDecisionStatus,
  ApprovalMatrixRule,
  ApprovalWorkflowType,
  AnnualBudget,
  EmployeeLeaveRequest,
  Expense,
  PayrollRun,
  PurchaseRequisition,
} from '@/lib/data/types'
import { formatBDT, formatDate, formatDateTime, toDecimal } from '@/lib/format'

export type ApprovalPageKey = 'approval-dashboard' | 'my-approvals' | 'approval-matrix' | 'approval-history'

const pageLinks: { key: ApprovalPageKey; title: string }[] = [
  { key: 'approval-dashboard', title: 'Approval Dashboard' },
  { key: 'my-approvals', title: 'My Pending Approvals' },
  { key: 'approval-matrix', title: 'Approval Matrix' },
  { key: 'approval-history', title: 'Approval History' },
]

const workflowTypes: ApprovalWorkflowType[] = [
  'expense',
  'purchase-requisition',
  'annual-budget',
  'leave-request',
  'payroll',
]

const workflowLabels: Record<ApprovalWorkflowType, string> = {
  expense: 'Expense',
  'purchase-requisition': 'Purchase requisition',
  'annual-budget': 'Annual budget',
  'leave-request': 'Leave request',
  payroll: 'Payroll run',
}

const titles: Record<ApprovalPageKey, string> = {
  'approval-dashboard': 'Approval Dashboard',
  'my-approvals': 'My Pending Approvals',
  'approval-matrix': 'Approval Matrix',
  'approval-history': 'Approval History',
}

const descriptions: Record<ApprovalPageKey, string> = {
  'approval-dashboard': 'Monitor pending decisions across expenses, procurement, budgets, leave and payroll.',
  'my-approvals': 'Review and decide requests routed to your role and company.',
  'approval-matrix': 'Configure which roles may approve each workflow and amount range.',
  'approval-history': 'Review current and historical approval decisions with reviewer notes.',
}

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]'

interface QueueItem {
  id: string
  code: string
  workflowType: ApprovalWorkflowType
  companyId: string
  branchId: string
  subject: string
  detail: string
  requestedBy: string
  requestedAt: string
  amount: string
  quantityLabel?: string
}

interface HistoryItem {
  id: string
  code: string
  workflowType: ApprovalWorkflowType
  companyId: string
  branchId: string
  subject: string
  decision: ApprovalDecisionStatus
  amount: string
  decidedBy: string
  decisionNote: string
  decidedAt: string
}

interface RuleDraft {
  companyId: string
  workflowType: ApprovalWorkflowType
  approverRoleId: string
  minimumAmount: string
  maximumAmount: string
  requiresRejectionNote: boolean
}

function ApprovalLayout({ pageKey, children }: { pageKey: ApprovalPageKey; children: React.ReactNode }) {
  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title={titles[pageKey]}
        description={descriptions[pageKey]}
        breadcrumbs={[{ label: 'Approvals', href: '/approvals/approval-dashboard' }, { label: titles[pageKey] }]}
      />
      <nav aria-label="Approval pages" className="flex flex-wrap gap-2">
        {pageLinks.map((item) => (
          <Button
            key={item.key}
            nativeButton={false}
            size="sm"
            variant={item.key === pageKey ? 'default' : 'outline'}
            aria-current={item.key === pageKey ? 'page' : undefined}
            render={<Link href={`/approvals/${item.key}`} />}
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
        <CardDescription>Your role does not have permission to view this Approvals page.</CardDescription>
      </CardHeader>
    </Card>
  )
}

function ScopeFilters({
  companies,
  branches,
  companyId,
  branchId,
  onCompanyChange,
  onBranchChange,
}: {
  companies: { id: string; name: string }[]
  branches: { id: string; name: string; companyId: string }[]
  companyId: string
  branchId: string
  onCompanyChange: (value: string) => void
  onBranchChange: (value: string) => void
}) {
  const scopedBranches = branches.filter((branch) => companyId === 'all' || branch.companyId === companyId)
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="approval-company-filter">Company</Label>
        <select id="approval-company-filter" className={selectClassName} value={companyId} onChange={(event) => onCompanyChange(event.target.value)}>
          <option value="all">All accessible companies</option>
          {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="approval-branch-filter">Branch</Label>
        <select id="approval-branch-filter" className={selectClassName} value={branchId} onChange={(event) => onBranchChange(event.target.value)}>
          <option value="all">All branches</option>
          {scopedBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </select>
      </div>
    </div>
  )
}

function useApprovalData() {
  const { user, role } = useCurrentUser()
  const companies = useEntityList('companies').filter(
    (company) => company.isActive && (!user?.companyIds?.length || user.companyIds.includes(company.id)),
  )
  const branches = useEntityList('branches').filter(
    (branch) => branch.isActive && (!user?.companyIds?.length || user.companyIds.includes(branch.companyId)),
  )
  const roles = useEntityList('roles').filter((item) => item.isActive)
  const rules = useEntityList('approvalMatrixRules').filter(
    (rule) => !user?.companyIds?.length || user.companyIds.includes(rule.companyId),
  )
  const expenses = useEntityList('expenses').filter(
    (item) => !user?.companyIds?.length || user.companyIds.includes(item.companyId),
  )
  const requisitions = useEntityList('purchaseRequisitions').filter(
    (item) => !user?.companyIds?.length || user.companyIds.includes(item.companyId),
  )
  const budgets = useEntityList('budgets').filter(
    (item) => !user?.companyIds?.length || user.companyIds.includes(item.companyId),
  )
  const leaveRequests = useEntityList('leaveRequests').filter(
    (item) => !user?.companyIds?.length || user.companyIds.includes(item.companyId),
  )
  const payrollRuns = useEntityList('payrollRuns').filter(
    (item) => !user?.companyIds?.length || user.companyIds.includes(item.companyId),
  )
  const decisions = useEntityList('approvalDecisions').filter(
    (item) => !user?.companyIds?.length || user.companyIds.includes(item.companyId),
  )
  const employees = useEntityList('employees').filter(
    (employee) => !user?.companyIds?.length || user.companyIds.includes(employee.companyId),
  )
  const branchesById = new Map(branches.map((item) => [item.id, item.name]))
  const companiesById = new Map(companies.map((item) => [item.id, item.name]))
  const rolesById = new Map(roles.map((item) => [item.id, item.name]))
  const employeesById = new Map(employees.map((item) => [item.id, item.name]))

  const queue: QueueItem[] = [
    ...expenses.filter((item) => item.isActive && item.status === 'pending').map((item) => ({
      id: item.id,
      code: item.code,
      workflowType: 'expense' as const,
      companyId: item.companyId,
      branchId: item.branchId,
      subject: `${item.category} · ${item.payee}`,
      detail: item.description,
      requestedBy: item.createdBy,
      requestedAt: item.createdAt,
      amount: item.amount,
    })),
    ...requisitions.filter((item) => item.isActive && item.requisitionStatus === 'submitted').map((item) => ({
      id: item.id,
      code: item.code,
      workflowType: 'purchase-requisition' as const,
      companyId: item.companyId,
      branchId: item.branchId,
      subject: item.justification,
      detail: `${item.lines.length} line(s) · Required by ${formatDate(item.requiredBy)}`,
      requestedBy: item.requester,
      requestedAt: item.updatedAt || item.createdAt,
      amount: item.lines.reduce(
        (total, line) => total.plus(toDecimal(line.quantity).times(line.estimatedUnitCost)),
        new Decimal(0),
      ).toFixed(2),
    })),
    ...budgets.filter((item) => item.isActive && item.budgetStatus === 'submitted').map((item) => ({
      id: item.id,
      code: item.code,
      workflowType: 'annual-budget' as const,
      companyId: item.companyId,
      branchId: item.branchId,
      subject: `${item.department || 'General'} · FY ${item.fiscalYearStart}-${String(item.fiscalYearStart + 1).slice(2)}`,
      detail: item.notes,
      requestedBy: item.createdBy,
      requestedAt: item.submittedAt ?? item.updatedAt,
      amount: item.annualAmount,
    })),
    ...leaveRequests.filter((item) => item.isActive && item.leaveStatus === 'submitted').map((item) => ({
      id: item.id,
      code: item.code,
      workflowType: 'leave-request' as const,
      companyId: item.companyId,
      branchId: item.branchId,
      subject: `${employeesById.get(item.employeeId) ?? 'Employee'} · ${item.leaveType}`,
      detail: `${formatDate(item.startDate)} – ${formatDate(item.endDate)} · ${item.reason}`,
      requestedBy: employeesById.get(item.employeeId) ?? item.createdBy,
      requestedAt: item.createdAt,
      amount: '0',
      quantityLabel: `${item.requestedDays} day(s)`,
    })),
    ...payrollRuns.filter((item) => item.isActive && item.payrollStatus === 'draft').map((item) => ({
      id: item.id,
      code: item.code,
      workflowType: 'payroll' as const,
      companyId: item.companyId,
      branchId: item.branchId,
      subject: `Payroll · ${item.payPeriod}`,
      detail: `${item.lines.length} employee(s) · Prepared by ${item.preparedBy}`,
      requestedBy: item.preparedBy,
      requestedAt: item.updatedAt || item.createdAt,
      amount: item.netTotal,
    })),
  ].sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))

  return {
    user,
    role,
    companies,
    branches,
    roles,
    rules,
    expenses,
    requisitions,
    budgets,
    leaveRequests,
    payrollRuns,
    decisions,
    queue,
    companiesById,
    branchesById,
    rolesById,
    employeesById,
  }
}

function canReviewItem(
  userRoleId: string | undefined,
  item: QueueItem,
  rules: ApprovalMatrixRule[],
) {
  return canApproveWorkflow(userRoleId, item.companyId, item.workflowType, item.amount, rules)
}

function recordDecision({
  workflowType,
  item,
  decision,
  note,
  userName,
}: {
  workflowType: ApprovalWorkflowType
  item: QueueItem
  decision: ApprovalDecisionStatus
  note: string
  userName: string
}) {
  const decidedAt = new Date().toISOString()
  let updated: unknown
  if (workflowType === 'expense') {
    updated = repositories.expenses.update(item.id, {
      status: decision === 'approved' ? 'approved' : 'rejected',
      approvalNote: note,
      reviewedBy: userName,
      reviewedAt: decidedAt,
    })
  } else if (workflowType === 'purchase-requisition') {
    updated = repositories.purchaseRequisitions.update(item.id, {
      requisitionStatus: decision === 'approved' ? 'approved' : 'rejected',
      status: decision === 'approved' ? 'approved' : 'rejected',
      reviewedBy: userName,
      reviewedAt: decidedAt,
      reviewNote: note,
    })
  } else if (workflowType === 'annual-budget') {
    updated = repositories.budgets.update(item.id, {
      budgetStatus: decision === 'approved' ? 'approved' : 'rejected',
      status: decision === 'approved' ? 'approved' : 'rejected',
      reviewedBy: userName,
      reviewedAt: decidedAt,
      rejectionNote: decision === 'approved' ? undefined : note,
    })
  } else if (workflowType === 'leave-request') {
    updated = repositories.leaveRequests.update(item.id, {
      leaveStatus: decision === 'approved' ? 'approved' : 'rejected',
      status: decision === 'approved' ? 'approved' : 'rejected',
      reviewedBy: userName,
      reviewedAt: decidedAt,
      reviewNote: note,
    })
  } else {
    updated = repositories.payrollRuns.update(item.id, decision === 'approved'
      ? {
          payrollStatus: 'approved',
          approvedBy: userName,
          approvedAt: decidedAt,
          reviewedBy: userName,
          reviewedAt: decidedAt,
          reviewNote: note,
        }
      : {
          payrollStatus: 'returned',
          reviewedBy: userName,
          reviewedAt: decidedAt,
          reviewNote: note,
        })
  }
  if (!updated) return false
  repositories.approvalDecisions.create({
    companyId: item.companyId,
    branchId: item.branchId,
    workflowType,
    targetId: item.id,
    targetCode: item.code,
    subject: item.subject,
    decision,
    amount: item.amount,
    decidedBy: userName,
    decisionNote: note,
    decidedAt,
  })
  return true
}

function makeLegacyHistory({
  workflowType,
  id,
  code,
  companyId,
  branchId,
  subject,
  decision,
  amount,
  decidedBy,
  decisionNote,
  decidedAt,
}: HistoryItem): HistoryItem {
  return {
    id: `legacy-${workflowType}-${id}`,
    code,
    workflowType,
    companyId,
    branchId,
    subject,
    decision,
    amount,
    decidedBy,
    decisionNote,
    decidedAt,
  }
}

function buildHistory({
  decisions,
  expenses,
  requisitions,
  budgets,
  leaveRequests,
  payrollRuns,
}: {
  decisions: ApprovalDecision[]
  expenses: Expense[]
  requisitions: PurchaseRequisition[]
  budgets: AnnualBudget[]
  leaveRequests: EmployeeLeaveRequest[]
  payrollRuns: PayrollRun[]
}): HistoryItem[] {
  const eventHistory: HistoryItem[] = decisions.map((decision) => ({
    id: decision.id,
    code: decision.targetCode,
    workflowType: decision.workflowType,
    companyId: decision.companyId,
    branchId: decision.branchId,
    subject: decision.subject,
    decision: decision.decision,
    amount: decision.amount,
    decidedBy: decision.decidedBy,
    decisionNote: decision.decisionNote,
    decidedAt: decision.decidedAt,
  }))
  const latestEventByTarget = new Map<string, ApprovalDecision>()
  for (const decision of decisions) {
    const key = `${decision.workflowType}:${decision.targetId}`
    const existing = latestEventByTarget.get(key)
    if (!existing || decision.decidedAt > existing.decidedAt) latestEventByTarget.set(key, decision)
  }
  const legacy: HistoryItem[] = []
  function addLegacy(
    workflowType: ApprovalWorkflowType,
    id: string,
    code: string,
    companyId: string,
    branchId: string,
    subject: string,
    decision: ApprovalDecisionStatus,
    amount: string,
    decidedBy: string,
    decisionNote: string,
    decidedAt: string,
  ) {
    const latestEvent = latestEventByTarget.get(`${workflowType}:${id}`)
    if (latestEvent && latestEvent.decidedAt >= decidedAt) return
    legacy.push(makeLegacyHistory({
      id,
      code,
      workflowType,
      companyId,
      branchId,
      subject,
      decision,
      amount,
      decidedBy,
      decisionNote,
      decidedAt,
    }))
  }

  expenses.filter((item) => ['approved', 'rejected'].includes(item.status) && item.reviewedAt).forEach((item) =>
    addLegacy('expense', item.id, item.code, item.companyId, item.branchId, `${item.category} · ${item.payee}`,
      item.status as ApprovalDecisionStatus, item.amount, item.reviewedBy ?? 'Unknown reviewer', item.approvalNote ?? '', item.reviewedAt!),
  )
  requisitions.filter((item) => ['approved', 'rejected'].includes(item.requisitionStatus) && item.reviewedAt).forEach((item) =>
    addLegacy('purchase-requisition', item.id, item.code, item.companyId, item.branchId, item.justification,
      item.requisitionStatus as ApprovalDecisionStatus, item.lines.reduce((total, line) => total.plus(toDecimal(line.quantity).times(line.estimatedUnitCost)), new Decimal(0)).toFixed(2),
      item.reviewedBy ?? 'Unknown reviewer', item.reviewNote ?? '', item.reviewedAt!),
  )
  budgets.filter((item) => ['approved', 'rejected'].includes(item.budgetStatus) && item.reviewedAt).forEach((item) =>
    addLegacy('annual-budget', item.id, item.code, item.companyId, item.branchId, `${item.department || 'General'} · FY ${item.fiscalYearStart}`,
      item.budgetStatus as ApprovalDecisionStatus, item.annualAmount, item.reviewedBy ?? 'Unknown reviewer', item.rejectionNote ?? '', item.reviewedAt!),
  )
  leaveRequests.filter((item) => ['approved', 'rejected'].includes(item.leaveStatus) && item.reviewedAt).forEach((item) =>
    addLegacy('leave-request', item.id, item.code, item.companyId, item.branchId, `${item.leaveType} · ${item.employeeId}`,
      item.leaveStatus as ApprovalDecisionStatus, '0', item.reviewedBy ?? 'Unknown reviewer', item.reviewNote ?? '', item.reviewedAt!),
  )
  payrollRuns.filter((item) => ['approved', 'paid', 'returned'].includes(item.payrollStatus) && (item.reviewedAt || item.approvedAt)).forEach((item) =>
    addLegacy('payroll', item.id, item.code, item.companyId, item.branchId, `Payroll · ${item.payPeriod}`,
      item.payrollStatus === 'returned' ? 'returned' : 'approved', item.netTotal, item.reviewedBy ?? item.approvedBy ?? 'Unknown reviewer',
      item.reviewNote ?? '', item.reviewedAt ?? item.approvedAt!),
  )
  return [...eventHistory, ...legacy].sort((a, b) => b.decidedAt.localeCompare(a.decidedAt))
}

function DecisionBadge({ decision }: { decision: ApprovalDecisionStatus }) {
  const variant = decision === 'approved' ? 'default' : decision === 'rejected' ? 'destructive' : 'secondary'
  return <Badge variant={variant}>{decision === 'returned' ? 'Returned for revision' : decision}</Badge>
}

function ApprovalDashboard() {
  const data = useApprovalData()
  const canView = usePermission('approvals.approval-dashboard.view')
  const [companyId, setCompanyId] = useState('all')
  const visibleQueue = data.queue.filter((item) => companyId === 'all' || item.companyId === companyId)
  const byWorkflow = workflowTypes.map((workflowType) => ({
    workflowType,
    count: visibleQueue.filter((item) => item.workflowType === workflowType).length,
  }))
  const canReview = usePermission('approvals.my-approvals.approve')

  if (!canView) return <ApprovalLayout pageKey="approval-dashboard"><AccessDenied /></ApprovalLayout>
  return (
    <ApprovalLayout pageKey="approval-dashboard">
      <Card>
        <CardHeader><CardTitle>Approval overview</CardTitle><CardDescription>Pending records are read directly from their source workflows.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="max-w-sm space-y-1.5"><Label htmlFor="approval-dashboard-company">Company</Label><select id="approval-dashboard-company" className={selectClassName} value={companyId} onChange={(event) => setCompanyId(event.target.value)}><option value="all">All accessible companies</option>{data.companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {byWorkflow.map(({ workflowType, count }) => <Card key={workflowType}><CardHeader className="flex flex-row items-center gap-3"><Clock3Icon className="size-5 text-primary" /><div><CardDescription>{workflowLabels[workflowType]}</CardDescription><CardTitle className="text-2xl">{count}</CardTitle></div></CardHeader></Card>)}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card><CardHeader><CardDescription>Total pending</CardDescription><CardTitle className="text-2xl">{visibleQueue.length}</CardTitle></CardHeader></Card>
            <Card><CardHeader><CardDescription>Role-matched for you</CardDescription><CardTitle className="text-2xl">{visibleQueue.filter((item) => canReviewItem(data.user?.roleId, item, data.rules)).length}</CardTitle></CardHeader></Card>
            <Card><CardHeader><CardDescription>Approval decisions</CardDescription><CardTitle className="text-2xl">{data.decisions.length}</CardTitle></CardHeader></Card>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button nativeButton={false} render={<Link href="/approvals/my-approvals" />}><ClipboardCheckIcon data-icon="inline-start" />Review pending approvals<ArrowRightIcon data-icon="inline-end" /></Button>
            <Button nativeButton={false} variant="outline" render={<Link href="/approvals/approval-history" />}><HistoryIcon data-icon="inline-start" />Open decision history</Button>
          </div>
          {!canReview && <p className="text-xs text-muted-foreground">Your role can view the queue but cannot approve requests.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Workflow coverage</CardTitle><CardDescription>Each decision updates its source module and writes an approval history record.</CardDescription></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {workflowTypes.map((workflowType) => <div key={workflowType} className="rounded-lg border p-3"><p className="font-medium">{workflowLabels[workflowType]}</p><p className="mt-1 text-xs text-muted-foreground">{data.rules.filter((rule) => rule.workflowType === workflowType && rule.isActive).length} active approver rules across accessible companies</p></div>)}
        </CardContent>
      </Card>
    </ApprovalLayout>
  )
}

function MyApprovalsPage() {
  const data = useApprovalData()
  const canView = usePermission('approvals.my-approvals.view')
  const canApprove = usePermission('approvals.my-approvals.approve')
  const canReject = usePermission('approvals.my-approvals.reject')
  const [companyId, setCompanyId] = useState('all')
  const [branchId, setBranchId] = useState('all')
  const [notes, setNotes] = useState<Record<string, string>>({})
  const visibleQueue = data.queue.filter((item) =>
    (companyId === 'all' || item.companyId === companyId) &&
    (branchId === 'all' || item.branchId === branchId),
  )

  function decide(item: QueueItem, decision: ApprovalDecisionStatus) {
    const roleCanApprove = canReviewItem(data.user?.roleId, item, data.rules)
    if (!data.user || !roleCanApprove || (decision === 'approved' ? !canApprove : !canReject)) {
      toast.error('Your role is not authorized by the approval matrix to decide this request.')
      return
    }
    const note = (notes[item.id] ?? '').trim()
    const ruleRequiresNote = data.rules.some((rule) =>
      rule.isActive &&
      rule.companyId === item.companyId &&
      rule.workflowType === item.workflowType &&
      rule.approverRoleId === data.user?.roleId &&
      rule.requiresRejectionNote &&
      canApproveWorkflow(data.user?.roleId, item.companyId, item.workflowType, item.amount, [rule]),
    )
    if (decision !== 'approved' && ruleRequiresNote && !note) {
      toast.error('Add a decision note before returning or rejecting this request.')
      return
    }
    const success = recordDecision({
      workflowType: item.workflowType,
      item,
      decision,
      note,
      userName: data.user.name,
    })
    if (!success) {
      toast.error('The request could not be updated; it may already have been reviewed.')
      return
    }
    setNotes((current) => ({ ...current, [item.id]: '' }))
    toast.success(`${item.code} ${decision === 'approved' ? 'approved' : decision === 'returned' ? 'returned for revision' : 'rejected'}.`)
  }

  const columns: Column<QueueItem>[] = [
    { key: 'code', header: 'Request', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'type', header: 'Workflow', value: (row) => workflowLabels[row.workflowType], sortable: true, cell: (row) => <Badge variant="outline">{workflowLabels[row.workflowType]}</Badge> },
    { key: 'subject', header: 'Request details', value: (row) => `${row.subject} ${row.detail} ${row.requestedBy}`, cell: (row) => <div className="max-w-sm"><p className="font-medium">{row.subject}</p><p className="text-xs text-muted-foreground">{row.detail}</p><p className="mt-1 text-xs text-muted-foreground">Requested by {row.requestedBy}</p></div> },
    { key: 'company', header: 'Company / branch', value: (row) => `${data.companiesById.get(row.companyId) ?? ''} ${data.branchesById.get(row.branchId) ?? ''}`, cell: (row) => <div><p>{data.companiesById.get(row.companyId) ?? 'Unknown company'}</p><p className="text-xs text-muted-foreground">{data.branchesById.get(row.branchId) ?? 'Unknown branch'}</p></div> },
    { key: 'requested', header: 'Submitted', value: (row) => row.requestedAt, sortable: true, cell: (row) => formatDateTime(row.requestedAt) },
    { key: 'amount', header: 'Amount', value: (row) => Number(row.amount), align: 'right', sortable: true, cell: (row) => row.quantityLabel ?? formatBDT(row.amount) },
    {
      key: 'decision',
      header: 'Decision',
      value: (row) => row.workflowType,
      cell: (row) => {
        const authorized = !!data.user && canReviewItem(data.user.roleId, row, data.rules)
        const canAct = authorized && (canApprove || canReject)
        return (
          <div className="min-w-52 space-y-2">
            {canAct ? (
              <>
                <Textarea aria-label={`Decision note for ${row.code}`} value={notes[row.id] ?? ''} onChange={(event) => setNotes((current) => ({ ...current, [row.id]: event.target.value }))} placeholder="Optional approval note; required for a return" rows={2} />
                <div className="flex flex-wrap gap-1">
                  {canApprove && <Button size="sm" onClick={() => decide(row, 'approved')}><CheckCircle2Icon data-icon="inline-start" />Approve</Button>}
                  {canReject && <Button size="sm" variant="destructive" onClick={() => decide(row, row.workflowType === 'payroll' ? 'returned' : 'rejected')}><RotateCcwIcon data-icon="inline-start" />{row.workflowType === 'payroll' ? 'Return' : 'Reject'}</Button>}
                </div>
              </>
            ) : <p className="text-xs text-muted-foreground">{authorized ? 'Decision permission required.' : 'No matching active role rule.'}</p>}
          </div>
        )
      },
    },
  ]

  if (!canView) return <ApprovalLayout pageKey="my-approvals"><AccessDenied /></ApprovalLayout>
  return (
    <ApprovalLayout pageKey="my-approvals">
      <Card>
        <CardHeader><CardTitle>My pending approvals</CardTitle><CardDescription>Only active, submitted items are shown. Payroll returns go back to draft and must be resubmitted by editing the run.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <ScopeFilters companies={data.companies} branches={data.branches} companyId={companyId} branchId={branchId} onCompanyChange={(value) => { setCompanyId(value); setBranchId('all') }} onBranchChange={setBranchId} />
          <DataTable rows={visibleQueue} columns={columns} exportName="pending-approvals" searchPlaceholder="Search request, type or requester…" emptyTitle="Nothing awaiting approval" emptyDescription="Submitted requests within your accessible companies will appear here." />
        </CardContent>
      </Card>
    </ApprovalLayout>
  )
}

function ApprovalMatrixPage() {
  const data = useApprovalData()
  const canView = usePermission('approvals.approval-matrix.view')
  const canCreate = usePermission('approvals.approval-matrix.create')
  const canEdit = usePermission('approvals.approval-matrix.edit')
  const canDelete = usePermission('approvals.approval-matrix.delete')
  const initialCompanyId = data.user?.defaultCompanyId && data.companies.some((company) => company.id === data.user?.defaultCompanyId)
    ? data.user.defaultCompanyId
    : data.companies[0]?.id ?? ''
  const [companyId, setCompanyId] = useState(initialCompanyId)
  const [editingId, setEditingId] = useState('')
  const [draft, setDraft] = useState<RuleDraft>({
    companyId: initialCompanyId,
    workflowType: 'expense',
    approverRoleId: data.roles.find((role) => role.id === 'role_company_admin')?.id ?? data.roles[0]?.id ?? '',
    minimumAmount: '0',
    maximumAmount: '',
    requiresRejectionNote: true,
  })
  const rules = data.rules.filter((rule) => rule.companyId === companyId)
  const roleNames = data.rolesById

  function reset(nextCompany = companyId) {
    setEditingId('')
    setDraft({
      companyId: nextCompany,
      workflowType: 'expense',
      approverRoleId: data.roles.find((role) => role.id === 'role_company_admin')?.id ?? data.roles[0]?.id ?? '',
      minimumAmount: '0',
      maximumAmount: '',
      requiresRejectionNote: true,
    })
  }

  function startEdit(rule: ApprovalMatrixRule) {
    setEditingId(rule.id)
    setCompanyId(rule.companyId)
    setDraft({
      companyId: rule.companyId,
      workflowType: rule.workflowType,
      approverRoleId: rule.approverRoleId,
      minimumAmount: rule.minimumAmount,
      maximumAmount: rule.maximumAmount,
      requiresRejectionNote: rule.requiresRejectionNote,
    })
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const minimum = Number(draft.minimumAmount)
    const maximum = draft.maximumAmount.trim() ? Number(draft.maximumAmount) : null
    if (!data.companies.some((company) => company.id === draft.companyId) ||
      !data.roles.some((role) => role.id === draft.approverRoleId) ||
      !Number.isFinite(minimum) || minimum < 0 ||
      (maximum !== null && (!Number.isFinite(maximum) || maximum < minimum))) {
      toast.error('Choose an accessible company and active role, and enter a valid non-negative amount range.')
      return
    }
    const duplicate = data.rules.some((rule) =>
      rule.id !== editingId &&
      rule.companyId === draft.companyId &&
      rule.workflowType === draft.workflowType &&
      rule.approverRoleId === draft.approverRoleId &&
      rule.minimumAmount === String(minimum) &&
      rule.maximumAmount === (maximum === null ? '' : String(maximum)) &&
      rule.isActive,
    )
    if (duplicate) {
      toast.error('An active rule with this workflow, role and amount range already exists.')
      return
    }
    const values = {
      ...draft,
      minimumAmount: String(minimum),
      maximumAmount: maximum === null ? '' : String(maximum),
    }
    const saved = editingId
      ? repositories.approvalMatrixRules.update(editingId, values)
      : repositories.approvalMatrixRules.create(values)
    if (!saved) {
      toast.error('Could not save this approval rule.')
      return
    }
    setCompanyId(draft.companyId)
    reset(draft.companyId)
    toast.success(editingId ? 'Approval rule updated.' : 'Approval rule created.')
  }

  const columns: Column<ApprovalMatrixRule>[] = [
    { key: 'workflow', header: 'Workflow', value: (row) => workflowLabels[row.workflowType], sortable: true, cell: (row) => workflowLabels[row.workflowType] },
    { key: 'role', header: 'Approver role', value: (row) => roleNames.get(row.approverRoleId) ?? '', sortable: true, cell: (row) => roleNames.get(row.approverRoleId) ?? 'Role unavailable' },
    { key: 'range', header: 'Amount range (BDT)', value: (row) => `${row.minimumAmount}-${row.maximumAmount}`, cell: (row) => `${formatBDT(row.minimumAmount)} – ${row.maximumAmount ? formatBDT(row.maximumAmount) : 'No upper limit'}` },
    { key: 'rejectNote', header: 'Rejection note', value: (row) => row.requiresRejectionNote ? 'Required' : 'Optional', cell: (row) => row.requiresRejectionNote ? 'Required' : 'Optional' },
    { key: 'status', header: 'Status', value: (row) => row.isActive ? 'active' : 'inactive', cell: (row) => <Badge variant={row.isActive ? 'default' : 'secondary'}>{row.isActive ? 'Active' : 'Inactive'}</Badge> },
    {
      key: 'actions',
      header: 'Actions',
      value: (row) => row.code,
      cell: (row) => (
        <div className="flex flex-wrap gap-2">
          {canEdit && row.isActive && <Button size="sm" variant="outline" onClick={() => startEdit(row)}>Edit</Button>}
          {canDelete && <Button size="sm" variant={row.isActive ? 'destructive' : 'outline'} onClick={() => {
            if (row.isActive) repositories.approvalMatrixRules.deactivate(row.id)
            else repositories.approvalMatrixRules.activate(row.id)
            toast.success(row.isActive ? 'Approval rule deactivated.' : 'Approval rule restored.')
          }}>{row.isActive ? 'Deactivate' : 'Restore'}</Button>}
        </div>
      ),
    },
  ]

  if (!canView) return <ApprovalLayout pageKey="approval-matrix"><AccessDenied /></ApprovalLayout>
  return (
    <ApprovalLayout pageKey="approval-matrix">
      <Card>
        <CardHeader><CardTitle>{editingId ? 'Edit approval rule' : 'Add approval rule'}</CardTitle><CardDescription>A matching role and amount range is required for central approval. Super Administrators retain override access.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={save} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5"><Label htmlFor="matrix-company">Company</Label><select id="matrix-company" className={selectClassName} value={draft.companyId} onChange={(event) => setDraft((current) => ({ ...current, companyId: event.target.value }))}>{data.companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>
              <div className="space-y-1.5"><Label htmlFor="matrix-workflow">Workflow</Label><select id="matrix-workflow" className={selectClassName} value={draft.workflowType} onChange={(event) => setDraft((current) => ({ ...current, workflowType: event.target.value as ApprovalWorkflowType }))}>{workflowTypes.map((workflowType) => <option key={workflowType} value={workflowType}>{workflowLabels[workflowType]}</option>)}</select></div>
              <div className="space-y-1.5"><Label htmlFor="matrix-role">Approver role</Label><select id="matrix-role" className={selectClassName} value={draft.approverRoleId} onChange={(event) => setDraft((current) => ({ ...current, approverRoleId: event.target.value }))}>{data.roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></div>
              <div className="space-y-1.5"><Label htmlFor="matrix-minimum">Minimum amount (BDT)</Label><Input id="matrix-minimum" type="number" min="0" step="0.01" value={draft.minimumAmount} onChange={(event) => setDraft((current) => ({ ...current, minimumAmount: event.target.value }))} required /></div>
              <div className="space-y-1.5"><Label htmlFor="matrix-maximum">Maximum amount (optional)</Label><Input id="matrix-maximum" type="number" min="0" step="0.01" value={draft.maximumAmount} onChange={(event) => setDraft((current) => ({ ...current, maximumAmount: event.target.value }))} placeholder="No upper limit" /></div>
              <label className="flex items-center gap-3 rounded-lg border p-3 text-sm sm:mt-6"><input type="checkbox" checked={draft.requiresRejectionNote} onChange={(event) => setDraft((current) => ({ ...current, requiresRejectionNote: event.target.checked }))} className="size-4 accent-primary" />Require note when rejecting or returning</label>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={editingId ? !canEdit : !canCreate}>{editingId ? <><FileCheck2Icon data-icon="inline-start" />Save rule</> : <><PlusIcon data-icon="inline-start" />Add rule</>}</Button>
              {editingId && <Button type="button" variant="outline" onClick={() => reset()}>Cancel edit</Button>}
            </div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Approval routing rules</CardTitle><CardDescription>Rules are scoped by company, workflow, role and amount. Multiple active roles may approve the same range.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="max-w-md space-y-1.5"><Label htmlFor="matrix-filter-company">Filter company</Label><select id="matrix-filter-company" className={selectClassName} value={companyId} onChange={(event) => { setCompanyId(event.target.value); reset(event.target.value) }}>{data.companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>
          <DataTable rows={rules} columns={columns} exportName="approval-matrix" searchPlaceholder="Search workflow, role or range…" emptyTitle="No approval rules" emptyDescription="Add a role rule for this company before processing approvals." />
        </CardContent>
      </Card>
    </ApprovalLayout>
  )
}

function ApprovalHistoryPage() {
  const data = useApprovalData()
  const canView = usePermission('approvals.approval-history.view')
  const [companyId, setCompanyId] = useState('all')
  const [branchId, setBranchId] = useState('all')
  const history = useMemo(() => buildHistory(data), [
    data.decisions,
    data.expenses,
    data.requisitions,
    data.budgets,
    data.leaveRequests,
    data.payrollRuns,
  ])
  const visible = history.filter((item) =>
    (companyId === 'all' || item.companyId === companyId) &&
    (branchId === 'all' || item.branchId === branchId),
  )
  const columns: Column<HistoryItem>[] = [
    { key: 'date', header: 'Decision date', value: (row) => row.decidedAt, sortable: true, cell: (row) => formatDateTime(row.decidedAt) },
    { key: 'code', header: 'Reference', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono">{row.code}</span> },
    { key: 'workflow', header: 'Workflow', value: (row) => workflowLabels[row.workflowType], cell: (row) => workflowLabels[row.workflowType] },
    { key: 'subject', header: 'Request', value: (row) => row.subject, sortable: true, cell: (row) => row.subject },
    { key: 'company', header: 'Company / branch', value: (row) => `${data.companiesById.get(row.companyId) ?? ''} ${data.branchesById.get(row.branchId) ?? ''}`, cell: (row) => <div><p>{data.companiesById.get(row.companyId) ?? 'Unknown company'}</p><p className="text-xs text-muted-foreground">{data.branchesById.get(row.branchId) ?? 'Unknown branch'}</p></div> },
    { key: 'decision', header: 'Decision', value: (row) => row.decision, cell: (row) => <DecisionBadge decision={row.decision} /> },
    { key: 'amount', header: 'Amount', value: (row) => Number(row.amount), align: 'right', cell: (row) => row.workflowType === 'leave-request' ? '—' : formatBDT(row.amount) },
    { key: 'reviewer', header: 'Reviewed by', value: (row) => row.decidedBy, cell: (row) => row.decidedBy },
    { key: 'note', header: 'Decision note', value: (row) => row.decisionNote, cell: (row) => row.decisionNote || '—' },
  ]

  if (!canView) return <ApprovalLayout pageKey="approval-history"><AccessDenied /></ApprovalLayout>
  return (
    <ApprovalLayout pageKey="approval-history">
      <Card>
        <CardHeader><CardTitle>Approval decision history</CardTitle><CardDescription>Central approvals retain each decision; older module decisions are shown from their latest review fields.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <ScopeFilters companies={data.companies} branches={data.branches} companyId={companyId} branchId={branchId} onCompanyChange={(value) => { setCompanyId(value); setBranchId('all') }} onBranchChange={setBranchId} />
          <DataTable rows={visible} columns={columns} exportName="approval-history" searchPlaceholder="Search code, workflow, reviewer or note…" emptyTitle="No approval decisions yet" emptyDescription="Completed decisions will appear here." />
        </CardContent>
      </Card>
    </ApprovalLayout>
  )
}

export function ApprovalPages({ pageKey }: { pageKey: ApprovalPageKey }) {
  if (pageKey === 'approval-dashboard') return <ApprovalDashboard />
  if (pageKey === 'my-approvals') return <MyApprovalsPage />
  if (pageKey === 'approval-matrix') return <ApprovalMatrixPage />
  return <ApprovalHistoryPage />
}

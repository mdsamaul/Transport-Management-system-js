import { toDecimal } from '@/lib/format'
import type { ApprovalMatrixRule, ApprovalWorkflowType } from '@/lib/data/types'

export function canApproveWorkflow(
  roleId: string | undefined,
  companyId: string,
  workflowType: ApprovalWorkflowType,
  amount: string | number,
  rules: ApprovalMatrixRule[],
): boolean {
  if (roleId === 'role_super_admin') return true
  const value = toDecimal(amount)
  return rules.some((rule) => {
    if (!rule.isActive || rule.companyId !== companyId || rule.workflowType !== workflowType || rule.approverRoleId !== roleId) {
      return false
    }
    const minimum = toDecimal(rule.minimumAmount)
    const maximum = rule.maximumAmount ? toDecimal(rule.maximumAmount) : null
    return value.gte(minimum) && (!maximum || value.lte(maximum))
  })
}

'use client'

import { useMemo } from 'react'
import { Building2Icon, MapPinIcon } from 'lucide-react'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useCurrentUser } from '@/lib/auth/permissions'
import { useSession } from '@/lib/auth/session'
import { useEntityList } from '@/lib/data/repository'
import { useT } from '@/lib/i18n'

export function useActiveContext() {
  const { user } = useCurrentUser()
  const companies = useEntityList('companies')
  const branches = useEntityList('branches')
  const activeCompanyId = useSession((s) => s.activeCompanyId)
  const activeBranchId = useSession((s) => s.activeBranchId)

  return useMemo(() => {
    const allowedCompanies = companies.filter((c) => c.isActive && user?.companyIds.includes(c.id))
    const company = allowedCompanies.find((c) => c.id === activeCompanyId) ?? allowedCompanies[0] ?? null
    const companyBranches = branches.filter((b) => b.isActive && b.companyId === company?.id)
    const branch = companyBranches.find((b) => b.id === activeBranchId) ?? null
    return {
      allowedCompanies,
      company,
      companyBranches,
      branch,
      branchIds: branch ? [branch.id] : companyBranches.map((b) => b.id),
    }
  }, [companies, branches, user, activeCompanyId, activeBranchId])
}

export function ContextSwitcher({ className }: { className?: string }) {
  const t = useT()
  const setCompany = useSession((s) => s.setCompany)
  const setBranch = useSession((s) => s.setBranch)
  const { allowedCompanies, company, companyBranches, branch } = useActiveContext()

  const companyItems = allowedCompanies.map((c) => ({ value: c.id, label: c.name }))
  const branchItems = [
    { value: 'all', label: t('common.allBranches') },
    ...companyBranches.map((b) => ({ value: b.id, label: b.name })),
  ]

  return (
    <div className={className}>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
        <Select
          items={companyItems}
          value={company?.id ?? null}
          onValueChange={(value) => value && setCompany(value as string)}
          disabled={allowedCompanies.length < 2}
        >
          <SelectTrigger size="sm" aria-label={t('shell.switchCompany')} className="w-full min-w-0 sm:w-56">
            <Building2Icon aria-hidden="true" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="start">
            <SelectGroup>
              {companyItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select
          items={branchItems}
          value={branch?.id ?? 'all'}
          onValueChange={(value) => value && setBranch(value as string)}
        >
          <SelectTrigger size="sm" aria-label={t('shell.switchBranch')} className="w-full min-w-0 sm:w-48">
            <MapPinIcon aria-hidden="true" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="start">
            <SelectGroup>
              {branchItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}

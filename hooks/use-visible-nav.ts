'use client'

import { useMemo } from 'react'
import { usePermissions } from '@/lib/auth/permissions'
import { navGroups, type NavGroup } from '@/lib/navigation'

/** Navigation filtered to what the current role can view. */
export function useVisibleNav(): NavGroup[] {
  const can = usePermissions()
  return useMemo(
    () =>
      navGroups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => can(item.permission)),
        }))
        .filter((group) => (group.key === 'dashboard' ? can('dashboard.overview.view') : group.items.length > 0)),
    [can],
  )
}

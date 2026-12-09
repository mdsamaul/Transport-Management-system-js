'use client'

import { useCallback, useMemo, type ReactNode } from 'react'
import { useDb } from '@/lib/data/store'
import { useSession } from './session'

export const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'reject', 'export', 'print'] as const
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number]

/** Builds a "module.page.action" key. */
export function permissionKey(module: string, page: string, action: PermissionAction): string {
  return `${module}.${page}.${action}`
}

export function matchPermission(pattern: string, key: string): boolean {
  if (pattern === '*') return true
  const p = pattern.split('.')
  const k = key.split('.')
  if (p.length !== 3 || k.length !== 3) return false
  return k.every((segment, i) => p[i] === '*' || p[i] === segment)
}

function permissionSpecificity(pattern: string): number {
  if (pattern === '*') return 0
  return pattern.split('.').filter((segment) => segment !== '*').length
}

/** More-specific rules override broad rules; a deny wins when specificity is equal. */
export function hasPermission(patterns: string[], key: string, deniedPatterns: string[] = []): boolean {
  const grantSpecificity = Math.max(
    -1,
    ...patterns.filter((pattern) => matchPermission(pattern, key)).map(permissionSpecificity),
  )
  const denySpecificity = Math.max(
    -1,
    ...deniedPatterns.filter((pattern) => matchPermission(pattern, key)).map(permissionSpecificity),
  )
  return grantSpecificity >= 0 && grantSpecificity > denySpecificity
}

export function useCurrentUser() {
  const userId = useSession((s) => s.userId)
  const users = useDb((s) => s.data.users)
  const roles = useDb((s) => s.data.roles)
  return useMemo(() => {
    const user = users.find((u) => u.id === userId) ?? null
    const role = user ? (roles.find((r) => r.id === user.roleId) ?? null) : null
    return { user, role }
  }, [users, roles, userId])
}

/** Returns a `can(key)` checker for the signed-in user's role. */
export function usePermissions() {
  const { role } = useCurrentUser()
  const patterns = useMemo(() => (role?.isActive ? role.permissions : []), [role])
  const deniedPatterns = useMemo(() => (role?.isActive ? role.deniedPermissions ?? [] : []), [role])
  return useCallback((key: string) => hasPermission(patterns, key, deniedPatterns), [patterns, deniedPatterns])
}

export function usePermission(key: string): boolean {
  return usePermissions()(key)
}

export function Can({ permission, children, fallback = null }: { permission: string; children: ReactNode; fallback?: ReactNode }) {
  return usePermission(permission) ? children : fallback
}

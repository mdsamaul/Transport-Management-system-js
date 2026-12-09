'use client'

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useDb } from '@/lib/data/store'
import { DEMO_PASSWORD } from '@/lib/data/seed'

export const DEMO_PORTAL_ACCOUNT = {
  email: 'customer@demo.erp',
  password: DEMO_PASSWORD,
  customerName: 'Meghna Agro Industries Ltd.',
  contactName: 'Kamrul Islam',
}

type LoginResult = { ok: true } | { ok: false; reason: 'invalid' | 'inactive' | 'locked' }
type LoginAttempts = Record<string, { count: number; lockedUntil?: number }>

interface SessionState {
  userId: string | null
  activeCompanyId: string | null
  /** "all" aggregates every branch of the active company. */
  activeBranchId: string
  failedLoginAttempts: LoginAttempts
  portalEmail: string | null
  portalUserId: string | null
  login: (email: string, password: string) => LoginResult
  logout: () => void
  setCompany: (companyId: string) => void
  setBranch: (branchId: string) => void
  portalLogin: (email: string, password: string) => boolean
  portalLogout: () => void
}

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      userId: null,
      activeCompanyId: null,
      activeBranchId: 'all',
      failedLoginAttempts: {},
      portalEmail: null,
      portalUserId: null,
      login: (email, password) => {
        const db = useDb.getState()
        const normalizedEmail = email.trim().toLowerCase()
        const user = db.data.users.find((u) => u.email.toLowerCase() === normalizedEmail)
        const attemptKey = user?.id ?? 'unknown'
        const previous = get().failedLoginAttempts[attemptKey]
        const now = Date.now()
        if (previous?.lockedUntil && previous.lockedUntil > now) {
          return { ok: false, reason: 'locked' }
        }
        if (!user || user.demoPassword !== password) {
          const previousCount = previous?.lockedUntil
            ? 0
            : previous?.count ?? 0
          const count = previousCount + 1
          const configuredMaxAttempts = db.securitySettings.maxFailedLoginAttempts
          const maxAttempts = Number.isFinite(configuredMaxAttempts)
            ? Math.max(1, Math.floor(configuredMaxAttempts))
            : 5
          const locked = count >= maxAttempts
          const configuredLockoutMinutes = db.securitySettings.loginLockoutMinutes
          const lockoutMinutes = Number.isFinite(configuredLockoutMinutes)
            ? Math.max(1, configuredLockoutMinutes)
            : 15
          const lockedUntil = locked
            ? now + lockoutMinutes * 60_000
            : undefined
          set((state) => ({
            failedLoginAttempts: {
              ...state.failedLoginAttempts,
              [attemptKey]: { count, ...(lockedUntil ? { lockedUntil } : {}) },
            },
          }))
          db.logAudit({
            entity: 'authentication',
            recordId: user?.id ?? 'unknown',
            action: locked ? 'login-locked' : 'login-failed',
            actor: user?.name ?? 'Unknown account',
          })
          return { ok: false, reason: locked ? 'locked' : 'invalid' }
        }
        if (!user.isActive) return { ok: false, reason: 'inactive' }
        const loggedInAt = new Date().toISOString()
        db.patch('users', user.id, { lastLoginAt: loggedInAt })
        db.logAudit({ entity: 'users', recordId: user.id, action: 'login', actor: user.name })
        set((state) => {
          const failedLoginAttempts = { ...state.failedLoginAttempts }
          delete failedLoginAttempts[attemptKey]
          return {
            userId: user.id,
            activeCompanyId: user.defaultCompanyId,
            activeBranchId: user.defaultBranchId || 'all',
            failedLoginAttempts,
          }
        })
        return { ok: true }
      },
      logout: () => {
        const db = useDb.getState()
        const user = db.data.users.find((u) => u.id === get().userId)
        if (user) db.logAudit({ entity: 'users', recordId: user.id, action: 'logout', actor: user.name })
        set({ userId: null, activeCompanyId: null, activeBranchId: 'all' })
      },
      setCompany: (companyId) => set({ activeCompanyId: companyId, activeBranchId: 'all' }),
      setBranch: (branchId) => set({ activeBranchId: branchId }),
      portalLogin: (email, password) => {
        const db = useDb.getState()
        const normalizedEmail = email.trim().toLowerCase()
        const portalUser = db.data.portalUsers.find((user) => user.email.trim().toLowerCase() === normalizedEmail)
        if (portalUser) {
          const settings = db.data.portalSettings.find((item) => item.companyId === portalUser.companyId && item.isActive)
          if (
            !portalUser.isActive ||
            portalUser.portalStatus !== 'active' ||
            portalUser.portalPassword !== password ||
            settings?.portalEnabled === false
          ) return false
          const now = new Date().toISOString()
          db.patch('portalUsers', portalUser.id, { lastLoginAt: now })
          db.logAudit({ entity: 'portalUsers', recordId: portalUser.id, action: 'login', actor: portalUser.contactName })
          set({ portalEmail: portalUser.email, portalUserId: portalUser.id })
          return true
        }

        const demoMatch =
          normalizedEmail === DEMO_PORTAL_ACCOUNT.email &&
          password === DEMO_PORTAL_ACCOUNT.password
        if (!demoMatch) return false
        const defaultCompany = db.data.companies.find((company) => company.isActive)
        const defaultSettings = defaultCompany
          ? db.data.portalSettings.find((item) => item.companyId === defaultCompany.id && item.isActive)
          : undefined
        if (defaultSettings?.portalEnabled === false) return false
        set({ portalEmail: DEMO_PORTAL_ACCOUNT.email, portalUserId: null })
        return true
      },
      portalLogout: () => set({ portalEmail: null, portalUserId: null }),
    }),
    { name: 'transport-erp-session' },
  ),
)

export function getCurrentActorName(): string {
  const userId = useSession.getState().userId
  return useDb.getState().data.users.find((u) => u.id === userId)?.name ?? 'System'
}

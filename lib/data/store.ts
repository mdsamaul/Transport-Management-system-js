'use client'

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { buildSeed } from './seed'
import { sanitizeAuditChanges } from './audit'
import type { AuditEvent, BaseRecord, EntityData, EntityKey, EntityMap, MonthlyMetric, SecuritySettings, TripStatusSnapshot } from './types'

interface DbState {
  data: EntityData
  metrics: MonthlyMetric[]
  tripStatus: TripStatusSnapshot[]
  counters: Record<string, number>
  audit: AuditEvent[]
  securitySettings: SecuritySettings
  nextCounter: (key: string) => number
  insert: <K extends EntityKey>(entity: K, record: EntityMap[K]) => void
  patch: <K extends EntityKey>(entity: K, id: string, patch: Partial<EntityMap[K]>) => void
  logAudit: (event: Omit<AuditEvent, 'id' | 'at'>) => void
  setSecuritySettings: (settings: SecuritySettings) => void
  mergeDemoData: () => number
  resetDemoData: () => void
}

function mergeSeedData(current: EntityData, seed: EntityData) {
  let added = 0
  const data = Object.fromEntries(
    (Object.keys(seed) as EntityKey[]).map((entity) => {
      const currentRecords = current[entity] as BaseRecord[]
      const existingIds = new Set(currentRecords.map((record) => record.id))
      const missingRecords = (seed[entity] as BaseRecord[]).filter((record) => !existingIds.has(record.id))
      added += missingRecords.length
      return [entity, [...currentRecords, ...missingRecords]]
    }),
  ) as EntityData
  return { data, added }
}

function seedState() {
  return {
    ...buildSeed(),
    audit: [] as AuditEvent[],
    securitySettings: {
      maxFailedLoginAttempts: 5,
      loginLockoutMinutes: 15,
      sessionTimeoutMinutes: 30,
    },
  }
}

export const useDb = create<DbState>()(
  persist(
    (set, get) => ({
      ...seedState(),
      nextCounter: (key) => {
        const next = (get().counters[key] ?? 0) + 1
        set((s) => ({ counters: { ...s.counters, [key]: next } }))
        return next
      },
      insert: (entity, record) =>
        set((s) => ({ data: { ...s.data, [entity]: [record, ...s.data[entity]] } })),
      patch: (entity, id, patch) =>
        set((s) => ({
          data: {
            ...s.data,
            [entity]: s.data[entity].map((r) => (r.id === id ? { ...r, ...patch } : r)),
          },
        })),
      logAudit: (event) =>
        set((s) => ({
          audit: [
            {
              ...event,
              changes: sanitizeAuditChanges(event.changes),
              id: `aud_${crypto.randomUUID().slice(0, 8)}`,
              at: new Date().toISOString(),
            },
            ...s.audit,
          ].slice(0, 2000),
        })),
      setSecuritySettings: (securitySettings) => set({ securitySettings }),
      mergeDemoData: () => {
        const seed = buildSeed()
        const current = get()
        const { data, added } = mergeSeedData(current.data, seed.data)
        const counters = { ...current.counters }
        for (const key of Object.keys(seed.counters)) {
          counters[key] = Math.max(current.counters[key] ?? 0, seed.counters[key] ?? 0)
        }
        for (const entity of Object.keys(seed.data) as EntityKey[]) {
          for (const record of seed.data[entity] as BaseRecord[]) {
            const match = /^([A-Z]+)-(\d+)$/.exec(record.code)
            if (!match) continue
            const key = `code:${match[1]}`
            counters[key] = Math.max(counters[key] ?? 0, Number(match[2]))
          }
        }
        set({ data, counters })
        return added
      },
      resetDemoData: () => set(seedState()),
    }),
    {
      name: 'transport-erp-db',
      version: 1,
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<DbState>
        return {
          ...currentState,
          ...persisted,
          data: { ...currentState.data, ...persisted.data },
          counters: { ...currentState.counters, ...persisted.counters },
          audit: (persisted.audit ?? currentState.audit).map((event) => ({
            ...event,
            changes: sanitizeAuditChanges(event.changes),
          })),
          securitySettings: { ...currentState.securitySettings, ...persisted.securitySettings },
        }
      },
      partialize: (s) => ({
        data: s.data,
        metrics: s.metrics,
        tripStatus: s.tripStatus,
        counters: s.counters,
        audit: s.audit,
        securitySettings: s.securitySettings,
      }),
    },
  ),
)

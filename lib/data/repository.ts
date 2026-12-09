'use client'

import { getCurrentActorName } from '@/lib/auth/session'
import { formatMasterCode, masterCounterKey } from '@/lib/numbering'
import { useDb } from './store'
import type { BaseRecord, EntityKey, EntityMap } from './types'

export type CreateInput<T extends BaseRecord> = Omit<T, keyof BaseRecord> & Partial<Pick<T, 'code' | 'status'>>
export type UpdateInput<T extends BaseRecord> = Partial<Omit<T, 'id' | 'createdAt' | 'createdBy'>>

/**
 * Generic CRUD over one entity. The API mirrors a REST resource
 * (list/get/create/update/deactivate) so it can be swapped for fetch calls later.
 */
export function createRepository<K extends EntityKey>(entity: K, codePrefix: string) {
  type T = EntityMap[K]

  return {
    entity,
    codePrefix,
    list(): T[] {
      return useDb.getState().data[entity] as T[]
    },
    get(id: string): T | undefined {
      return (useDb.getState().data[entity] as T[]).find((r) => r.id === id)
    },
    create(input: CreateInput<T>): T {
      const db = useDb.getState()
      const sequence = db.nextCounter(masterCounterKey(codePrefix))
      const now = new Date().toISOString()
      const actor = getCurrentActorName()
      const record = {
        ...input,
        id: `${entity}_${crypto.randomUUID().slice(0, 8)}`,
        code: input.code || formatMasterCode(codePrefix, sequence),
        status: input.status ?? 'active',
        isActive: true,
        createdBy: actor,
        createdAt: now,
        updatedAt: now,
      } as T
      db.insert(entity, record)
      db.logAudit({ entity, recordId: record.id, action: 'create', actor })
      return record
    },
    update(id: string, patch: UpdateInput<T>): T | undefined {
      const db = useDb.getState()
      const before = this.get(id)
      if (!before) return undefined
      const actor = getCurrentActorName()
      const changes: Record<string, { before: unknown; after: unknown }> = {}
      for (const key of Object.keys(patch) as Array<keyof UpdateInput<T>>) {
        const value = patch[key]
        const previous = before[key as keyof T]
        if (JSON.stringify(previous) !== JSON.stringify(value)) changes[String(key)] = { before: previous, after: value }
      }
      db.patch(entity, id, { ...patch, updatedAt: new Date().toISOString(), updatedBy: actor } as Partial<T>)
      if (Object.keys(changes).length) db.logAudit({ entity, recordId: id, action: 'update', actor, changes })
      return this.get(id)
    },
    deactivate(id: string) {
      const actor = getCurrentActorName()
      useDb.getState().patch(entity, id, { isActive: false, status: 'inactive', updatedAt: new Date().toISOString(), updatedBy: actor } as Partial<T>)
      useDb.getState().logAudit({ entity, recordId: id, action: 'deactivate', actor })
    },
    activate(id: string) {
      const actor = getCurrentActorName()
      useDb.getState().patch(entity, id, { isActive: true, status: 'active', updatedAt: new Date().toISOString(), updatedBy: actor } as Partial<T>)
      useDb.getState().logAudit({ entity, recordId: id, action: 'activate', actor })
    },
  }
}

export const repositories = {
  companies: createRepository('companies', 'CMP'),
  branches: createRepository('branches', 'BR'),
  organizationSetups: createRepository('organizationSetups', 'ORG'),
  masterData: createRepository('masterData', 'MST'),
  customerPayments: createRepository('customerPayments', 'CRP'),
  customerComplaints: createRepository('customerComplaints', 'CCM'),
  salesEnquiries: createRepository('salesEnquiries', 'ENQ'),
  salesQuotations: createRepository('salesQuotations', 'QUO'),
  salesRates: createRepository('salesRates', 'RAT'),
  salesOrders: createRepository('salesOrders', 'SOD'),
  roles: createRepository('roles', 'ROL'),
  users: createRepository('users', 'USR'),
  notifications: createRepository('notifications', 'NTF'),
  approvalMatrixRules: createRepository('approvalMatrixRules', 'APR'),
  approvalDecisions: createRepository('approvalDecisions', 'APD'),
  notificationPreferences: createRepository('notificationPreferences', 'NPR'),
  notificationChannelSettings: createRepository('notificationChannelSettings', 'NCS'),
  portalUsers: createRepository('portalUsers', 'PTU'),
  portalSettings: createRepository('portalSettings', 'PTS'),
  customerPortalRequests: createRepository('customerPortalRequests', 'CPR'),
  bookings: createRepository('bookings', 'BKG'),
  chartOfAccounts: createRepository('chartOfAccounts', 'COA'),
  journalVouchers: createRepository('journalVouchers', 'VCH'),
  supplierPayments: createRepository('supplierPayments', 'SPM'),
  budgets: createRepository('budgets', 'BUD'),
  inventoryItems: createRepository('inventoryItems', 'ITM'),
  inventoryTransactions: createRepository('inventoryTransactions', 'INV'),
  purchaseRequisitions: createRepository('purchaseRequisitions', 'PRQ'),
  supplierQuotations: createRepository('supplierQuotations', 'PQT'),
  purchaseOrders: createRepository('purchaseOrders', 'PON'),
  goodsReceiptNotes: createRepository('goodsReceiptNotes', 'GRN'),
  vehicles: createRepository('vehicles', 'VEH'),
  maintenanceSchedules: createRepository('maintenanceSchedules', 'MSC'),
  maintenanceJobCards: createRepository('maintenanceJobCards', 'MJC'),
  vehicleDowntimes: createRepository('vehicleDowntimes', 'VDT'),
  vehicleTyres: createRepository('vehicleTyres', 'TYR'),
  vehicleDocuments: createRepository('vehicleDocuments', 'VDO'),
  vehicleLocations: createRepository('vehicleLocations', 'LOC'),
  fuelPurchases: createRepository('fuelPurchases', 'FPU'),
  fuelIssues: createRepository('fuelIssues', 'FIS'),
  fuelConsumptions: createRepository('fuelConsumptions', 'FCN'),
  geofences: createRepository('geofences', 'GEO'),
  trackingAlerts: createRepository('trackingAlerts', 'ALT'),
  drivers: createRepository('drivers', 'DRV'),
  driverLicenses: createRepository('driverLicenses', 'DLC'),
  crewMembers: createRepository('crewMembers', 'CRW'),
  driverAttendances: createRepository('driverAttendances', 'ATT'),
  employees: createRepository('employees', 'EMP'),
  employeeAttendances: createRepository('employeeAttendances', 'HRA'),
  leaveRequests: createRepository('leaveRequests', 'LEV'),
  payrollRuns: createRepository('payrollRuns', 'PAY'),
  driverSettlements: createRepository('driverSettlements', 'DST'),
  trips: createRepository('trips', 'TRP'),
  loadingRequests: createRepository('loadingRequests', 'LDR'),
  dispatchRecords: createRepository('dispatchRecords', 'DSP'),
  gatePasses: createRepository('gatePasses', 'GTP'),
  proofOfDeliveries: createRepository('proofOfDeliveries', 'POD'),
  consignmentNotes: createRepository('consignmentNotes', 'CN'),
  cargoClaims: createRepository('cargoClaims', 'CLM'),
  expenses: createRepository('expenses', 'EXP'),
  expenseSettlements: createRepository('expenseSettlements', 'EST'),
  expenseAllocations: createRepository('expenseAllocations', 'EAL'),
}

export type Repository<K extends EntityKey> = ReturnType<typeof createRepository<K>>

export function getRepository<K extends EntityKey>(entity: K): Repository<K> {
  return repositories[entity] as unknown as Repository<K>
}

/** Reactive list hook for components. */
export function useEntityList<K extends EntityKey>(entity: K): EntityMap[K][] {
  return useDb((s) => s.data[entity]) as EntityMap[K][]
}

export function useEntity<K extends EntityKey>(entity: K, id: string | null | undefined): EntityMap[K] | undefined {
  return useDb((s) => (id ? (s.data[entity] as EntityMap[K][]).find((r) => r.id === id) : undefined))
}

export function useAuditTrail(entity: string, recordId: string) {
  return useDb((s) => s.audit).filter((e) => e.entity === entity && e.recordId === recordId)
}

/** Next document number; an active company numbering rule overrides the default format. */
export function nextDocumentNumber(prefix: string, date: Date = new Date(), companyId?: string): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const numberingRule = useDb.getState().data.organizationSetups.find(
    (record) =>
      record.kind === 'document-numbering' &&
      record.isActive &&
      record.prefix?.toUpperCase() === prefix.toUpperCase() &&
      (!companyId || record.companyId === companyId),
  )

  if (numberingRule) {
    const resetFrequency = numberingRule.resetFrequency ?? 'Annually'
    const period = resetFrequency === 'Never' ? 'all' : resetFrequency === 'Monthly' ? `${year}-${month}` : String(year)
    const counterKey = `doc:${numberingRule.companyId}:${numberingRule.prefix}:${period}`
    const currentCount = useDb.getState().counters[counterKey]
    const sequence = (currentCount ?? Math.max(0, Number(numberingRule.nextNumber ?? '1') - 1)) + 1
    useDb.setState((state) => ({ counters: { ...state.counters, [counterKey]: sequence } }))
    const padding = Number(numberingRule.padding ?? '5')
    const yearPart = resetFrequency === 'Never' ? '' : resetFrequency === 'Monthly' ? `${year}${month}` : String(year)
    return yearPart
      ? `${numberingRule.prefix}-${yearPart}-${String(sequence).padStart(padding, '0')}`
      : `${numberingRule.prefix}-${String(sequence).padStart(padding, '0')}`
  }

  const seq = useDb.getState().nextCounter(`doc:${prefix}:${year}`)
  return `${prefix}-${year}-${String(seq).padStart(5, '0')}`
}

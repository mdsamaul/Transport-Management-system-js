import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { buildSeed } from './seed'
import type {
  AuditEvent,
  BaseRecord,
  EntityData,
  EntityKey,
  MonthlyMetric,
  SecuritySettings,
  TripStatusSnapshot,
} from './types'

const databaseFormat = 'transport-erp-local-database'
const databaseVersion = 1
const databasePath = path.join(process.cwd(), '.local-data', 'transport-erp-db.json')
const entityKeys = Object.keys(buildSeed().data) as EntityKey[]

export interface LocalDatabaseSnapshot {
  data: EntityData
  metrics: MonthlyMetric[]
  tripStatus: TripStatusSnapshot[]
  counters: Record<string, number>
  audit: AuditEvent[]
  securitySettings: SecuritySettings
}

interface LocalDatabaseFile {
  format: typeof databaseFormat
  version: typeof databaseVersion
  revision: number
  updatedAt: string
  snapshot: LocalDatabaseSnapshot
}

export type LocalDatabaseChangedField = 'metrics' | 'tripStatus' | 'securitySettings'

let writeQueue: Promise<void> = Promise.resolve()

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isLocalDatabaseSnapshot(value: unknown): value is LocalDatabaseSnapshot {
  if (
    !isRecord(value) ||
    !isRecord(value.data) ||
    !Array.isArray(value.metrics) ||
    !Array.isArray(value.tripStatus) ||
    !isRecord(value.counters) ||
    !Array.isArray(value.audit) ||
    !isRecord(value.securitySettings)
  ) return false

  const data = value.data
  const securitySettings = value.securitySettings
  if (
    Object.keys(data).length !== entityKeys.length ||
    entityKeys.some((key) => !Object.prototype.hasOwnProperty.call(data, key))
  ) return false

  const validEntities = entityKeys.every((key) => {
    const records = data[key]
    if (!Array.isArray(records)) return false
    const ids = new Set<string>()
    return records.every((record) => {
      if (!isRecord(record) || typeof record.id !== 'string' || !record.id.trim() || ids.has(record.id)) return false
      ids.add(record.id)
      return true
    })
  })
  const validCounters = Object.values(value.counters).every(
    (count) => typeof count === 'number' && Number.isInteger(count) && count >= 0,
  )
  const validMetrics = value.metrics.every((metric) =>
    isRecord(metric) &&
    ['branchId', 'month', 'revenue', 'directCost', 'indirectCost'].every(
      (field) => typeof metric[field] === 'string',
    ) &&
    ['trips', 'bookings', 'deliveries', 'onTimeDeliveries'].every(
      (field) => typeof metric[field] === 'number' && Number.isFinite(metric[field]),
    ),
  )
  const validTripStatus = value.tripStatus.every((snapshot) =>
    isRecord(snapshot) &&
    typeof snapshot.branchId === 'string' &&
    ['planned', 'dispatched', 'inTransit', 'delayed', 'delivered'].every(
      (field) => typeof snapshot[field] === 'number' && Number.isFinite(snapshot[field]),
    ),
  )
  const validAudit = value.audit.every(
    (event) =>
      isRecord(event) &&
      ['id', 'entity', 'recordId', 'actor', 'at'].every((field) => typeof event[field] === 'string') &&
      ['create', 'update', 'activate', 'deactivate', 'login', 'logout', 'login-failed', 'login-locked', 'reset']
        .includes(String(event.action)),
  )
  const validSettings = ['maxFailedLoginAttempts', 'loginLockoutMinutes', 'sessionTimeoutMinutes'].every(
    (field) =>
      typeof securitySettings[field] === 'number' &&
      Number.isFinite(securitySettings[field]) &&
      securitySettings[field] >= 0,
  )

  return validEntities && validMetrics && validTripStatus && validCounters && validAudit && validSettings
}

export function createSeedLocalDatabaseSnapshot(): LocalDatabaseSnapshot {
  return {
    ...buildSeed(),
    audit: [],
    securitySettings: {
      maxFailedLoginAttempts: 5,
      loginLockoutMinutes: 15,
      sessionTimeoutMinutes: 30,
    },
  }
}

async function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const pending = writeQueue.then(operation, operation)
  writeQueue = pending.then(() => undefined, () => undefined)
  return pending
}

async function readFileDatabase(): Promise<LocalDatabaseFile | null> {
  let contents: string
  try {
    contents = await readFile(databasePath, 'utf8')
  } catch (error) {
    if (isRecord(error) && error.code === 'ENOENT') return null
    throw error
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(contents)
  } catch {
    throw new Error('The local database JSON file is invalid. Restore a valid backup before continuing.')
  }

  if (!isLocalDatabaseFile(parsed)) {
    throw new Error('The local database file has an unsupported format. Restore a valid backup before continuing.')
  }
  return parsed
}

function isLocalDatabaseFile(value: unknown): value is LocalDatabaseFile {
  return (
    isRecord(value) &&
    value.format === databaseFormat &&
    value.version === databaseVersion &&
    typeof value.revision === 'number' &&
    Number.isInteger(value.revision) &&
    typeof value.updatedAt === 'string' &&
    isLocalDatabaseSnapshot(value.snapshot)
  )
}

async function writeFileDatabase(database: LocalDatabaseFile): Promise<void> {
  await mkdir(path.dirname(databasePath), { recursive: true })
  const temporaryPath = `${databasePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, JSON.stringify(database, null, 2), { encoding: 'utf8', flag: 'wx' })
  await rename(temporaryPath, databasePath)
}

export async function readLocalDatabase() {
  return serialize(readFileDatabase)
}

export async function initializeLocalDatabase(snapshot: LocalDatabaseSnapshot) {
  return serialize(async () => {
    const existing = await readFileDatabase()
    if (existing) return existing

    const database: LocalDatabaseFile = {
      format: databaseFormat,
      version: databaseVersion,
      revision: 1,
      updatedAt: new Date().toISOString(),
      snapshot,
    }
    await writeFileDatabase(database)
    return database
  })
}

function mergeRecords(current: BaseRecord[], incoming: BaseRecord[]): BaseRecord[] {
  const records = new Map(current.map((record) => [record.id, record]))
  const order = current.map((record) => record.id)
  const added: string[] = []

  for (const record of incoming) {
    const existing = records.get(record.id)
    if (!existing) {
      records.set(record.id, record)
      added.push(record.id)
      continue
    }
    const existingTime = Date.parse(existing.updatedAt) || 0
    const incomingTime = Date.parse(record.updatedAt) || 0
    if (incomingTime >= existingTime) records.set(record.id, record)
  }

  return [...added, ...order].map((id) => records.get(id)!)
}

function mergeSnapshots(
  current: LocalDatabaseSnapshot,
  incoming: LocalDatabaseSnapshot,
  changedFields: LocalDatabaseChangedField[],
): LocalDatabaseSnapshot {
  const data = Object.fromEntries(
    entityKeys.map((key) => [
      key,
      mergeRecords(current.data[key] as BaseRecord[], incoming.data[key] as BaseRecord[]),
    ]),
  ) as EntityData
  const counters = { ...current.counters }
  Object.entries(incoming.counters).forEach(([key, count]) => {
    counters[key] = Math.max(counters[key] ?? 0, count)
  })
  const audit = new Map<string, AuditEvent>()
  for (const event of [...incoming.audit, ...current.audit]) {
    if (!audit.has(event.id)) audit.set(event.id, event)
  }

  return {
    data,
    metrics: changedFields.includes('metrics') ? incoming.metrics : current.metrics,
    tripStatus: changedFields.includes('tripStatus') ? incoming.tripStatus : current.tripStatus,
    counters,
    audit: [...audit.values()].sort((left, right) => right.at.localeCompare(left.at)).slice(0, 2000),
    securitySettings: changedFields.includes('securitySettings')
      ? incoming.securitySettings
      : current.securitySettings,
  }
}

export async function updateLocalDatabase(
  snapshot: LocalDatabaseSnapshot,
  mode: 'merge' | 'replace',
  changedFields: LocalDatabaseChangedField[],
) {
  return serialize(async () => {
    let current: LocalDatabaseFile | null
    try {
      current = await readFileDatabase()
    } catch (error) {
      if (mode !== 'replace') throw error
      current = null
    }
    if (!current) {
      const database: LocalDatabaseFile = {
        format: databaseFormat,
        version: databaseVersion,
        revision: 1,
        updatedAt: new Date().toISOString(),
        snapshot,
      }
      await writeFileDatabase(database)
      return database
    }

    const nextSnapshot = mode === 'replace'
      ? snapshot
      : mergeSnapshots(current.snapshot, snapshot, changedFields)
    if (JSON.stringify(nextSnapshot) === JSON.stringify(current.snapshot)) return current

    const database: LocalDatabaseFile = {
      ...current,
      revision: current.revision + 1,
      updatedAt: new Date().toISOString(),
      snapshot: nextSnapshot,
    }
    await writeFileDatabase(database)
    return database
  })
}

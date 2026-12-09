'use client'

import { useDb } from './store'
import type {
  AuditEvent,
  EntityData,
  MonthlyMetric,
  SecuritySettings,
  TripStatusSnapshot,
} from './types'

export type LocalDatabaseSyncState = 'connecting' | 'saving' | 'saved' | 'error'

export interface LocalDatabaseSyncStatus {
  state: LocalDatabaseSyncState
  message: string
}

interface LocalDatabaseSnapshot {
  data: EntityData
  metrics: MonthlyMetric[]
  tripStatus: TripStatusSnapshot[]
  counters: Record<string, number>
  audit: AuditEvent[]
  securitySettings: SecuritySettings
}

interface LocalDatabaseResponse {
  initialized: boolean
  revision: number
  unchanged?: boolean
  snapshot?: LocalDatabaseSnapshot
}

type ChangedField = 'metrics' | 'tripStatus' | 'securitySettings'
type WriteMode = 'initialize' | 'merge' | 'replace'
type StatusListener = (status: LocalDatabaseSyncStatus) => void

const writeDelayMs = 150
const syncIntervalMs = 2500
const listeners = new Set<StatusListener>()
let status: LocalDatabaseSyncStatus = { state: 'connecting', message: 'Connecting to the local JSON database...' }
let replaceWorkspace: (() => Promise<void>) | null = null

function publishStatus(next: LocalDatabaseSyncStatus) {
  status = next
  listeners.forEach((listener) => listener(status))
}

export function getLocalDatabaseSyncStatus() {
  return status
}

export function subscribeToLocalDatabaseSyncStatus(listener: StatusListener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function replaceLocalDatabase(): Promise<void> {
  if (!replaceWorkspace) {
    return Promise.reject(new Error('The local database connection is not ready yet.'))
  }
  return replaceWorkspace()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isSnapshot(value: unknown): value is LocalDatabaseSnapshot {
  return (
    isRecord(value) &&
    isRecord(value.data) &&
    Array.isArray(value.metrics) &&
    Array.isArray(value.tripStatus) &&
    isRecord(value.counters) &&
    Array.isArray(value.audit) &&
    isRecord(value.securitySettings)
  )
}

function isLocalDatabaseResponse(value: unknown): value is LocalDatabaseResponse {
  return (
    isRecord(value) &&
    typeof value.initialized === 'boolean' &&
    typeof value.revision === 'number' &&
    Number.isInteger(value.revision) &&
    (value.unchanged === true || !value.initialized || isSnapshot(value.snapshot))
  )
}

function isInitializedDatabaseResponse(
  value: unknown,
): value is LocalDatabaseResponse & { initialized: true; snapshot: LocalDatabaseSnapshot } {
  return isRecord(value) &&
    value.initialized === true &&
    typeof value.revision === 'number' &&
    Number.isInteger(value.revision) &&
    isSnapshot(value.snapshot)
}

function snapshotFromStore(): LocalDatabaseSnapshot {
  const { data, metrics, tripStatus, counters, audit, securitySettings } = useDb.getState()
  return { data, metrics, tripStatus, counters, audit, securitySettings }
}

function getErrorMessage(value: unknown, fallback: string) {
  return isRecord(value) && typeof value.error === 'string' ? value.error : fallback
}

async function readDatabase(since: number): Promise<LocalDatabaseResponse> {
  const response = await fetch(`/api/local-db?since=${since}`, { cache: 'no-store' })
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new Error('The local database returned an unreadable response.')
  }
  if (!response.ok) throw new Error(getErrorMessage(payload, 'The local database could not be read.'))
  if (!isLocalDatabaseResponse(payload)) {
    throw new Error('The local database returned an unsupported response.')
  }
  return payload
}

async function writeDatabase(
  mode: WriteMode,
  snapshot: LocalDatabaseSnapshot,
  changedFields: ChangedField[] = [],
): Promise<LocalDatabaseResponse> {
  const response = await fetch('/api/local-db', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ mode, snapshot, changedFields }),
  })
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new Error('The local database returned an unreadable response.')
  }
  if (!response.ok) throw new Error(getErrorMessage(payload, 'The local database could not be saved.'))
  if (!isInitializedDatabaseResponse(payload)) {
    throw new Error('The local database returned an unsupported response.')
  }
  return payload
}

export function startLocalDatabaseSync() {
  let closed = false
  let initialized = false
  let initializing = false
  let saving = false
  let applyingRemoteState = false
  let dirty = false
  let revision = 0
  let mutationVersion = 0
  let pendingMode: 'merge' | 'replace' = 'merge'
  let writeTimer: ReturnType<typeof setTimeout> | null = null
  const pendingChangedFields = new Set<ChangedField>()
  const replacementWaiters: Array<{ resolve: () => void; reject: (error: Error) => void }> = []

  function applySnapshot(snapshot: LocalDatabaseSnapshot) {
    applyingRemoteState = true
    try {
      useDb.setState(snapshot)
    } finally {
      applyingRemoteState = false
    }
  }

  function scheduleWrite(delay = writeDelayMs) {
    if (closed || !initialized || saving || !dirty) return
    if (writeTimer) clearTimeout(writeTimer)
    writeTimer = setTimeout(() => {
      writeTimer = null
      void flushWrites()
    }, delay)
  }

  async function flushWrites() {
    if (closed || !initialized || saving || !dirty) return
    saving = true
    const sentVersion = mutationVersion
    const mode = pendingMode
    const changedFields = [...pendingChangedFields]
    pendingChangedFields.clear()
    publishStatus({ state: 'saving', message: 'Saving changes to this PC...' })

    try {
      const result = await writeDatabase(mode, snapshotFromStore(), changedFields)
      revision = result.revision
      if (sentVersion === mutationVersion && result.snapshot) {
        dirty = false
        applySnapshot(result.snapshot)
        if (pendingMode === mode) pendingMode = 'merge'
        publishStatus({ state: 'saved', message: "Saved to this PC's JSON database." })
        if (mode === 'replace') {
          replacementWaiters.splice(0).forEach((waiter) => waiter.resolve())
        }
      } else {
        dirty = true
      }
    } catch (error) {
      dirty = true
      changedFields.forEach((field) => pendingChangedFields.add(field))
      if (mode === 'replace') pendingMode = 'replace'
      const failure = error instanceof Error ? error : new Error('The local database could not be saved.')
      publishStatus({ state: 'error', message: failure.message })
      if (mode === 'replace') replacementWaiters.splice(0).forEach((waiter) => waiter.reject(failure))
    } finally {
      saving = false
      if (dirty && !closed) {
        const delay = status.state === 'error' ? syncIntervalMs : writeDelayMs
        scheduleWrite(delay)
      }
    }
  }

  function requestReplacement(): Promise<void> {
    if (closed) return Promise.reject(new Error('The local database connection has stopped.'))
    dirty = true
    pendingMode = 'replace'
    if (writeTimer) {
      clearTimeout(writeTimer)
      writeTimer = null
    }
    const completion = new Promise<void>((resolve, reject) => {
      replacementWaiters.push({ resolve, reject })
    })
    scheduleWrite(0)
    return completion
  }

  async function initialize() {
    if (closed || initialized || initializing) return
    initializing = true
    if (!dirty) {
      publishStatus({ state: 'connecting', message: 'Connecting to the local JSON database...' })
    }
    try {
      const current = await readDatabase(0)
      let result = current
      if (!current.initialized) {
        result = await writeDatabase('initialize', snapshotFromStore())
      }
      if (closed) return
      revision = result.revision
      initialized = true
      if (dirty) {
        scheduleWrite(0)
      } else if (result.snapshot) {
        applySnapshot(result.snapshot)
        publishStatus({ state: 'saved', message: "Saved to this PC's JSON database." })
      } else {
        throw new Error('The local database did not return its saved records.')
      }
    } catch (error) {
      if (!closed) {
        const failure = error instanceof Error ? error : new Error('The local database could not be opened.')
        publishStatus({ state: 'error', message: failure.message })
      }
    } finally {
      initializing = false
    }
  }

  const unsubscribe = useDb.subscribe((state, previous) => {
    if (closed || applyingRemoteState) return
    const changed =
      state.data !== previous.data ||
      state.metrics !== previous.metrics ||
      state.tripStatus !== previous.tripStatus ||
      state.counters !== previous.counters ||
      state.audit !== previous.audit ||
      state.securitySettings !== previous.securitySettings
    if (!changed) return

    mutationVersion += 1
    dirty = true
    if (state.metrics !== previous.metrics) pendingChangedFields.add('metrics')
    if (state.tripStatus !== previous.tripStatus) pendingChangedFields.add('tripStatus')
    if (state.securitySettings !== previous.securitySettings) pendingChangedFields.add('securitySettings')
    if (initialized) {
      publishStatus({ state: 'saving', message: 'Saving changes to this PC...' })
      scheduleWrite()
    }
  })

  replaceWorkspace = requestReplacement
  void initialize()

  const interval = setInterval(() => {
    if (!initialized) {
      void initialize()
      return
    }
    if (dirty) {
      scheduleWrite()
      return
    }
    if (saving || initializing) return
    void readDatabase(revision).then((result) => {
      if (closed || !result.initialized) return
      if (!result.unchanged && result.snapshot) {
        revision = result.revision
        applySnapshot(result.snapshot)
      }
      publishStatus({ state: 'saved', message: "Saved to this PC's JSON database." })
    }).catch((error: unknown) => {
      if (!closed) {
        const failure = error instanceof Error ? error : new Error('The local database could not be read.')
        publishStatus({ state: 'error', message: failure.message })
      }
    })
  }, syncIntervalMs)

  return () => {
    closed = true
    unsubscribe()
    clearInterval(interval)
    if (writeTimer) clearTimeout(writeTimer)
    if (replaceWorkspace === requestReplacement) replaceWorkspace = null
    replacementWaiters.splice(0).forEach((waiter) => {
      waiter.reject(new Error('The local database connection has stopped.'))
    })
  }
}

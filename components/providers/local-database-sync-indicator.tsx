'use client'

import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import {
  getLocalDatabaseSyncStatus,
  startLocalDatabaseSync,
  subscribeToLocalDatabaseSyncStatus,
} from '@/lib/data/local-database-sync'

export function LocalDatabaseSyncIndicator() {
  const [status, setStatus] = useState(getLocalDatabaseSyncStatus)

  useEffect(() => {
    const unsubscribe = subscribeToLocalDatabaseSyncStatus(setStatus)
    const stop = startLocalDatabaseSync()
    return () => {
      unsubscribe()
      stop()
    }
  }, [])

  const variant = status.state === 'error' ? 'destructive' : 'outline'
  const label = status.state === 'error'
    ? 'Local database error'
    : status.state === 'saving'
      ? 'Saving locally...'
      : status.state === 'saved'
        ? 'Saved on this PC'
        : 'Connecting to local database...'

  return (
    <div className="fixed bottom-3 left-3 z-50" title={status.message}>
      <Badge variant={variant} role="status" aria-live="polite">
        {label}
      </Badge>
      {status.state === 'error' && (
        <p role="alert" className="mt-1 max-w-xs rounded bg-destructive p-2 text-xs text-destructive-foreground">
          {status.message}
        </p>
      )}
    </div>
  )
}

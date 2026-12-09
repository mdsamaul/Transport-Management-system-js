'use client'

import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

/** True only after the client has hydrated, so persisted localStorage state is safe to read. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
}

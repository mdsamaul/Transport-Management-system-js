'use client'

import { useCallback } from 'react'
import type Decimal from 'decimal.js'
import { formatBDT, formatBDTCompact, formatNumber } from '@/lib/format'
import { usePreferences } from '@/lib/preferences'

/** Money formatters bound to the user's lakh/international preference. */
export function useMoney() {
  const grouping = usePreferences((s) => s.numberGrouping)
  return {
    grouping,
    bdt: useCallback((v: Decimal.Value | null | undefined, decimals = 2) => formatBDT(v, { grouping, decimals }), [grouping]),
    compact: useCallback((v: Decimal.Value | null | undefined) => formatBDTCompact(v, grouping), [grouping]),
    number: useCallback((v: Decimal.Value | null | undefined, decimals = 0) => formatNumber(v, { grouping, decimals }), [grouping]),
  }
}

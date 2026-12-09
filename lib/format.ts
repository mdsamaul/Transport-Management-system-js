import Decimal from 'decimal.js'
import { format, isValid, parseISO } from 'date-fns'

export type NumberGrouping = 'international' | 'lakh'

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP })

export { Decimal }

export function toDecimal(value: Decimal.Value | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') return new Decimal(0)
  try {
    return new Decimal(value)
  } catch {
    return new Decimal(0)
  }
}

export function sumDecimal(values: Array<Decimal.Value | null | undefined>): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(toDecimal(v)), new Decimal(0))
}

/** Percentage of part in whole, guarding divide-by-zero. */
export function percentOf(part: Decimal.Value, whole: Decimal.Value): Decimal {
  const w = toDecimal(whole)
  if (w.isZero()) return new Decimal(0)
  return toDecimal(part).div(w).times(100)
}

function groupInteger(intPart: string, grouping: NumberGrouping): string {
  if (grouping === 'international') {
    return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  }
  if (intPart.length <= 3) return intPart
  const last3 = intPart.slice(-3)
  const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')
  return `${rest},${last3}`
}

/** Formats a number using string math so large BDT amounts never lose precision. */
export function formatNumber(
  value: Decimal.Value | null | undefined,
  { grouping = 'international', decimals = 2 }: { grouping?: NumberGrouping; decimals?: number } = {},
): string {
  const d = toDecimal(value)
  const sign = d.isNegative() && !d.isZero() ? '-' : ''
  const [intPart, frac] = d.abs().toFixed(decimals).split('.')
  const grouped = groupInteger(intPart, grouping)
  return `${sign}${grouped}${frac ? `.${frac}` : ''}`
}

export function formatBDT(
  value: Decimal.Value | null | undefined,
  options: { grouping?: NumberGrouping; decimals?: number } = {},
): string {
  const formatted = formatNumber(value, options)
  return formatted.startsWith('-') ? `-৳${formatted.slice(1)}` : `৳${formatted}`
}

/** Short form for chart axes and dense KPIs: ৳1.25 Cr / ৳45.2 L, or ৳12.5M / ৳450K. */
export function formatBDTCompact(value: Decimal.Value | null | undefined, grouping: NumberGrouping = 'lakh'): string {
  const d = toDecimal(value)
  const abs = d.abs()
  const sign = d.isNegative() && !d.isZero() ? '-' : ''
  if (grouping === 'lakh') {
    if (abs.gte(1e7)) return `${sign}৳${abs.div(1e7).toFixed(2)} Cr`
    if (abs.gte(1e5)) return `${sign}৳${abs.div(1e5).toFixed(2)} L`
    return `${sign}৳${formatNumber(abs, { grouping, decimals: 0 })}`
  }
  if (abs.gte(1e9)) return `${sign}৳${abs.div(1e9).toFixed(2)}B`
  if (abs.gte(1e6)) return `${sign}৳${abs.div(1e6).toFixed(2)}M`
  if (abs.gte(1e3)) return `${sign}৳${abs.div(1e3).toFixed(1)}K`
  return `${sign}৳${abs.toFixed(0)}`
}

export function formatPercent(value: Decimal.Value | null | undefined, decimals = 2): string {
  return `${toDecimal(value).toFixed(decimals)}%`
}

function toDate(value: string | Date | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null
  const d = typeof value === 'string' ? parseISO(value) : new Date(value)
  return isValid(d) ? d : null
}

/** DD-MMM-YYYY, e.g. 07-Dec-2026. */
export function formatDate(value: string | Date | number | null | undefined): string {
  const d = toDate(value)
  return d ? format(d, 'dd-MMM-yyyy') : '—'
}

export function formatDateTime(value: string | Date | number | null | undefined): string {
  const d = toDate(value)
  return d ? format(d, 'dd-MMM-yyyy, hh:mm a') : '—'
}

export function formatMonth(month: string): string {
  const d = toDate(`${month}-01`)
  return d ? format(d, 'MMM-yy') : month
}

/** Bangladesh fiscal year runs July to June. */
export function getFiscalYear(value: Date | string = new Date()) {
  const d = toDate(value) ?? new Date()
  const startYear = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1
  return {
    startYear,
    label: `FY ${startYear}-${String(startYear + 1).slice(2)}`,
    start: new Date(startYear, 6, 1),
    end: new Date(startYear + 1, 5, 30),
  }
}

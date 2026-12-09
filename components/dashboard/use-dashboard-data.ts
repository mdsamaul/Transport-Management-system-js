'use client'

import { useMemo } from 'react'
import { Decimal, sumDecimal } from '@/lib/format'
import { useSession } from '@/lib/auth/session'
import { DEMO_TODAY } from '@/lib/data/seed'
import { useDb } from '@/lib/data/store'
import type { MonthlyMetric } from '@/lib/data/types'

export type Period = 'fytd' | 'last12'

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Bangladesh fiscal year runs July–June. */
function fiscalStart(today: string) {
  const [y, m] = today.split('-').map(Number)
  return `${m >= 7 ? y : y - 1}-07`
}

function totals(rows: MonthlyMetric[]) {
  const revenue = sumDecimal(rows.map((r) => r.revenue))
  const directCost = sumDecimal(rows.map((r) => r.directCost))
  const gp = revenue.minus(directCost)
  const deliveries = rows.reduce((a, r) => a + r.deliveries, 0)
  const onTime = rows.reduce((a, r) => a + r.onTimeDeliveries, 0)
  return {
    revenue,
    directCost,
    gp,
    margin: revenue.isZero() ? new Decimal(0) : gp.div(revenue).times(100),
    trips: rows.reduce((a, r) => a + r.trips, 0),
    bookings: rows.reduce((a, r) => a + r.bookings, 0),
    onTimeRate: deliveries === 0 ? 0 : (onTime / deliveries) * 100,
  }
}

function pctChange(now: Decimal | number, before: Decimal | number) {
  const n = new Decimal(now)
  const b = new Decimal(before)
  return b.isZero() ? null : n.minus(b).div(b).times(100).toNumber()
}

export function useDashboardData(period: Period) {
  const metrics = useDb((s) => s.metrics)
  const tripStatus = useDb((s) => s.tripStatus)
  const branches = useDb((s) => s.data.branches)
  const companyId = useSession((s) => s.activeCompanyId)
  const branchId = useSession((s) => s.activeBranchId)

  return useMemo(() => {
    const companyBranches = branches.filter((b) => b.companyId === companyId)
    const scopeIds = new Set(branchId === 'all' ? companyBranches.map((b) => b.id) : [branchId])
    const scoped = metrics.filter((m) => scopeIds.has(m.branchId))

    const end = DEMO_TODAY.slice(0, 7)
    const start = period === 'fytd' ? fiscalStart(DEMO_TODAY) : shiftMonth(end, -11)
    const inRange = (m: MonthlyMetric, s: string, e: string) => m.month >= s && m.month <= e
    const current = scoped.filter((m) => inRange(m, start, end))
    const prior = scoped.filter((m) => inRange(m, shiftMonth(start, -12), shiftMonth(end, -12)))

    const now = totals(current)
    const before = totals(prior)

    const months = [...new Set(current.map((m) => m.month))].sort()
    const monthly = months.map((month) => {
      const t = totals(current.filter((m) => m.month === month))
      return {
        month,
        revenue: t.revenue.toNumber(),
        directCost: t.directCost.toNumber(),
        margin: Number(t.margin.toFixed(1)),
      }
    })

    const byBranch = companyBranches
      .filter((b) => scopeIds.has(b.id))
      .map((b) => {
        const t = totals(current.filter((m) => m.branchId === b.id))
        return { id: b.id, name: b.name, city: b.city, ...t }
      })
      .sort((a, b) => b.revenue.comparedTo(a.revenue))

    const status = tripStatus
      .filter((s) => scopeIds.has(s.branchId))
      .reduce(
        (acc, s) => ({
          planned: acc.planned + s.planned,
          dispatched: acc.dispatched + s.dispatched,
          inTransit: acc.inTransit + s.inTransit,
          delayed: acc.delayed + s.delayed,
          delivered: acc.delivered + s.delivered,
        }),
        { planned: 0, dispatched: 0, inTransit: 0, delayed: 0, delivered: 0 },
      )

    return {
      range: { start, end },
      kpis: {
        revenue: { value: now.revenue, change: pctChange(now.revenue, before.revenue) },
        directCost: { value: now.directCost, change: pctChange(now.directCost, before.directCost) },
        gp: { value: now.gp, change: pctChange(now.gp, before.gp) },
        margin: { value: now.margin, change: now.margin.minus(before.margin).toNumber() },
        trips: { value: now.trips, change: pctChange(now.trips, before.trips) },
        onTime: { value: now.onTimeRate, change: now.onTimeRate - before.onTimeRate },
      },
      monthly,
      byBranch,
      status,
    }
  }, [metrics, tripStatus, branches, companyId, branchId, period])
}

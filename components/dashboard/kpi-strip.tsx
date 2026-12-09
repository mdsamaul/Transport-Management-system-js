'use client'

import { ArrowDownRightIcon, ArrowUpRightIcon } from 'lucide-react'
import { useMoney } from '@/hooks/use-money'
import { formatPercent } from '@/lib/format'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { useDashboardData } from './use-dashboard-data'

type Kpis = ReturnType<typeof useDashboardData>['kpis']

function Delta({ value, unit = '%', invert = false }: { value: number | null; unit?: string; invert?: boolean }) {
  if (value === null) return <span className="text-xs text-muted-foreground">—</span>
  const positive = value >= 0
  const good = invert ? !positive : positive
  const Icon = positive ? ArrowUpRightIcon : ArrowDownRightIcon
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-xs font-medium tabular-nums', good ? 'text-success' : 'text-destructive')}>
      <Icon className="size-3.5" aria-hidden />
      {positive ? '+' : ''}
      {value.toFixed(1)}
      {unit}
    </span>
  )
}

export function KpiStrip({ kpis }: { kpis: Kpis }) {
  const t = useT()
  const money = useMoney()
  const items = [
    { label: t('dashboard.revenue'), value: money.compact(kpis.revenue.value), exact: money.bdt(kpis.revenue.value, 0), delta: <Delta value={kpis.revenue.change} /> },
    { label: t('dashboard.directCost'), value: money.compact(kpis.directCost.value), exact: money.bdt(kpis.directCost.value, 0), delta: <Delta value={kpis.directCost.change} invert /> },
    { label: t('dashboard.grossProfit'), value: money.compact(kpis.gp.value), exact: money.bdt(kpis.gp.value, 0), delta: <Delta value={kpis.gp.change} /> },
    { label: t('dashboard.gpMargin'), value: formatPercent(kpis.margin.value, 1), delta: <Delta value={kpis.margin.change} unit=" pts" /> },
    { label: t('dashboard.trips'), value: money.number(kpis.trips.value), delta: <Delta value={kpis.trips.change} /> },
    { label: t('dashboard.onTime'), value: formatPercent(kpis.onTime.value, 1), delta: <Delta value={kpis.onTime.change} unit=" pts" /> },
  ]

  return (
    <section aria-label="Key figures" className="grid grid-cols-2 overflow-hidden rounded-lg border bg-card md:grid-cols-3 xl:grid-cols-6">
      {items.map((k, i) => (
        <div
          key={k.label}
          className={cn(
            'flex flex-col gap-1.5 border-border p-4',
            i % 2 === 0 && 'border-r md:border-r-0',
            i < 4 && 'border-b md:border-b-0',
            'md:[&:not(:nth-child(3n))]:border-r md:[&:nth-child(-n+3)]:border-b xl:[&:nth-child(-n+3)]:border-b-0 xl:[&:not(:last-child)]:border-r',
          )}
        >
          <span className="text-xs font-medium text-muted-foreground">{k.label}</span>
          <span className="font-mono text-xl font-semibold tracking-tight tabular-nums" title={k.exact}>
            {k.value}
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            {k.delta}
            <span className="text-xs text-muted-foreground">{t('dashboard.vsLastYear')}</span>
          </span>
        </div>
      ))}
    </section>
  )
}

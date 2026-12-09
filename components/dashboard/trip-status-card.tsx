'use client'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useT } from '@/lib/i18n'

const stages = [
  { key: 'planned', label: 'Planned', color: 'var(--chart-5)' },
  { key: 'dispatched', label: 'Dispatched', color: 'var(--chart-4)' },
  { key: 'inTransit', label: 'In transit', color: 'var(--chart-1)' },
  { key: 'delayed', label: 'Delayed', color: 'var(--warning)' },
  { key: 'delivered', label: 'Delivered today', color: 'var(--success)' },
] as const

export function TripStatusCard({ status }: { status: Record<(typeof stages)[number]['key'], number> }) {
  const t = useT()
  const total = stages.reduce((a, s) => a + status[s.key], 0)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('dashboard.tripStatus')}</CardTitle>
        <CardDescription>{t('dashboard.tripStatusHint')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-3xl font-semibold tabular-nums">{total}</span>
          <span className="text-sm text-muted-foreground">trips on the board</span>
        </div>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label="Trip status distribution">
          {stages.map((s) =>
            status[s.key] > 0 ? (
              <div key={s.key} style={{ width: `${(status[s.key] / Math.max(total, 1)) * 100}%`, background: s.color }} />
            ) : null,
          )}
        </div>
        <ul className="flex flex-col gap-2.5">
          {stages.map((s) => (
            <li key={s.key} className="flex items-center justify-between gap-3 text-sm">
              <span className="flex items-center gap-2">
                <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
                {s.label}
              </span>
              <span className="font-mono tabular-nums">{status[s.key]}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

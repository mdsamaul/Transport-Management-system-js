'use client'

import { useState } from 'react'
import { PageHeader } from '@/components/erp/page-header'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { formatMonth } from '@/lib/format'
import { useT } from '@/lib/i18n'
import { BranchPerformance } from './branch-performance'
import { KpiStrip } from './kpi-strip'
import { RevenueCostChart } from './revenue-cost-chart'
import { TripStatusCard } from './trip-status-card'
import { useDashboardData, type Period } from './use-dashboard-data'

export function DashboardView() {
  const t = useT()
  const [period, setPeriod] = useState<Period>('fytd')
  const data = useDashboardData(period)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('dashboard.title')}
        description={`${t('dashboard.description')} ${formatMonth(data.range.start)} – ${formatMonth(data.range.end)}.`}
        actions={
          <ToggleGroup
            variant="outline"
            size="sm"
            value={[period]}
            onValueChange={(v: string[]) => v[0] && setPeriod(v[0] as Period)}
            aria-label={t('dashboard.period')}
          >
            <ToggleGroupItem value="fytd">{t('dashboard.fyToDate')}</ToggleGroupItem>
            <ToggleGroupItem value="last12">{t('dashboard.last12')}</ToggleGroupItem>
          </ToggleGroup>
        }
      />
      <KpiStrip kpis={data.kpis} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <RevenueCostChart data={data.monthly} />
        <TripStatusCard status={data.status} />
      </div>
      <BranchPerformance rows={data.byBranch} />
    </div>
  )
}

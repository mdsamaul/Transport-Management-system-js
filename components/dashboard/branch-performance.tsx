'use client'

import { DataTable, type Column } from '@/components/erp/data-table'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useMoney } from '@/hooks/use-money'
import { formatPercent } from '@/lib/format'
import { useT } from '@/lib/i18n'
import type { useDashboardData } from './use-dashboard-data'

type Row = ReturnType<typeof useDashboardData>['byBranch'][number]

export function BranchPerformance({ rows }: { rows: Row[] }) {
  const t = useT()
  const money = useMoney()
  const columns: Column<Row>[] = [
    {
      key: 'name',
      header: 'Branch',
      sortable: true,
      value: (r) => r.name,
      cell: (r) => (
        <div className="flex flex-col">
          <span className="font-medium">{r.name}</span>
          <span className="text-xs text-muted-foreground">{r.city}</span>
        </div>
      ),
    },
    { key: 'revenue', header: 'Revenue', align: 'right', sortable: true, value: (r) => r.revenue.toNumber(), cell: (r) => <span className="font-mono">{money.bdt(r.revenue, 0)}</span> },
    { key: 'directCost', header: 'Direct cost', align: 'right', sortable: true, value: (r) => r.directCost.toNumber(), cell: (r) => <span className="font-mono">{money.bdt(r.directCost, 0)}</span> },
    { key: 'gp', header: 'Gross profit', align: 'right', sortable: true, value: (r) => r.gp.toNumber(), cell: (r) => <span className="font-mono font-medium">{money.bdt(r.gp, 0)}</span> },
    { key: 'margin', header: 'Margin', align: 'right', sortable: true, value: (r) => r.margin.toNumber(), cell: (r) => formatPercent(r.margin, 1) },
    { key: 'trips', header: 'Trips', align: 'right', sortable: true, value: (r) => r.trips, cell: (r) => money.number(r.trips) },
    { key: 'onTime', header: 'On-time', align: 'right', sortable: true, value: (r) => Number(r.onTimeRate.toFixed(1)), cell: (r) => formatPercent(r.onTimeRate, 1) },
  ]
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('dashboard.branchPerformance')}</CardTitle>
      </CardHeader>
      <CardContent>
        <DataTable rows={rows} columns={columns} exportName="branch-performance" searchPlaceholder="Search branches…" />
      </CardContent>
    </Card>
  )
}

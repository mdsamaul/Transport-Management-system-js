'use client'

import { Bar, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { useMoney } from '@/hooks/use-money'
import { formatMonth } from '@/lib/format'
import { useT } from '@/lib/i18n'

const config = {
  revenue: { label: 'Revenue', color: 'var(--chart-1)' },
  directCost: { label: 'Direct cost', color: 'var(--chart-3)' },
  margin: { label: 'GP margin %', color: 'var(--chart-2)' },
} satisfies ChartConfig

export function RevenueCostChart({ data }: { data: Array<{ month: string; revenue: number; directCost: number; margin: number }> }) {
  const t = useT()
  const money = useMoney()
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('dashboard.revenueVsCost')}</CardTitle>
        <CardDescription>{t('dashboard.revenueVsCostHint')}</CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={config} className="aspect-auto h-72 w-full">
          <ComposedChart data={data} margin={{ left: 4, right: 4, top: 8 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(m: string) => formatMonth(m).split(' ')[0]} />
            <YAxis yAxisId="money" tickLine={false} axisLine={false} width={64} tickFormatter={(v: number) => money.compact(v)} />
            <YAxis yAxisId="pct" orientation="right" tickLine={false} axisLine={false} width={36} domain={[0, 50]} tickFormatter={(v: number) => `${v}%`} />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  labelFormatter={(_, p) => formatMonth(String(p?.[0]?.payload?.month ?? ''))}
                  formatter={(value, name) => (
                    <div className="flex w-full items-center justify-between gap-4">
                      <span className="text-muted-foreground">{config[name as keyof typeof config]?.label}</span>
                      <span className="font-mono font-medium tabular-nums">
                        {name === 'margin' ? `${value}%` : money.bdt(Number(value), 0)}
                      </span>
                    </div>
                  )}
                />
              }
            />
            <ChartLegend content={<ChartLegendContent />} />
            <Bar yAxisId="money" dataKey="revenue" fill="var(--color-revenue)" radius={[3, 3, 0, 0]} maxBarSize={28} />
            <Bar yAxisId="money" dataKey="directCost" fill="var(--color-directCost)" radius={[3, 3, 0, 0]} maxBarSize={28} />
            <Line yAxisId="pct" dataKey="margin" type="monotone" stroke="var(--color-margin)" strokeWidth={2} dot={false} />
          </ComposedChart>
        </ChartContainer>
      </CardContent>
    </Card>
  )
}

import { Badge } from '@/components/ui/badge'
import type { RecordStatus } from '@/lib/data/types'
import { cn } from '@/lib/utils'

const tone: Record<string, string> = {
  active: 'border-success/30 bg-success/10 text-success',
  approved: 'border-success/30 bg-success/10 text-success',
  completed: 'border-success/30 bg-success/10 text-success',
  delivered: 'border-success/30 bg-success/10 text-success',
  pending: 'border-warning/40 bg-warning/10 text-warning',
  submitted: 'border-warning/40 bg-warning/10 text-warning',
  delayed: 'border-warning/40 bg-warning/10 text-warning',
  rejected: 'border-destructive/30 bg-destructive/10 text-destructive',
  cancelled: 'border-destructive/30 bg-destructive/10 text-destructive',
  inactive: 'border-border bg-muted text-muted-foreground',
  draft: 'border-border bg-muted text-muted-foreground',
}

export function StatusBadge({ status, className }: { status: RecordStatus; className?: string }) {
  const label = status.replace(/[-_]/g, ' ')
  return (
    <Badge variant="outline" className={cn('capitalize', tone[status] ?? 'border-primary/30 bg-primary/10 text-primary', className)}>
      {label}
    </Badge>
  )
}

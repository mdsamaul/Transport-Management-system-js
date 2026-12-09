import { TruckIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export function BrandMark({ className, collapsed = false, inverted = false }: { className?: string; collapsed?: boolean; inverted?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-md',
          inverted ? 'bg-sidebar-primary text-sidebar-primary-foreground' : 'bg-primary text-primary-foreground',
        )}
      >
        <TruckIcon className="size-4" aria-hidden="true" />
      </div>
      {!collapsed && (
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-sm font-semibold tracking-tight">Transport ERP</span>
          <span className={cn('truncate text-xs', inverted ? 'text-sidebar-foreground/60' : 'text-muted-foreground')}>
            Enterprise logistics
          </span>
        </div>
      )}
    </div>
  )
}

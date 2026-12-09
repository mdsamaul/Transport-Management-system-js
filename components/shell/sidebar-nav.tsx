'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { ChevronRightIcon } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useVisibleNav } from '@/hooks/use-visible-nav'
import { useT } from '@/lib/i18n'
import { findGroupForPath, sectionOrder, type NavGroup } from '@/lib/navigation'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'

const itemBase =
  'flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-sidebar-foreground/80 outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring'

export function SidebarNav({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const t = useT()
  const pathname = usePathname()
  const groups = useVisibleNav()
  const openGroups = usePreferences((s) => s.openGroups)
  const toggleGroup = usePreferences((s) => s.toggleGroup)
  const openGroup = usePreferences((s) => s.openGroup)

  const activeGroupKey = findGroupForPath(pathname)?.key
  useEffect(() => {
    if (activeGroupKey) openGroup(activeGroupKey)
  }, [activeGroupKey, openGroup])

  return (
    <nav aria-label="Main" className="flex flex-col gap-4 px-2 py-3">
      {sectionOrder.map((section) => {
        const sectionGroups = groups.filter((g) => g.section === section)
        if (!sectionGroups.length) return null
        return (
          <div key={section} className="flex flex-col gap-0.5">
            {!collapsed && (
              <p className="px-2.5 pb-1 text-[0.6875rem] font-medium uppercase tracking-wider text-sidebar-foreground/45">
                {t(`sections.${section}`)}
              </p>
            )}
            {sectionGroups.map((group) =>
              collapsed ? (
                <CollapsedGroup key={group.key} group={group} active={group.key === activeGroupKey} />
              ) : (
                <ExpandedGroup
                  key={group.key}
                  group={group}
                  pathname={pathname}
                  active={group.key === activeGroupKey}
                  open={openGroups.includes(group.key)}
                  onToggle={() => toggleGroup(group.key)}
                  onNavigate={onNavigate}
                />
              ),
            )}
          </div>
        )
      })}
    </nav>
  )
}

function ExpandedGroup({
  group,
  pathname,
  active,
  open,
  onToggle,
  onNavigate,
}: {
  group: NavGroup
  pathname: string
  active: boolean
  open: boolean
  onToggle: () => void
  onNavigate?: () => void
}) {
  const t = useT()
  const Icon = group.icon

  if (group.href) {
    return (
      <Link
        href={group.href}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        className={cn(itemBase, active && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground')}
      >
        <Icon className={cn('size-4 shrink-0', active && 'text-sidebar-primary')} aria-hidden="true" />
        <span className="truncate">{t(group.labelKey)}</span>
      </Link>
    )
  }

  const panelId = `nav-group-${group.key}`
  return (
    <div className="flex flex-col">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className={cn(itemBase, active && 'text-sidebar-accent-foreground')}
      >
        <Icon className={cn('size-4 shrink-0', active && 'text-sidebar-primary')} aria-hidden="true" />
        <span className="flex-1 truncate text-left">{t(group.labelKey)}</span>
        <ChevronRightIcon
          className={cn('size-3.5 shrink-0 opacity-50 transition-transform', open && 'rotate-90')}
          aria-hidden="true"
        />
      </button>
      {open && (
        <ul id={panelId} className="ml-[1.0625rem] flex flex-col gap-0.5 border-l border-sidebar-border py-1 pl-2">
          {group.items.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`)
            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    itemBase,
                    'py-1 text-[0.8125rem]',
                    isActive && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground',
                  )}
                >
                  <span className="truncate">{t(item.labelKey)}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function CollapsedGroup({ group, active }: { group: NavGroup; active: boolean }) {
  const t = useT()
  const Icon = group.icon
  const label = t(group.labelKey)
  const iconClass = cn(
    'flex size-9 items-center justify-center rounded-md text-sidebar-foreground/75 outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring',
    active && 'bg-sidebar-accent text-sidebar-primary',
  )

  if (group.href) {
    return (
      <Tooltip>
        <TooltipTrigger render={<Link href={group.href} aria-label={label} className={iconClass} />}>
          <Icon className="size-4" aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent side="right">{label}</TooltipContent>
      </Tooltip>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={label} className={iconClass}>
        <Icon className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          {group.items.map((item) => (
            <DropdownMenuItem key={item.key} render={<Link href={item.href} />}>
              {t(item.labelKey)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

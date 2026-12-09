'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { MenuIcon, PanelLeftCloseIcon, PanelLeftOpenIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Spinner } from '@/components/ui/spinner'
import { useHydrated } from '@/hooks/use-hydrated'
import { useCurrentUser } from '@/lib/auth/permissions'
import { useSession } from '@/lib/auth/session'
import { useDb } from '@/lib/data/store'
import { useT } from '@/lib/i18n'
import { usePreferences } from '@/lib/preferences'
import { cn } from '@/lib/utils'
import { BrandMark } from './brand-mark'
import { CommandSearch } from './command-search'
import { ContextSwitcher } from './context-switcher'
import { NotificationsPopover } from './notifications-popover'
import { SidebarNav } from './sidebar-nav'
import { ThemeToggle } from './theme-toggle'
import { UserMenu } from './user-menu'

export function AppShell({ children }: { children: React.ReactNode }) {
  const hydrated = useHydrated()
  const router = useRouter()
  const pathname = usePathname()
  const { user } = useCurrentUser()

  useEffect(() => {
    if (hydrated && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}`)
  }, [hydrated, user, router, pathname])

  if (!hydrated || !user) {
    return (
      <div className="flex min-h-svh items-center justify-center" role="status">
        <Spinner className="size-6 text-muted-foreground" />
        <span className="sr-only">Loading workspace</span>
      </div>
    )
  }

  return (
    <>
      <SessionTimeoutGuard />
      <ShellLayout>{children}</ShellLayout>
    </>
  )
}

function SessionTimeoutGuard() {
  const userId = useSession((state) => state.userId)
  const timeoutMinutes = useDb((state) => state.securitySettings.sessionTimeoutMinutes)

  useEffect(() => {
    if (!userId) return

    const effectiveTimeoutMinutes = Number.isFinite(timeoutMinutes) && timeoutMinutes >= 1
      ? timeoutMinutes
      : 30
    let timeout: ReturnType<typeof setTimeout>
    const resetTimeout = () => {
      clearTimeout(timeout)
      timeout = setTimeout(() => useSession.getState().logout(), effectiveTimeoutMinutes * 60_000)
    }
    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const
    events.forEach((event) => window.addEventListener(event, resetTimeout, { passive: true }))
    resetTimeout()

    return () => {
      clearTimeout(timeout)
      events.forEach((event) => window.removeEventListener(event, resetTimeout))
    }
  }, [timeoutMinutes, userId])

  return null
}

function ShellLayout({ children }: { children: React.ReactNode }) {
  const t = useT()
  const collapsed = usePreferences((s) => s.sidebarCollapsed)
  const setCollapsed = usePreferences((s) => s.setSidebarCollapsed)
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className="flex min-h-svh">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:shadow"
      >
        Skip to content
      </a>

      <aside
        className={cn(
          'sticky top-0 hidden h-svh shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 lg:flex',
          collapsed ? 'w-16' : 'w-64',
        )}
      >
        <div className={cn('flex h-14 shrink-0 items-center border-b border-sidebar-border', collapsed ? 'justify-center' : 'px-4')}>
          <Link href="/dashboard" aria-label="Transport ERP home" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring">
            <BrandMark collapsed={collapsed} inverted />
          </Link>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <div className={cn(collapsed && 'flex flex-col items-center')}>
            <SidebarNav collapsed={collapsed} />
          </div>
        </ScrollArea>
        <div
          className={cn(
            'flex shrink-0 border-t border-sidebar-border p-2',
            collapsed ? 'flex-col items-center gap-1' : 'items-center justify-between',
          )}
        >
          <div className={cn('flex items-center', collapsed ? 'flex-col' : 'gap-1')}>
            <ThemeToggle
              side={collapsed ? 'right' : 'top'}
              align="start"
              className="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            />
            {!collapsed && <span className="text-xs text-sidebar-foreground/60">{t('shell.theme')}</span>}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? t('shell.expandSidebar') : t('shell.collapseSidebar')}
            className="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            {collapsed ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
          </Button>
        </div>
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 gap-0 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground">
          <SheetHeader className="h-14 justify-center border-b border-sidebar-border px-4">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <BrandMark inverted />
          </SheetHeader>
          <ScrollArea className="min-h-0 flex-1">
            <SidebarNav onNavigate={() => setMobileOpen(false)} />
          </ScrollArea>
          <div className="flex h-14 shrink-0 items-center justify-between border-t border-sidebar-border px-4">
            <span className="text-sm text-sidebar-foreground/70">{t('shell.theme')}</span>
            <ThemeToggle
              side="top"
              align="end"
              className="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            />
          </div>
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-4">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label={t('shell.openMenu')}>
            <MenuIcon />
          </Button>
          <ContextSwitcher className="hidden min-w-0 md:block" />
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <CommandSearch />
            <Badge variant="outline" className="hidden border-warning/40 text-warning xl:inline-flex">
              {t('app.demoData')}
            </Badge>
            <NotificationsPopover />
            <UserMenu />
          </div>
        </header>
        <div className="border-b px-3 py-2 md:hidden">
          <ContextSwitcher />
        </div>
        <main id="main-content" className="flex min-w-0 flex-1 flex-col">
          {children}
        </main>
      </div>
    </div>
  )
}

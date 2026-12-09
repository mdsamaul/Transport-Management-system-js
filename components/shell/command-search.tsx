'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { SearchIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Kbd } from '@/components/ui/kbd'
import { useVisibleNav } from '@/hooks/use-visible-nav'
import { useT } from '@/lib/i18n'

export function CommandSearch() {
  const t = useT()
  const router = useRouter()
  const groups = useVisibleNav()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const go = (href: string) => {
    setOpen(false)
    router.push(href)
  }

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        className="hidden w-64 justify-between text-muted-foreground md:flex"
        aria-label={t('shell.searchPlaceholder')}
      >
        <span className="flex items-center gap-2">
          <SearchIcon data-icon="inline-start" />
          {t('shell.searchPlaceholder')}
        </span>
        <Kbd>Ctrl K</Kbd>
      </Button>
      <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setOpen(true)} aria-label={t('shell.searchPlaceholder')}>
        <SearchIcon />
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title={t('shell.searchShortcut')} description={t('shell.searchPlaceholder')}>
        <Command>
          <CommandInput placeholder={t('shell.searchPlaceholder')} />
          <CommandList>
            <CommandEmpty>{t('common.noResults')}</CommandEmpty>
            {groups.map((group) => {
              const Icon = group.icon
              const groupLabel = t(group.labelKey)
              const entries = group.href ? [{ key: group.key, href: group.href, label: groupLabel }] : group.items.map((i) => ({ key: i.key, href: i.href, label: t(i.labelKey) }))
              return (
                <CommandGroup key={group.key} heading={groupLabel}>
                  {entries.map((entry) => (
                    <CommandItem key={entry.href} value={`${groupLabel} ${entry.label}`} onSelect={() => go(entry.href)}>
                      <Icon />
                      {entry.label}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )
            })}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  )
}

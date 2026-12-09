'use client'

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { NumberGrouping } from './format'

export type Language = 'en' | 'bn'

interface PreferencesState {
  sidebarCollapsed: boolean
  openGroups: string[]
  numberGrouping: NumberGrouping
  language: Language
  setSidebarCollapsed: (collapsed: boolean) => void
  toggleGroup: (key: string) => void
  openGroup: (key: string) => void
  setNumberGrouping: (grouping: NumberGrouping) => void
  setLanguage: (language: Language) => void
}

export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      openGroups: [],
      numberGrouping: 'international',
      language: 'en',
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      toggleGroup: (key) =>
        set((s) => ({
          openGroups: s.openGroups.includes(key) ? s.openGroups.filter((g) => g !== key) : [...s.openGroups, key],
        })),
      openGroup: (key) => set((s) => (s.openGroups.includes(key) ? s : { openGroups: [...s.openGroups, key] })),
      setNumberGrouping: (numberGrouping) => set({ numberGrouping }),
      setLanguage: (language) => set({ language }),
    }),
    { name: 'transport-erp-preferences' },
  ),
)

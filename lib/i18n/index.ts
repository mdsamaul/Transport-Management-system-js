'use client'

import { useCallback } from 'react'
import { usePreferences, type Language } from '@/lib/preferences'
import { bn } from './bn'
import { en, type Dictionary } from './en'

export { en }
export type { Dictionary }

const dictionaries: Record<Language, unknown> = { en, bn }

function lookup(dict: unknown, path: string): string | undefined {
  let node: unknown = dict
  for (const part of path.split('.')) {
    if (node && typeof node === 'object' && part in (node as Record<string, unknown>)) {
      node = (node as Record<string, unknown>)[part]
    } else {
      return undefined
    }
  }
  return typeof node === 'string' ? node : undefined
}

export function translate(path: string, language: Language = 'en'): string {
  return lookup(dictionaries[language], path) ?? lookup(en, path) ?? path
}

/** Returns a `t('section.key')` function bound to the user's language. */
export function useT() {
  const language = usePreferences((s) => s.language)
  return useCallback((path: string) => translate(path, language), [language])
}

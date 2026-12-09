import type { Dictionary } from './en'

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] }

/** Bangla translations. Missing keys fall back to English. */
export const bn: DeepPartial<Dictionary> = {
  common: {
    save: 'সংরক্ষণ',
    cancel: 'বাতিল',
    search: 'অনুসন্ধান',
    active: 'সক্রিয়',
    inactive: 'নিষ্ক্রিয়',
    company: 'কোম্পানি',
    branch: 'শাখা',
    allBranches: 'সকল শাখা',
  },
  auth: {
    signIn: 'সাইন ইন',
    logout: 'লগ আউট',
  },
  nav: {
    dashboard: { label: 'ড্যাশবোর্ড' },
  },
}

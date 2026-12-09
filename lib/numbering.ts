/** Transaction document numbers, e.g. BKG-2026-00001. */
export function formatDocumentNumber(prefix: string, year: number, sequence: number, padding = 5): string {
  return `${prefix}-${year}-${String(sequence).padStart(padding, '0')}`
}

/** Master record codes, e.g. CMP-0003. */
export function formatMasterCode(prefix: string, sequence: number, padding = 4): string {
  return `${prefix}-${String(sequence).padStart(padding, '0')}`
}

export function documentCounterKey(prefix: string, year: number): string {
  return `doc:${prefix}:${year}`
}

export function masterCounterKey(prefix: string): string {
  return `code:${prefix}`
}

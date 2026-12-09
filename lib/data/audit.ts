import type { AuditEvent } from './types'

const sensitiveFieldPattern = /password|secret|token|credential|(?:api|access|private).?key|authorization|cookie/i

export function sanitizeAuditChanges(
  changes: AuditEvent['changes'] | undefined,
): AuditEvent['changes'] {
  if (!changes) return undefined

  const sanitized: NonNullable<AuditEvent['changes']> = {}
  for (const [field, values] of Object.entries(changes)) {
    sanitized[field] = sensitiveFieldPattern.test(field)
      ? {
          before: values.before === undefined ? undefined : '[redacted]',
          after: values.after === undefined ? undefined : '[redacted]',
        }
      : values
  }
  return sanitized
}

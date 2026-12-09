import { NextResponse } from 'next/server'
import {
  initializeLocalDatabase,
  isLocalDatabaseSnapshot,
  readLocalDatabase,
  updateLocalDatabase,
  type LocalDatabaseChangedField,
} from '@/lib/data/local-database'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const allowedChangedFields: LocalDatabaseChangedField[] = ['metrics', 'tripStatus', 'securitySettings']
const maxRequestBytes = 60 * 1024 * 1024
type WriteMode = 'initialize' | 'merge' | 'replace'

function isLocalRequest(request: Request) {
  const host = request.headers.get('host')?.toLowerCase() ?? ''
  const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].some(
    (localHost) => host === localHost || host.startsWith(`${localHost}:`),
  )
  if (!isLocalHost) return false

  const originHeader = request.headers.get('origin')
  if (!originHeader) return true
  try {
    const originHost = new URL(originHeader).hostname.toLowerCase()
    return ['localhost', '127.0.0.1', '::1'].includes(originHost)
  } catch {
    return false
  }
}

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } })
}

function isWriteMode(value: unknown): value is WriteMode {
  return value === 'initialize' || value === 'merge' || value === 'replace'
}

function isChangedFields(value: unknown): value is LocalDatabaseChangedField[] {
  return (
    Array.isArray(value) &&
    value.every(
      (field) => typeof field === 'string' && allowedChangedFields.includes(field as LocalDatabaseChangedField),
    )
  )
}

export async function GET(request: Request) {
  if (!isLocalRequest(request)) return errorResponse('The local database is only available on this PC.', 403)

  try {
    const database = await readLocalDatabase()
    if (!database) {
      return NextResponse.json(
        { initialized: false, revision: 0 },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const since = Number(new URL(request.url).searchParams.get('since'))
    if (Number.isInteger(since) && since === database.revision) {
      return NextResponse.json(
        { initialized: true, revision: database.revision, unchanged: true },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }

    return NextResponse.json(
      { initialized: true, revision: database.revision, snapshot: database.snapshot },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    return errorResponse(
      error instanceof Error ? error.message : 'The local database could not be read.',
      500,
    )
  }
}

export async function POST(request: Request) {
  if (!isLocalRequest(request)) return errorResponse('The local database is only available on this PC.', 403)
  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > maxRequestBytes) return errorResponse('The local database request is too large.', 413)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errorResponse('The local database request must contain valid JSON.', 400)
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return errorResponse('The local database request is invalid.', 400)
  }
  const requestBody = body as Record<string, unknown>
  if (
    !isLocalDatabaseSnapshot(requestBody.snapshot) ||
    !isWriteMode(requestBody.mode)
  ) {
    return errorResponse('The local database request has an unsupported format.', 400)
  }
  const changedFields = requestBody.changedFields ?? []
  if (!isChangedFields(changedFields)) {
    return errorResponse('The local database request contains invalid changed fields.', 400)
  }

  try {
    const database = requestBody.mode === 'initialize'
      ? await initializeLocalDatabase(requestBody.snapshot)
      : await updateLocalDatabase(
          requestBody.snapshot,
          requestBody.mode,
          changedFields,
        )
    return NextResponse.json(
      { initialized: true, revision: database.revision, snapshot: database.snapshot },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    return errorResponse(
      error instanceof Error ? error.message : 'The local database could not be saved.',
      500,
    )
  }
}

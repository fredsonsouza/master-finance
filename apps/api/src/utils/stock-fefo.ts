const BOA_VISTA_TZ = 'America/Boa_Vista'
const MS_PER_DAY = 86_400_000

export type BatchExpirationStatus =
  | 'NO_EXPIRATION'
  | 'EXPIRED'
  | 'EXPIRING_SOON'
  | 'OK'

export interface BatchExpirationInfo {
  status: BatchExpirationStatus
  daysUntilExpiration: number | null
}

/**
 * Returns the current date (UTC midnight of Boa Vista local YYYY-MM-DD)
 * so expiration comparisons never shift after 20:00 local time.
 */
export function getTodayBoaVistaUtcMidnight(now: Date = new Date()): number {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: BOA_VISTA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const parts = formatter.formatToParts(now)
  const year = Number(parts.find((p) => p.type === 'year')?.value)
  const month = Number(parts.find((p) => p.type === 'month')?.value)
  const day = Number(parts.find((p) => p.type === 'day')?.value)
  return Date.UTC(year, month - 1, day)
}

/**
 * Computes expiration status of a stock batch.
 * Per Stock Team rule: on the exact expiration day (days <= 0), the lot is already EXPIRED.
 */
export function getBatchExpirationInfo(
  expirationDate: Date | string | null | undefined,
  now: Date = new Date(),
  warningDays = 30
): BatchExpirationInfo {
  if (!expirationDate) {
    return { status: 'NO_EXPIRATION', daysUntilExpiration: null }
  }

  const parsed =
    expirationDate instanceof Date ? expirationDate : new Date(expirationDate)
  if (Number.isNaN(parsed.getTime())) {
    return { status: 'NO_EXPIRATION', daysUntilExpiration: null }
  }

  const expUtc = Date.UTC(
    parsed.getUTCFullYear(),
    parsed.getUTCMonth(),
    parsed.getUTCDate()
  )
  const todayUtc = getTodayBoaVistaUtcMidnight(now)
  const diffDays = Math.round((expUtc - todayUtc) / MS_PER_DAY)

  if (diffDays <= 0) {
    return { status: 'EXPIRED', daysUntilExpiration: diffDays }
  }
  if (diffDays <= warningDays) {
    return { status: 'EXPIRING_SOON', daysUntilExpiration: diffDays }
  }
  return { status: 'OK', daysUntilExpiration: diffDays }
}

/**
 * Sorts stock batches per Stock Team FEFO rule:
 * 1) Earliest expirationDate first (lots without expirationDate last)
 * 2) Earlier batchNumber first when expirationDate matches (natural alphanumeric sort)
 * 3) Earlier createdAt as tie-breaker
 */
export function sortBatchesFefo<
  T extends {
    expirationDate?: Date | string | null
    batchNumber?: string | null
    createdAt?: Date | string
  },
>(batches: T[]): T[] {
  return [...batches].sort((a, b) => {
    const aExp = a.expirationDate
      ? new Date(a.expirationDate).getTime()
      : Number.POSITIVE_INFINITY
    const bExp = b.expirationDate
      ? new Date(b.expirationDate).getTime()
      : Number.POSITIVE_INFINITY

    if (aExp !== bExp) {
      return aExp - bExp
    }

    const aBatch = (a.batchNumber ?? '').trim()
    const bBatch = (b.batchNumber ?? '').trim()
    if (aBatch && !bBatch) return -1
    if (!aBatch && bBatch) return 1
    if (aBatch !== bBatch) {
      return aBatch.localeCompare(bBatch, 'pt-BR', {
        numeric: true,
        sensitivity: 'base',
      })
    }

    const aCreated = a.createdAt ? new Date(a.createdAt).getTime() : 0
    const bCreated = b.createdAt ? new Date(b.createdAt).getTime() : 0
    return aCreated - bCreated
  })
}

export function getMovementCodePrefix(
  type: 'ENTRY' | 'EXIT',
  operationKind?: string
): string {
  if (operationKind === 'EXIT_SALE') return 'VND'
  if (operationKind === 'TRANSFER') return 'TRF'
  if (operationKind === 'DISCARD') return 'DSC'
  return type === 'ENTRY' ? 'ENT' : 'SAI'
}

export function formatMovementCode(
  prefix: string,
  year: number,
  sequence: number
): string {
  return `${prefix}-${year}-${String(sequence).padStart(4, '0')}`
}

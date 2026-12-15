import { describe, expect, test } from 'vitest'
import {
  formatMovementCode,
  getBatchExpirationInfo,
  getMovementCodePrefix,
  sortBatchesFefo,
} from './stock-fefo'

describe('Stock FEFO & Expiration Helpers', () => {
  test('treats exact expiration day as EXPIRED in America/Boa_Vista timezone', () => {
    // 2026-12-15 22:30 Boa Vista (UTC-4) => 2026-12-16 02:30 UTC
    const now = new Date('2026-12-16T02:30:00.000Z')

    // Expiring on 2026-12-15 (today in Boa Vista) -> EXPIRED
    expect(
      getBatchExpirationInfo(new Date('2026-12-15T00:00:00.000Z'), now, 30)
    ).toEqual({
      status: 'EXPIRED',
      daysUntilExpiration: 0,
    })

    // Expiring on 2026-12-16 (tomorrow) -> EXPIRING_SOON (1 day)
    expect(
      getBatchExpirationInfo(new Date('2026-12-16T00:00:00.000Z'), now, 30)
    ).toEqual({
      status: 'EXPIRING_SOON',
      daysUntilExpiration: 1,
    })

    // Expiring in 30 days -> EXPIRING_SOON
    expect(
      getBatchExpirationInfo(new Date('2027-01-14T00:00:00.000Z'), now, 30)
    ).toEqual({
      status: 'EXPIRING_SOON',
      daysUntilExpiration: 30,
    })

    // Expiring in 31 days -> OK
    expect(
      getBatchExpirationInfo(new Date('2027-01-15T00:00:00.000Z'), now, 30)
    ).toEqual({
      status: 'OK',
      daysUntilExpiration: 31,
    })

    // No expiration (e.g., Ribbon) -> NO_EXPIRATION
    expect(getBatchExpirationInfo(null, now, 30)).toEqual({
      status: 'NO_EXPIRATION',
      daysUntilExpiration: null,
    })
  })

  test('sorts batches by 1st expirationDate ASC, 2nd batchNumber ASC (natural), and non-expiring last', () => {
    const batches = [
      {
        id: 'no-exp',
        batchNumber: 'A001',
        expirationDate: null,
        createdAt: new Date('2026-01-01'),
      },
      {
        id: 'same-exp-later-lot',
        batchNumber: '275243',
        expirationDate: new Date('2028-02-29T00:00:00.000Z'),
        createdAt: new Date('2026-01-01'),
      },
      {
        id: 'same-exp-earlier-lot',
        batchNumber: '275187',
        expirationDate: new Date('2028-02-29T00:00:00.000Z'),
        createdAt: new Date('2026-02-01'),
      },
      {
        id: 'earliest-exp',
        batchNumber: '999999',
        expirationDate: new Date('2027-01-10T00:00:00.000Z'),
        createdAt: new Date('2026-03-01'),
      },
    ]

    const sorted = sortBatchesFefo(batches)
    expect(sorted.map((b) => b.id)).toEqual([
      'earliest-exp',
      'same-exp-earlier-lot',
      'same-exp-later-lot',
      'no-exp',
    ])
  })

  test('formats readable movement codes correctly', () => {
    expect(formatMovementCode(getMovementCodePrefix('ENTRY'), 2026, 7)).toBe(
      'ENT-2026-0007'
    )
    expect(
      formatMovementCode(
        getMovementCodePrefix('EXIT', 'EXIT_INTERNAL'),
        2026,
        42
      )
    ).toBe('SAI-2026-0042')
    expect(
      formatMovementCode(getMovementCodePrefix('EXIT', 'EXIT_SALE'), 2026, 128)
    ).toBe('VND-2026-0128')
    expect(
      formatMovementCode(getMovementCodePrefix('EXIT', 'TRANSFER'), 2026, 3)
    ).toBe('TRF-2026-0003')
  })
})

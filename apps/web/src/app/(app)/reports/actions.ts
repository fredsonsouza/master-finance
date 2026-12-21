'use server'

import { auth } from '@/auth/auth'
import {
  getPartnerStatementReport,
  getPurchaseSuggestionsReport,
  getStockUsageReport,
} from '@/http/stock-inventory'

export async function fetchStockUsageReportAction(params?: {
  startDate?: string | null
  endDate?: string | null
  unitId?: string | null
  sectorId?: string | null
  categoryId?: string | null
  itemId?: string | null
  partnerId?: string | null
  operationKind?: 'ALL' | 'EXIT_INTERNAL' | 'EXIT_SALE' | 'TRANSFER' | 'DISCARD'
  includeInactive?: boolean
  search?: string | null
}) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getStockUsageReport(token, params)
    return { success: true, data, message: null }
  } catch {
    return {
      success: false,
      data: null,
      message: 'Erro ao gerar relatório de uso do estoque.',
    }
  }
}

export async function fetchPurchaseSuggestionsAction(params?: {
  startDate?: string | null
  endDate?: string | null
  periodDays?: number
  unitId?: string | null
  categoryId?: string | null
  search?: string | null
  includeInactive?: boolean
  onlySuggested?: boolean
}) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getPurchaseSuggestionsReport(token, params)
    return { success: true, data, message: null }
  } catch {
    return {
      success: false,
      data: null,
      message: 'Erro ao gerar sugestões de compra.',
    }
  }
}

export async function fetchPartnerStatementReportAction(params?: {
  partnerId?: string | null
  unitId?: string | null
  startDate?: string | null
  endDate?: string | null
}) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getPartnerStatementReport(token, params)
    return { success: true, data, message: null }
  } catch {
    return {
      success: false,
      data: null,
      message: 'Erro ao gerar extrato de repasses a conveniados.',
    }
  }
}

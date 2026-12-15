'use server'

import { auth } from '@/auth/auth'
import {
  type ExpirationBucket,
  type StockLevelStatus,
  getStockExpirationAudit,
  getStockLevelsAudit,
} from '@/http/stock-inventory'

export async function fetchExpirationAuditAction(params?: {
  unitId?: string | null
  categoryId?: string | null
  itemId?: string | null
  status?: 'ALL' | ExpirationBucket
  search?: string | null
  includeEmpty?: boolean
}) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getStockExpirationAudit(token, params)
    return { success: true, data, message: null }
  } catch {
    return {
      success: false,
      data: null,
      message: 'Erro ao consultar conferência de validades.',
    }
  }
}

export async function fetchStockLevelsAuditAction(params?: {
  unitId?: string | null
  categoryId?: string | null
  levelStatus?: 'ALL' | StockLevelStatus
  search?: string | null
}) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getStockLevelsAudit(token, params)
    return { success: true, data, message: null }
  } catch {
    return {
      success: false,
      data: null,
      message: 'Erro ao consultar níveis de estoque mínimo e ideal.',
    }
  }
}

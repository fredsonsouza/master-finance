'use server'

import { auth } from '@/auth/auth'
import {
  type StockRequestStatus,
  cancelStockRequest,
  confirmStockRequestReceipt,
  createStockRequest,
  fulfillStockRequest,
  getItemBatches,
  getStockRequests,
  rejectStockRequest,
} from '@/http/stock-inventory'
import { revalidatePath, updateTag } from 'next/cache'

async function extractErrorMessage(err: unknown, fallback: string) {
  if (err && typeof err === 'object') {
    if ('response' in err) {
      try {
        const response = (err as { response: Response }).response
        const errorData = await response.json()
        if (errorData.message) return String(errorData.message)
        if (errorData.error) return String(errorData.error)
      } catch {}
    } else if ('message' in err && typeof (err as any).message === 'string') {
      return (err as any).message
    }
  }
  return fallback
}

export async function fetchStockRequestsAction(params?: {
  status?: StockRequestStatus | null
  unitId?: string | null
  sectorId?: string | null
  search?: string | null
  scope?: 'mine' | 'all'
  page?: number
  perPage?: number
}) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getStockRequests(token, params)
    return { success: true, data, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(
        err,
        'Erro ao carregar solicitações de materiais.'
      ),
    }
  }
}

export async function createStockRequestAction(body: {
  unitId?: string
  sectorId: string
  notes?: string | null
  items: {
    itemId: string
    requestedQuantity: number
    notes?: string | null
  }[]
}) {
  const { token } = await auth()
  if (!token) {
    return { success: false, code: null, message: 'Não autenticado' }
  }

  try {
    const res = await createStockRequest(token, body)
    revalidatePath('/stock-requests')
    return { success: true, code: res.code, message: null }
  } catch (err) {
    return {
      success: false,
      code: null,
      message: await extractErrorMessage(
        err,
        'Erro ao enviar solicitação de materiais.'
      ),
    }
  }
}

export async function fetchItemBatchesForRequestAction(
  itemId: string,
  unitId: string
) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getItemBatches(token, itemId, {
      unitId,
      includeEmpty: false,
    })
    return { success: true, data, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(err, 'Erro ao consultar saldo FEFO.'),
    }
  }
}

export async function fulfillStockRequestAction(
  requestId: string,
  body: {
    reviewNotes?: string | null
    items: {
      requestItemId: string
      approvedQuantity: number
      variantId?: string | null
      stockBatchId?: string | null
      expiredOverrideConfirmed?: boolean
      expiredOverrideReason?: string | null
    }[]
  }
) {
  const { token } = await auth()
  if (!token) {
    return {
      success: false,
      movementCode: null,
      message: 'Não autenticado',
    }
  }

  try {
    const res = await fulfillStockRequest(token, requestId, body)
    updateTag('transactions')
    updateTag('stock-movements')
    revalidatePath('/stock-requests')
    revalidatePath('/transactions')
    return {
      success: true,
      movementCode: res.movementCode,
      message: null,
    }
  } catch (err) {
    return {
      success: false,
      movementCode: null,
      message: await extractErrorMessage(
        err,
        'Erro ao liberar materiais da solicitação.'
      ),
    }
  }
}

export async function rejectStockRequestAction(
  requestId: string,
  reviewNotes: string
) {
  const { token } = await auth()
  if (!token) return { success: false, message: 'Não autenticado' }

  try {
    await rejectStockRequest(token, requestId, reviewNotes)
    revalidatePath('/stock-requests')
    return { success: true, message: null }
  } catch (err) {
    return {
      success: false,
      message: await extractErrorMessage(err, 'Erro ao recusar solicitação.'),
    }
  }
}

export async function cancelStockRequestAction(requestId: string) {
  const { token } = await auth()
  if (!token) return { success: false, message: 'Não autenticado' }

  try {
    await cancelStockRequest(token, requestId)
    revalidatePath('/stock-requests')
    return { success: true, message: null }
  } catch (err) {
    return {
      success: false,
      message: await extractErrorMessage(err, 'Erro ao cancelar solicitação.'),
    }
  }
}

export async function confirmStockRequestReceiptAction(requestId: string) {
  const { token } = await auth()
  if (!token) return { success: false, message: 'Não autenticado' }

  try {
    await confirmStockRequestReceipt(token, requestId)
    updateTag('transactions')
    updateTag('stock-movements')
    revalidatePath('/stock-requests')
    revalidatePath('/transactions')
    return { success: true, message: null }
  } catch (err) {
    return {
      success: false,
      message: await extractErrorMessage(
        err,
        'Erro ao confirmar recebimento eletrônico.'
      ),
    }
  }
}

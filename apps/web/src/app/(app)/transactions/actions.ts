'use server'

import { auth } from '@/auth/auth'
import { getActiveUnit } from '@/components/unit-switcher-action'
import { createTransaction } from '@/http/create-transaction'
import {
  type CreateStockMovementPayload,
  type ImportNfePayload,
  type StockOperationKind,
  type StockReceiptStatus,
  confirmStockMovementReceipt,
  createPartner,
  createStockMovement,
  createStockRequester,
  deleteStockMovement,
  getItemBatches,
  getItemKit,
  getPartners,
  getStockMovements,
  getStockRequesters,
  importNfeXmlHttp,
  lookupStockBarcode,
  parseNfeXmlHttp,
} from '@/http/stock-inventory'
import { hasPermission } from '@/lib/permissions'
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

// --- Phase 1 Grouped Stock Movements Actions ---

export async function fetchItemKitForTxAction(itemId: string) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getItemKit(token, itemId)
    return { success: true, data, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(
        err,
        'Erro ao carregar componentes do Kit/Combo.'
      ),
    }
  }
}

export async function fetchStockMovementsAction(params?: {
  page?: number
  perPage?: number
  unitId?: string | null
  sectorId?: string | null
  partnerId?: string | null
  supplierId?: string | null
  type?: 'ENTRY' | 'EXIT' | null
  operationKind?: StockOperationKind | null
  receiptStatus?: StockReceiptStatus | null
  startDate?: string | null
  endDate?: string | null
  search?: string | null
}) {
  const { token } = await auth()
  if (!token) {
    return {
      success: false,
      movements: [],
      pagination: { page: 1, perPage: 20, totalCount: 0, totalPages: 1 },
      message: 'Não autenticado',
    }
  }

  try {
    const res = await getStockMovements(token, params)
    return {
      success: true,
      movements: res.movements,
      pagination: res.pagination,
      message: null,
    }
  } catch (err) {
    const message = await extractErrorMessage(
      err,
      'Erro ao carregar movimentações de estoque.'
    )
    return {
      success: false,
      movements: [],
      pagination: { page: 1, perPage: 20, totalCount: 0, totalPages: 1 },
      message,
    }
  }
}

export async function createStockMovementAction(
  payload: Omit<CreateStockMovementPayload, 'unitId'> & { unitId?: string }
) {
  const { token, user } = await auth()
  if (!token) {
    return {
      success: false,
      movementId: null,
      code: null,
      message: 'Não autenticado',
    }
  }

  let unitId = user.unitId
  if (hasPermission(user, 'scope:all_units')) {
    if (payload.unitId) {
      unitId = payload.unitId
    } else {
      const activeUnit = await getActiveUnit()
      if (activeUnit) unitId = activeUnit
    }
  }

  if (!unitId) {
    return {
      success: false,
      movementId: null,
      code: null,
      message: 'Selecione uma unidade para registrar a movimentação.',
    }
  }

  try {
    const res = await createStockMovement(token, {
      ...payload,
      unitId,
    })

    updateTag('transactions')
    updateTag('stock-movements')
    revalidatePath('/transactions')
    revalidatePath('/items')

    return {
      success: true,
      movementId: res.movementId,
      code: res.code,
      message: null,
    }
  } catch (err) {
    const message = await extractErrorMessage(
      err,
      'Erro ao registrar movimentação de estoque.'
    )
    return {
      success: false,
      movementId: null,
      code: null,
      message,
    }
  }
}

export async function confirmStockMovementReceiptAction(id: string) {
  const { token } = await auth()
  if (!token) {
    return { success: false, receivedAt: null, message: 'Não autenticado' }
  }

  try {
    const res = await confirmStockMovementReceipt(token, id)
    updateTag('transactions')
    updateTag('stock-movements')
    revalidatePath('/transactions')
    return { success: true, receivedAt: res.receivedAt, message: null }
  } catch (err) {
    const message = await extractErrorMessage(
      err,
      'Erro ao confirmar recebimento.'
    )
    return { success: false, receivedAt: null, message }
  }
}

export async function deleteStockMovementAction(id: string) {
  const { token } = await auth()
  if (!token) {
    return { success: false, message: 'Não autenticado' }
  }

  try {
    await deleteStockMovement(token, id)
    updateTag('transactions')
    updateTag('stock-movements')
    revalidatePath('/transactions')
    revalidatePath('/items')
    return { success: true, message: null }
  } catch (err) {
    const message = await extractErrorMessage(
      err,
      'Erro ao estornar movimentação de estoque.'
    )
    return { success: false, message }
  }
}

export async function fetchItemBatchesForTxAction(
  itemId: string,
  unitId?: string | null
) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getItemBatches(token, itemId, {
      unitId: unitId || undefined,
      includeEmpty: false,
    })
    return { success: true, data, message: null }
  } catch (err) {
    const message = await extractErrorMessage(
      err,
      'Erro ao consultar lotes FEFO do item.'
    )
    return { success: false, data: null, message }
  }
}

export async function lookupBarcodeAction(code: string) {
  const { token } = await auth()
  if (!token) return { success: false, match: null, message: 'Não autenticado' }

  try {
    const res = await lookupStockBarcode(token, code)
    return { success: true, match: res.match, message: null }
  } catch (err) {
    const message = await extractErrorMessage(
      err,
      'Erro ao buscar código de barras.'
    )
    return { success: false, match: null, message }
  }
}

export async function fetchStockRequestersAction(unitId?: string | null) {
  const { token } = await auth()
  if (!token) {
    return {
      success: false,
      thirdParties: [],
      internalUsers: [],
      message: 'Não autenticado',
    }
  }

  try {
    const res = await getStockRequesters(token, {
      unitId: unitId || undefined,
    })
    return {
      success: true,
      thirdParties: res.thirdParties,
      internalUsers: res.internalUsers,
      message: null,
    }
  } catch (err) {
    const message = await extractErrorMessage(
      err,
      'Erro ao carregar lista de solicitantes.'
    )
    return {
      success: false,
      thirdParties: [],
      internalUsers: [],
      message,
    }
  }
}

export async function createStockRequesterAction(body: {
  name: string
  document?: string | null
  phone?: string | null
  notes?: string | null
  unitId?: string | null
}) {
  const { token } = await auth()
  if (!token) {
    return { success: false, requester: null, message: 'Não autenticado' }
  }

  try {
    const res = await createStockRequester(token, body)
    return { success: true, requester: res.requester, message: null }
  } catch (err) {
    const message = await extractErrorMessage(
      err,
      'Erro ao cadastrar solicitante terceiro.'
    )
    return { success: false, requester: null, message }
  }
}

export async function parseNfeXmlAction(xmlContent: string) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await parseNfeXmlHttp(token, xmlContent)
    return { success: true, data, message: null }
  } catch (err) {
    const message = await extractErrorMessage(
      err,
      'Erro ao ler o arquivo XML da NF-e.'
    )
    return { success: false, data: null, message }
  }
}

export async function importNfeXmlAction(
  payload: Omit<ImportNfePayload, 'unitId'> & { unitId?: string }
) {
  const { token, user } = await auth()
  if (!token) {
    return {
      success: false,
      movementId: null,
      code: null,
      batchesCreated: 0,
      message: 'Não autenticado',
    }
  }

  let unitId = user.unitId
  if (hasPermission(user, 'scope:all_units')) {
    if (payload.unitId) {
      unitId = payload.unitId
    } else {
      const activeUnit = await getActiveUnit()
      if (activeUnit) unitId = activeUnit
    }
  }

  if (!unitId) {
    return {
      success: false,
      movementId: null,
      code: null,
      batchesCreated: 0,
      message: 'Selecione uma unidade de entrada.',
    }
  }

  try {
    const res = await importNfeXmlHttp(token, { ...payload, unitId })
    updateTag('transactions')
    updateTag('stock-movements')
    revalidatePath('/transactions')
    revalidatePath('/items')
    return {
      success: true,
      movementId: res.movementId,
      code: res.code,
      batchesCreated: res.batchesCreated,
      message: null,
    }
  } catch (err) {
    const message = await extractErrorMessage(
      err,
      'Erro ao importar NF-e no estoque.'
    )
    return {
      success: false,
      movementId: null,
      code: null,
      batchesCreated: 0,
      message,
    }
  }
}

export async function fetchPartnersForTxAction() {
  const { token } = await auth()
  if (!token)
    return { success: false, partners: [], message: 'Não autenticado' }

  try {
    const res = await getPartners(token)
    return { success: true, partners: res.partners, message: null }
  } catch (err) {
    const message = await extractErrorMessage(
      err,
      'Erro ao carregar conveniados.'
    )
    return { success: false, partners: [], message }
  }
}

export async function createPartnerQuickAction(body: {
  name: string
  document?: string | null
  phone?: string | null
  defaultMarkupPercent: number
}) {
  const { token } = await auth()
  if (!token)
    return { success: false, partner: null, message: 'Não autenticado' }

  try {
    const res = await createPartner(token, body)
    revalidatePath('/items')
    revalidatePath('/transactions')
    return { success: true, partner: res.partner, message: null }
  } catch (err) {
    const message = await extractErrorMessage(
      err,
      'Erro ao cadastrar conveniado.'
    )
    return { success: false, partner: null, message }
  }
}

// --- Legacy Actions (kept for backward compatibility) ---

export async function createTransactionAction(data: FormData) {
  const { token, user } = await auth()

  if (!token) {
    return { success: false, message: 'Não autenticado' }
  }

  let unitId = user.unitId
  if (hasPermission(user, 'scope:all_units')) {
    const selectedUnitId = data.get('unitId') as string
    if (selectedUnitId) {
      unitId = selectedUnitId
    } else {
      const activeUnit = await getActiveUnit()
      if (activeUnit) {
        unitId = activeUnit
      }
    }
  }

  if (!unitId) {
    return {
      success: false,
      message: 'Selecione uma unidade para registrar transações.',
    }
  }

  const type = data.get('type') as 'ENTRY' | 'EXIT'
  const rawSectorId = data.get('sectorId') as string | undefined
  const sectorId = rawSectorId ? rawSectorId : undefined

  if (type === 'EXIT' && !sectorId) {
    return {
      success: false,
      message: 'Selecione um setor de destino para registrar a saída.',
    }
  }

  const dateStr = data.get('date') as string
  const itemsJson = data.get('itemsJson') as string

  if (!itemsJson) {
    return { success: false, message: 'Nenhum item adicionado à transação.' }
  }

  let items: { itemId: string; quantity: number; unitValue: number }[] = []
  try {
    items = JSON.parse(itemsJson)
  } catch {
    return { success: false, message: 'Formato de itens inválido.' }
  }

  if (items.length === 0) {
    return { success: false, message: 'Adicione pelo menos um item.' }
  }

  try {
    const dateIso = dateStr
      ? new Date(`${dateStr}T12:00:00Z`).toISOString()
      : new Date().toISOString()

    const payloadItems = items.map((item) => ({
      itemId: item.itemId,
      quantity: item.quantity,
      value: item.unitValue,
    }))

    await createTransaction(token, {
      type,
      date: dateIso,
      unitId,
      sectorId: sectorId || null,
      items: payloadItems,
    })

    updateTag('transactions')

    return { success: true, message: null }
  } catch (err: unknown) {
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao criar transação.'
    )
    return { success: false, message: errorMessage }
  }
}

export async function deleteTransactionAction(id: string) {
  const { token } = await auth()

  if (!token) {
    return { success: false, message: 'Não autenticado' }
  }

  try {
    const { deleteTransaction } = await import('@/http/delete-transaction')
    await deleteTransaction(token, id)
    updateTag('transactions')
    return { success: true, message: null }
  } catch {
    return { success: false, message: 'Erro ao excluir transação.' }
  }
}

export async function updateTransactionAction(id: string, data: FormData) {
  const { token } = await auth()

  if (!token) {
    return { success: false, message: 'Não autenticado' }
  }

  const type = data.get('type') as 'ENTRY' | 'EXIT'
  const rawValue = data.get('value') as string
  const rawQuantity = data.get('quantity') as string
  const rawSectorId = data.get('sectorId') as string
  const dateStr = data.get('date') as string

  const value = rawValue ? Number(rawValue.replace(/\D/g, '')) / 100 : undefined
  const quantity = rawQuantity ? Number(rawQuantity) : undefined
  const sectorId = rawSectorId ? rawSectorId : undefined

  try {
    const dateIso = dateStr
      ? new Date(`${dateStr}T12:00:00Z`).toISOString()
      : undefined

    const { updateTransaction } = await import('@/http/update-transaction')
    await updateTransaction(token, id, {
      type,
      value,
      quantity,
      sectorId,
      date: dateIso,
    })

    updateTag('transactions')
    return { success: true, message: null }
  } catch (err: unknown) {
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao atualizar transação.'
    )
    return { success: false, message: errorMessage }
  }
}

export async function getItemMetricsAction(itemId: string, unitId?: string) {
  const { token } = await auth()
  if (!token) return null

  try {
    const { getItemMetrics } = await import('@/http/get-item-metrics')
    const res = await getItemMetrics(token, itemId, unitId)
    return res
  } catch {
    return null
  }
}

export async function fetchAllItemsAction() {
  const { token } = await auth()
  if (!token) return { success: false, items: [], message: 'Não autenticado' }

  try {
    const { getAllItems } = await import('@/http/get-items')
    const items = await getAllItems(token)
    return { success: true, items, message: null }
  } catch (err) {
    console.error('[fetchAllItemsAction error]:', err)
    return {
      success: false,
      items: [],
      message: 'Erro ao buscar catálogo completo de itens.',
    }
  }
}

export async function fetchTransactionsAction(params: {
  page?: number
  perPage?: number
  unitId?: string | null
  type?: string | null
  search?: string | null
}) {
  const { token } = await auth()
  if (!token) {
    return {
      transactions: [],
      pagination: { page: 1, perPage: 20, totalCount: 0, totalPages: 1 },
    }
  }

  try {
    const { getTransactions } = await import('@/http/get-transactions')
    const res = await getTransactions(token, params)
    return {
      transactions: res.transactions,
      pagination: res.pagination || {
        page: params.page || 1,
        perPage: params.perPage || 20,
        totalCount: res.transactions.length,
        totalPages: 1,
      },
    }
  } catch (error) {
    console.error('Error fetching transactions:', error)
    return {
      transactions: [],
      pagination: { page: 1, perPage: 20, totalCount: 0, totalPages: 1 },
    }
  }
}

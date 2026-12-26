'use server'

import { auth } from '@/auth/auth'
import { createCategory } from '@/http/create-category'
import { createItem, updateItemImage } from '@/http/create-item'
import { getItems } from '@/http/get-items'
import {
  createItemVariant,
  createPartner,
  createSupplier,
  deleteItemVariant,
  deletePartner,
  deleteSupplier,
  getItemBatches,
  getItemHistory,
  getItemKit,
  getPartners,
  getSupplierItems,
  getSuppliers,
  updateItemKit,
  updateItemVariant,
  updatePartner,
  updateSupplier,
} from '@/http/stock-inventory'
import { updateItem } from '@/http/update-item'
import { revalidatePath } from 'next/cache'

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

export async function fetchItemsAction(params?: {
  search?: string | null
  categoryId?: string | null
  sectorId?: string | null
  active?: 'true' | 'false' | 'all'
  page?: number
  perPage?: number
}) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getItems(token, params)
    return { success: true, data, message: null }
  } catch {
    return { success: false, data: null, message: 'Erro ao buscar itens.' }
  }
}

export async function createCategoryAction(name: string) {
  const { token } = await auth()
  if (!token)
    return { success: false, category: null, message: 'Não autenticado' }

  try {
    const res = await createCategory(token, { name })
    revalidatePath('/items')
    return { success: true, category: res.category, message: null }
  } catch (err: unknown) {
    console.error('[createCategoryAction error]:', err)
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao criar categoria.'
    )
    return { success: false, category: null, message: errorMessage }
  }
}

export async function createItemAction(data: FormData) {
  const { token } = await auth()

  if (!token) {
    return { success: false, message: 'Não autenticado' }
  }

  const name = data.get('name') as string
  const description = data.get('description') as string | undefined
  const rawCategoryId = data.get('categoryId') as string | undefined
  const categoryId =
    rawCategoryId === '' || rawCategoryId === 'null' ? undefined : rawCategoryId
  const quantity = data.get('quantity') as string | undefined
  const rawValue = data.get('value') as string | undefined
  const value = rawValue ? Number(rawValue.replace(/\D/g, '')) / 100 : 0

  const unitOfMeasure = ((data.get('unitOfMeasure') as string) || 'UN').trim()
  const rawMinQty = (data.get('minQuantity') as string | null)?.trim()
  const rawIdealQty = (data.get('idealQuantity') as string | null)?.trim()
  const requiresExpiration = data.get('requiresExpiration') === 'true'
  const initialBrandName = (
    data.get('initialBrandName') as string | null
  )?.trim()
  const initialEan = (data.get('initialEan') as string | null)?.trim()
  const initialSku = (data.get('initialSku') as string | null)?.trim()

  try {
    const created = await createItem(token, {
      name,
      description,
      categoryId,
      value,
      quantity: quantity ? Number(quantity) : 0,
      unitOfMeasure: unitOfMeasure || 'UN',
      minQuantity:
        rawMinQty && !Number.isNaN(Number(rawMinQty))
          ? Number(rawMinQty)
          : null,
      idealQuantity:
        rawIdealQty && !Number.isNaN(Number(rawIdealQty))
          ? Number(rawIdealQty)
          : null,
      requiresExpiration,
      initialBrandName: initialBrandName || undefined,
      initialEan: initialEan || null,
      initialSku: initialSku || null,
    })

    const rawImageDataUrl = (data.get('imageDataUrl') as string | null)?.trim()
    let imageWarning: string | null = null
    if (rawImageDataUrl && created?.itemId) {
      try {
        await updateItemImage(token, created.itemId, rawImageDataUrl)
      } catch (imgErr) {
        imageWarning = await extractErrorMessage(
          imgErr,
          'Item criado, mas houve erro ao salvar a foto.'
        )
      }
    }

    revalidatePath('/items')
    revalidatePath('/stock-requests')
    revalidatePath('/transactions')

    return {
      success: true,
      message: imageWarning,
    }
  } catch (err: unknown) {
    console.error('[createItemAction error]:', err)
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao criar item no catálogo.'
    )
    return { success: false, message: errorMessage }
  }
}

export async function updateItemAction(data: FormData) {
  const { token } = await auth()

  if (!token) {
    return { success: false, message: 'Não autenticado' }
  }

  const id = data.get('id') as string
  const name = data.get('name') as string
  const description = data.get('description') as string | undefined
  const rawCategoryId = data.get('categoryId') as string | undefined
  const categoryId =
    rawCategoryId === '' || rawCategoryId === 'null' ? null : rawCategoryId
  const quantity = data.get('quantity') as string | undefined
  const rawValue = data.get('value') as string | undefined
  const value =
    rawValue !== undefined && rawValue !== ''
      ? Number(rawValue.replace(/\D/g, '')) / 100
      : undefined

  const unitOfMeasure = (data.get('unitOfMeasure') as string | null)?.trim()
  const rawMinQty = (data.get('minQuantity') as string | null)?.trim()
  const rawIdealQty = (data.get('idealQuantity') as string | null)?.trim()
  const requiresExpiration = data.get('requiresExpiration') === 'true'
  const rawActive = data.get('active') as string | null
  const active =
    rawActive === 'true' ? true : rawActive === 'false' ? false : undefined

  try {
    await updateItem(token, {
      id,
      name,
      description,
      categoryId,
      value,
      quantity:
        quantity !== undefined && quantity !== ''
          ? Number(quantity)
          : undefined,
      unitOfMeasure: unitOfMeasure || undefined,
      minQuantity:
        rawMinQty === '' || rawMinQty === null || rawMinQty === undefined
          ? null
          : Number(rawMinQty),
      idealQuantity:
        rawIdealQty === '' || rawIdealQty === null || rawIdealQty === undefined
          ? null
          : Number(rawIdealQty),
      requiresExpiration,
      ...(active !== undefined ? { active } : {}),
    })

    revalidatePath('/items')
    revalidatePath('/stock-requests')
    revalidatePath('/transactions')

    return { success: true, message: null }
  } catch (err: unknown) {
    console.error('[updateItemAction error]:', err)
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao atualizar item no catálogo.'
    )
    return { success: false, message: errorMessage }
  }
}

export async function updateItemImageAction(
  itemId: string,
  imageDataUrl: string | null
) {
  const { token } = await auth()
  if (!token) {
    return { success: false, data: null, message: 'Não autenticado' }
  }

  try {
    const res = await updateItemImage(token, itemId, imageDataUrl)
    revalidatePath('/items')
    revalidatePath('/stock-requests')
    revalidatePath('/transactions')
    return { success: true, data: res, message: null }
  } catch (err: unknown) {
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao atualizar a foto do item.'
    )
    return { success: false, data: null, message: errorMessage }
  }
}

export async function toggleItemActiveAction(id: string, active: boolean) {
  const { token } = await auth()
  if (!token) {
    return { success: false, message: 'Não autenticado' }
  }

  try {
    await updateItem(token, { id, active })
    revalidatePath('/items')
    revalidatePath('/transactions')
    revalidatePath('/reports')
    revalidatePath('/stock-audit')
    return { success: true, message: null }
  } catch (err: unknown) {
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao alterar status do item.'
    )
    return { success: false, message: errorMessage }
  }
}

export async function fetchItemKitAction(itemId: string) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getItemKit(token, itemId)
    return { success: true, data, message: null }
  } catch (err: unknown) {
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao carregar composição do Kit/Combo.'
    )
    return { success: false, data: null, message: errorMessage }
  }
}

export async function updateItemKitAction(
  itemId: string,
  body: {
    isKit: boolean
    components: { componentItemId: string; quantity: number }[]
  }
) {
  const { token } = await auth()
  if (!token) return { success: false, message: 'Não autenticado' }

  try {
    await updateItemKit(token, itemId, body)
    revalidatePath('/items')
    revalidatePath('/transactions')
    return { success: true, message: null }
  } catch (err: unknown) {
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao salvar composição do Kit/Combo.'
    )
    return { success: false, message: errorMessage }
  }
}

export async function fetchItemHistoryAction(
  itemId: string,
  params?: {
    unitId?: string | null
    startDate?: string | null
    endDate?: string | null
    includeAdjustments?: boolean
    nature?:
      | 'ALL'
      | 'ENTRY'
      | 'EXIT_INTERNAL'
      | 'EXIT_SALE'
      | 'TRANSFER'
      | 'DISCARD'
      | 'ADJUSTMENT'
  }
) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getItemHistory(token, itemId, params)
    return { success: true, data, message: null }
  } catch (err: unknown) {
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao carregar histórico do item.'
    )
    return { success: false, data: null, message: errorMessage }
  }
}

export async function fetchItemBatchesAction(
  itemId: string,
  params?: { unitId?: string | null; includeEmpty?: boolean }
) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getItemBatches(token, itemId, params)
    return { success: true, data, message: null }
  } catch (err: unknown) {
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao carregar marcas e lotes do item.'
    )
    return { success: false, data: null, message: errorMessage }
  }
}

export async function createItemVariantAction(
  itemId: string,
  body: {
    brandName: string
    sku?: string | null
    ean?: string | null
    ncm?: string | null
  }
) {
  const { token } = await auth()
  if (!token)
    return { success: false, variant: null, message: 'Não autenticado' }

  try {
    const res = await createItemVariant(token, itemId, body)
    revalidatePath('/items')
    return { success: true, variant: res.variant, message: null }
  } catch (err: unknown) {
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao cadastrar marca/sub-item.'
    )
    return { success: false, variant: null, message: errorMessage }
  }
}

export async function updateItemVariantAction(
  itemId: string,
  variantId: string,
  body: {
    brandName?: string
    sku?: string | null
    ean?: string | null
    ncm?: string | null
  }
) {
  const { token } = await auth()
  if (!token) return { success: false, message: 'Não autenticado' }

  try {
    await updateItemVariant(token, itemId, variantId, body)
    revalidatePath('/items')
    return { success: true, message: null }
  } catch (err: unknown) {
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao atualizar marca/sub-item.'
    )
    return { success: false, message: errorMessage }
  }
}

export async function deleteItemVariantAction(
  itemId: string,
  variantId: string
) {
  const { token } = await auth()
  if (!token) return { success: false, message: 'Não autenticado' }

  try {
    await deleteItemVariant(token, itemId, variantId)
    revalidatePath('/items')
    return { success: true, message: null }
  } catch (err: unknown) {
    const errorMessage = await extractErrorMessage(
      err,
      'Erro ao remover marca/sub-item.'
    )
    return { success: false, message: errorMessage }
  }
}

// --- Suppliers Actions ---

export async function fetchSuppliersAction(search?: string | null) {
  const { token } = await auth()
  if (!token)
    return { success: false, suppliers: [], message: 'Não autenticado' }

  try {
    const res = await getSuppliers(token, search)
    return { success: true, suppliers: res.suppliers, message: null }
  } catch (err: unknown) {
    return {
      success: false,
      suppliers: [],
      message: await extractErrorMessage(err, 'Erro ao carregar fornecedores.'),
    }
  }
}

export async function createSupplierAction(body: {
  cnpj: string
  legalName: string
  tradeName?: string | null
  phone?: string | null
  email?: string | null
  city?: string | null
  state?: string | null
  notes?: string | null
}) {
  const { token } = await auth()
  if (!token) return { success: false, message: 'Não autenticado' }

  try {
    await createSupplier(token, body)
    revalidatePath('/items')
    return { success: true, message: null }
  } catch (err: unknown) {
    return {
      success: false,
      message: await extractErrorMessage(err, 'Erro ao cadastrar fornecedor.'),
    }
  }
}

export async function updateSupplierAction(
  id: string,
  body: {
    legalName?: string
    tradeName?: string | null
    phone?: string | null
    email?: string | null
    city?: string | null
    state?: string | null
    notes?: string | null
  }
) {
  const { token } = await auth()
  if (!token) return { success: false, message: 'Não autenticado' }

  try {
    await updateSupplier(token, id, body)
    revalidatePath('/items')
    return { success: true, message: null }
  } catch (err: unknown) {
    return {
      success: false,
      message: await extractErrorMessage(err, 'Erro ao atualizar fornecedor.'),
    }
  }
}

export async function deleteSupplierAction(id: string) {
  const { token } = await auth()
  if (!token) return { success: false, message: 'Não autenticado' }

  try {
    await deleteSupplier(token, id)
    revalidatePath('/items')
    return { success: true, message: null }
  } catch (err: unknown) {
    return {
      success: false,
      message: await extractErrorMessage(err, 'Erro ao remover fornecedor.'),
    }
  }
}

export async function fetchSupplierItemsAction(supplierId: string) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getSupplierItems(token, supplierId)
    return { success: true, data, message: null }
  } catch (err: unknown) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(
        err,
        'Erro ao carregar itens e compras do fornecedor.'
      ),
    }
  }
}

// --- Partners (Conveniados) Actions ---

export async function fetchPartnersAction(search?: string | null) {
  const { token } = await auth()
  if (!token)
    return { success: false, partners: [], message: 'Não autenticado' }

  try {
    const res = await getPartners(token, search)
    return { success: true, partners: res.partners, message: null }
  } catch (err: unknown) {
    return {
      success: false,
      partners: [],
      message: await extractErrorMessage(err, 'Erro ao carregar conveniados.'),
    }
  }
}

export async function createPartnerAction(body: {
  name: string
  document?: string | null
  phone?: string | null
  email?: string | null
  defaultMarkupPercent: number
  notes?: string | null
}) {
  const { token } = await auth()
  if (!token) return { success: false, message: 'Não autenticado' }

  try {
    await createPartner(token, body)
    revalidatePath('/items')
    revalidatePath('/transactions')
    return { success: true, message: null }
  } catch (err: unknown) {
    return {
      success: false,
      message: await extractErrorMessage(err, 'Erro ao cadastrar conveniado.'),
    }
  }
}

export async function updatePartnerAction(
  id: string,
  body: {
    name?: string
    document?: string | null
    phone?: string | null
    email?: string | null
    defaultMarkupPercent?: number
    notes?: string | null
  }
) {
  const { token } = await auth()
  if (!token) return { success: false, message: 'Não autenticado' }

  try {
    await updatePartner(token, id, body)
    revalidatePath('/items')
    revalidatePath('/transactions')
    return { success: true, message: null }
  } catch (err: unknown) {
    return {
      success: false,
      message: await extractErrorMessage(err, 'Erro ao atualizar conveniado.'),
    }
  }
}

export async function deletePartnerAction(id: string) {
  const { token } = await auth()
  if (!token) return { success: false, message: 'Não autenticado' }

  try {
    await deletePartner(token, id)
    revalidatePath('/items')
    revalidatePath('/transactions')
    return { success: true, message: null }
  } catch (err: unknown) {
    return {
      success: false,
      message: await extractErrorMessage(err, 'Erro ao remover conveniado.'),
    }
  }
}

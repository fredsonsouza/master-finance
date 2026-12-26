import { api } from './api-client'

interface CreateItemRequest {
  name: string
  description?: string
  value?: number
  categoryId?: string | null
  sectorId?: string | null
  quantity?: number
  unitOfMeasure?: string
  minQuantity?: number | null
  idealQuantity?: number | null
  requiresExpiration?: boolean
  initialBrandName?: string
  initialEan?: string | null
  initialSku?: string | null
}

export async function createItem(token: string, data: CreateItemRequest) {
  return api
    .post('items', {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      json: data,
    })
    .json<{ itemId: string }>()
}

export async function updateItemImage(
  token: string,
  itemId: string,
  imageDataUrl: string | null
) {
  return api
    .patch(`items/${encodeURIComponent(itemId)}/image`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      json: { imageDataUrl },
    })
    .json<{
      itemId: string
      hasImage: boolean
      imageUpdatedAt: string | null
      sizeBytes: number | null
    }>()
}

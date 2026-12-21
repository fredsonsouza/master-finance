import { api } from './api-client'

interface UpdateItemRequest {
  id: string
  name?: string
  description?: string
  value?: number
  categoryId?: string | null
  sectorId?: string | null
  quantity?: number
  unitOfMeasure?: string
  minQuantity?: number | null
  idealQuantity?: number | null
  requiresExpiration?: boolean
  active?: boolean
}

export async function updateItem(token: string, data: UpdateItemRequest) {
  const { id, ...body } = data

  await api.put(`items/${id}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    json: body,
  })
}

'use server'

import { auth } from '@/auth/auth'
import { deleteEvaluation } from '@/http/delete-evaluation'
import { getEvaluations } from '@/http/get-evaluations'
import { updateEvaluation } from '@/http/update-evaluation'
import { hasPermission } from '@/lib/permissions'
import { revalidatePath } from 'next/cache'

export async function fetchEvaluationsAction(params?: {
  sellerId?: string | null
  unitId?: string | null
  departmentId?: string | null
  excludeSeparateDepts?: boolean
  podiumUnitId?: string | null
  podiumDepartmentId?: string | null
  podiumExcludeSeparateDepts?: boolean
  podiumMonth?: string | null
  startDate?: string | null
  endDate?: string | null
  page?: number
  perPage?: number
  includePodium?: boolean
}) {
  const { token } = await auth()
  if (!token) return { success: false, data: null, message: 'Não autenticado' }

  try {
    const data = await getEvaluations(token, params)
    return { success: true, data, message: null }
  } catch (err: unknown) {
    return { success: false, data: null, message: 'Erro ao buscar avaliações.' }
  }
}

export async function deleteEvaluationAction(id: string) {
  const { token, user } = await auth()
  if (!token || !hasPermission(user, 'evaluations:manage')) {
    return {
      success: false,
      message: 'Você não tem permissão para excluir avaliações.',
    }
  }

  try {
    await deleteEvaluation(token, id)
    revalidatePath('/evaluations')
    return { success: true, message: null }
  } catch (err: unknown) {
    return { success: false, message: 'Erro ao excluir avaliação.' }
  }
}

export async function updateEvaluationAction(
  id: string,
  data: {
    rating?: 'EXCELLENT' | 'GOOD' | 'REGULAR' | 'BAD'
    presetComment?: string | null
    observation?: string | null
  }
) {
  const { token, user } = await auth()
  if (!token || !hasPermission(user, 'evaluations:manage')) {
    return {
      success: false,
      message: 'Você não tem permissão para editar avaliações.',
    }
  }

  try {
    await updateEvaluation(token, id, data)
    revalidatePath('/evaluations')
    return { success: true, message: null }
  } catch (err: unknown) {
    return { success: false, message: 'Erro ao atualizar avaliação.' }
  }
}

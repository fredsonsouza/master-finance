'use server'

import { auth } from '@/auth/auth'
import {
  markStockAlertsRead,
  unmarkStockAlertsRead,
} from '@/http/stock-inventory'

async function extractErrorMessage(err: unknown, fallback: string) {
  if (err && typeof err === 'object' && 'response' in err) {
    try {
      const json = await (err as { response: Response }).response.clone().json()
      if (json?.message) return String(json.message)
    } catch {}
  }
  return fallback
}

export async function markStockAlertsReadAction(keys: string[]) {
  const { token } = await auth()
  try {
    const data = await markStockAlertsRead(token, keys)
    return { success: true, data, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(
        err,
        'Não foi possível marcar a notificação como lida.'
      ),
    }
  }
}

export async function unmarkStockAlertsReadAction(payload: {
  keys?: string[]
  all?: boolean
}) {
  const { token } = await auth()
  try {
    const data = await unmarkStockAlertsRead(token, payload)
    return { success: true, data, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(
        err,
        'Não foi possível restaurar a notificação.'
      ),
    }
  }
}

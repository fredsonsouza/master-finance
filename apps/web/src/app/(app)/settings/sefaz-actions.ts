'use server'

import { auth } from '@/auth/auth'
import {
  type SefazEnvironment,
  createSefazCertificate,
  deleteSefazCertificate,
  getSefazCertificates,
  syncSefazCertificate,
  updateSefazCertificate,
} from '@/http/sefaz'
import { revalidatePath } from 'next/cache'

async function extractErrorMessage(err: unknown, fallback: string) {
  if (err && typeof err === 'object' && 'response' in err) {
    try {
      const json = await (err as any).response.clone().json()
      if (json?.message) return String(json.message)
    } catch {}
  }
  return fallback
}

export async function refreshSefazCertificatesAction() {
  const { token } = await auth()
  try {
    const data = await getSefazCertificates(token)
    return { success: true, data, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(
        err,
        'Erro ao carregar certificados digitais.'
      ),
    }
  }
}

export async function createOrRenewSefazCertificateAction(payload: {
  pfxBase64: string
  password: string
  label?: string | null
  ufCode: string
  environment: SefazEnvironment
  defaultUnitId?: string | null
  autoSyncEnabled: boolean
  syncIntervalMinutes: number
  renewIfExists: boolean
}) {
  const { token } = await auth()
  try {
    const res = await createSefazCertificate(token, payload)
    revalidatePath('/settings')
    revalidatePath('/nfe-inbox')
    return { success: true, data: res, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(
        err,
        'Erro ao cadastrar Certificado Digital A1.'
      ),
    }
  }
}

export async function updateSefazCertificateAction(
  id: string,
  payload: {
    label?: string | null
    ufCode?: string
    environment?: SefazEnvironment
    defaultUnitId?: string | null
    autoSyncEnabled?: boolean
    syncIntervalMinutes?: number
    active?: boolean
  }
) {
  const { token } = await auth()
  try {
    await updateSefazCertificate(token, id, payload)
    revalidatePath('/settings')
    revalidatePath('/nfe-inbox')
    return { success: true, message: null }
  } catch (err) {
    return {
      success: false,
      message: await extractErrorMessage(
        err,
        'Erro ao atualizar configurações do certificado.'
      ),
    }
  }
}

export async function deleteSefazCertificateAction(id: string) {
  const { token } = await auth()
  try {
    await deleteSefazCertificate(token, id)
    revalidatePath('/settings')
    revalidatePath('/nfe-inbox')
    return { success: true, message: null }
  } catch (err) {
    return {
      success: false,
      message: await extractErrorMessage(err, 'Erro ao remover certificado.'),
    }
  }
}

export async function syncSefazCertificateAction(id: string) {
  const { token } = await auth()
  try {
    const res = await syncSefazCertificate(token, id)
    revalidatePath('/settings')
    revalidatePath('/nfe-inbox')
    return { success: true, data: res, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(
        err,
        'Erro ao sincronizar NF-es com a SEFAZ.'
      ),
    }
  }
}

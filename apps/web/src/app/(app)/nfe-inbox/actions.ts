'use server'

import { auth } from '@/auth/auth'
import {
  type SefazInboxStatus,
  discardSefazDocument,
  fetchSefazInvoiceByKey,
  getSefazCertificates,
  getSefazInbox,
  manifestSefazScience,
  prepareSefazImport,
  restoreSefazDocument,
  syncSefazCertificate,
  updateSefazDocumentNotes,
  updateSefazInternmentStatus,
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

export async function loadSefazInboxAction(params?: {
  certificateId?: string
  status?: 'ALL' | SefazInboxStatus
  search?: string
  startDate?: string
  endDate?: string
  page?: number
  perPage?: number
}) {
  const { token } = await auth()
  try {
    const [inbox, certs] = await Promise.all([
      getSefazInbox(token, params),
      getSefazCertificates(token),
    ])
    return {
      success: true,
      inbox,
      certificates: certs.certificates,
      message: null,
    }
  } catch (err) {
    return {
      success: false,
      inbox: null,
      certificates: null,
      message: await extractErrorMessage(
        err,
        'Erro ao carregar Caixa de Entrada de NF-es.'
      ),
    }
  }
}

export async function syncCertificateFromInboxAction(certificateId: string) {
  const { token } = await auth()
  try {
    const data = await syncSefazCertificate(token, certificateId)
    revalidatePath('/nfe-inbox')
    return { success: true, data, message: null }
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

export async function fetchInvoiceByKeyAction(
  certificateId: string,
  accessKey: string,
  sendScienceIfNeeded: boolean
) {
  const { token } = await auth()
  try {
    const data = await fetchSefazInvoiceByKey(token, certificateId, {
      accessKey,
      sendScienceIfNeeded,
    })
    revalidatePath('/nfe-inbox')
    return { success: true, data, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(
        err,
        'Erro ao consultar NF-e por chave de acesso.'
      ),
    }
  }
}

export async function manifestScienceAction(documentId: string) {
  const { token } = await auth()
  try {
    const data = await manifestSefazScience(token, documentId)
    revalidatePath('/nfe-inbox')
    return { success: true, data, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(
        err,
        'Erro ao enviar Ciência da Operação / baixar XML.'
      ),
    }
  }
}

export async function prepareInboxImportAction(documentId: string) {
  const { token } = await auth()
  try {
    const data = await prepareSefazImport(token, documentId)
    return { success: true, data, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(
        err,
        'Erro ao preparar XML para importação no estoque.'
      ),
    }
  }
}

export async function discardInboxDocumentAction(
  documentId: string,
  reason: string
) {
  const { token } = await auth()
  try {
    await discardSefazDocument(token, documentId, reason)
    revalidatePath('/nfe-inbox')
    return { success: true, message: null }
  } catch (err) {
    return {
      success: false,
      message: await extractErrorMessage(err, 'Erro ao descartar NF-e.'),
    }
  }
}

export async function restoreInboxDocumentAction(documentId: string) {
  const { token } = await auth()
  try {
    await restoreSefazDocument(token, documentId)
    revalidatePath('/nfe-inbox')
    return { success: true, message: null }
  } catch (err) {
    return {
      success: false,
      message: await extractErrorMessage(err, 'Erro ao restaurar NF-e.'),
    }
  }
}

export async function updateInboxDocumentNotesAction(
  documentId: string,
  notes: string | null
) {
  const { token } = await auth()
  try {
    const data = await updateSefazDocumentNotes(token, documentId, notes)
    revalidatePath('/nfe-inbox')
    return { success: true, data, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(
        err,
        'Erro ao salvar observação da NF-e.'
      ),
    }
  }
}

export async function updateInboxInternmentAction(
  documentId: string,
  status: 'PENDING' | 'CONFIRMED' | 'NOT_FOUND'
) {
  const { token } = await auth()
  try {
    const data = await updateSefazInternmentStatus(token, documentId, status)
    revalidatePath('/nfe-inbox')
    return { success: true, data, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(
        err,
        'Erro ao atualizar status de internamento.'
      ),
    }
  }
}

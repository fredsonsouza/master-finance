'use server'

import { auth } from '@/auth/auth'
import {
  type SefazInboxStatus,
  type SefazTagColor,
  createSefazTag,
  deleteSefazTag,
  discardSefazDocument,
  fetchSefazInvoiceByKey,
  getSefazCertificates,
  getSefazInbox,
  getSefazTags,
  manifestSefazScience,
  prepareSefazImport,
  restoreSefazDocument,
  setSefazDocumentTag,
  syncSefazCertificate,
  updateSefazDocumentNotes,
  updateSefazInternmentStatus,
  updateSefazTag,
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
  tagId?: string
  status?: 'ALL' | SefazInboxStatus
  search?: string
  startDate?: string
  endDate?: string
  page?: number
  perPage?: number
}) {
  const { token } = await auth()
  try {
    const [inbox, certs, tagsRes] = await Promise.all([
      getSefazInbox(token, params),
      getSefazCertificates(token),
      getSefazTags(token).catch(() => ({ tags: [] })),
    ])
    return {
      success: true,
      inbox,
      certificates: certs.certificates,
      tags: tagsRes.tags,
      message: null,
    }
  } catch (err) {
    return {
      success: false,
      inbox: null,
      certificates: null,
      tags: null,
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

export async function createSefazTagAction(payload: {
  name: string
  color: SefazTagColor
}) {
  const { token } = await auth()
  try {
    const data = await createSefazTag(token, payload)
    revalidatePath('/nfe-inbox')
    return { success: true, tag: data.tag, message: null }
  } catch (err) {
    return {
      success: false,
      tag: null,
      message: await extractErrorMessage(err, 'Erro ao criar tag.'),
    }
  }
}

export async function updateSefazTagAction(
  id: string,
  payload: { name?: string; color?: SefazTagColor; active?: boolean }
) {
  const { token } = await auth()
  try {
    const data = await updateSefazTag(token, id, payload)
    revalidatePath('/nfe-inbox')
    return { success: true, tag: data.tag, message: null }
  } catch (err) {
    return {
      success: false,
      tag: null,
      message: await extractErrorMessage(err, 'Erro ao atualizar tag.'),
    }
  }
}

export async function deleteSefazTagAction(id: string) {
  const { token } = await auth()
  try {
    await deleteSefazTag(token, id)
    revalidatePath('/nfe-inbox')
    return { success: true, message: null }
  } catch (err) {
    return {
      success: false,
      message: await extractErrorMessage(err, 'Erro ao excluir tag.'),
    }
  }
}

export async function setInboxDocumentTagAction(
  documentId: string,
  tagId: string | null
) {
  const { token } = await auth()
  try {
    const data = await setSefazDocumentTag(token, documentId, tagId)
    revalidatePath('/nfe-inbox')
    return { success: true, data, message: null }
  } catch (err) {
    return {
      success: false,
      data: null,
      message: await extractErrorMessage(err, 'Erro ao atualizar tag da NF-e.'),
    }
  }
}

import { api } from './api-client'
import type { ParseNfeResponse } from './stock-inventory'

export type SefazEnvironment = 'PRODUCTION' | 'HOMOLOGATION'
export type SefazInboxStatus =
  | 'PENDING_XML'
  | 'READY_TO_IMPORT'
  | 'IMPORTED'
  | 'DISCARDED'
  | 'CANCELLED'

export interface SefazSyncLogEntry {
  id: string
  triggeredBy: 'AUTO' | 'MANUAL'
  cStat: string
  xMotivo: string
  ultNsu: string | null
  maxNsu: string | null
  documentsProcessed: number
  newInvoicesCount: number
  createdAt: string
}

export interface FiscalCertificateItem {
  id: string
  cnpj: string
  label: string | null
  companyName: string
  ufCode: string
  environment: SefazEnvironment
  defaultUnitId: string | null
  defaultUnitName: string | null
  serialNumber: string | null
  issuer: string | null
  validFrom: string
  validUntil: string
  isExpired: boolean
  expiringSoon: boolean
  daysUntilExpiry: number
  lastNsu: string
  maxNsu: string | null
  lastSyncAt: string | null
  nextAllowedSyncAt: string | null
  lastSyncStatus: string | null
  lastSyncMessage: string | null
  autoSyncEnabled: boolean
  syncIntervalMinutes: number
  autoManifestScience: boolean
  active: boolean
  readyCount: number
  pendingXmlCount: number
  recentLogs: SefazSyncLogEntry[]
}

export interface SefazCertificatesResponse {
  encryptionKeyConfigured: boolean
  certificates: FiscalCertificateItem[]
}

export type SefazInternmentStatus =
  | 'NOT_APPLICABLE'
  | 'PENDING'
  | 'CONFIRMED'
  | 'NOT_FOUND'

export type SefazTagColor =
  | 'emerald'
  | 'amber'
  | 'slate'
  | 'rose'
  | 'blue'
  | 'violet'
  | 'sky'
  | 'teal'
  | 'orange'

export interface SefazTagItem {
  id: string
  name: string
  color: string
  sortOrder: number
  active: boolean
  documentsCount: number
}

export interface SefazInboxDocumentItem {
  id: string
  accessKey: string
  nsu: string | null
  schemaType: 'RES_NFE' | 'PROC_NFE'
  invoiceNumber: string | null
  series: string | null
  issuedAt: string | null
  supplierCnpj: string
  supplierName: string
  totalValue: number
  nfeSituation: 'AUTHORIZED' | 'CANCELLED' | 'DENIED'
  manifestationStatus: 'NONE' | 'SCIENCE_SENT' | 'CONFIRMED'
  inboxStatus: SefazInboxStatus
  hasXml: boolean
  notes: string | null
  hasNotes: boolean
  isInterstate: boolean
  internmentStatus: SefazInternmentStatus
  internmentCheckedAt: string | null
  tag: {
    id: string
    name: string
    color: string
  } | null
  discardReason: string | null
  discardedAt: string | null
  certificate: {
    id: string
    cnpj: string
    label: string | null
    companyName: string
    defaultUnitId: string | null
    defaultUnitName: string | null
  }
  importedMovement: {
    id: string
    code: string
    date: string
  } | null
  createdAt: string
}

export interface SefazInboxResponse {
  summary: {
    readyCount: number
    pendingXmlCount: number
    importedCount: number
    discardedCount: number
    cancelledCount: number
    totalCount: number
  }
  pagination: {
    page: number
    perPage: number
    totalCount: number
    totalPages: number
  }
  documents: SefazInboxDocumentItem[]
}

export interface SefazSyncResult {
  certificateId: string
  cnpj: string
  cStat: string
  xMotivo: string
  ultNsu: string
  maxNsu: string | null
  documentsProcessed: number
  newInvoicesCount: number
  updatedInvoicesCount: number
  nextAllowedSyncAt: string | null
  reachedEnd: boolean
  throttledBy656: boolean
}

export interface PrepareSefazImportResponse extends ParseNfeResponse {
  defaultUnitId: string | null
}

export async function getSefazCertificates(token: string) {
  return api
    .get('sefaz/certificates', {
      headers: { Authorization: `Bearer ${token}` },
      next: { revalidate: 0 },
    })
    .json<SefazCertificatesResponse>()
}

export async function createSefazCertificate(
  token: string,
  payload: {
    pfxBase64: string
    password: string
    label?: string | null
    ufCode: string
    environment: SefazEnvironment
    defaultUnitId?: string | null
    autoSyncEnabled?: boolean
    syncIntervalMinutes?: number
    renewIfExists?: boolean
  }
) {
  return api
    .post('sefaz/certificates', {
      headers: { Authorization: `Bearer ${token}` },
      json: payload,
    })
    .json<{
      id: string
      cnpj: string
      companyName: string
      validUntil: string
      renewed: boolean
    }>()
}

export async function updateSefazCertificate(
  token: string,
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
  return api
    .patch(`sefaz/certificates/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
      json: payload,
    })
    .json<{ id: string }>()
}

export async function deleteSefazCertificate(token: string, id: string) {
  await api.delete(`sefaz/certificates/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export async function syncSefazCertificate(token: string, id: string) {
  return api
    .post(`sefaz/certificates/${id}/sync`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 60_000,
    })
    .json<SefazSyncResult>()
}

export async function fetchSefazInvoiceByKey(
  token: string,
  certificateId: string,
  payload: { accessKey: string; sendScienceIfNeeded: boolean }
) {
  return api
    .post(`sefaz/certificates/${certificateId}/fetch-by-key`, {
      headers: { Authorization: `Bearer ${token}` },
      json: payload,
      timeout: 60_000,
    })
    .json<{
      cStat: string
      xMotivo: string
      documentId: string | null
      xmlAvailable: boolean
      message: string
    }>()
}

export async function getSefazInbox(
  token: string,
  params?: {
    certificateId?: string
    tagId?: string
    status?: 'ALL' | SefazInboxStatus
    search?: string
    startDate?: string
    endDate?: string
    page?: number
    perPage?: number
  }
) {
  const searchParams: Record<string, string | number> = {}
  if (params?.certificateId) searchParams.certificateId = params.certificateId
  if (params?.tagId) searchParams.tagId = params.tagId
  if (params?.status) searchParams.status = params.status
  if (params?.search) searchParams.search = params.search
  if (params?.startDate) searchParams.startDate = params.startDate
  if (params?.endDate) searchParams.endDate = params.endDate
  if (params?.page) searchParams.page = params.page
  if (params?.perPage) searchParams.perPage = params.perPage

  return api
    .get('sefaz/inbox', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams,
      next: { revalidate: 0 },
    })
    .json<SefazInboxResponse>()
}

export async function manifestSefazScience(token: string, documentId: string) {
  return api
    .post(`sefaz/inbox/${documentId}/manifest-science`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 60_000,
    })
    .json<{
      documentId: string
      manifestationStatus: 'NONE' | 'SCIENCE_SENT' | 'CONFIRMED'
      inboxStatus: SefazInboxStatus
      xmlAvailable: boolean
      message: string
    }>()
}

export async function prepareSefazImport(token: string, documentId: string) {
  return api
    .post(`sefaz/inbox/${documentId}/prepare-import`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    .json<PrepareSefazImportResponse>()
}

export async function discardSefazDocument(
  token: string,
  documentId: string,
  reason: string
) {
  return api
    .patch(`sefaz/inbox/${documentId}/discard`, {
      headers: { Authorization: `Bearer ${token}` },
      json: { reason },
    })
    .json<{ id: string; inboxStatus: string }>()
}

export async function restoreSefazDocument(token: string, documentId: string) {
  return api
    .patch(`sefaz/inbox/${documentId}/restore`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    .json<{ id: string; inboxStatus: string }>()
}

export async function updateSefazDocumentNotes(
  token: string,
  documentId: string,
  notes: string | null
) {
  return api
    .patch(`sefaz/inbox/${documentId}/notes`, {
      headers: { Authorization: `Bearer ${token}` },
      json: { notes },
    })
    .json<{ id: string; notes: string | null; hasNotes: boolean }>()
}

export async function updateSefazInternmentStatus(
  token: string,
  documentId: string,
  status: 'PENDING' | 'CONFIRMED' | 'NOT_FOUND'
) {
  return api
    .patch(`sefaz/inbox/${documentId}/internment`, {
      headers: { Authorization: `Bearer ${token}` },
      json: { status },
    })
    .json<{
      id: string
      internmentStatus: SefazInternmentStatus
      internmentCheckedAt: string
    }>()
}

export async function getSefazTags(token: string) {
  return api
    .get('sefaz/tags', {
      headers: { Authorization: `Bearer ${token}` },
      next: { revalidate: 0 },
    })
    .json<{ tags: SefazTagItem[] }>()
}

export async function createSefazTag(
  token: string,
  payload: { name: string; color: SefazTagColor }
) {
  return api
    .post('sefaz/tags', {
      headers: { Authorization: `Bearer ${token}` },
      json: payload,
    })
    .json<{ tag: SefazTagItem }>()
}

export async function updateSefazTag(
  token: string,
  id: string,
  payload: { name?: string; color?: SefazTagColor; active?: boolean }
) {
  return api
    .patch(`sefaz/tags/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
      json: payload,
    })
    .json<{ tag: SefazTagItem }>()
}

export async function deleteSefazTag(token: string, id: string) {
  return api
    .delete(`sefaz/tags/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    .json<{ success: boolean }>()
}

export async function setSefazDocumentTag(
  token: string,
  documentId: string,
  tagId: string | null
) {
  return api
    .patch(`sefaz/inbox/${documentId}/tag`, {
      headers: { Authorization: `Bearer ${token}` },
      json: { tagId },
    })
    .json<{
      id: string
      tag: { id: string; name: string; color: string } | null
    }>()
}

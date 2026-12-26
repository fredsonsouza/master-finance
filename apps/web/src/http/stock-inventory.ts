import { api } from './api-client'

export type ExpirationStatus =
  | 'NO_EXPIRATION'
  | 'EXPIRED'
  | 'EXPIRING_SOON'
  | 'OK'

export interface StockBatchInfo {
  id: string
  variantId: string
  unitId: string
  unitName: string
  batchNumber: string | null
  manufacturedAt: string | null
  expirationDate: string | null
  unitCost: number
  initialQuantity: number
  currentQuantity: number
  notes: string | null
  expirationStatus: ExpirationStatus
  daysUntilExpiration: number | null
  createdAt: string
}

export interface ItemVariantWithBatches {
  id: string
  brandName: string
  sku: string | null
  ean: string | null
  ncm: string | null
  active: boolean
  totalStock: number
  batches: StockBatchInfo[]
}

export interface ItemBatchesResponse {
  item: {
    id: string
    name: string
    unitOfMeasure: string
    minQuantity: number | null
    idealQuantity: number | null
    requiresExpiration: boolean
  }
  variants: ItemVariantWithBatches[]
  totalStock: number
}

export interface BarcodeLookupMatch {
  itemId: string
  itemName: string
  variantId: string
  brandName: string
  ean: string | null
  sku: string | null
}

export interface StockRequesterThirdParty {
  id: string
  name: string
  document: string | null
  phone: string | null
  notes: string | null
  unitId: string | null
  unit: {
    id: string
    name: string
  } | null
}

export interface StockRequesterInternalUser {
  id: string
  name: string
  unitId: string | null
  unitName: string | null
}

export interface StockRequestersResponse {
  thirdParties: StockRequesterThirdParty[]
  internalUsers: StockRequesterInternalUser[]
}

export interface SupplierSummary {
  id: string
  cnpj: string
  legalName: string
  tradeName: string | null
  phone: string | null
  email: string | null
  city: string | null
  state: string | null
  notes: string | null
  active: boolean
  mappedProductsCount: number
  batchesCount: number
  movementsCount: number
  createdAt: string
}

export interface SupplierItemsResponse {
  supplier: {
    id: string
    cnpj: string
    legalName: string
    tradeName: string | null
    phone: string | null
    email: string | null
    city: string | null
    state: string | null
  }
  mappedProducts: {
    id: string
    supplierProductCode: string
    supplierProductName: string | null
    supplierUnit: string | null
    conversionFactor: number
    variantId: string
    brandName: string
    itemId: string
    itemName: string
    unitOfMeasure: string
    updatedAt: string
  }[]
  purchaseHistory: {
    batchId: string
    itemId: string
    itemName: string
    unitOfMeasure: string
    brandName: string
    unitName: string
    batchNumber: string | null
    expirationDate: string | null
    initialQuantity: number
    currentQuantity: number
    unitCost: number
    totalCost: number
    nfeAccessKey: string | null
    createdAt: string
  }[]
}

export interface PartnerSummary {
  id: string
  name: string
  document: string | null
  phone: string | null
  email: string | null
  defaultMarkupPercent: number
  notes: string | null
  active: boolean
  movementsCount: number
  createdAt: string
}

export interface ParsedNfeLot {
  batchNumber: string | null
  quantity: number
  manufacturedAt: string | null
  expirationDate: string | null
  source: 'rastro' | 'regex'
}

export interface ParsedNfeItemWithSuggestion {
  nItem: number
  cProd: string
  cEAN: string | null
  xProd: string
  ncm: string | null
  cfop: string | null
  uCom: string
  qCom: number
  vUnCom: number
  vProd: number
  vDesc: number
  vFrete: number
  vIpi: number
  vOutro: number
  vItemNet: number
  netUnitCost: number
  infAdProd: string | null
  lots: ParsedNfeLot[]
  suggestedMapping: {
    source: 'supplier_map' | 'ean'
    itemId: string
    itemName: string
    unitOfMeasure: string
    variantId: string
    brandName: string
    conversionFactor: number
  } | null
  suggestedSplits?: {
    itemId: string
    itemName: string
    unitOfMeasure: string
    variantId: string
    brandName: string
    quantityPerPack: number
    costSharePercent: number
  }[]
}

export interface ParseNfeResponse {
  alreadyImported: boolean
  existingMovement: {
    id: string
    code: string
    date: string
  } | null
  existingSupplier: {
    id: string
    cnpj: string
    legalName: string
    tradeName: string | null
  } | null
  parsed: {
    accessKey: string
    invoiceNumber: string
    series: string | null
    issuedAt: string
    supplier: {
      cnpj: string
      legalName: string
      tradeName: string | null
      phone: string | null
      city: string | null
      state: string | null
    }
    totals: {
      totalProducts: number
      totalDiscount: number
      totalFreight: number
      totalInvoice: number
    }
    items: ParsedNfeItemWithSuggestion[]
  }
}

export interface ImportNfePayload {
  nfeAccessKey: string
  invoiceNumber: string
  date: string
  unitId: string
  notes?: string | null
  supplier: {
    cnpj: string
    legalName: string
    tradeName?: string | null
    phone?: string | null
    city?: string | null
    state?: string | null
  }
  items: {
    cProd: string
    xProd: string
    uCom: string
    qCom: number
    vItemNet: number
    ean?: string | null
    ncm?: string | null
    conversionFactor: number
    saveMapping: boolean
    groupKey?: string | null
    splits?: {
      variantId?: string | null
      existingItemId?: string | null
      newBrandName?: string | null
      createNewItem?: {
        name: string
        unitOfMeasure: string
        categoryId?: string | null
        requiresExpiration: boolean
        brandName: string
      } | null
      quantityPerPack: number
      costSharePercent: number
      batchNumber?: string | null
      manufacturedAt?: string | null
      expirationDate?: string | null
    }[]
    variantId?: string | null
    existingItemId?: string | null
    newBrandName?: string | null
    createNewItem?: {
      name: string
      unitOfMeasure: string
      categoryId?: string | null
      requiresExpiration: boolean
      brandName: string
    } | null
    lots: {
      batchNumber?: string | null
      quantity: number
      manufacturedAt?: string | null
      expirationDate?: string | null
    }[]
  }[]
}

export type StockOperationKind =
  | 'ENTRY_MANUAL'
  | 'ENTRY_XML'
  | 'EXIT_INTERNAL'
  | 'EXIT_SALE'
  | 'TRANSFER'
  | 'DISCARD'

export type StockDiscardReason =
  | 'EXPIRATION'
  | 'DAMAGE'
  | 'CONTAMINATION'
  | 'OTHER'

export type StockReceiptStatus = 'PENDING' | 'CONFIRMED'

export interface StockMovementLine {
  id: string
  type: 'ENTRY' | 'EXIT'
  quantity: number
  value: number
  unitCost: number | null
  markupPercent: number | null
  saleUnitPrice: number | null
  totalValue: number
  expiredOverrideConfirmed: boolean
  expiredOverrideReason: string | null
  item: {
    id: string
    name: string
    unitOfMeasure: string
  }
  variant: {
    id: string
    brandName: string
    ean: string | null
  } | null
  stockBatch: {
    id: string
    batchNumber: string | null
    manufacturedAt: string | null
    expirationDate: string | null
    unitCost: number
  } | null
}

export interface StockMovement {
  id: string
  code: string
  type: 'ENTRY' | 'EXIT'
  operationKind: StockOperationKind
  discardReason?: StockDiscardReason | null
  date: string
  month: string
  unit: {
    id: string
    name: string
  }
  destinationUnit: {
    id: string
    name: string
  } | null
  sector: {
    id: string
    name: string
  } | null
  supplier: {
    id: string
    cnpj: string
    legalName: string
    tradeName: string | null
  } | null
  partner: {
    id: string
    name: string
    defaultMarkupPercent: number
  } | null
  invoiceNumber: string | null
  nfeAccessKey: string | null
  operatorUser: {
    id: string
    name: string
  }
  requesterName: string | null
  requesterUser: {
    id: string
    name: string
  } | null
  requesterThirdParty: {
    id: string
    name: string
    document: string | null
  } | null
  receiptStatus: StockReceiptStatus
  receivedAt: string | null
  receivedByUser: {
    id: string
    name: string
  } | null
  notes: string | null
  itemsCount: number
  totalQuantity: number
  totalValue: number
  items: StockMovementLine[]
  createdAt: string
}

export interface StockMovementPagination {
  page: number
  perPage: number
  totalCount: number
  totalPages: number
}

export interface GetStockMovementsResponse {
  movements: StockMovement[]
  pagination: StockMovementPagination
}

// --- Variants & Lots ---

export async function getItemBatches(
  token: string,
  itemId: string,
  params?: { unitId?: string | null; includeEmpty?: boolean }
) {
  const searchParams: Record<string, string> = {}
  if (params?.unitId) searchParams.unitId = params.unitId
  if (params?.includeEmpty !== undefined) {
    searchParams.includeEmpty = params.includeEmpty ? 'true' : 'false'
  }

  return api
    .get(`items/${itemId}/batches`, {
      headers: { Authorization: `Bearer ${token}` },
      searchParams:
        Object.keys(searchParams).length > 0 ? searchParams : undefined,
      next: { revalidate: 0 },
    })
    .json<ItemBatchesResponse>()
}

export async function lookupStockBarcode(token: string, code: string) {
  return api
    .get('stock/lookup-barcode', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams: { code },
      next: { revalidate: 0 },
    })
    .json<{ match: BarcodeLookupMatch | null }>()
}

export async function createItemVariant(
  token: string,
  itemId: string,
  data: {
    brandName: string
    sku?: string | null
    ean?: string | null
    ncm?: string | null
  }
) {
  return api
    .post(`items/${itemId}/variants`, {
      headers: { Authorization: `Bearer ${token}` },
      json: data,
    })
    .json<{
      variant: {
        id: string
        itemId: string
        brandName: string
        sku: string | null
        ean: string | null
        ncm: string | null
        active: boolean
      }
    }>()
}

export async function updateItemVariant(
  token: string,
  itemId: string,
  variantId: string,
  data: {
    brandName?: string
    sku?: string | null
    ean?: string | null
    ncm?: string | null
    active?: boolean
  }
) {
  await api.put(`items/${itemId}/variants/${variantId}`, {
    headers: { Authorization: `Bearer ${token}` },
    json: data,
  })
}

export async function deleteItemVariant(
  token: string,
  itemId: string,
  variantId: string
) {
  await api.delete(`items/${itemId}/variants/${variantId}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// --- Stock Requesters ---

export async function getStockRequesters(
  token: string,
  params?: { unitId?: string | null; search?: string | null }
) {
  const searchParams: Record<string, string> = {}
  if (params?.unitId) searchParams.unitId = params.unitId
  if (params?.search) searchParams.search = params.search

  return api
    .get('stock-requesters', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams:
        Object.keys(searchParams).length > 0 ? searchParams : undefined,
      next: { revalidate: 0 },
    })
    .json<StockRequestersResponse>()
}

export async function createStockRequester(
  token: string,
  data: {
    name: string
    document?: string | null
    phone?: string | null
    notes?: string | null
    unitId?: string | null
  }
) {
  return api
    .post('stock-requesters', {
      headers: { Authorization: `Bearer ${token}` },
      json: data,
    })
    .json<{ requester: StockRequesterThirdParty }>()
}

export async function deleteStockRequester(token: string, id: string) {
  await api.delete(`stock-requesters/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// --- Suppliers ---

export async function getSuppliers(token: string, search?: string | null) {
  return api
    .get('suppliers', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams: search ? { search } : undefined,
      next: { revalidate: 0 },
    })
    .json<{ suppliers: SupplierSummary[] }>()
}

export async function createSupplier(
  token: string,
  data: {
    cnpj: string
    legalName: string
    tradeName?: string | null
    phone?: string | null
    email?: string | null
    city?: string | null
    state?: string | null
    notes?: string | null
  }
) {
  return api
    .post('suppliers', {
      headers: { Authorization: `Bearer ${token}` },
      json: data,
    })
    .json<{
      supplier: Omit<
        SupplierSummary,
        'mappedProductsCount' | 'batchesCount' | 'movementsCount' | 'createdAt'
      >
    }>()
}

export async function updateSupplier(
  token: string,
  id: string,
  data: {
    legalName?: string
    tradeName?: string | null
    phone?: string | null
    email?: string | null
    city?: string | null
    state?: string | null
    notes?: string | null
  }
) {
  await api.put(`suppliers/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
    json: data,
  })
}

export async function deleteSupplier(token: string, id: string) {
  await api.delete(`suppliers/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export async function getSupplierItems(token: string, supplierId: string) {
  return api
    .get(`suppliers/${supplierId}/items`, {
      headers: { Authorization: `Bearer ${token}` },
      next: { revalidate: 0 },
    })
    .json<SupplierItemsResponse>()
}

// --- Partners (Conveniados) ---

export async function getPartners(token: string, search?: string | null) {
  return api
    .get('partners', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams: search ? { search } : undefined,
      next: { revalidate: 0 },
    })
    .json<{ partners: PartnerSummary[] }>()
}

export async function createPartner(
  token: string,
  data: {
    name: string
    document?: string | null
    phone?: string | null
    email?: string | null
    defaultMarkupPercent: number
    notes?: string | null
  }
) {
  return api
    .post('partners', {
      headers: { Authorization: `Bearer ${token}` },
      json: data,
    })
    .json<{ partner: Omit<PartnerSummary, 'movementsCount' | 'createdAt'> }>()
}

export async function updatePartner(
  token: string,
  id: string,
  data: {
    name?: string
    document?: string | null
    phone?: string | null
    email?: string | null
    defaultMarkupPercent?: number
    notes?: string | null
  }
) {
  await api.put(`partners/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
    json: data,
  })
}

export async function deletePartner(token: string, id: string) {
  await api.delete(`partners/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// --- NF-e XML Import ---

export async function parseNfeXmlHttp(token: string, xmlContent: string) {
  return api
    .post('stock-movements/parse-nfe', {
      headers: { Authorization: `Bearer ${token}` },
      json: { xmlContent },
    })
    .json<ParseNfeResponse>()
}

export async function importNfeXmlHttp(token: string, data: ImportNfePayload) {
  return api
    .post('stock-movements/import-nfe', {
      headers: { Authorization: `Bearer ${token}` },
      json: data,
    })
    .json<{
      movementId: string
      code: string
      supplierId: string
      batchesCreated: number
    }>()
}

// --- Stock Movements ---

export async function getStockMovements(
  token: string,
  params?: {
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
    page?: number
    perPage?: number
  }
) {
  const searchParams: Record<string, string> = {}
  if (params?.unitId) searchParams.unitId = params.unitId
  if (params?.sectorId) searchParams.sectorId = params.sectorId
  if (params?.partnerId) searchParams.partnerId = params.partnerId
  if (params?.supplierId) searchParams.supplierId = params.supplierId
  if (params?.type) searchParams.type = params.type
  if (params?.operationKind) searchParams.operationKind = params.operationKind
  if (params?.receiptStatus) searchParams.receiptStatus = params.receiptStatus
  if (params?.startDate) searchParams.startDate = params.startDate
  if (params?.endDate) searchParams.endDate = params.endDate
  if (params?.search) searchParams.search = params.search
  if (params?.page) searchParams.page = String(params.page)
  if (params?.perPage) searchParams.perPage = String(params.perPage)

  return api
    .get('stock-movements', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams:
        Object.keys(searchParams).length > 0 ? searchParams : undefined,
      next: {
        tags: ['transactions', 'stock-movements'],
        revalidate: 0,
      },
    })
    .json<GetStockMovementsResponse>()
}

export interface CreateStockMovementPayload {
  type: 'ENTRY' | 'EXIT'
  operationKind?: StockOperationKind
  discardReason?: StockDiscardReason | null
  date: string
  unitId: string
  destinationUnitId?: string | null
  sectorId?: string | null
  partnerId?: string | null
  supplierId?: string | null
  requesterUserId?: string | null
  requesterThirdPartyId?: string | null
  requesterName?: string | null
  notes?: string | null
  items: {
    itemId: string
    variantId?: string | null
    stockBatchId?: string | null
    quantity: number
    value: number
    markupPercent?: number | null
    saleUnitPrice?: number | null
    batchNumber?: string | null
    manufacturedAt?: string | null
    expirationDate?: string | null
    batchNotes?: string | null
    expiredOverrideConfirmed?: boolean
    expiredOverrideReason?: string | null
  }[]
}

export async function createStockMovement(
  token: string,
  data: CreateStockMovementPayload
) {
  return api
    .post('stock-movements', {
      headers: { Authorization: `Bearer ${token}` },
      json: data,
    })
    .json<{ movementId: string; code: string; batchId: string }>()
}

export async function confirmStockMovementReceipt(token: string, id: string) {
  return api
    .patch(`stock-movements/${id}/confirm-receipt`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    .json<{ receiptStatus: StockReceiptStatus; receivedAt: string }>()
}

export async function deleteStockMovement(token: string, id: string) {
  await api.delete(`stock-movements/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// --- Phase 3: Alerts, Expiration Audit, Stock Levels, Usage & Partner Statement ---

export interface StockAlertsSummaryResponse {
  expiredBatchesCount: number
  expiringSoonCount: number
  lowStockItemsCount: number
  pendingRequestsCount?: number
  sefazReadyToImportCount?: number
  expiringCertificatesCount?: number
  totalAlertsCount: number
  unreadAlertsCount?: number
  readAlertsCount?: number
  unreadExpiredBatchesCount?: number
  unreadExpiringSoonCount?: number
  allAlertKeys?: string[]
  pendingRequestsAlert?: {
    alertKey: string | null
    isRead: boolean
  }
  sefazReadyToImportAlert?: {
    alertKey: string | null
    isRead: boolean
  }
  expiringCertificatesAlert?: {
    alertKey: string | null
    isRead: boolean
  }
  urgentBatches: {
    batchId: string
    itemId: string
    itemName: string
    brandName: string
    unitName: string
    batchNumber: string | null
    expirationDate: string | null
    currentQuantity: number
    unitOfMeasure: string
    expirationStatus: 'EXPIRED' | 'EXPIRING_SOON'
    daysUntilExpiration: number | null
    alertKey?: string
    isRead?: boolean
  }[]
  lowStockItems: {
    itemId: string
    itemName: string
    unitOfMeasure: string
    currentStock: number
    minQuantity: number
    idealQuantity: number | null
    alertKey?: string
    isRead?: boolean
  }[]
}

export type ExpirationBucket =
  | 'EXPIRED'
  | 'EXPIRING_30'
  | 'EXPIRING_60'
  | 'OK'
  | 'NO_EXPIRATION'

export interface StockExpirationAuditResponse {
  summary: {
    expiredCount: number
    expiring30Count: number
    expiring60Count: number
    okCount: number
    noExpirationCount: number
    totalQuantity: number
    totalValue: number
    atRiskValue: number
  }
  batches: {
    batchId: string
    itemId: string
    itemName: string
    unitOfMeasure: string
    categoryName: string | null
    variantId: string
    brandName: string
    unitId: string
    unitName: string
    supplierName: string | null
    batchNumber: string | null
    manufacturedAt: string | null
    expirationDate: string | null
    currentQuantity: number
    unitCost: number
    totalValue: number
    expirationBucket: ExpirationBucket
    daysUntilExpiration: number | null
  }[]
}

export type StockLevelStatus =
  | 'BELOW_MIN'
  | 'BELOW_IDEAL'
  | 'OK'
  | 'UNCONFIGURED'

export interface StockLevelsAuditResponse {
  summary: {
    belowMinCount: number
    belowIdealCount: number
    okCount: number
    unconfiguredCount: number
  }
  items: {
    itemId: string
    itemName: string
    unitOfMeasure: string
    categoryName: string | null
    currentStock: number
    minQuantity: number | null
    idealQuantity: number | null
    suggestedOrderQty: number
    levelStatus: StockLevelStatus
  }[]
}

export interface StockUsageReportResponse {
  summary: {
    totalLines: number
    totalQuantity: number
    totalCost: number
    totalValue: number
  }
  discardSummary?: {
    totalLines: number
    totalQuantity: number
    totalCost: number
    byReason: { reason: string; quantity: number; totalCost: number }[]
  }
  bySector: { name: string; quantity: number; totalValue: number }[]
  byCategory: { name: string; quantity: number; totalValue: number }[]
  lines: {
    id: string
    date: string
    movementCode: string | null
    operationKind: string
    discardReason?: string | null
    unitName: string
    destinationUnitName: string | null
    sectorName: string
    partnerName: string | null
    requesterName: string | null
    itemName: string
    unitOfMeasure: string
    categoryName: string | null
    brandName: string
    batchNumber: string | null
    expirationDate: string | null
    quantity: number
    unitCost: number
    markupPercent: number | null
    unitValue: number
    totalCost: number
    totalValue: number
    expiredOverrideConfirmed: boolean
  }[]
}

export interface PartnerStatementReportResponse {
  summary: {
    movementsCount: number
    linesCount: number
    totalQuantity: number
    totalCost: number
    totalCharged: number
    totalMargin: number
  }
  byPartner: {
    partnerId: string
    partnerName: string
    partnerDocument: string | null
    movementsCount: number
    totalQuantity: number
    totalCost: number
    totalCharged: number
    totalMargin: number
  }[]
  lines: {
    id: string
    date: string
    movementCode: string
    partnerId: string
    partnerName: string
    unitName: string
    requesterName: string | null
    itemName: string
    unitOfMeasure: string
    brandName: string
    batchNumber: string | null
    expirationDate: string | null
    quantity: number
    unitCost: number
    markupPercent: number
    saleUnitPrice: number
    totalCost: number
    totalCharged: number
    marginValue: number
  }[]
}

export async function getStockAlertsSummary(
  token: string,
  unitId?: string | null
) {
  return api
    .get('stock/alerts/summary', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams: unitId ? { unitId } : undefined,
      next: { revalidate: 0 },
    })
    .json<StockAlertsSummaryResponse>()
}

export async function markStockAlertsRead(token: string, keys: string[]) {
  return api
    .post('stock/alerts/read', {
      headers: { Authorization: `Bearer ${token}` },
      json: { keys },
    })
    .json<{ markedCount: number }>()
}

export async function unmarkStockAlertsRead(
  token: string,
  payload: { keys?: string[]; all?: boolean }
) {
  return api
    .post('stock/alerts/unread', {
      headers: { Authorization: `Bearer ${token}` },
      json: payload,
    })
    .json<{ unmarkedCount: number }>()
}

export async function getStockExpirationAudit(
  token: string,
  params?: {
    unitId?: string | null
    categoryId?: string | null
    itemId?: string | null
    status?: 'ALL' | ExpirationBucket
    search?: string | null
    includeEmpty?: boolean
  }
) {
  const searchParams: Record<string, string> = {}
  if (params?.unitId) searchParams.unitId = params.unitId
  if (params?.categoryId) searchParams.categoryId = params.categoryId
  if (params?.itemId) searchParams.itemId = params.itemId
  if (params?.status) searchParams.status = params.status
  if (params?.search) searchParams.search = params.search
  if (params?.includeEmpty !== undefined) {
    searchParams.includeEmpty = params.includeEmpty ? 'true' : 'false'
  }

  return api
    .get('stock/audit/expirations', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams:
        Object.keys(searchParams).length > 0 ? searchParams : undefined,
      next: { revalidate: 0 },
    })
    .json<StockExpirationAuditResponse>()
}

export async function getStockLevelsAudit(
  token: string,
  params?: {
    unitId?: string | null
    categoryId?: string | null
    levelStatus?: 'ALL' | StockLevelStatus
    search?: string | null
  }
) {
  const searchParams: Record<string, string> = {}
  if (params?.unitId) searchParams.unitId = params.unitId
  if (params?.categoryId) searchParams.categoryId = params.categoryId
  if (params?.levelStatus) searchParams.levelStatus = params.levelStatus
  if (params?.search) searchParams.search = params.search

  return api
    .get('stock/audit/levels', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams:
        Object.keys(searchParams).length > 0 ? searchParams : undefined,
      next: { revalidate: 0 },
    })
    .json<StockLevelsAuditResponse>()
}

export async function getStockUsageReport(
  token: string,
  params?: {
    startDate?: string | null
    endDate?: string | null
    unitId?: string | null
    sectorId?: string | null
    categoryId?: string | null
    itemId?: string | null
    partnerId?: string | null
    operationKind?:
      | 'ALL'
      | 'EXIT_INTERNAL'
      | 'EXIT_SALE'
      | 'TRANSFER'
      | 'DISCARD'
    includeInactive?: boolean
    search?: string | null
  }
) {
  const searchParams: Record<string, string> = {}
  if (params?.startDate) searchParams.startDate = params.startDate
  if (params?.endDate) searchParams.endDate = params.endDate
  if (params?.unitId) searchParams.unitId = params.unitId
  if (params?.sectorId) searchParams.sectorId = params.sectorId
  if (params?.categoryId) searchParams.categoryId = params.categoryId
  if (params?.itemId) searchParams.itemId = params.itemId
  if (params?.partnerId) searchParams.partnerId = params.partnerId
  if (params?.operationKind) searchParams.operationKind = params.operationKind
  if (params?.includeInactive !== undefined) {
    searchParams.includeInactive = params.includeInactive ? 'true' : 'false'
  }
  if (params?.search) searchParams.search = params.search

  return api
    .get('stock/reports/usage', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams:
        Object.keys(searchParams).length > 0 ? searchParams : undefined,
      next: { revalidate: 0 },
    })
    .json<StockUsageReportResponse>()
}

export async function getPartnerStatementReport(
  token: string,
  params?: {
    partnerId?: string | null
    unitId?: string | null
    startDate?: string | null
    endDate?: string | null
  }
) {
  const searchParams: Record<string, string> = {}
  if (params?.partnerId) searchParams.partnerId = params.partnerId
  if (params?.unitId) searchParams.unitId = params.unitId
  if (params?.startDate) searchParams.startDate = params.startDate
  if (params?.endDate) searchParams.endDate = params.endDate

  return api
    .get('stock/reports/partner-statement', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams:
        Object.keys(searchParams).length > 0 ? searchParams : undefined,
      next: { revalidate: 0 },
    })
    .json<PartnerStatementReportResponse>()
}

// --- Phase 4: Paperless Stock Requests ---

export type StockRequestStatus =
  | 'PENDING'
  | 'DELIVERED'
  | 'RECEIVED'
  | 'REJECTED'
  | 'CANCELLED'

export interface StockRequestCatalogResponse {
  items: {
    id: string
    name: string
    unitOfMeasure: string
    categoryName: string | null
    hasImage?: boolean
    imageUpdatedAt?: string | null
  }[]
  sectors: {
    id: string
    name: string
    unitIds?: string[]
  }[]
  units: {
    id: string
    name: string
  }[]
}

export interface StockRequestRecord {
  id: string
  code: string
  status: StockRequestStatus
  unit: { id: string; name: string }
  sector: { id: string; name: string }
  requesterUser: { id: string; name: string }
  reviewedByUser: { id: string; name: string } | null
  reviewedAt: string | null
  receivedByUser: { id: string; name: string } | null
  receivedAt: string | null
  movement: {
    id: string
    code: string
    receiptStatus: StockReceiptStatus
  } | null
  notes: string | null
  reviewNotes: string | null
  items: {
    id: string
    itemId: string
    itemName: string
    unitOfMeasure: string
    hasImage?: boolean
    imageUpdatedAt?: string | null
    preferredVariantId: string | null
    preferredBrandName: string | null
    requestedQuantity: number
    approvedQuantity: number | null
    notes: string | null
  }[]
  createdAt: string
  updatedAt: string
}

export interface GetStockRequestsResponse {
  summary: {
    pendingCount: number
    deliveredCount: number
    receivedCount: number
    rejectedCount: number
  }
  requests: StockRequestRecord[]
  pagination: {
    page: number
    perPage: number
    totalCount: number
    totalPages: number
  }
}

export async function getStockRequestCatalog(token: string) {
  return api
    .get('stock-requests/catalog', {
      headers: { Authorization: `Bearer ${token}` },
      next: { revalidate: 0 },
    })
    .json<StockRequestCatalogResponse>()
}

export async function getStockRequests(
  token: string,
  params?: {
    status?: StockRequestStatus | null
    unitId?: string | null
    sectorId?: string | null
    search?: string | null
    scope?: 'mine' | 'all'
    page?: number
    perPage?: number
  }
) {
  const searchParams: Record<string, string> = {}
  if (params?.status) searchParams.status = params.status
  if (params?.unitId) searchParams.unitId = params.unitId
  if (params?.sectorId) searchParams.sectorId = params.sectorId
  if (params?.search) searchParams.search = params.search
  if (params?.scope) searchParams.scope = params.scope
  if (params?.page) searchParams.page = String(params.page)
  if (params?.perPage) searchParams.perPage = String(params.perPage)

  return api
    .get('stock-requests', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams:
        Object.keys(searchParams).length > 0 ? searchParams : undefined,
      next: { revalidate: 0 },
    })
    .json<GetStockRequestsResponse>()
}

export async function createStockRequest(
  token: string,
  data: {
    unitId?: string
    sectorId: string
    notes?: string | null
    items: {
      itemId: string
      preferredVariantId?: string | null
      requestedQuantity: number
      notes?: string | null
    }[]
  }
) {
  return api
    .post('stock-requests', {
      headers: { Authorization: `Bearer ${token}` },
      json: data,
    })
    .json<{ requestId: string; code: string }>()
}

export async function fulfillStockRequest(
  token: string,
  requestId: string,
  data: {
    reviewNotes?: string | null
    items: {
      requestItemId: string
      approvedQuantity: number
      variantId?: string | null
      stockBatchId?: string | null
      expiredOverrideConfirmed?: boolean
      expiredOverrideReason?: string | null
    }[]
  }
) {
  return api
    .post(`stock-requests/${requestId}/fulfill`, {
      headers: { Authorization: `Bearer ${token}` },
      json: data,
    })
    .json<{
      requestId: string
      requestCode: string
      movementId: string
      movementCode: string
    }>()
}

export async function rejectStockRequest(
  token: string,
  requestId: string,
  reviewNotes: string
) {
  await api.patch(`stock-requests/${requestId}/reject`, {
    headers: { Authorization: `Bearer ${token}` },
    json: { reviewNotes },
  })
}

export async function cancelStockRequest(token: string, requestId: string) {
  await api.patch(`stock-requests/${requestId}/cancel`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export async function confirmStockRequestReceipt(
  token: string,
  requestId: string
) {
  return api
    .patch(`stock-requests/${requestId}/confirm-receipt`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    .json<{ status: 'RECEIVED'; receivedAt: string }>()
}

// --- Block 2: Parent Item History (Kardex) & Purchase Suggestions ---

export interface ItemHistoryEventItem {
  id: string
  source: 'TRANSACTION' | 'ADJUSTMENT'
  movementId: string | null
  code: string | null
  date: string
  nature: string
  discardReason: string | null
  brandName: string | null
  batchNumber: string | null
  unitName: string | null
  sectorOrCounterparty: string | null
  quantity: number | null
  unitCost: number | null
  unitValue: number | null
  totalValue: number | null
  operatorName: string | null
  notes: string | null
}

export interface ItemHistoryResponse {
  summary: {
    totalEntriesQty: number
    totalExitsQty: number
    totalDiscardQty: number
    totalValue: number
    eventsCount: number
  }
  events: ItemHistoryEventItem[]
}

export async function getItemHistory(
  token: string,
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
  const searchParams: Record<string, string> = {}
  if (params?.unitId) searchParams.unitId = params.unitId
  if (params?.startDate) searchParams.startDate = params.startDate
  if (params?.endDate) searchParams.endDate = params.endDate
  if (params?.includeAdjustments !== undefined) {
    searchParams.includeAdjustments = params.includeAdjustments
      ? 'true'
      : 'false'
  }
  if (params?.nature) searchParams.nature = params.nature

  return api
    .get(`items/${itemId}/history`, {
      headers: { Authorization: `Bearer ${token}` },
      searchParams:
        Object.keys(searchParams).length > 0 ? searchParams : undefined,
      next: { revalidate: 0 },
    })
    .json<ItemHistoryResponse>()
}

export interface PurchaseSuggestionItem {
  itemId: string
  itemName: string
  active: boolean
  unitOfMeasure: string
  categoryName: string | null
  currentStock: number
  minQuantity: number | null
  idealQuantity: number | null
  demandQuantity: number
  avgDailyDemand: number
  discardedQuantity: number
  discardedCost: number
  suggestedQuantity: number
  lastUnitCost: number
  estimatedTotalCost: number
  lastSupplierName: string | null
}

export interface PurchaseSuggestionsResponse {
  period: {
    startDate: string
    endDate: string
    days: number
  }
  summary: {
    totalItems: number
    suggestedItemsCount: number
    totalSuggestedQuantity: number
    estimatedTotalCost: number
    totalDiscardedInPeriod: number
  }
  items: PurchaseSuggestionItem[]
}

export async function getPurchaseSuggestionsReport(
  token: string,
  params?: {
    startDate?: string | null
    endDate?: string | null
    periodDays?: number
    unitId?: string | null
    categoryId?: string | null
    search?: string | null
    includeInactive?: boolean
    onlySuggested?: boolean
  }
) {
  const searchParams: Record<string, string> = {}
  if (params?.startDate) searchParams.startDate = params.startDate
  if (params?.endDate) searchParams.endDate = params.endDate
  if (params?.periodDays) searchParams.periodDays = String(params.periodDays)
  if (params?.unitId) searchParams.unitId = params.unitId
  if (params?.categoryId) searchParams.categoryId = params.categoryId
  if (params?.search) searchParams.search = params.search
  if (params?.includeInactive !== undefined) {
    searchParams.includeInactive = params.includeInactive ? 'true' : 'false'
  }
  if (params?.onlySuggested !== undefined) {
    searchParams.onlySuggested = params.onlySuggested ? 'true' : 'false'
  }

  return api
    .get('stock/reports/purchase-suggestions', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams:
        Object.keys(searchParams).length > 0 ? searchParams : undefined,
      next: { revalidate: 0 },
    })
    .json<PurchaseSuggestionsResponse>()
}

// --- Block 3: Kit / Combo Composition ---

export interface ItemKitComponentEntry {
  id: string
  componentItemId: string
  componentItemName: string
  unitOfMeasure: string
  quantity: number
  unitCost: number
}

export interface ItemKitResponse {
  itemId: string
  isKit: boolean
  components: ItemKitComponentEntry[]
  estimatedKitCost: number
}

export async function getItemKit(token: string, itemId: string) {
  return api
    .get(`items/${itemId}/kit`, {
      headers: { Authorization: `Bearer ${token}` },
      next: { revalidate: 0 },
    })
    .json<ItemKitResponse>()
}

export async function updateItemKit(
  token: string,
  itemId: string,
  data: {
    isKit: boolean
    components: { componentItemId: string; quantity: number }[]
  }
) {
  await api.put(`items/${itemId}/kit`, {
    headers: { Authorization: `Bearer ${token}` },
    json: data,
  })
}

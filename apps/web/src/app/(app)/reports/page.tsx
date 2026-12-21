import { auth } from '@/auth/auth'
import { getActiveUnit } from '@/components/unit-switcher-action'
import { type Category, getCategories } from '@/http/get-categories'
import { getCollectionsReports } from '@/http/get-collections-reports'
import type { GetCollectionsReportsResponse } from '@/http/get-collections-reports'
import { getExecutiveReports } from '@/http/get-executive-reports'
import type { GetExecutiveReportsResponse } from '@/http/get-executive-reports'
import { type Item, getAllItems } from '@/http/get-items'
import { type Sector, getSectors } from '@/http/get-sectors'
import { type Unit, getUnits } from '@/http/get-units'
import {
  type PartnerStatementReportResponse,
  type PartnerSummary,
  type PurchaseSuggestionsResponse,
  type StockUsageReportResponse,
  getPartnerStatementReport,
  getPartners,
  getPurchaseSuggestionsReport,
  getStockUsageReport,
} from '@/http/stock-inventory'
import {
  getDefaultHomeRoute,
  hasAnyPermission,
  hasPermission,
} from '@/lib/permissions'
import { redirect } from 'next/navigation'
import { ReportsDashboard } from './reports-dashboard'

export const dynamic = 'force-dynamic'

interface PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}

export default async function ReportsPage({ searchParams }: PageProps) {
  const { user, token } = await auth()

  if (
    !hasAnyPermission(user, [
      'reports:view',
      'collections:manage',
      'transactions:manage',
      'items:manage',
    ])
  ) {
    redirect(getDefaultHomeRoute(user))
  }

  const { month } = await searchParams
  const selectedMonth = typeof month === 'string' ? month : undefined

  const activeUnitId = await getActiveUnit()
  const hasFinancialAccess = hasPermission(user, 'reports:view')
  const hasCollectionsAccess =
    hasFinancialAccess || hasPermission(user, 'collections:manage')
  const hasStockReportsAccess = hasAnyPermission(user, [
    'reports:view',
    'transactions:manage',
    'items:manage',
  ])
  const hasAllUnits = hasPermission(user, 'scope:all_units')

  let units: Unit[] = []
  let activeUnitName: string | null = null

  if (hasAllUnits) {
    const uRes = await getUnits(token).catch(() => ({ units: [] }))
    units = uRes.units
  } else if (user.unit) {
    units = [
      {
        id: user.unit.id,
        name: user.unit.name,
        createdAt: '',
        updatedAt: '',
      },
    ]
  }

  if (activeUnitId) {
    const found = units.find((u) => u.id === activeUnitId)
    if (found) activeUnitName = found.name
  }

  let financialData: GetExecutiveReportsResponse = {
    monthlyFlow: [],
    topItems: [],
    costBySector: [],
    costByUnit: [],
  }

  let collectionsData: GetCollectionsReportsResponse = {
    monthlyHistory: [],
    collectorRanking: [],
    topExams: [],
  }

  let stockUsageData: StockUsageReportResponse = {
    summary: { totalLines: 0, totalQuantity: 0, totalCost: 0, totalValue: 0 },
    bySector: [],
    byCategory: [],
    lines: [],
  }

  let partnerStatementData: PartnerStatementReportResponse = {
    summary: {
      movementsCount: 0,
      linesCount: 0,
      totalQuantity: 0,
      totalCost: 0,
      totalCharged: 0,
      totalMargin: 0,
    },
    byPartner: [],
    lines: [],
  }

  let purchaseSuggestionsData: PurchaseSuggestionsResponse = {
    period: {
      startDate: new Date().toISOString(),
      endDate: new Date().toISOString(),
      days: 30,
    },
    summary: {
      totalItems: 0,
      suggestedItemsCount: 0,
      totalSuggestedQuantity: 0,
      estimatedTotalCost: 0,
      totalDiscardedInPeriod: 0,
    },
    items: [],
  }

  let sectors: Sector[] = []
  let categories: Category[] = []
  let items: Item[] = []
  let partners: PartnerSummary[] = []

  try {
    const [
      finRes,
      colRes,
      usageRes,
      partnerStmtRes,
      purchaseSugRes,
      secRes,
      catRes,
      itemsRes,
      partnersRes,
    ] = await Promise.all([
      hasFinancialAccess
        ? getExecutiveReports(token, activeUnitId, selectedMonth).catch(
            () => financialData
          )
        : Promise.resolve(financialData),
      hasCollectionsAccess
        ? getCollectionsReports(token, activeUnitId, selectedMonth).catch(
            () => collectionsData
          )
        : Promise.resolve(collectionsData),
      hasStockReportsAccess
        ? getStockUsageReport(token, { unitId: activeUnitId }).catch(
            () => stockUsageData
          )
        : Promise.resolve(stockUsageData),
      hasStockReportsAccess
        ? getPartnerStatementReport(token, { unitId: activeUnitId }).catch(
            () => partnerStatementData
          )
        : Promise.resolve(partnerStatementData),
      hasStockReportsAccess
        ? getPurchaseSuggestionsReport(token, {
            unitId: activeUnitId,
            periodDays: 30,
            onlySuggested: true,
          }).catch(() => purchaseSuggestionsData)
        : Promise.resolve(purchaseSuggestionsData),
      hasStockReportsAccess
        ? getSectors(token).catch(() => ({ sectors: [] }))
        : Promise.resolve({ sectors: [] }),
      hasStockReportsAccess
        ? getCategories(token).catch(() => ({ categories: [] }))
        : Promise.resolve({ categories: [] }),
      hasStockReportsAccess
        ? getAllItems(token).catch(() => [])
        : Promise.resolve([]),
      hasStockReportsAccess
        ? getPartners(token).catch(() => ({ partners: [] }))
        : Promise.resolve({ partners: [] }),
    ])

    financialData = finRes
    collectionsData = colRes
    stockUsageData = usageRes
    partnerStatementData = partnerStmtRes
    purchaseSuggestionsData = purchaseSugRes
    sectors = secRes.sectors
    categories = catRes.categories
    items = itemsRes
    partners = partnersRes.partners
  } catch (err) {
    console.error('Failed to load reports', err)
  }

  return (
    <ReportsDashboard
      financialData={financialData}
      collectionsData={collectionsData}
      stockUsageData={stockUsageData}
      partnerStatementData={partnerStatementData}
      purchaseSuggestionsData={purchaseSuggestionsData}
      units={units}
      sectors={sectors}
      categories={categories}
      items={items}
      partners={partners}
      activeUnitName={activeUnitName}
      selectedMonth={selectedMonth}
      hasFinancialAccess={hasFinancialAccess}
      hasCollectionsAccess={hasCollectionsAccess}
      hasStockReportsAccess={hasStockReportsAccess}
    />
  )
}

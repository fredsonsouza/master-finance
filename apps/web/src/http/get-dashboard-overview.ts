import { api } from './api-client'

export type DashboardPeriod = '7d' | '30d' | 'month' | '90d'

export interface DashboardOverviewResponse {
  period: DashboardPeriod
  range: {
    start: string
    end: string
  }
  unitId: string | null
  modules: {
    inventory: boolean
    sefaz: boolean
    financial: boolean
    hr: boolean
    evaluations: boolean
    collections: boolean
    logs: boolean
  }
  inventory: {
    periodEntries: number
    periodExits: number
    periodBalance: number
    stockTotalValue: number
    stockTotalQuantity: number
    expiredBatchesCount: number
    expiringSoonCount: number
    lowStockItemsCount: number
    pendingRequestsCount: number
    groupedBy: 'unit' | 'sector'
    groups: {
      id: string
      name: string
      entries: number
      exits: number
      balance: number
    }[]
    dailyFlow: {
      date: string
      entries: number
      exits: number
    }[]
  } | null
  sefaz: {
    readyToImportCount: number
    pendingXmlCount: number
    importedCount: number
    activeCertsCount: number
    expiringCertsCount: number
  } | null
  financial: {
    periodTotal: number
    closedTotal: number
    openTotal: number
    closedCount: number
    openClosuresCount: number
    byUnit: {
      name: string
      total: number
      count: number
    }[]
    dailySeries: {
      date: string
      total: number
    }[]
    recentClosures: {
      id: string
      cashDate: string
      value: number
      status: 'OPEN' | 'CLOSED'
      unitName: string
      operatorName: string
    }[]
  } | null
  hr: {
    canEmployees: boolean
    canHrReports: boolean
    canBirthdays: boolean
    activeEmployeesCount: number
    openRequestsCount: number
    pendingSubmissionsCount: number
    sentHrReportsCount: number
    birthdaysThisMonthCount: number
    upcomingBirthdays: {
      id: string
      fullName: string
      roleTitle: string
      unitName: string | null
      day: number
      month: number
      isThisMonth: boolean
      daysUntil: number
    }[]
  } | null
  evaluations: {
    scope: 'all' | 'own'
    totalCount: number
    satisfactionRate: number
    breakdown: {
      EXCELLENT: number
      GOOD: number
      REGULAR: number
      BAD: number
    }
    topSellers: {
      sellerId: string
      name: string
      avatarUrl: string | null
      total: number
      excellent: number
      positive: number
    }[]
  } | null
  collections: {
    scope: 'all' | 'own'
    totalCount: number
    topReasons: {
      reason: string
      count: number
    }[]
    dailySeries: {
      date: string
      count: number
    }[]
  } | null
  recentLogs:
    | {
        id: string
        action: string
        resource: string
        details: string
        userName: string
        createdAt: string
      }[]
    | null
}

export async function getDashboardOverview(
  token: string,
  params?: {
    unitId?: string | null
    period?: DashboardPeriod
  }
) {
  const searchParams: Record<string, string> = {}
  if (params?.unitId) searchParams.unitId = params.unitId
  if (params?.period) searchParams.period = params.period

  return api
    .get('metrics/overview', {
      headers: { Authorization: `Bearer ${token}` },
      searchParams,
      next: { revalidate: 0 },
    })
    .json<DashboardOverviewResponse>()
}

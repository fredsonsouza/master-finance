import { auth } from '@/auth/auth'
import {
  type DashboardOverviewResponse,
  type DashboardPeriod,
  getDashboardOverview,
} from '@/http/get-dashboard-overview'
import { getUnits } from '@/http/get-units'
import {
  getDefaultHomeRoute,
  hasAnyPermission,
  hasPermission,
} from '@/lib/permissions'
import { redirect } from 'next/navigation'
import { DashboardContent } from './dashboard-content'

export const dynamic = 'force-dynamic'

interface Props {
  searchParams?: Promise<{ unitId?: string; period?: string }>
}

const VALID_PERIODS: DashboardPeriod[] = ['7d', '30d', 'month', '90d']

export default async function DashboardPage({ searchParams }: Props) {
  const { user, token } = await auth()

  if (!hasPermission(user, 'dashboard:view')) {
    redirect(getDefaultHomeRoute(user))
  }

  const hasAllUnits = hasPermission(user, 'scope:all_units')
  const resolvedParams = searchParams ? await searchParams : {}
  const activeUnitId = hasAllUnits
    ? resolvedParams.unitId || null
    : user.unitId || null

  const rawPeriod = resolvedParams.period as DashboardPeriod | undefined
  const period: DashboardPeriod =
    rawPeriod && VALID_PERIODS.includes(rawPeriod) ? rawPeriod : '30d'

  const fallbackOverview: DashboardOverviewResponse = {
    period,
    range: {
      start: new Date().toISOString(),
      end: new Date().toISOString(),
    },
    unitId: activeUnitId,
    modules: {
      inventory: false,
      sefaz: false,
      financial: false,
      hr: false,
      evaluations: false,
      collections: false,
      logs: false,
    },
    inventory: null,
    sefaz: null,
    financial: null,
    hr: null,
    evaluations: null,
    collections: null,
    recentLogs: null,
  }

  const [{ units }, overview] = await Promise.all([
    hasAllUnits
      ? getUnits(token).catch(() => ({ units: [] }))
      : Promise.resolve({ units: [] }),
    getDashboardOverview(token, { unitId: activeUnitId, period }).catch(
      (err) => {
        console.error(err)
        return fallbackOverview
      }
    ),
  ])

  const access = {
    canViewTransactions: hasPermission(user, 'transactions:manage'),
    canViewItems: hasAnyPermission(user, [
      'transactions:manage',
      'items:manage',
    ]),
    canViewStockAudit: hasAnyPermission(user, [
      'transactions:manage',
      'items:manage',
      'reports:view',
    ]),
    canViewReports: hasAnyPermission(user, [
      'reports:view',
      'collections:manage',
      'transactions:manage',
      'items:manage',
    ]),
    canViewFinancial: hasAnyPermission(user, [
      'cash_closures:create',
      'cash_closures:manage',
    ]),
    canViewEvaluations: hasAnyPermission(user, [
      'evaluations:manage',
      'evaluations:view_own',
    ]),
    canViewCollections: hasAnyPermission(user, [
      'collections:manage',
      'collections:execute',
    ]),
    canManageEmployees: hasPermission(user, 'employees:manage'),
    canManageHrReports: hasPermission(user, 'hr_reports:manage'),
    canManageBirthdays: hasPermission(user, 'birthdays:manage'),
    canViewSettings: hasAnyPermission(user, [
      'users:manage',
      'settings:structure',
      'employees:manage',
    ]),
    canViewLogs: hasPermission(user, 'logs:view'),
  }

  return (
    <DashboardContent
      userName={user.name || user.username || 'Usuário'}
      overview={overview}
      units={units}
      hasAllUnits={hasAllUnits}
      selectedUnitId={activeUnitId}
      access={access}
    />
  )
}

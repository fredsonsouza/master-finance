import { auth } from '@/http/middlewares/auth'
import { prisma } from '@/lib/prisma'
import { getBatchExpirationInfo } from '@/utils/stock-fefo'
import { type Permission, hasAnyPermission, hasPermission } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { UnauthorizedError } from '../_errors/unauthorized-error'

type PeriodKey = '7d' | '30d' | 'month' | '90d'

function resolvePeriodRange(period: PeriodKey, now = new Date()) {
  const end = new Date(now)
  end.setUTCHours(23, 59, 59, 999)

  const start = new Date(now)
  if (period === '7d') {
    start.setUTCDate(start.getUTCDate() - 6)
  } else if (period === '30d') {
    start.setUTCDate(start.getUTCDate() - 29)
  } else if (period === '90d') {
    start.setUTCDate(start.getUTCDate() - 89)
  } else {
    // Current calendar month
    start.setUTCDate(1)
  }
  start.setUTCHours(0, 0, 0, 0)
  return { start, end }
}

function toDayKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function buildDailySeriesSkeleton(start: Date, end: Date): string[] {
  const days: string[] = []
  const cursor = new Date(start)
  cursor.setUTCHours(0, 0, 0, 0)
  const endDay = toDayKey(end)

  // Safety cap at 100 days
  for (let i = 0; i < 100; i++) {
    const key = toDayKey(cursor)
    days.push(key)
    if (key >= endDay) break
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return days
}

function daysUntilNextBirthday(birthDate: Date, now: Date): number {
  const month = birthDate.getUTCMonth()
  const day = birthDate.getUTCDate()
  const todayUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  )
  let nextBday = Date.UTC(now.getUTCFullYear(), month, day)
  if (nextBday < todayUtc) {
    nextBday = Date.UTC(now.getUTCFullYear() + 1, month, day)
  }
  return Math.round((nextBday - todayUtc) / (1000 * 60 * 60 * 24))
}

export async function getDashboardOverview(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/metrics/overview',
      {
        schema: {
          tags: ['metrics'],
          summary:
            'Consolidated cross-module Dashboard overview strictly filtered by user PBAC permissions and unit scope',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            unitId: z.string().uuid().optional(),
            period: z.enum(['7d', '30d', 'month', '90d']).default('30d'),
          }),
        },
      },
      async (request, reply) => {
        const userId = await request.getCurrentUserId()
        const user = await prisma.user.findUnique({
          where: { id: userId },
        })
        if (!user) throw new UnauthorizedError()

        const subject = {
          role: user.role,
          permissions: user.permissions as Permission[],
        }

        if (!hasAnyPermission(subject, ['dashboard:view', 'reports:view'])) {
          throw new UnauthorizedError(
            'Você não tem permissão para visualizar o Dashboard.'
          )
        }

        const hasAllUnits = hasPermission(subject, 'scope:all_units')
        const effectiveUnitId = hasAllUnits
          ? request.query.unitId
          : (user.unitId ?? undefined)

        const { period } = request.query
        const now = new Date()
        const { start, end } = resolvePeriodRange(period, now)
        const dayKeys = buildDailySeriesSkeleton(start, end)

        // Module visibility flags derived strictly from PBAC
        const canInventory = hasAnyPermission(subject, [
          'transactions:manage',
          'items:manage',
          'reports:view',
        ])
        const canSefaz = hasPermission(subject, 'transactions:manage')
        const canFinancial = hasAnyPermission(subject, [
          'cash_closures:create',
          'cash_closures:manage',
        ])
        const canManageCashClosures = hasPermission(
          subject,
          'cash_closures:manage'
        )
        const canEmployees = hasPermission(subject, 'employees:manage')
        const canHrReports = hasPermission(subject, 'hr_reports:manage')
        const canBirthdays = hasPermission(subject, 'birthdays:manage')
        const canAnyHr = canEmployees || canHrReports || canBirthdays

        const canManageEvaluations = hasPermission(
          subject,
          'evaluations:manage'
        )
        const canViewOwnEvaluations = hasPermission(
          subject,
          'evaluations:view_own'
        )
        const canEvaluations = canManageEvaluations || canViewOwnEvaluations

        const canManageCollections = hasPermission(
          subject,
          'collections:manage'
        )
        const canExecuteCollections = hasPermission(
          subject,
          'collections:execute'
        )
        const canCollections = canManageCollections || canExecuteCollections

        const canViewLogs = hasPermission(subject, 'logs:view')

        // Run all authorized module queries in parallel
        const [
          inventoryData,
          sefazData,
          financialData,
          hrData,
          evaluationsData,
          collectionsData,
          recentLogsData,
        ] = await Promise.all([
          // 1. INVENTORY
          canInventory
            ? (async () => {
                const [
                  periodTransactions,
                  activeBatches,
                  itemsWithMin,
                  pendingRequestsCount,
                ] = await Promise.all([
                  prisma.transaction.findMany({
                    where: {
                      ...(effectiveUnitId ? { unitId: effectiveUnitId } : {}),
                      date: { gte: start, lte: end },
                    },
                    select: {
                      date: true,
                      value: true,
                      quantity: true,
                      type: true,
                      unit: { select: { id: true, name: true } },
                      sector: { select: { id: true, name: true } },
                      item: {
                        select: {
                          sector: { select: { id: true, name: true } },
                        },
                      },
                    },
                  }),
                  prisma.stockBatch.findMany({
                    where: {
                      currentQuantity: { gt: 0 },
                      ...(effectiveUnitId ? { unitId: effectiveUnitId } : {}),
                    },
                    select: {
                      currentQuantity: true,
                      unitCost: true,
                      expirationDate: true,
                      variant: { select: { itemId: true } },
                    },
                  }),
                  prisma.item.findMany({
                    where: { minQuantity: { not: null } },
                    select: { id: true, minQuantity: true },
                  }),
                  typeof (prisma as any).stockRequest?.count === 'function'
                    ? prisma.stockRequest.count({
                        where: {
                          status: 'PENDING',
                          ...(effectiveUnitId
                            ? { unitId: effectiveUnitId }
                            : {}),
                        },
                      })
                    : Promise.resolve(0),
                ])

                let periodEntries = 0
                let periodExits = 0
                const dailyMap = new Map<
                  string,
                  { entries: number; exits: number }
                >(dayKeys.map((d) => [d, { entries: 0, exits: 0 }]))

                const groupMap = new Map<
                  string,
                  {
                    id: string
                    name: string
                    entries: number
                    exits: number
                    balance: number
                  }
                >()

                for (const tx of periodTransactions) {
                  const total = Number((tx.value * tx.quantity).toFixed(2))
                  const dayKey = toDayKey(tx.date)
                  const daySlot = dailyMap.get(dayKey)

                  const resolvedSector = tx.sector ?? tx.item?.sector
                  const groupId = effectiveUnitId
                    ? resolvedSector?.id || 'unassigned'
                    : tx.unit.id
                  const groupName = effectiveUnitId
                    ? resolvedSector?.name || 'Sem Setor'
                    : tx.unit.name

                  if (!groupMap.has(groupId)) {
                    groupMap.set(groupId, {
                      id: groupId,
                      name: groupName,
                      entries: 0,
                      exits: 0,
                      balance: 0,
                    })
                  }
                  const grp = groupMap.get(groupId)!

                  if (tx.type === 'ENTRY') {
                    periodEntries += total
                    grp.entries += total
                    grp.balance += total
                    if (daySlot) daySlot.entries += total
                  } else {
                    periodExits += total
                    grp.exits += total
                    grp.balance -= total
                    if (daySlot) daySlot.exits += total
                  }
                }

                let stockTotalValue = 0
                let stockTotalQuantity = 0
                let expiredBatchesCount = 0
                let expiringSoonCount = 0
                const stockByItem = new Map<string, number>()

                for (const b of activeBatches) {
                  stockTotalQuantity += b.currentQuantity
                  stockTotalValue += b.currentQuantity * b.unitCost
                  stockByItem.set(
                    b.variant.itemId,
                    (stockByItem.get(b.variant.itemId) || 0) + b.currentQuantity
                  )
                  const exp = getBatchExpirationInfo(b.expirationDate, now, 30)
                  if (exp.status === 'EXPIRED') expiredBatchesCount++
                  else if (exp.status === 'EXPIRING_SOON') expiringSoonCount++
                }

                let lowStockItemsCount = 0
                for (const it of itemsWithMin) {
                  const qty = stockByItem.get(it.id) || 0
                  if (it.minQuantity !== null && qty < it.minQuantity) {
                    lowStockItemsCount++
                  }
                }

                const groups = Array.from(groupMap.values())
                  .map((g) => ({
                    ...g,
                    entries: Number(g.entries.toFixed(2)),
                    exits: Number(g.exits.toFixed(2)),
                    balance: Number(g.balance.toFixed(2)),
                  }))
                  .sort((a, b) => Math.abs(b.exits) - Math.abs(a.exits))

                return {
                  periodEntries: Number(periodEntries.toFixed(2)),
                  periodExits: Number(periodExits.toFixed(2)),
                  periodBalance: Number(
                    (periodEntries - periodExits).toFixed(2)
                  ),
                  stockTotalValue: Number(stockTotalValue.toFixed(2)),
                  stockTotalQuantity,
                  expiredBatchesCount,
                  expiringSoonCount,
                  lowStockItemsCount,
                  pendingRequestsCount,
                  groupedBy: effectiveUnitId
                    ? ('sector' as const)
                    : ('unit' as const),
                  groups,
                  dailyFlow: dayKeys.map((date) => ({
                    date,
                    entries: Number(
                      (dailyMap.get(date)?.entries || 0).toFixed(2)
                    ),
                    exits: Number((dailyMap.get(date)?.exits || 0).toFixed(2)),
                  })),
                }
              })()
            : Promise.resolve(null),

          // 2. SEFAZ NF-e INBOX
          canSefaz &&
          typeof (prisma as any).sefazInboxDocument?.groupBy === 'function'
            ? (async () => {
                const certWarnThreshold = new Date(
                  now.getTime() + 30 * 24 * 60 * 60 * 1000
                )
                const [statusGroups, activeCertsCount, expiringCertsCount] =
                  await Promise.all([
                    prisma.sefazInboxDocument.groupBy({
                      by: ['inboxStatus'],
                      _count: { _all: true },
                    }),
                    prisma.fiscalCertificate.count({
                      where: { active: true },
                    }),
                    prisma.fiscalCertificate.count({
                      where: {
                        active: true,
                        validUntil: { lte: certWarnThreshold },
                      },
                    }),
                  ])

                let readyToImportCount = 0
                let pendingXmlCount = 0
                let importedCount = 0
                for (const row of statusGroups) {
                  if (row.inboxStatus === 'READY_TO_IMPORT')
                    readyToImportCount = row._count._all
                  else if (row.inboxStatus === 'PENDING_XML')
                    pendingXmlCount = row._count._all
                  else if (row.inboxStatus === 'IMPORTED')
                    importedCount = row._count._all
                }

                return {
                  readyToImportCount,
                  pendingXmlCount,
                  importedCount,
                  activeCertsCount,
                  expiringCertsCount,
                }
              })()
            : Promise.resolve(null),

          // 3. FINANCIAL (CASH CLOSURES)
          canFinancial
            ? (async () => {
                const closureWhere = {
                  ...(effectiveUnitId ? { unitId: effectiveUnitId } : {}),
                  ...(!canManageCashClosures ? { userId: user.id } : {}),
                }

                const [periodClosures, openClosuresCount, recentClosures] =
                  await Promise.all([
                    prisma.cashClosure.findMany({
                      where: {
                        ...closureWhere,
                        cashDate: { gte: start, lte: end },
                      },
                      select: {
                        cashDate: true,
                        value: true,
                        status: true,
                        unit: { select: { id: true, name: true } },
                      },
                    }),
                    prisma.cashClosure.count({
                      where: { ...closureWhere, status: 'OPEN' },
                    }),
                    prisma.cashClosure.findMany({
                      where: closureWhere,
                      orderBy: { cashDate: 'desc' },
                      take: 5,
                      select: {
                        id: true,
                        cashDate: true,
                        value: true,
                        status: true,
                        unit: { select: { name: true } },
                        user: { select: { name: true } },
                      },
                    }),
                  ])

                let closedTotal = 0
                let openTotal = 0
                let closedCount = 0
                const dailyMap = new Map<string, number>(
                  dayKeys.map((d) => [d, 0])
                )
                const byUnitMap = new Map<
                  string,
                  { name: string; total: number; count: number }
                >()

                for (const c of periodClosures) {
                  if (c.status === 'CLOSED') {
                    closedTotal += c.value
                    closedCount++
                  } else {
                    openTotal += c.value
                  }
                  const dk = toDayKey(c.cashDate)
                  if (dailyMap.has(dk)) {
                    dailyMap.set(dk, (dailyMap.get(dk) || 0) + c.value)
                  }
                  const u = byUnitMap.get(c.unit.id) ?? {
                    name: c.unit.name,
                    total: 0,
                    count: 0,
                  }
                  u.total += c.value
                  u.count++
                  byUnitMap.set(c.unit.id, u)
                }

                return {
                  periodTotal: Number((closedTotal + openTotal).toFixed(2)),
                  closedTotal: Number(closedTotal.toFixed(2)),
                  openTotal: Number(openTotal.toFixed(2)),
                  closedCount,
                  openClosuresCount,
                  byUnit: Array.from(byUnitMap.values())
                    .map((u) => ({
                      ...u,
                      total: Number(u.total.toFixed(2)),
                    }))
                    .sort((a, b) => b.total - a.total),
                  dailySeries: dayKeys.map((date) => ({
                    date,
                    total: Number((dailyMap.get(date) || 0).toFixed(2)),
                  })),
                  recentClosures: recentClosures.map((r) => ({
                    id: r.id,
                    cashDate: r.cashDate.toISOString(),
                    value: r.value,
                    status: r.status,
                    unitName: r.unit.name,
                    operatorName: r.user.name,
                  })),
                }
              })()
            : Promise.resolve(null),

          // 4. HUMAN RESOURCES
          canAnyHr
            ? (async () => {
                const unitFilter = effectiveUnitId
                  ? { unitId: effectiveUnitId }
                  : {}

                const [
                  activeEmployeesCount,
                  openRequestsCount,
                  pendingSubmissionsCount,
                  sentHrReportsCount,
                  employeesWithBirthdays,
                ] = await Promise.all([
                  canEmployees
                    ? prisma.employee.count({
                        where: { status: 'ACTIVE', ...unitFilter },
                      })
                    : Promise.resolve(0),
                  canEmployees
                    ? prisma.employeeRequest.count({
                        where: {
                          status: { in: ['OPEN', 'IN_PROGRESS'] },
                          ...unitFilter,
                        },
                      })
                    : Promise.resolve(0),
                  canEmployees
                    ? prisma.employeeDocumentSubmission.count({
                        where: {
                          status: { in: ['PENDING', 'UNDER_REVIEW'] },
                          ...unitFilter,
                        },
                      })
                    : Promise.resolve(0),
                  canHrReports
                    ? prisma.hrReport.count({
                        where: {
                          status: 'SENT',
                          reportDate: { gte: start, lte: end },
                          ...unitFilter,
                        },
                      })
                    : Promise.resolve(0),
                  canBirthdays
                    ? prisma.employee.findMany({
                        where: {
                          status: 'ACTIVE',
                          birthDate: { not: null },
                          ...unitFilter,
                        },
                        select: {
                          id: true,
                          fullName: true,
                          roleTitle: true,
                          birthDate: true,
                          unit: { select: { name: true } },
                        },
                      })
                    : Promise.resolve([]),
                ])

                const currentMonth = now.getUTCMonth()
                const birthdaysThisMonth = employeesWithBirthdays
                  .filter((e) => e.birthDate !== null)
                  .map((e) => {
                    const bd = e.birthDate as Date
                    return {
                      id: e.id,
                      fullName: e.fullName,
                      roleTitle: e.roleTitle,
                      unitName: e.unit?.name ?? null,
                      day: bd.getUTCDate(),
                      month: bd.getUTCMonth() + 1,
                      isThisMonth: bd.getUTCMonth() === currentMonth,
                      daysUntil: daysUntilNextBirthday(bd, now),
                    }
                  })

                const upcomingBirthdays = birthdaysThisMonth
                  .filter((b) => b.daysUntil <= 14)
                  .sort((a, b) => a.daysUntil - b.daysUntil)
                  .slice(0, 6)

                const birthdaysThisMonthCount = birthdaysThisMonth.filter(
                  (b) => b.isThisMonth
                ).length

                return {
                  canEmployees,
                  canHrReports,
                  canBirthdays,
                  activeEmployeesCount,
                  openRequestsCount,
                  pendingSubmissionsCount,
                  sentHrReportsCount,
                  birthdaysThisMonthCount,
                  upcomingBirthdays,
                }
              })()
            : Promise.resolve(null),

          // 5. EVALUATIONS (ATENDIMENTOS)
          canEvaluations
            ? (async () => {
                const evalWhere = {
                  createdAt: { gte: start, lte: end },
                  ...(effectiveUnitId ? { unitId: effectiveUnitId } : {}),
                  ...(!canManageEvaluations ? { sellerId: user.id } : {}),
                }

                const evals = await prisma.evaluation.findMany({
                  where: evalWhere,
                  select: {
                    rating: true,
                    sellerId: true,
                    seller: {
                      select: { id: true, name: true, avatarUrl: true },
                    },
                  },
                })

                const breakdown = {
                  EXCELLENT: 0,
                  GOOD: 0,
                  REGULAR: 0,
                  BAD: 0,
                }
                const sellerStats = new Map<
                  string,
                  {
                    sellerId: string
                    name: string
                    avatarUrl: string | null
                    total: number
                    excellent: number
                    positive: number
                  }
                >()

                for (const ev of evals) {
                  breakdown[ev.rating]++
                  const st = sellerStats.get(ev.sellerId) ?? {
                    sellerId: ev.seller.id,
                    name: ev.seller.name,
                    avatarUrl: ev.seller.avatarUrl,
                    total: 0,
                    excellent: 0,
                    positive: 0,
                  }
                  st.total++
                  if (ev.rating === 'EXCELLENT') st.excellent++
                  if (ev.rating === 'EXCELLENT' || ev.rating === 'GOOD') {
                    st.positive++
                  }
                  sellerStats.set(ev.sellerId, st)
                }

                const totalCount = evals.length
                const positiveCount = breakdown.EXCELLENT + breakdown.GOOD
                const satisfactionRate =
                  totalCount > 0
                    ? Number(((positiveCount / totalCount) * 100).toFixed(1))
                    : 0

                const topSellers = canManageEvaluations
                  ? Array.from(sellerStats.values())
                      .sort(
                        (a, b) =>
                          b.excellent - a.excellent ||
                          b.positive - a.positive ||
                          b.total - a.total
                      )
                      .slice(0, 3)
                  : []

                return {
                  scope: canManageEvaluations
                    ? ('all' as const)
                    : ('own' as const),
                  totalCount,
                  satisfactionRate,
                  breakdown,
                  topSellers,
                }
              })()
            : Promise.resolve(null),

          // 6. LABORATORY (RECOLLETAS / COLLECTIONS)
          canCollections
            ? (async () => {
                const colWhere = {
                  requestDate: { gte: start, lte: end },
                  ...(effectiveUnitId ? { unitId: effectiveUnitId } : {}),
                  ...(!canManageCollections ? { collectorId: user.id } : {}),
                }

                const cols = await prisma.collection.findMany({
                  where: colWhere,
                  select: {
                    requestDate: true,
                    reason: true,
                    unit: { select: { name: true } },
                  },
                })

                const reasonMap = new Map<string, number>()
                const dailyMap = new Map<string, number>(
                  dayKeys.map((d) => [d, 0])
                )

                for (const c of cols) {
                  const key = c.reason.trim() || 'Não informado'
                  reasonMap.set(key, (reasonMap.get(key) || 0) + 1)
                  const dk = toDayKey(c.requestDate)
                  if (dailyMap.has(dk)) {
                    dailyMap.set(dk, (dailyMap.get(dk) || 0) + 1)
                  }
                }

                const topReasons = Array.from(reasonMap.entries())
                  .map(([reason, count]) => ({ reason, count }))
                  .sort((a, b) => b.count - a.count)
                  .slice(0, 5)

                return {
                  scope: canManageCollections
                    ? ('all' as const)
                    : ('own' as const),
                  totalCount: cols.length,
                  topReasons,
                  dailySeries: dayKeys.map((date) => ({
                    date,
                    count: dailyMap.get(date) || 0,
                  })),
                }
              })()
            : Promise.resolve(null),

          // 7. RECENT AUDIT ACTIVITY
          canViewLogs
            ? prisma.auditLog.findMany({
                orderBy: { createdAt: 'desc' },
                take: 8,
                select: {
                  id: true,
                  action: true,
                  resource: true,
                  details: true,
                  createdAt: true,
                  user: { select: { name: true } },
                },
              })
            : Promise.resolve(null),
        ])

        return reply.status(200).send({
          period,
          range: {
            start: start.toISOString(),
            end: end.toISOString(),
          },
          unitId: effectiveUnitId ?? null,
          modules: {
            inventory: canInventory,
            sefaz: canSefaz,
            financial: canFinancial,
            hr: canAnyHr,
            evaluations: canEvaluations,
            collections: canCollections,
            logs: canViewLogs,
          },
          inventory: inventoryData,
          sefaz: sefazData,
          financial: financialData,
          hr: hrData,
          evaluations: evaluationsData,
          collections: collectionsData,
          recentLogs: recentLogsData
            ? recentLogsData.map((l) => ({
                id: l.id,
                action: l.action,
                resource: l.resource,
                details: l.details,
                userName: l.user.name,
                createdAt: l.createdAt.toISOString(),
              }))
            : null,
        })
      }
    )
}

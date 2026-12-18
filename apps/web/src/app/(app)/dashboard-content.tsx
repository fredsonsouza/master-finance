'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type {
  DashboardOverviewResponse,
  DashboardPeriod,
} from '@/http/get-dashboard-overview'
import type { Unit } from '@/http/get-units'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpRight,
  BarChart3,
  Boxes,
  Cake,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  FileText,
  FileUp,
  FlaskConical,
  History,
  Inbox,
  LayoutDashboard,
  Package,
  Settings,
  ShieldAlert,
  Star,
  Syringe,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState, useTransition } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { DashboardUnitFilter } from './dashboard-unit-filter'

export interface DashboardAccessFlags {
  canViewTransactions: boolean
  canViewItems: boolean
  canViewStockAudit: boolean
  canViewReports: boolean
  canViewFinancial: boolean
  canViewEvaluations: boolean
  canViewCollections: boolean
  canManageEmployees: boolean
  canManageHrReports: boolean
  canManageBirthdays: boolean
  canViewSettings: boolean
  canViewLogs: boolean
}

interface Props {
  userName: string
  overview: DashboardOverviewResponse
  units: Unit[]
  hasAllUnits: boolean
  selectedUnitId: string | null
  access: DashboardAccessFlags
}

type FocusTab = 'all' | 'inventory' | 'financial' | 'hr' | 'lab'

const PERIOD_OPTIONS: { value: DashboardPeriod; label: string }[] = [
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: 'month', label: 'Este mês' },
  { value: '90d', label: '90 dias' },
]

const RATING_META = [
  { key: 'EXCELLENT' as const, label: 'Ótimo', color: '#10b981' },
  { key: 'GOOD' as const, label: 'Bom', color: '#3b82f6' },
  { key: 'REGULAR' as const, label: 'Regular', color: '#f59e0b' },
  { key: 'BAD' as const, label: 'Ruim', color: '#ef4444' },
]

const CHART_TOOLTIP_STYLE = {
  backgroundColor: 'var(--color-surface-container-lowest)',
  borderColor: 'var(--color-surface-container)',
  color: 'var(--color-on-surface)',
  borderRadius: '0.5rem',
  fontSize: '12px',
}

function formatBRL(val: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(val)
}

function formatCompactBRL(val: number) {
  if (Math.abs(val) >= 1_000_000) return `R$ ${(val / 1_000_000).toFixed(1)}M`
  if (Math.abs(val) >= 1_000) return `R$ ${(val / 1_000).toFixed(1)}k`
  return `R$ ${val.toFixed(0)}`
}

function formatShortDay(isoDate: string) {
  const parts = isoDate.slice(0, 10).split('-')
  if (parts.length !== 3) return isoDate
  return `${parts[2]}/${parts[1]}`
}

function formatDateTimeShort(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function DashboardContent({
  userName,
  overview,
  units,
  hasAllUnits,
  selectedUnitId,
  access,
}: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()
  const [focusTab, setFocusTab] = useState<FocusTab>('all')

  function handlePeriodChange(nextPeriod: DashboardPeriod) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('period', nextPeriod)
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`)
    })
  }

  // Build live actionable pending items across ALL authorized modules
  const pendingAlerts: {
    id: string
    label: string
    count: number
    href: string
    tone: 'rose' | 'amber' | 'emerald' | 'primary' | 'sky' | 'violet'
    icon: React.ComponentType<{ className?: string }>
  }[] = []

  if (overview.inventory) {
    if (overview.inventory.expiredBatchesCount > 0) {
      pendingAlerts.push({
        id: 'expired-batches',
        label: 'Lote(s) vencido(s)',
        count: overview.inventory.expiredBatchesCount,
        href: '/stock-audit',
        tone: 'rose',
        icon: AlertTriangle,
      })
    }
    if (overview.inventory.expiringSoonCount > 0) {
      pendingAlerts.push({
        id: 'expiring-batches',
        label: 'Lote(s) vencendo ≤30d',
        count: overview.inventory.expiringSoonCount,
        href: '/stock-audit',
        tone: 'amber',
        icon: CalendarClock,
      })
    }
    if (overview.inventory.lowStockItemsCount > 0) {
      pendingAlerts.push({
        id: 'low-stock',
        label: 'Abaixo do mínimo',
        count: overview.inventory.lowStockItemsCount,
        href: '/stock-audit',
        tone: 'amber',
        icon: Package,
      })
    }
    if (overview.inventory.pendingRequestsCount > 0) {
      pendingAlerts.push({
        id: 'stock-requests',
        label: 'Solicitações de materiais',
        count: overview.inventory.pendingRequestsCount,
        href: '/stock-requests',
        tone: 'primary',
        icon: ClipboardList,
      })
    }
  }

  if (overview.sefaz) {
    if (overview.sefaz.readyToImportCount > 0) {
      pendingAlerts.push({
        id: 'sefaz-ready',
        label: 'NF-es SEFAZ prontas',
        count: overview.sefaz.readyToImportCount,
        href: '/nfe-inbox',
        tone: 'emerald',
        icon: Inbox,
      })
    }
    if (overview.sefaz.expiringCertsCount > 0) {
      pendingAlerts.push({
        id: 'sefaz-cert-exp',
        label: 'Certificado(s) A1 vencendo',
        count: overview.sefaz.expiringCertsCount,
        href: '/settings',
        tone: 'rose',
        icon: ShieldAlert,
      })
    }
  }

  if (overview.financial && overview.financial.openClosuresCount > 0) {
    pendingAlerts.push({
      id: 'open-cash',
      label: 'Caixa(s) em aberto',
      count: overview.financial.openClosuresCount,
      href: '/cash-closures',
      tone: 'amber',
      icon: Wallet,
    })
  }

  if (overview.hr) {
    if (overview.hr.pendingSubmissionsCount > 0) {
      pendingAlerts.push({
        id: 'hr-submissions',
        label: 'Atestados/envios pendentes',
        count: overview.hr.pendingSubmissionsCount,
        href: '/employees/submissions',
        tone: 'sky',
        icon: FileUp,
      })
    }
    if (overview.hr.openRequestsCount > 0) {
      pendingAlerts.push({
        id: 'hr-requests',
        label: 'Docs RH em aberto',
        count: overview.hr.openRequestsCount,
        href: '/employees/requests',
        tone: 'sky',
        icon: FileCheck2,
      })
    }
    const next7DaysBdays = overview.hr.upcomingBirthdays.filter(
      (b) => b.daysUntil <= 7
    ).length
    if (next7DaysBdays > 0) {
      pendingAlerts.push({
        id: 'birthdays-soon',
        label: 'Aniversariante(s) em 7d',
        count: next7DaysBdays,
        href: '/birthdays',
        tone: 'violet',
        icon: Cake,
      })
    }
  }

  const toneClasses: Record<(typeof pendingAlerts)[number]['tone'], string> = {
    rose: 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/15',
    amber:
      'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/15',
    emerald:
      'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15',
    primary: 'border-primary/35 bg-primary/10 text-primary hover:bg-primary/15',
    sky: 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/15',
    violet:
      'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/15',
  }

  // Available focus tabs based on user's PBAC
  const availableTabs: { id: FocusTab; label: string }[] = [
    { id: 'all', label: 'Visão Geral' },
  ]
  if (overview.modules.inventory || overview.modules.sefaz) {
    availableTabs.push({ id: 'inventory', label: 'Estoque & SEFAZ' })
  }
  if (overview.modules.financial) {
    availableTabs.push({ id: 'financial', label: 'Financeiro' })
  }
  if (overview.modules.hr || overview.modules.evaluations) {
    availableTabs.push({ id: 'hr', label: 'RH & Atendimentos' })
  }
  if (overview.modules.collections) {
    availableTabs.push({ id: 'lab', label: 'Laboratório' })
  }

  const showInventory =
    (focusTab === 'all' || focusTab === 'inventory') &&
    (overview.inventory !== null || overview.sefaz !== null)
  const showFinancial =
    (focusTab === 'all' || focusTab === 'financial') &&
    overview.financial !== null
  const showHr =
    (focusTab === 'all' || focusTab === 'hr') && overview.hr !== null
  const showEvaluations =
    (focusTab === 'all' || focusTab === 'hr') && overview.evaluations !== null
  const showCollections =
    (focusTab === 'all' || focusTab === 'lab') && overview.collections !== null
  const showLogs = focusTab === 'all' && overview.recentLogs !== null

  // Quick route shortcuts covering ALL authorized routes in the system
  const quickRoutes: {
    href: string
    label: string
    group: string
    icon: React.ComponentType<{ className?: string }>
  }[] = [
    {
      href: '/stock-requests',
      label: access.canViewTransactions
        ? 'Solicitações de Materiais'
        : 'Solicitar Materiais',
      group: 'Estoque',
      icon: ClipboardList,
    },
    ...(access.canViewTransactions
      ? [
          {
            href: '/nfe-inbox',
            label: 'Caixa NF-e (SEFAZ)',
            group: 'Estoque',
            icon: Inbox,
          },
          {
            href: '/transactions',
            label: 'Transações',
            group: 'Estoque',
            icon: ArrowRightLeft,
          },
        ]
      : []),
    ...(access.canViewItems
      ? [
          {
            href: '/items',
            label: 'Catálogo de Itens',
            group: 'Estoque',
            icon: Package,
          },
        ]
      : []),
    ...(access.canViewStockAudit
      ? [
          {
            href: '/stock-audit',
            label: 'Validades & Estoque',
            group: 'Estoque',
            icon: CalendarClock,
          },
        ]
      : []),
    ...(access.canViewReports
      ? [
          {
            href: '/reports',
            label: 'Relatórios Analíticos',
            group: 'Estoque',
            icon: BarChart3,
          },
        ]
      : []),
    ...(access.canViewFinancial
      ? [
          {
            href: '/cash-closures',
            label: 'Fechamentos de Caixa',
            group: 'Financeiro',
            icon: Wallet,
          },
        ]
      : []),
    ...(access.canViewEvaluations
      ? [
          {
            href: '/evaluations',
            label: 'Atendimentos',
            group: 'RH',
            icon: Star,
          },
        ]
      : []),
    {
      href: '/hr-reports',
      label: 'Relatórios de Atividades',
      group: 'RH',
      icon: FileText,
    },
    ...(access.canManageBirthdays
      ? [
          {
            href: '/birthdays',
            label: 'Aniversariantes',
            group: 'RH',
            icon: Cake,
          },
        ]
      : []),
    ...(access.canManageEmployees
      ? [
          {
            href: '/employees',
            label: 'Quadro de Colaboradores',
            group: 'RH',
            icon: Users,
          },
        ]
      : []),
    {
      href: '/employees/requests',
      label: access.canManageEmployees
        ? 'Solicitações e Documentos'
        : 'Minhas Solicitações',
      group: 'RH',
      icon: FileCheck2,
    },
    {
      href: '/employees/submissions',
      label: access.canManageEmployees
        ? 'Atestados e Envios'
        : 'Enviar Atestados',
      group: 'RH',
      icon: FileUp,
    },
    ...(access.canViewCollections
      ? [
          {
            href: '/collections',
            label: 'Recoletas',
            group: 'Laboratório',
            icon: Syringe,
          },
        ]
      : []),
    ...(access.canViewSettings
      ? [
          {
            href: '/settings',
            label: 'Geral e Acessos',
            group: 'Configurações',
            icon: Settings,
          },
        ]
      : []),
    ...(access.canViewLogs
      ? [
          {
            href: '/logs',
            label: 'Logs de Auditoria',
            group: 'Configurações',
            icon: History,
          },
        ]
      : []),
  ]

  const evalPieData = overview.evaluations
    ? RATING_META.map((m) => ({
        name: m.label,
        value: overview.evaluations?.breakdown[m.key] ?? 0,
        color: m.color,
      })).filter((d) => d.value > 0)
    : []

  const maxReasonCount =
    overview.collections?.topReasons.reduce(
      (max, r) => Math.max(max, r.count),
      1
    ) || 1

  return (
    <div
      className={`space-y-6 transition-opacity ${isPending ? 'opacity-70' : 'opacity-100'}`}
    >
      {/* Top Header + Interactive Period & Unit Filters */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <LayoutDashboard className="h-6 w-6 sm:h-7 sm:w-7 text-primary shrink-0" />
            <h1 className="font-display text-primary text-2xl sm:text-3xl font-bold">
              Dashboard
            </h1>
          </div>
          <p className="text-sm text-on-surface-variant mt-0.5">
            Olá, <strong className="text-on-surface">{userName}</strong> —
            painel integrado de{' '}
            {new Date(overview.range.start).toLocaleDateString('pt-BR')} até{' '}
            {new Date(overview.range.end).toLocaleDateString('pt-BR')}.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
          {/* Period Selector Pills */}
          <div className="inline-flex items-center overflow-x-auto max-w-full rounded-lg border border-surface-container bg-surface-container-lowest p-1">
            {PERIOD_OPTIONS.map((opt) => {
              const active = overview.period === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handlePeriodChange(opt.value)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary text-on-primary shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          {hasAllUnits && (
            <DashboardUnitFilter
              units={units}
              selectedUnitId={selectedUnitId}
            />
          )}
        </div>
      </div>

      {/* Central de Pendências (Actionable Live Strip) */}
      <div className="rounded-xl border border-surface-container bg-surface p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mr-1">
            Atenção Agora:
          </span>

          {pendingAlerts.length === 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 px-3 py-1 text-xs font-semibold">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Tudo em dia — nenhuma pendência crítica nos seus módulos
            </span>
          ) : (
            pendingAlerts.map((alert) => {
              const Icon = alert.icon
              return (
                <Link
                  key={alert.id}
                  href={alert.href}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${toneClasses[alert.tone]}`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{alert.count}</span>
                  <span className="font-medium">{alert.label}</span>
                  <ArrowRight className="h-3 w-3 opacity-70" />
                </Link>
              )
            })
          )}
        </div>
      </div>

      {/* Focus Tabs (Only shown when user has 2+ pillars) */}
      {availableTabs.length > 2 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-surface-container pb-2">
          {availableTabs.map((tab) => {
            const active = focusTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFocusTab(tab.id)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary text-on-primary shadow-xs'
                    : 'text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      )}

      {/* Executive KPI Grid (All Authorized Pillars) */}
      {focusTab === 'all' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {overview.financial && (
            <Link href="/cash-closures" className="group block">
              <Card className="h-full border-surface-container hover:border-primary/40 transition-all shadow-xs">
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                      Financeiro
                    </span>
                    <Wallet className="h-4 w-4 text-emerald-600" />
                  </div>
                  <p className="text-xl font-bold text-on-surface">
                    {formatBRL(overview.financial.periodTotal)}
                  </p>
                  <p className="text-[11px] text-on-surface-variant">
                    {overview.financial.closedCount} fechados •{' '}
                    <span
                      className={
                        overview.financial.openClosuresCount > 0
                          ? 'font-semibold text-amber-600'
                          : ''
                      }
                    >
                      {overview.financial.openClosuresCount} em aberto
                    </span>
                  </p>
                </CardContent>
              </Card>
            </Link>
          )}

          {overview.inventory && (
            <Link href="/transactions" className="group block">
              <Card className="h-full border-surface-container hover:border-primary/40 transition-all shadow-xs">
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                      Estoque Atual
                    </span>
                    <Boxes className="h-4 w-4 text-primary" />
                  </div>
                  <p className="text-xl font-bold text-on-surface">
                    {formatBRL(overview.inventory.stockTotalValue)}
                  </p>
                  <p className="text-[11px] text-on-surface-variant">
                    {overview.inventory.stockTotalQuantity.toLocaleString(
                      'pt-BR'
                    )}{' '}
                    un. em lotes ativos
                  </p>
                </CardContent>
              </Card>
            </Link>
          )}

          {overview.sefaz && (
            <Link href="/nfe-inbox" className="group block">
              <Card className="h-full border-surface-container hover:border-primary/40 transition-all shadow-xs">
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                      Caixa NF-e
                    </span>
                    <Inbox className="h-4 w-4 text-emerald-600" />
                  </div>
                  <p className="text-xl font-bold text-on-surface">
                    {overview.sefaz.readyToImportCount}{' '}
                    <span className="text-xs font-medium text-on-surface-variant">
                      prontas
                    </span>
                  </p>
                  <p className="text-[11px] text-on-surface-variant">
                    {overview.sefaz.pendingXmlCount} resumos •{' '}
                    {overview.sefaz.activeCertsCount} CNPJ(s) A1
                  </p>
                </CardContent>
              </Card>
            </Link>
          )}

          {overview.hr && (
            <Link
              href={
                overview.hr.canEmployees
                  ? '/employees'
                  : overview.hr.canBirthdays
                    ? '/birthdays'
                    : '/hr-reports'
              }
              className="group block"
            >
              <Card className="h-full border-surface-container hover:border-primary/40 transition-all shadow-xs">
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                      RH & Equipe
                    </span>
                    <Users className="h-4 w-4 text-sky-600" />
                  </div>
                  <p className="text-xl font-bold text-on-surface">
                    {overview.hr.canEmployees
                      ? overview.hr.activeEmployeesCount
                      : overview.hr.sentHrReportsCount}{' '}
                    <span className="text-xs font-medium text-on-surface-variant">
                      {overview.hr.canEmployees ? 'ativos' : 'relatórios'}
                    </span>
                  </p>
                  <p className="text-[11px] text-on-surface-variant">
                    {overview.hr.birthdaysThisMonthCount} aniv. no mês •{' '}
                    {overview.hr.openRequestsCount +
                      overview.hr.pendingSubmissionsCount}{' '}
                    pendências
                  </p>
                </CardContent>
              </Card>
            </Link>
          )}

          {overview.evaluations && (
            <Link href="/evaluations" className="group block">
              <Card className="h-full border-surface-container hover:border-primary/40 transition-all shadow-xs">
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                      Atendimentos
                    </span>
                    <Star className="h-4 w-4 text-amber-500" />
                  </div>
                  <p className="text-xl font-bold text-on-surface">
                    {overview.evaluations.satisfactionRate}%
                  </p>
                  <p className="text-[11px] text-on-surface-variant">
                    aprovação em {overview.evaluations.totalCount} avaliações
                  </p>
                </CardContent>
              </Card>
            </Link>
          )}

          {overview.collections && (
            <Link href="/collections" className="group block">
              <Card className="h-full border-surface-container hover:border-primary/40 transition-all shadow-xs">
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                      Laboratório
                    </span>
                    <FlaskConical className="h-4 w-4 text-violet-600" />
                  </div>
                  <p className="text-xl font-bold text-on-surface">
                    {overview.collections.totalCount}{' '}
                    <span className="text-xs font-medium text-on-surface-variant">
                      recoletas
                    </span>
                  </p>
                  <p className="text-[11px] text-on-surface-variant truncate">
                    {overview.collections.topReasons[0]
                      ? `Top: ${overview.collections.topReasons[0].reason}`
                      : 'Sem registros no período'}
                  </p>
                </CardContent>
              </Card>
            </Link>
          )}
        </div>
      )}

      {/* SECTION 1: FINANCIAL + INVENTORY FLOW CHARTS */}
      {(showFinancial || showInventory) && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Financial Cash Closures Chart & Recent */}
          {showFinancial && overview.financial && (
            <Card className="border-surface-container shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <CardTitle className="text-base font-bold text-primary flex items-center gap-2">
                    <Wallet className="h-4 w-4" />
                    Financeiro — Fechamentos de Caixa
                  </CardTitle>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Fechado:{' '}
                    <strong>{formatBRL(overview.financial.closedTotal)}</strong>
                    {overview.financial.openTotal > 0 && (
                      <>
                        {' '}
                        • Em aberto:{' '}
                        <strong className="text-amber-600">
                          {formatBRL(overview.financial.openTotal)}
                        </strong>
                      </>
                    )}
                  </p>
                </div>
                <Link
                  href="/cash-closures"
                  className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                >
                  Abrir Caixas <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={overview.financial.dailySeries}
                      margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient
                          id="cashFill"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor="#10b981"
                            stopOpacity={0.3}
                          />
                          <stop
                            offset="95%"
                            stopColor="#10b981"
                            stopOpacity={0}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatShortDay}
                        tick={{ fontSize: 11 }}
                        minTickGap={20}
                      />
                      <YAxis
                        tickFormatter={formatCompactBRL}
                        tick={{ fontSize: 11 }}
                        width={62}
                      />
                      <Tooltip
                        contentStyle={CHART_TOOLTIP_STYLE}
                        formatter={(val) => [
                          formatBRL(Number(val ?? 0)),
                          'Fechamentos',
                        ]}
                        labelFormatter={(label) =>
                          `Dia ${formatShortDay(String(label))}`
                        }
                      />
                      <Area
                        type="monotone"
                        dataKey="total"
                        stroke="#10b981"
                        strokeWidth={2}
                        fill="url(#cashFill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                {overview.financial.recentClosures.length > 0 && (
                  <div className="space-y-1.5 border-t border-surface-container pt-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                      Últimos Caixas Lançados
                    </p>
                    {overview.financial.recentClosures.slice(0, 4).map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between text-xs rounded-md bg-surface-container-lowest px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-on-surface">
                            {c.unitName}
                          </span>
                          <span className="text-on-surface-variant">
                            {' '}
                            • {c.operatorName} •{' '}
                            {new Date(c.cashDate).toLocaleDateString('pt-BR')}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-bold text-on-surface">
                            {formatBRL(c.value)}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              c.status === 'CLOSED'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {c.status === 'CLOSED' ? 'Fechado' : 'Aberto'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Inventory Daily Flow Chart (Entries vs Exits) */}
          {showInventory && overview.inventory && (
            <Card className="border-surface-container shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <CardTitle className="text-base font-bold text-primary flex items-center gap-2">
                    <Boxes className="h-4 w-4" />
                    Estoque — Fluxo no Período (Entradas × Saídas)
                  </CardTitle>
                  <div className="flex flex-wrap items-center gap-3 text-xs mt-0.5">
                    <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      Entradas: {formatBRL(overview.inventory.periodEntries)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-rose-600 font-semibold">
                      <ArrowDownRight className="h-3.5 w-3.5" />
                      Saídas: {formatBRL(overview.inventory.periodExits)}
                    </span>
                  </div>
                </div>
                <Link
                  href="/transactions"
                  className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                >
                  Movimentações <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={overview.inventory.dailyFlow}
                      margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient
                          id="invEntriesFill"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor="#38bdf8"
                            stopOpacity={0.28}
                          />
                          <stop
                            offset="95%"
                            stopColor="#38bdf8"
                            stopOpacity={0}
                          />
                        </linearGradient>
                        <linearGradient
                          id="invExitsFill"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor="#fb7185"
                            stopOpacity={0.26}
                          />
                          <stop
                            offset="95%"
                            stopColor="#fb7185"
                            stopOpacity={0}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.16} />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatShortDay}
                        tick={{ fontSize: 11 }}
                        minTickGap={20}
                      />
                      <YAxis
                        tickFormatter={formatCompactBRL}
                        tick={{ fontSize: 11 }}
                        width={62}
                      />
                      <Tooltip
                        contentStyle={CHART_TOOLTIP_STYLE}
                        formatter={(val, name) => [
                          formatBRL(Number(val ?? 0)),
                          name === 'entries' ? 'Entradas' : 'Saídas',
                        ]}
                        labelFormatter={(label) =>
                          `Dia ${formatShortDay(String(label))}`
                        }
                      />
                      <Area
                        type="monotone"
                        dataKey="entries"
                        stroke="#38bdf8"
                        fill="url(#invEntriesFill)"
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="exits"
                        stroke="#fb7185"
                        fill="url(#invExitsFill)"
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                {/* Unit or Sector Breakdown */}
                <div className="space-y-1.5 border-t border-surface-container pt-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                      {overview.inventory.groupedBy === 'sector'
                        ? 'Movimentação por Setor'
                        : 'Movimentação por Unidade'}
                    </p>
                    <Link
                      href="/stock-audit"
                      className="text-[11px] font-medium text-primary hover:underline"
                    >
                      Conferir Validades & Mínimos →
                    </Link>
                  </div>
                  {overview.inventory.groups.length === 0 ? (
                    <p className="text-xs text-on-surface-variant py-2">
                      Sem movimentações no período selecionado.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {overview.inventory.groups.slice(0, 6).map((g) => (
                        <div
                          key={g.id}
                          className="rounded-md bg-surface-container-lowest px-2.5 py-2 text-xs flex items-center justify-between gap-2"
                        >
                          <span className="font-semibold text-on-surface truncate">
                            {g.name}
                          </span>
                          <div className="text-right shrink-0 font-mono text-[11px]">
                            <span className="text-emerald-600">
                              +{formatCompactBRL(g.entries)}
                            </span>{' '}
                            /{' '}
                            <span className="text-rose-600">
                              -{formatCompactBRL(g.exits)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* SECTION 2: EVALUATIONS + HR + LABORATORY */}
      {(showEvaluations || showHr || showCollections) && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Evaluations Donut & Podium */}
          {showEvaluations && overview.evaluations && (
            <Card className="border-surface-container shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <CardTitle className="text-base font-bold text-primary flex items-center gap-2">
                    <Star className="h-4 w-4 text-amber-500" />
                    Atendimentos & Pódio
                  </CardTitle>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {overview.evaluations.scope === 'own'
                      ? 'Suas avaliações no período'
                      : `${overview.evaluations.totalCount} avaliações • ${overview.evaluations.satisfactionRate}% aprovação`}
                  </p>
                </div>
                <Link
                  href="/evaluations"
                  className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                >
                  Detalhes <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>
              <CardContent className="space-y-4">
                {evalPieData.length === 0 ? (
                  <p className="text-xs text-on-surface-variant py-8 text-center">
                    Nenhuma avaliação registrada neste período.
                  </p>
                ) : (
                  <div className="flex items-center gap-3">
                    <div className="h-36 w-36 shrink-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={evalPieData}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={36}
                            outerRadius={58}
                            paddingAngle={2}
                          >
                            {evalPieData.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="flex-1 space-y-1.5 text-xs">
                      {RATING_META.map((m) => (
                        <div
                          key={m.key}
                          className="flex items-center justify-between"
                        >
                          <span className="flex items-center gap-1.5 text-on-surface-variant">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: m.color }}
                            />
                            {m.label}
                          </span>
                          <span className="font-bold text-on-surface">
                            {overview.evaluations?.breakdown[m.key] ?? 0}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {overview.evaluations.topSellers.length > 0 && (
                  <div className="space-y-1.5 border-t border-surface-container pt-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant flex items-center gap-1">
                      <Trophy className="h-3.5 w-3.5 text-amber-500" />
                      Top 3 no Período
                    </p>
                    {overview.evaluations.topSellers.map((seller, idx) => (
                      <div
                        key={seller.sellerId}
                        className="flex items-center justify-between rounded-md bg-surface-container-lowest px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-semibold text-on-surface truncate">
                          {idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'}{' '}
                          {seller.name}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-emerald-600 font-bold">
                          {seller.excellent} ótimo • {seller.total} tot.
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* HR Summary & Upcoming Birthdays */}
          {showHr && overview.hr && (
            <Card className="border-surface-container shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <CardTitle className="text-base font-bold text-primary flex items-center gap-2">
                    <Users className="h-4 w-4 text-sky-600" />
                    Recursos Humanos
                  </CardTitle>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Equipe, documentos, atestados e aniversariantes
                  </p>
                </div>
                {overview.hr.canEmployees && (
                  <Link
                    href="/employees"
                    className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                  >
                    Colaboradores <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {overview.hr.canEmployees && (
                    <>
                      <Link
                        href="/employees/requests"
                        className="rounded-lg bg-surface-container-lowest border border-surface-container p-2.5 hover:border-primary/40 transition-colors"
                      >
                        <p className="text-[11px] text-on-surface-variant">
                          Solicitações Docs
                        </p>
                        <p className="text-lg font-bold text-on-surface">
                          {overview.hr.openRequestsCount}
                        </p>
                      </Link>
                      <Link
                        href="/employees/submissions"
                        className="rounded-lg bg-surface-container-lowest border border-surface-container p-2.5 hover:border-primary/40 transition-colors"
                      >
                        <p className="text-[11px] text-on-surface-variant">
                          Atestados/Envios
                        </p>
                        <p className="text-lg font-bold text-on-surface">
                          {overview.hr.pendingSubmissionsCount}
                        </p>
                      </Link>
                    </>
                  )}
                  {overview.hr.canHrReports && (
                    <Link
                      href="/hr-reports"
                      className="rounded-lg bg-surface-container-lowest border border-surface-container p-2.5 hover:border-primary/40 transition-colors"
                    >
                      <p className="text-[11px] text-on-surface-variant">
                        Relatórios Enviados
                      </p>
                      <p className="text-lg font-bold text-on-surface">
                        {overview.hr.sentHrReportsCount}
                      </p>
                    </Link>
                  )}
                  {overview.hr.canBirthdays && (
                    <Link
                      href="/birthdays"
                      className="rounded-lg bg-surface-container-lowest border border-surface-container p-2.5 hover:border-primary/40 transition-colors"
                    >
                      <p className="text-[11px] text-on-surface-variant">
                        Aniversariantes (Mês)
                      </p>
                      <p className="text-lg font-bold text-violet-600">
                        {overview.hr.birthdaysThisMonthCount}
                      </p>
                    </Link>
                  )}
                </div>

                {overview.hr.canBirthdays && (
                  <div className="space-y-1.5 border-t border-surface-container pt-3">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant flex items-center gap-1">
                        <Cake className="h-3.5 w-3.5 text-violet-600" />
                        Próximos 14 dias
                      </p>
                      <Link
                        href="/birthdays"
                        className="text-[11px] font-medium text-primary hover:underline"
                      >
                        Gerar cards →
                      </Link>
                    </div>
                    {overview.hr.upcomingBirthdays.length === 0 ? (
                      <p className="text-xs text-on-surface-variant py-1">
                        Nenhum aniversariante nos próximos 14 dias.
                      </p>
                    ) : (
                      overview.hr.upcomingBirthdays.slice(0, 4).map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between rounded-md bg-surface-container-lowest px-2.5 py-1.5 text-xs"
                        >
                          <span className="font-semibold text-on-surface truncate">
                            {b.fullName}
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              b.daysUntil === 0
                                ? 'bg-violet-600 text-white'
                                : 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                            }`}
                          >
                            {b.daysUntil === 0
                              ? 'Hoje! 🎉'
                              : `${String(b.day).padStart(2, '0')}/${String(b.month).padStart(2, '0')} (${b.daysUntil}d)`}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Laboratory Collections Trend & Top Reasons */}
          {showCollections && overview.collections && (
            <Card className="border-surface-container shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <CardTitle className="text-base font-bold text-primary flex items-center gap-2">
                    <FlaskConical className="h-4 w-4 text-violet-600" />
                    Laboratório — Recoletas
                  </CardTitle>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {overview.collections.totalCount} recoleta(s) no período
                  </p>
                </div>
                <Link
                  href="/collections"
                  className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                >
                  Abrir Recoletas <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="h-32 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={overview.collections.dailySeries}
                      margin={{ top: 4, right: 4, left: -24, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatShortDay}
                        tick={{ fontSize: 10 }}
                        minTickGap={20}
                      />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                      <Tooltip
                        contentStyle={CHART_TOOLTIP_STYLE}
                        formatter={(val) => [
                          `${Number(val ?? 0)} recoleta(s)`,
                          'Total',
                        ]}
                        labelFormatter={(label) =>
                          `Dia ${formatShortDay(String(label))}`
                        }
                      />
                      <Bar
                        dataKey="count"
                        fill="#7c3aed"
                        radius={[3, 3, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="space-y-2 border-t border-surface-container pt-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Principais Motivos
                  </p>
                  {overview.collections.topReasons.length === 0 ? (
                    <p className="text-xs text-on-surface-variant">
                      Nenhuma recoleta no período.
                    </p>
                  ) : (
                    overview.collections.topReasons.map((r) => (
                      <div key={r.reason} className="space-y-1 text-xs">
                        <div className="flex justify-between gap-2">
                          <span className="text-on-surface truncate">
                            {r.reason}
                          </span>
                          <span className="font-mono font-bold text-primary shrink-0">
                            {r.count}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-surface-container overflow-hidden">
                          <div
                            className="h-full rounded-full bg-violet-600"
                            style={{
                              width: `${Math.round((r.count / maxReasonCount) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* SECTION 3: QUICK ACCESS TO ALL ROUTES + RECENT AUDIT FEED */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card
          className={`border-surface-container shadow-sm ${
            showLogs ? 'lg:col-span-7' : 'lg:col-span-12'
          }`}
        >
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold text-primary">
              Acesso Rápido aos Módulos do Sistema
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {quickRoutes.map((route) => {
                const Icon = route.icon
                return (
                  <Link
                    key={route.href}
                    href={route.href}
                    className="group flex flex-col justify-between gap-2 rounded-lg border border-surface-container bg-surface-container-lowest p-3 hover:border-primary/50 hover:bg-primary/5 transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <Icon className="h-4 w-4 text-primary" />
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">
                        {route.group}
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-on-surface group-hover:text-primary leading-tight">
                      {route.label}
                    </span>
                  </Link>
                )
              })}
            </div>
          </CardContent>
        </Card>

        {showLogs && overview.recentLogs && (
          <Card className="border-surface-container shadow-sm lg:col-span-5">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="text-base font-bold text-primary flex items-center gap-2">
                <History className="h-4 w-4" />
                Atividade Recente (Auditoria)
              </CardTitle>
              <Link
                href="/logs"
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
              >
                Ver todos <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </CardHeader>
            <CardContent className="space-y-2">
              {overview.recentLogs.length === 0 ? (
                <p className="text-xs text-on-surface-variant py-4 text-center">
                  Nenhuma ação auditada recentemente.
                </p>
              ) : (
                overview.recentLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-md bg-surface-container-lowest px-3 py-2 text-xs space-y-0.5 border border-outline/10"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-on-surface truncate">
                        {log.userName}
                      </span>
                      <span className="font-mono text-[10px] text-on-surface-variant shrink-0">
                        {formatDateTimeShort(log.createdAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant line-clamp-2">
                      {log.details}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}

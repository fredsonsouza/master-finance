'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { Category } from '@/http/get-categories'
import type { Item } from '@/http/get-items'
import type { Unit } from '@/http/get-units'
import type {
  ExpirationBucket,
  StockExpirationAuditResponse,
  StockLevelStatus,
  StockLevelsAuditResponse,
} from '@/http/stock-inventory'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Download,
  Loader2,
  PackageMinus,
  Printer,
  Search,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { useReactToPrint } from 'react-to-print'
import { toast } from 'sonner'
import {
  fetchExpirationAuditAction,
  fetchStockLevelsAuditAction,
} from './actions'

interface Props {
  initialExpirationData: StockExpirationAuditResponse
  initialLevelsData: StockLevelsAuditResponse
  categories: Category[]
  items: Item[]
  units: Unit[]
}

function formatBRL(val: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(val)
}

function formatDateBr(iso: string | null) {
  if (!iso) return 'Sem validade'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

function downloadCsv(filename: string, headers: string[], rows: string[][]) {
  const escapeCell = (cell: string) => `"${String(cell).replace(/"/g, '""')}"`
  const csvBody = [
    headers.map(escapeCell).join(';'),
    ...rows.map((r) => r.map(escapeCell).join(';')),
  ].join('\r\n')
  const blob = new Blob([`\uFEFF${csvBody}`], {
    type: 'text/csv;charset=utf-8;',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function renderBucketBadge(
  bucket: ExpirationBucket,
  daysUntilExpiration: number | null
) {
  switch (bucket) {
    case 'EXPIRED':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30 px-2 py-0.5 text-[10px] font-bold">
          <AlertTriangle className="h-3 w-3" />
          Vencido
          {daysUntilExpiration !== null && daysUntilExpiration < 0
            ? ` (${Math.abs(daysUntilExpiration)}d)`
            : ' (hoje)'}
        </span>
      )
    case 'EXPIRING_30':
      return (
        <span className="inline-flex items-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold">
          Vence em {daysUntilExpiration}d
        </span>
      )
    case 'EXPIRING_60':
      return (
        <span className="inline-flex items-center rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-400 border border-sky-500/30 px-2 py-0.5 text-[10px] font-semibold">
          {daysUntilExpiration}d (31–60d)
        </span>
      )
    case 'OK':
      return (
        <span className="inline-flex items-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold">
          No prazo
        </span>
      )
    default:
      return (
        <span className="inline-flex items-center rounded-full bg-surface-container text-on-surface-variant px-2 py-0.5 text-[10px] font-medium">
          Sem validade
        </span>
      )
  }
}

function renderLevelBadge(status: StockLevelStatus) {
  switch (status) {
    case 'BELOW_MIN':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30 px-2 py-0.5 text-[10px] font-bold">
          <AlertTriangle className="h-3 w-3" />
          Abaixo do Mínimo
        </span>
      )
    case 'BELOW_IDEAL':
      return (
        <span className="inline-flex items-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold">
          Abaixo do Ideal
        </span>
      )
    case 'OK':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold">
          <CheckCircle2 className="h-3 w-3" />
          Adequado
        </span>
      )
    default:
      return (
        <span className="inline-flex items-center rounded-full bg-surface-container text-on-surface-variant px-2 py-0.5 text-[10px] font-medium">
          Sem parâmetro
        </span>
      )
  }
}

export function StockAuditContent({
  initialExpirationData,
  initialLevelsData,
  categories,
  items,
  units,
}: Props) {
  const [activeTab, setActiveTab] = useState<'expirations' | 'levels'>(
    'expirations'
  )

  // Expirations state
  const [expData, setExpData] = useState(initialExpirationData)
  const [expUnitId, setExpUnitId] = useState('')
  const [expCategoryId, setExpCategoryId] = useState('')
  const [expItemId, setExpItemId] = useState('')
  const [expStatus, setExpStatus] = useState<'ALL' | ExpirationBucket>('ALL')
  const [expSearch, setExpSearch] = useState('')
  const [loadingExp, setLoadingExp] = useState(false)

  // Levels state
  const [lvlData, setLvlData] = useState(initialLevelsData)
  const [lvlUnitId, setLvlUnitId] = useState('')
  const [lvlCategoryId, setLvlCategoryId] = useState('')
  const [lvlStatus, setLvlStatus] = useState<'ALL' | StockLevelStatus>('ALL')
  const [lvlSearch, setLvlSearch] = useState('')
  const [loadingLvl, setLoadingLvl] = useState(false)

  const expPrintRef = useRef<HTMLDivElement>(null)
  const lvlPrintRef = useRef<HTMLDivElement>(null)

  const handlePrintExpirations = useReactToPrint({
    contentRef: expPrintRef,
    documentTitle: `Conferencia_Validades_${new Date().toISOString().slice(0, 10)}`,
  })

  const handlePrintLevels = useReactToPrint({
    contentRef: lvlPrintRef,
    documentTitle: `Reposicao_Estoque_${new Date().toISOString().slice(0, 10)}`,
  })

  async function reloadExpirations(overrides?: {
    unitId?: string
    categoryId?: string
    itemId?: string
    status?: 'ALL' | ExpirationBucket
    search?: string
  }) {
    setLoadingExp(true)
    const res = await fetchExpirationAuditAction({
      unitId: (overrides?.unitId ?? expUnitId) || undefined,
      categoryId: (overrides?.categoryId ?? expCategoryId) || undefined,
      itemId: (overrides?.itemId ?? expItemId) || undefined,
      status: overrides?.status ?? expStatus,
      search: (overrides?.search ?? expSearch).trim() || undefined,
    })
    setLoadingExp(false)
    if (res.success && res.data) {
      setExpData(res.data)
    } else if (res.message) {
      toast.error(res.message)
    }
  }

  async function reloadLevels(overrides?: {
    unitId?: string
    categoryId?: string
    levelStatus?: 'ALL' | StockLevelStatus
    search?: string
  }) {
    setLoadingLvl(true)
    const res = await fetchStockLevelsAuditAction({
      unitId: (overrides?.unitId ?? lvlUnitId) || undefined,
      categoryId: (overrides?.categoryId ?? lvlCategoryId) || undefined,
      levelStatus: overrides?.levelStatus ?? lvlStatus,
      search: (overrides?.search ?? lvlSearch).trim() || undefined,
    })
    setLoadingLvl(false)
    if (res.success && res.data) {
      setLvlData(res.data)
    } else if (res.message) {
      toast.error(res.message)
    }
  }

  function handleExportExpirationsCsv() {
    downloadCsv(
      `conferencia_validades_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Item',
        'Marca',
        'Categoria',
        'Unidade',
        'Lote',
        'Validade',
        'Status',
        'Dias p/ Vencer',
        'Saldo',
        'Unid.',
        'Custo Unit.',
        'Total',
      ],
      expData.batches.map((b) => [
        b.itemName,
        b.brandName,
        b.categoryName || '',
        b.unitName,
        b.batchNumber || '',
        formatDateBr(b.expirationDate),
        b.expirationBucket,
        b.daysUntilExpiration !== null ? String(b.daysUntilExpiration) : '',
        String(b.currentQuantity),
        b.unitOfMeasure,
        b.unitCost.toFixed(2).replace('.', ','),
        b.totalValue.toFixed(2).replace('.', ','),
      ])
    )
  }

  function handleExportLevelsCsv() {
    downloadCsv(
      `niveis_estoque_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Item',
        'Categoria',
        'Unidade',
        'Saldo Atual',
        'Estoque Mínimo',
        'Estoque Ideal',
        'Sugestão Compra',
        'Status',
      ],
      lvlData.items.map((it) => [
        it.itemName,
        it.categoryName || '',
        it.unitOfMeasure,
        String(it.currentStock),
        it.minQuantity !== null ? String(it.minQuantity) : '',
        it.idealQuantity !== null ? String(it.idealQuantity) : '',
        String(it.suggestedOrderQty),
        it.levelStatus,
      ])
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-primary text-3xl font-bold">
            Validades & Níveis de Estoque
          </h1>
          <p className="text-on-surface-variant">
            Conferência de lotes FEFO (checklist físico) e alertas de reposição
            por estoque mínimo/ideal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'expirations' ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportExpirationsCsv}
                disabled={expData.batches.length === 0}
                className="gap-1.5 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                CSV (Excel)
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => handlePrintExpirations()}
                disabled={expData.batches.length === 0}
                className="gap-1.5 cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                Imprimir Checklist PDF
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportLevelsCsv}
                disabled={lvlData.items.length === 0}
                className="gap-1.5 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                CSV (Excel)
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => handlePrintLevels()}
                disabled={lvlData.items.length === 0}
                className="gap-1.5 cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                Imprimir Lista de Reposição
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-outline/15 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('expirations')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'expirations'
              ? 'bg-primary text-on-primary shadow-xs'
              : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <CalendarClock className="h-4 w-4" />
          Conferência de Validades & Lotes (
          {expData.summary.expiredCount + expData.summary.expiring30Count}{' '}
          alertas)
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('levels')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'levels'
              ? 'bg-primary text-on-primary shadow-xs'
              : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <PackageMinus className="h-4 w-4" />
          Estoque Mínimo & Ideal ({lvlData.summary.belowMinCount} críticos)
        </button>
      </div>

      {activeTab === 'expirations' ? (
        <div className="space-y-4">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <button
              type="button"
              onClick={() => {
                setExpStatus('EXPIRED')
                reloadExpirations({ status: 'EXPIRED' })
              }}
              className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                expStatus === 'EXPIRED'
                  ? 'border-rose-500 bg-rose-500/15'
                  : 'border-rose-500/25 bg-rose-500/5 hover:bg-rose-500/10'
              }`}
            >
              <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                Vencidos
              </span>
              <p className="text-2xl font-bold text-rose-700 dark:text-rose-300 mt-1">
                {expData.summary.expiredCount}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setExpStatus('EXPIRING_30')
                reloadExpirations({ status: 'EXPIRING_30' })
              }}
              className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                expStatus === 'EXPIRING_30'
                  ? 'border-amber-500 bg-amber-500/15'
                  : 'border-amber-500/25 bg-amber-500/5 hover:bg-amber-500/10'
              }`}
            >
              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                Vence em até 30d
              </span>
              <p className="text-2xl font-bold text-amber-700 dark:text-amber-300 mt-1">
                {expData.summary.expiring30Count}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setExpStatus('EXPIRING_60')
                reloadExpirations({ status: 'EXPIRING_60' })
              }}
              className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                expStatus === 'EXPIRING_60'
                  ? 'border-sky-500 bg-sky-500/15'
                  : 'border-sky-500/25 bg-sky-500/5 hover:bg-sky-500/10'
              }`}
            >
              <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                31 a 60 dias
              </span>
              <p className="text-2xl font-bold text-sky-700 dark:text-sky-300 mt-1">
                {expData.summary.expiring60Count}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setExpStatus('OK')
                reloadExpirations({ status: 'OK' })
              }}
              className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                expStatus === 'OK'
                  ? 'border-emerald-500 bg-emerald-500/15'
                  : 'border-emerald-500/25 bg-emerald-500/5 hover:bg-emerald-500/10'
              }`}
            >
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                No Prazo (&gt;60d)
              </span>
              <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">
                {expData.summary.okCount}
              </p>
            </button>

            <div className="rounded-xl border border-surface-container bg-surface p-3.5">
              <span className="text-[11px] font-semibold text-on-surface-variant">
                Valor em Risco (≤30d)
              </span>
              <p className="text-lg font-bold text-rose-700 dark:text-rose-400 mt-1.5">
                {formatBRL(expData.summary.atRiskValue)}
              </p>
            </div>
          </div>

          {/* Filters */}
          <Card className="border-surface-container bg-surface shadow-sm">
            <CardContent className="p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  reloadExpirations()
                }}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5"
              >
                <div className="relative lg:col-span-2">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
                  <Input
                    value={expSearch}
                    onChange={(e) => setExpSearch(e.target.value)}
                    placeholder="Buscar produto, marca ou lote..."
                    className="pl-9 h-9 text-xs bg-surface-container-lowest"
                  />
                </div>

                <select
                  value={expCategoryId}
                  onChange={(e) => {
                    setExpCategoryId(e.target.value)
                    reloadExpirations({ categoryId: e.target.value })
                  }}
                  className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="">Todas as Categorias</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  value={expItemId}
                  onChange={(e) => {
                    setExpItemId(e.target.value)
                    reloadExpirations({ itemId: e.target.value })
                  }}
                  className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="">Todos os Itens</option>
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name}
                    </option>
                  ))}
                </select>

                <select
                  value={expStatus}
                  onChange={(e) => {
                    const val = e.target.value as 'ALL' | ExpirationBucket
                    setExpStatus(val)
                    reloadExpirations({ status: val })
                  }}
                  className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="ALL">Todos os Status</option>
                  <option value="EXPIRED">Somente Vencidos</option>
                  <option value="EXPIRING_30">Vence em até 30 dias</option>
                  <option value="EXPIRING_60">Vence em 31 a 60 dias</option>
                  <option value="OK">No Prazo (&gt;60d)</option>
                  <option value="NO_EXPIRATION">Sem Validade</option>
                </select>

                <div className="flex gap-1.5">
                  {units.length > 1 && (
                    <select
                      value={expUnitId}
                      onChange={(e) => {
                        setExpUnitId(e.target.value)
                        reloadExpirations({ unitId: e.target.value })
                      }}
                      className="h-9 flex-1 rounded-md border border-outline bg-surface text-on-surface px-2 text-xs cursor-pointer"
                    >
                      <option value="">Todas Unid.</option>
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <Button
                    type="submit"
                    size="sm"
                    disabled={loadingExp}
                    className="h-9 px-3 text-xs cursor-pointer"
                  >
                    {loadingExp ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      'Filtrar'
                    )}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Printable Checklist Table */}
          <Card className="border-surface-container shadow-sm">
            <CardContent className="p-4">
              <div ref={expPrintRef} className="print:p-6 print:text-black">
                <div className="hidden print:block border-b border-zinc-300 pb-3 mb-4">
                  <h2 className="text-lg font-bold">
                    MASTERCLIN — Checklist de Conferência de Validades & Lotes
                  </h2>
                  <p className="text-xs text-zinc-600">
                    Gerado em {new Date().toLocaleString('pt-BR')} •{' '}
                    {expData.batches.length} lote(s) listados em ordem FEFO
                  </p>
                </div>

                {loadingExp ? (
                  <div className="flex items-center justify-center py-12 text-xs text-on-surface-variant gap-2">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    Carregando lotes...
                  </div>
                ) : expData.batches.length === 0 ? (
                  <div className="py-10 text-center text-xs text-on-surface-variant">
                    Nenhum lote encontrado com os filtros selecionados.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-surface-container-highest text-on-surface uppercase print:bg-zinc-100">
                        <tr>
                          <th className="px-3 py-2.5 font-semibold">
                            Produto / Marca
                          </th>
                          <th className="px-3 py-2.5 font-semibold">
                            Categoria / Unid.
                          </th>
                          <th className="px-3 py-2.5 font-semibold">Lote</th>
                          <th className="px-3 py-2.5 font-semibold">
                            Validade
                          </th>
                          <th className="px-3 py-2.5 font-semibold">Status</th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            Saldo Sist.
                          </th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            Valor Total
                          </th>
                          <th className="hidden print:table-cell px-3 py-2.5 font-semibold">
                            Conf. Física
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-container print:divide-zinc-200">
                        {expData.batches.map((b) => (
                          <tr
                            key={b.batchId}
                            className="hover:bg-surface-container-lowest"
                          >
                            <td className="px-3 py-2.5">
                              <div className="font-semibold text-on-surface print:text-black">
                                {b.itemName}
                              </div>
                              <div className="text-[11px] text-on-surface-variant">
                                {b.brandName}
                                {b.supplierName ? ` • ${b.supplierName}` : ''}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-on-surface-variant">
                              <div>{b.categoryName || '—'}</div>
                              <div className="text-[10px]">{b.unitName}</div>
                            </td>
                            <td className="px-3 py-2.5 font-mono">
                              {b.batchNumber || '—'}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap font-medium">
                              {formatDateBr(b.expirationDate)}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              {renderBucketBadge(
                                b.expirationBucket,
                                b.daysUntilExpiration
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right font-bold whitespace-nowrap">
                              {b.currentQuantity} {b.unitOfMeasure}
                            </td>
                            <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                              {formatBRL(b.totalValue)}
                            </td>
                            <td className="hidden print:table-cell px-3 py-2.5 whitespace-nowrap text-zinc-600">
                              [ ] Qtd: ____
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Levels KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => {
                setLvlStatus('BELOW_MIN')
                reloadLevels({ levelStatus: 'BELOW_MIN' })
              }}
              className={`rounded-xl border p-3.5 text-left cursor-pointer ${
                lvlStatus === 'BELOW_MIN'
                  ? 'border-rose-500 bg-rose-500/15'
                  : 'border-rose-500/25 bg-rose-500/5 hover:bg-rose-500/10'
              }`}
            >
              <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                Abaixo do Mínimo (Crítico)
              </span>
              <p className="text-2xl font-bold text-rose-700 dark:text-rose-300 mt-1">
                {lvlData.summary.belowMinCount}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setLvlStatus('BELOW_IDEAL')
                reloadLevels({ levelStatus: 'BELOW_IDEAL' })
              }}
              className={`rounded-xl border p-3.5 text-left cursor-pointer ${
                lvlStatus === 'BELOW_IDEAL'
                  ? 'border-amber-500 bg-amber-500/15'
                  : 'border-amber-500/25 bg-amber-500/5 hover:bg-amber-500/10'
              }`}
            >
              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                Abaixo do Ideal (Repor)
              </span>
              <p className="text-2xl font-bold text-amber-700 dark:text-amber-300 mt-1">
                {lvlData.summary.belowIdealCount}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setLvlStatus('OK')
                reloadLevels({ levelStatus: 'OK' })
              }}
              className={`rounded-xl border p-3.5 text-left cursor-pointer ${
                lvlStatus === 'OK'
                  ? 'border-emerald-500 bg-emerald-500/15'
                  : 'border-emerald-500/25 bg-emerald-500/5 hover:bg-emerald-500/10'
              }`}
            >
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                Estoque Adequado
              </span>
              <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">
                {lvlData.summary.okCount}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setLvlStatus('ALL')
                reloadLevels({ levelStatus: 'ALL' })
              }}
              className="rounded-xl border border-surface-container bg-surface p-3.5 text-left cursor-pointer hover:bg-surface-container-lowest"
            >
              <span className="text-[11px] font-semibold text-on-surface-variant">
                Sem Parâmetro Definido
              </span>
              <p className="text-2xl font-bold text-on-surface mt-1">
                {lvlData.summary.unconfiguredCount}
              </p>
            </button>
          </div>

          {/* Levels Filters */}
          <Card className="border-surface-container bg-surface shadow-sm">
            <CardContent className="p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  reloadLevels()
                }}
                className="flex flex-wrap items-center gap-2.5"
              >
                <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
                  <Input
                    value={lvlSearch}
                    onChange={(e) => setLvlSearch(e.target.value)}
                    placeholder="Buscar item por nome..."
                    className="pl-9 h-9 text-xs bg-surface-container-lowest"
                  />
                </div>

                <select
                  value={lvlCategoryId}
                  onChange={(e) => {
                    setLvlCategoryId(e.target.value)
                    reloadLevels({ categoryId: e.target.value })
                  }}
                  className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="">Todas as Categorias</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                {units.length > 1 && (
                  <select
                    value={lvlUnitId}
                    onChange={(e) => {
                      setLvlUnitId(e.target.value)
                      reloadLevels({ unitId: e.target.value })
                    }}
                    className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                  >
                    <option value="">Todas as Unidades</option>
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  value={lvlStatus}
                  onChange={(e) => {
                    const val = e.target.value as 'ALL' | StockLevelStatus
                    setLvlStatus(val)
                    reloadLevels({ levelStatus: val })
                  }}
                  className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="ALL">Todos os Status</option>
                  <option value="BELOW_MIN">Abaixo do Mínimo</option>
                  <option value="BELOW_IDEAL">Abaixo do Ideal</option>
                  <option value="OK">Adequado</option>
                  <option value="UNCONFIGURED">Sem Parâmetro</option>
                </select>

                <Button
                  type="submit"
                  size="sm"
                  disabled={loadingLvl}
                  className="h-9 text-xs cursor-pointer"
                >
                  {loadingLvl ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    'Filtrar'
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-surface-container shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-bold text-primary">
                Posição de Estoque vs. Mínimo / Ideal ({lvlData.items.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div ref={lvlPrintRef} className="print:p-6 print:text-black">
                <div className="hidden print:block border-b border-zinc-300 pb-3 mb-4">
                  <h2 className="text-lg font-bold">
                    MASTERCLIN — Lista de Reposição (Estoque Mínimo & Ideal)
                  </h2>
                  <p className="text-xs text-zinc-600">
                    Gerado em {new Date().toLocaleString('pt-BR')}
                  </p>
                </div>

                {loadingLvl ? (
                  <div className="flex items-center justify-center py-12 text-xs text-on-surface-variant gap-2">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    Calculando níveis de estoque...
                  </div>
                ) : lvlData.items.length === 0 ? (
                  <div className="py-10 text-center text-xs text-on-surface-variant">
                    Nenhum item encontrado.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-surface-container-highest text-on-surface uppercase print:bg-zinc-100">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">
                            Item Pai
                          </th>
                          <th className="px-4 py-2.5 font-semibold">
                            Categoria
                          </th>
                          <th className="px-4 py-2.5 text-right font-semibold">
                            Saldo Atual
                          </th>
                          <th className="px-4 py-2.5 text-right font-semibold">
                            Mínimo
                          </th>
                          <th className="px-4 py-2.5 text-right font-semibold">
                            Ideal
                          </th>
                          <th className="px-4 py-2.5 text-right font-semibold">
                            Sugestão Compra
                          </th>
                          <th className="px-4 py-2.5 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-container print:divide-zinc-200">
                        {lvlData.items.map((it) => (
                          <tr
                            key={it.itemId}
                            className="hover:bg-surface-container-lowest"
                          >
                            <td className="px-4 py-2.5 font-semibold">
                              {it.itemName}
                            </td>
                            <td className="px-4 py-2.5 text-on-surface-variant">
                              {it.categoryName || '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold">
                              {it.currentStock} {it.unitOfMeasure}
                            </td>
                            <td className="px-4 py-2.5 text-right text-on-surface-variant">
                              {it.minQuantity !== null ? it.minQuantity : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right text-on-surface-variant">
                              {it.idealQuantity !== null
                                ? it.idealQuantity
                                : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold text-primary">
                              {it.suggestedOrderQty > 0
                                ? `+${it.suggestedOrderQty} ${it.unitOfMeasure}`
                                : '—'}
                            </td>
                            <td className="px-4 py-2.5">
                              {renderLevelBadge(it.levelStatus)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}

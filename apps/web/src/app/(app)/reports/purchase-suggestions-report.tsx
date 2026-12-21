'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  ColumnConfigPopover,
  type ColumnDefinition,
  useColumnConfig,
} from '@/components/ui/column-config-popover'
import { Input } from '@/components/ui/input'

const PURCHASE_COLUMNS: ColumnDefinition[] = [
  { id: 'item', label: 'Item / Fornec.', required: true },
  { id: 'currentStock', label: 'Estoque' },
  { id: 'minIdeal', label: 'Mín / Ideal' },
  { id: 'demand', label: 'Demanda (Saídas)' },
  { id: 'discarded', label: 'Descartado' },
  { id: 'suggested', label: 'Sugerido' },
  { id: 'orderQty', label: 'Qtd. Orçam.' },
  { id: 'unitCost', label: 'Últ. Custo' },
  { id: 'estimatedTotal', label: 'Est. Total' },
]
import type { Category } from '@/http/get-categories'
import type { Unit } from '@/http/get-units'
import type {
  PurchaseSuggestionItem,
  PurchaseSuggestionsResponse,
} from '@/http/stock-inventory'
import { Download, Loader2, Printer, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useReactToPrint } from 'react-to-print'
import { toast } from 'sonner'
import { fetchPurchaseSuggestionsAction } from './actions'

interface Props {
  initialData: PurchaseSuggestionsResponse
  units: Unit[]
  categories: Category[]
}

function formatBRL(val: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(val)
}

function formatDateBr(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

export function PurchaseSuggestionsReport({
  initialData,
  units,
  categories,
}: Props) {
  const [data, setData] = useState<PurchaseSuggestionsResponse>(initialData)
  const [periodDays, setPeriodDays] = useState<number>(30)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [unitId, setUnitId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [search, setSearch] = useState('')
  const [includeInactive, setIncludeInactive] = useState(false)
  const [onlySuggested, setOnlySuggested] = useState(true)
  const [loading, setLoading] = useState(false)
  const colConfig = useColumnConfig(
    'stock:purchase-suggestions-cols:v1',
    PURCHASE_COLUMNS
  )
  const showDiscardedCol = colConfig.visibleMap.discarded !== false

  // Budget selection state
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({})
  const [customQty, setCustomQty] = useState<Record<string, number>>({})

  useEffect(() => {
    const nextSel: Record<string, boolean> = {}
    const nextQty: Record<string, number> = {}
    for (const item of data.items) {
      nextQty[item.itemId] = item.suggestedQuantity
      if (item.suggestedQuantity > 0) {
        nextSel[item.itemId] = true
      }
    }
    setSelectedIds(nextSel)
    setCustomQty(nextQty)
  }, [data.items])

  const printRef = useRef<HTMLDivElement>(null)
  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Lista_Orcamento_Compra_${new Date().toISOString().slice(0, 10)}`,
  })

  async function runFilter(overrides?: {
    periodDays?: number
    startDate?: string
    endDate?: string
    includeInactive?: boolean
    onlySuggested?: boolean
  }) {
    setLoading(true)
    const pDays = overrides?.periodDays ?? periodDays
    const sDate =
      overrides?.startDate !== undefined ? overrides.startDate : startDate
    const eDate = overrides?.endDate !== undefined ? overrides.endDate : endDate
    const incInact = overrides?.includeInactive ?? includeInactive
    const onlySug = overrides?.onlySuggested ?? onlySuggested

    const res = await fetchPurchaseSuggestionsAction({
      periodDays: pDays,
      startDate: sDate || undefined,
      endDate: eDate || undefined,
      unitId: unitId || undefined,
      categoryId: categoryId || undefined,
      search: search.trim() || undefined,
      includeInactive: incInact,
      onlySuggested: onlySug,
    })
    setLoading(false)
    if (res.success && res.data) {
      setData(res.data)
    } else if (res.message) {
      toast.error(res.message)
    }
  }

  function applyPreset(days: 30 | 60 | 90) {
    setPeriodDays(days)
    setStartDate('')
    setEndDate('')
    runFilter({ periodDays: days, startDate: '', endDate: '' })
  }

  const selectedItems = useMemo(() => {
    return data.items
      .filter((it) => selectedIds[it.itemId])
      .map((it) => {
        const qty = customQty[it.itemId] ?? it.suggestedQuantity
        return {
          ...it,
          orderQty: qty,
          orderTotal: Number((qty * it.lastUnitCost).toFixed(2)),
        }
      })
  }, [data.items, selectedIds, customQty])

  const selectedBudgetTotal = useMemo(
    () => selectedItems.reduce((s, i) => s + i.orderTotal, 0),
    [selectedItems]
  )

  function toggleAll(checked: boolean) {
    const next: Record<string, boolean> = {}
    if (checked) {
      for (const it of data.items) next[it.itemId] = true
    }
    setSelectedIds(next)
  }

  function handleExportCsv(itemsToExport: PurchaseSuggestionItem[]) {
    const headers = [
      'Item',
      'Categoria',
      'Unid.',
      'Estoque Atual',
      'Mínimo',
      'Ideal',
      `Saídas (${data.period.days}d)`,
      ...(showDiscardedCol ? [`Descartado (${data.period.days}d)`] : []),
      'Qtd. Orçamento',
      'Últ. Custo Unit.',
      'Total Estimado',
      'Últ. Fornecedor',
    ]
    const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`
    const rows = itemsToExport.map((it) => {
      const qty = customQty[it.itemId] ?? it.suggestedQuantity
      const total = qty * it.lastUnitCost
      return [
        it.itemName,
        it.categoryName || '',
        it.unitOfMeasure,
        String(it.currentStock),
        it.minQuantity !== null ? String(it.minQuantity) : '',
        it.idealQuantity !== null ? String(it.idealQuantity) : '',
        String(it.demandQuantity),
        ...(showDiscardedCol ? [String(it.discardedQuantity)] : []),
        String(qty),
        it.lastUnitCost.toFixed(2).replace('.', ','),
        total.toFixed(2).replace('.', ','),
        it.lastSupplierName || '',
      ]
    })
    const csv = [
      headers.map(esc).join(';'),
      ...rows.map((r) => r.map(esc).join(';')),
    ].join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], {
      type: 'text/csv;charset=utf-8;',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `orcamento_compra_${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <Card className="border-surface-container bg-surface shadow-sm">
        <CardContent className="p-4 space-y-3">
          {/* Quick Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-on-surface-variant">
              Período de demanda:
            </span>
            {([30, 60, 90] as const).map((days) => (
              <Button
                key={days}
                type="button"
                size="sm"
                variant={
                  !startDate && !endDate && periodDays === days
                    ? 'default'
                    : 'outline'
                }
                onClick={() => applyPreset(days)}
                className="h-7 px-3 text-xs cursor-pointer"
              >
                Últimos {days} dias
              </Button>
            ))}
            <span className="text-[11px] text-on-surface-variant ml-1">
              (ou escolha datas livres abaixo • descartes não entram na demanda)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="space-y-1">
              <span className="text-[11px] font-medium text-on-surface-variant">
                Data Início
              </span>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-9 text-xs bg-surface-container-lowest"
              />
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-medium text-on-surface-variant">
                Data Fim
              </span>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-9 text-xs bg-surface-container-lowest"
              />
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-medium text-on-surface-variant">
                Categoria
              </span>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
              >
                <option value="">Todas as Categorias</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {units.length > 1 && (
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-on-surface-variant">
                  Unidade
                </span>
                <select
                  value={unitId}
                  onChange={(e) => setUnitId(e.target.value)}
                  className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="">Todas as Unidades</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <span className="text-[11px] font-medium text-on-surface-variant">
                Buscar Item
              </span>
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nome do item..."
                className="h-9 text-xs bg-surface-container-lowest"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline/10">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                size="sm"
                onClick={() => runFilter()}
                disabled={loading}
                className="h-9 gap-1.5 text-xs cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Calcular Sugestões
              </Button>

              <label className="flex items-center gap-1.5 text-xs text-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlySuggested}
                  onChange={(e) => {
                    const next = e.target.checked
                    setOnlySuggested(next)
                    runFilter({ onlySuggested: next })
                  }}
                  className="h-4 w-4 accent-primary cursor-pointer"
                />
                Somente com sugestão &gt; 0
              </label>

              <ColumnConfigPopover
                orderedColumns={colConfig.orderedColumns}
                visibleMap={colConfig.visibleMap}
                onToggle={colConfig.toggleColumn}
                onMove={colConfig.moveColumn}
                onReset={colConfig.resetColumns}
              />

              <label className="flex items-center gap-1.5 text-xs text-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeInactive}
                  onChange={(e) => {
                    const next = e.target.checked
                    setIncludeInactive(next)
                    runFilter({ includeInactive: next })
                  }}
                  className="h-4 w-4 accent-primary cursor-pointer"
                />
                Incluir inativos
              </label>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  handleExportCsv(
                    selectedItems.length > 0 ? selectedItems : data.items
                  )
                }
                disabled={data.items.length === 0}
                className="h-9 gap-1.5 text-xs cursor-pointer"
              >
                <Download className="h-4 w-4" />
                CSV Orçamento ({selectedItems.length || data.items.length})
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => handlePrint()}
                disabled={selectedItems.length === 0}
                className="h-9 gap-1.5 text-xs cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                Imprimir Orçamento ({selectedItems.length})
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="border-surface-container">
          <CardContent className="p-4">
            <span className="text-[11px] text-on-surface-variant">
              Itens Sugeridos p/ Compra
            </span>
            <p className="text-2xl font-bold text-primary mt-1">
              {data.summary.suggestedItemsCount}
            </p>
          </CardContent>
        </Card>
        <Card className="border-surface-container">
          <CardContent className="p-4">
            <span className="text-[11px] text-on-surface-variant">
              Qtd. Sugerida Total
            </span>
            <p className="text-2xl font-bold text-on-surface mt-1">
              {data.summary.totalSuggestedQuantity}
            </p>
          </CardContent>
        </Card>
        <Card className="border-surface-container">
          <CardContent className="p-4">
            <span className="text-[11px] text-on-surface-variant">
              Total do Orçamento Selecionado
            </span>
            <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
              {formatBRL(selectedBudgetTotal)}
            </p>
          </CardContent>
        </Card>
        <Card className="border-surface-container">
          <CardContent className="p-4">
            <span className="text-[11px] text-on-surface-variant">
              Descartado no Período (info)
            </span>
            <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">
              {data.summary.totalDiscardedInPeriod}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Screen Table */}
      <Card className="border-surface-container shadow-sm">
        <CardContent className="p-0">
          {data.items.length === 0 ? (
            <div className="py-12 text-center text-sm text-on-surface-variant">
              Nenhum item encontrado para os filtros e período selecionados (
              {formatDateBr(data.period.startDate)} a{' '}
              {formatDateBr(data.period.endDate)}).
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-container-highest text-on-surface text-[11px] uppercase">
                  <tr>
                    <th className="px-3 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={
                          data.items.length > 0 &&
                          selectedItems.length === data.items.length
                        }
                        onChange={(e) => toggleAll(e.target.checked)}
                        className="h-4 w-4 accent-primary cursor-pointer"
                      />
                    </th>
                    {colConfig.visibleColumns.map((col) => (
                      <th
                        key={col.id}
                        className={`px-3 py-3 font-semibold ${
                          col.id === 'item' ? '' : 'text-right'
                        } ${
                          col.id === 'discarded'
                            ? 'text-rose-600 dark:text-rose-400'
                            : ''
                        } ${col.id === 'orderQty' ? 'w-28' : ''}`}
                      >
                        {col.id === 'demand'
                          ? `Demanda (${data.period.days}d)`
                          : col.id === 'discarded'
                            ? `Descartado (${data.period.days}d)`
                            : col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container">
                  {data.items.map((it) => {
                    const checked = Boolean(selectedIds[it.itemId])
                    const qty = customQty[it.itemId] ?? it.suggestedQuantity
                    const estTotal = qty * it.lastUnitCost
                    return (
                      <tr
                        key={it.itemId}
                        className={`hover:bg-surface-container-lowest transition-colors ${
                          !it.active ? 'opacity-60' : ''
                        }`}
                      >
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedIds((prev) => ({
                                ...prev,
                                [it.itemId]: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 accent-primary cursor-pointer"
                          />
                        </td>
                        {colConfig.visibleColumns.map((col) => {
                          switch (col.id) {
                            case 'item':
                              return (
                                <td key={col.id} className="px-3 py-2.5">
                                  <div className="font-semibold text-on-surface flex items-center gap-1.5">
                                    <span>{it.itemName}</span>
                                    {!it.active && (
                                      <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-400">
                                        Inativo
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-on-surface-variant">
                                    {it.unitOfMeasure}
                                    {it.categoryName
                                      ? ` • ${it.categoryName}`
                                      : ''}
                                    {it.lastSupplierName
                                      ? ` • ${it.lastSupplierName}`
                                      : ''}
                                  </div>
                                </td>
                              )
                            case 'currentStock':
                              return (
                                <td
                                  key={col.id}
                                  className="px-3 py-2.5 text-right font-semibold"
                                >
                                  {it.currentStock}
                                </td>
                              )
                            case 'minIdeal':
                              return (
                                <td
                                  key={col.id}
                                  className="px-3 py-2.5 text-right text-on-surface-variant"
                                >
                                  {it.minQuantity ?? '—'} /{' '}
                                  {it.idealQuantity ?? '—'}
                                </td>
                              )
                            case 'demand':
                              return (
                                <td
                                  key={col.id}
                                  className="px-3 py-2.5 text-right font-semibold text-on-surface"
                                >
                                  {it.demandQuantity}
                                  <div className="text-[10px] text-on-surface-variant font-normal">
                                    {it.avgDailyDemand}/dia
                                  </div>
                                </td>
                              )
                            case 'discarded':
                              return (
                                <td
                                  key={col.id}
                                  className="px-3 py-2.5 text-right"
                                >
                                  {it.discardedQuantity > 0 ? (
                                    <span className="font-semibold text-rose-600 dark:text-rose-400">
                                      {it.discardedQuantity}
                                    </span>
                                  ) : (
                                    <span className="text-on-surface-variant">
                                      0
                                    </span>
                                  )}
                                </td>
                              )
                            case 'suggested':
                              return (
                                <td
                                  key={col.id}
                                  className="px-3 py-2.5 text-right font-bold text-primary"
                                >
                                  {it.suggestedQuantity}
                                </td>
                              )
                            case 'orderQty':
                              return (
                                <td
                                  key={col.id}
                                  className="px-3 py-2.5 text-right"
                                >
                                  <Input
                                    type="number"
                                    min={0}
                                    value={qty}
                                    onChange={(e) => {
                                      const parsed = Math.max(
                                        0,
                                        Number.parseInt(
                                          e.target.value || '0',
                                          10
                                        ) || 0
                                      )
                                      setCustomQty((prev) => ({
                                        ...prev,
                                        [it.itemId]: parsed,
                                      }))
                                      if (
                                        parsed > 0 &&
                                        !selectedIds[it.itemId]
                                      ) {
                                        setSelectedIds((prev) => ({
                                          ...prev,
                                          [it.itemId]: true,
                                        }))
                                      }
                                    }}
                                    className="h-8 w-20 ml-auto text-right text-xs bg-surface"
                                  />
                                </td>
                              )
                            case 'unitCost':
                              return (
                                <td
                                  key={col.id}
                                  className="px-3 py-2.5 text-right text-on-surface-variant whitespace-nowrap"
                                >
                                  {formatBRL(it.lastUnitCost)}
                                </td>
                              )
                            case 'estimatedTotal':
                              return (
                                <td
                                  key={col.id}
                                  className="px-3 py-2.5 text-right font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
                                >
                                  {formatBRL(estTotal)}
                                </td>
                              )
                            default:
                              return null
                          }
                        })}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Printable Quotation Sheet */}
      <div className="hidden print:block" ref={printRef}>
        <div className="p-8 text-black space-y-4">
          <div className="border-b border-zinc-300 pb-3">
            <h2 className="text-xl font-bold">
              MASTERCLIN — Lista de Orçamento / Sugestão de Compra
            </h2>
            <p className="text-xs text-zinc-600">
              Base de demanda: {formatDateBr(data.period.startDate)} até{' '}
              {formatDateBr(data.period.endDate)} ({data.period.days} dias) •
              Emitido em {new Date().toLocaleString('pt-BR')}
            </p>
          </div>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-zinc-400">
                <th className="py-2">Item</th>
                <th className="py-2">Unid.</th>
                <th className="py-2 text-right">Qtd. Solicitada</th>
                <th className="py-2 text-right">Custo Ref.</th>
                <th className="py-2 text-right">Subtotal Est.</th>
                <th className="py-2 pl-3">Fornecedor Ref.</th>
              </tr>
            </thead>
            <tbody>
              {selectedItems.map((it) => (
                <tr key={it.itemId} className="border-b border-zinc-200">
                  <td className="py-1.5 font-medium">{it.itemName}</td>
                  <td className="py-1.5">{it.unitOfMeasure}</td>
                  <td className="py-1.5 text-right font-bold">{it.orderQty}</td>
                  <td className="py-1.5 text-right">
                    {formatBRL(it.lastUnitCost)}
                  </td>
                  <td className="py-1.5 text-right">
                    {formatBRL(it.orderTotal)}
                  </td>
                  <td className="py-1.5 pl-3">{it.lastSupplierName || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="text-right font-bold text-sm pt-2">
            Total Estimado: {formatBRL(selectedBudgetTotal)}
          </div>
        </div>
      </div>
    </div>
  )
}

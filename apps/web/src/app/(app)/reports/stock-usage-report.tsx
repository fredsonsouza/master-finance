'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  ColumnConfigPopover,
  type ColumnDefinition,
  useColumnConfig,
} from '@/components/ui/column-config-popover'
import { Input } from '@/components/ui/input'

const USAGE_COLUMNS: ColumnDefinition[] = [
  { id: 'date', label: 'Data / Cód.', required: true },
  { id: 'unitSector', label: 'Unidade / Setor' },
  { id: 'product', label: 'Produto / Marca' },
  { id: 'batch', label: 'Lote' },
  { id: 'requester', label: 'Solicitante' },
  { id: 'quantity', label: 'Qtd' },
  { id: 'unitCost', label: 'Custo Unit.', defaultVisible: false },
  { id: 'totalCost', label: 'Custo Total', defaultVisible: false },
  { id: 'unitValue', label: 'Unit.' },
  { id: 'totalValue', label: 'Total' },
]
import type { Category } from '@/http/get-categories'
import type { Item } from '@/http/get-items'
import type { Sector } from '@/http/get-sectors'
import type { Unit } from '@/http/get-units'
import type { StockUsageReportResponse } from '@/http/stock-inventory'
import { filterSectorsByUnit } from '@/lib/sector-unit-filter'
import { Download, Loader2, Printer, Search } from 'lucide-react'
import { useRef, useState } from 'react'
import { useReactToPrint } from 'react-to-print'
import { toast } from 'sonner'
import { fetchStockUsageReportAction } from './actions'

interface Props {
  initialData: StockUsageReportResponse
  units: Unit[]
  sectors: Sector[]
  categories: Category[]
  items: Item[]
}

function formatBRL(val: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(val)
}

function formatDateBr(iso: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

function opLabel(kind: string, discardReason?: string | null) {
  if (kind === 'EXIT_SALE') return 'Venda/Conveniado'
  if (kind === 'TRANSFER') return 'Transferência'
  if (kind === 'DISCARD') {
    const r =
      discardReason === 'EXPIRATION'
        ? 'Vencimento'
        : discardReason === 'DAMAGE'
          ? 'Avaria'
          : discardReason === 'CONTAMINATION'
            ? 'Contaminação'
            : discardReason === 'OTHER'
              ? 'Outro'
              : null
    return r ? `Descarte (${r})` : 'Descarte'
  }
  return 'Uso Interno'
}

function discardReasonLabel(reason: string) {
  if (reason === 'EXPIRATION') return 'Vencimento'
  if (reason === 'DAMAGE') return 'Avaria'
  if (reason === 'CONTAMINATION') return 'Contaminação'
  return 'Outro'
}

export function StockUsageReport({
  initialData,
  units,
  sectors,
  categories,
  items,
}: Props) {
  const [data, setData] = useState<StockUsageReportResponse>(initialData)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [unitId, setUnitId] = useState('')
  const [sectorId, setSectorId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [itemId, setItemId] = useState('')
  const [operationKind, setOperationKind] = useState<
    'ALL' | 'EXIT_INTERNAL' | 'EXIT_SALE' | 'TRANSFER' | 'DISCARD'
  >('ALL')
  const [includeInactive, setIncludeInactive] = useState(false)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const colConfig = useColumnConfig('stock:usage-report-cols:v1', USAGE_COLUMNS)

  const printRef = useRef<HTMLDivElement>(null)
  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Relatorio_Uso_Estoque_${new Date().toISOString().slice(0, 10)}`,
  })

  async function runFilter(
    overrideKind?:
      | 'ALL'
      | 'EXIT_INTERNAL'
      | 'EXIT_SALE'
      | 'TRANSFER'
      | 'DISCARD',
    overrideInactive?: boolean
  ) {
    setLoading(true)
    const nextKind = overrideKind ?? operationKind
    const nextInactive = overrideInactive ?? includeInactive
    const res = await fetchStockUsageReportAction({
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      unitId: unitId || undefined,
      sectorId: sectorId || undefined,
      categoryId: categoryId || undefined,
      itemId: itemId || undefined,
      operationKind: nextKind,
      includeInactive: nextInactive,
      search: search.trim() || undefined,
    })
    setLoading(false)
    if (res.success && res.data) {
      setData(res.data)
    } else if (res.message) {
      toast.error(res.message)
    }
  }

  function handleExportCsv() {
    const headers = [
      'Data',
      'Código',
      'Modalidade',
      'Unidade',
      'Setor Destino',
      'Conveniado',
      'Solicitante',
      'Categoria',
      'Item',
      'Marca',
      'Lote',
      'Validade',
      'Qtd',
      'Unid.',
      'Custo Unit.',
      'Valor Unit.',
      'Valor Total',
    ]
    const escapeCell = (v: string) => `"${String(v).replace(/"/g, '""')}"`
    const rows = data.lines.map((l) => [
      formatDateBr(l.date),
      l.movementCode || '',
      opLabel(l.operationKind, l.discardReason),
      l.unitName,
      l.sectorName,
      l.partnerName || '',
      l.requesterName || '',
      l.categoryName || '',
      l.itemName,
      l.brandName,
      l.batchNumber || '',
      formatDateBr(l.expirationDate),
      String(l.quantity),
      l.unitOfMeasure,
      l.unitCost.toFixed(2).replace('.', ','),
      l.unitValue.toFixed(2).replace('.', ','),
      l.totalValue.toFixed(2).replace('.', ','),
    ])
    const csv = [
      headers.map(escapeCell).join(';'),
      ...rows.map((r) => r.map(escapeCell).join(';')),
    ].join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], {
      type: 'text/csv;charset=utf-8;',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `relatorio_uso_estoque_${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <Card className="border-surface-container bg-surface shadow-sm">
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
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
                Setor (Destino real da saída)
              </span>
              <select
                value={sectorId}
                onChange={(e) => setSectorId(e.target.value)}
                className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
              >
                <option value="">Todos os Setores</option>
                {filterSectorsByUnit(sectors, unitId).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-medium text-on-surface-variant">
                Modalidade
              </span>
              <select
                value={operationKind}
                onChange={(e) =>
                  setOperationKind(
                    e.target.value as
                      | 'ALL'
                      | 'EXIT_INTERNAL'
                      | 'EXIT_SALE'
                      | 'TRANSFER'
                      | 'DISCARD'
                  )
                }
                className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
              >
                <option value="ALL">Consumo / Vendas / Transf.</option>
                <option value="EXIT_INTERNAL">Uso Interno</option>
                <option value="EXIT_SALE">Venda / Conveniado</option>
                <option value="TRANSFER">Transferência</option>
                <option value="DISCARD">Descartes / Perdas</option>
              </select>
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

            <div className="space-y-1">
              <span className="text-[11px] font-medium text-on-surface-variant">
                Item Pai
              </span>
              <select
                value={itemId}
                onChange={(e) => setItemId(e.target.value)}
                className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
              >
                <option value="">Todos os Itens</option>
                {items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name}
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
                Pesquisa Livre
              </span>
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Código, lote, marca, solicitante..."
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
                Gerar Relatório de Uso
              </Button>
              <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeInactive}
                  onChange={(e) => {
                    const next = e.target.checked
                    setIncludeInactive(next)
                    runFilter(operationKind, next)
                  }}
                  className="h-4 w-4 accent-primary cursor-pointer"
                />
                Incluir itens inativos
              </label>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                disabled={data.lines.length === 0}
                className="h-9 gap-1.5 text-xs cursor-pointer"
              >
                <Download className="h-4 w-4" />
                CSV (Excel)
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => handlePrint()}
                disabled={data.lines.length === 0}
                className="h-9 gap-1.5 text-xs cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                Exportar PDF
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Printable Report Body */}
      <div ref={printRef} className="space-y-4 print:p-6 print:text-black">
        <div className="hidden print:block border-b border-zinc-300 pb-3">
          <h2 className="text-lg font-bold">
            MASTERCLIN — Relatório Completo de Uso do Estoque
          </h2>
          <p className="text-xs text-zinc-600">
            Período: {startDate ? formatDateBr(startDate) : 'Início'} até{' '}
            {endDate ? formatDateBr(endDate) : 'Hoje'} • Emitido em{' '}
            {new Date().toLocaleString('pt-BR')}
          </p>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card className="border-surface-container">
            <CardContent className="p-4">
              <span className="text-[11px] text-on-surface-variant">
                Lançamentos
              </span>
              <p className="text-2xl font-bold text-primary mt-1">
                {data.summary.totalLines}
              </p>
            </CardContent>
          </Card>
          <Card className="border-surface-container">
            <CardContent className="p-4">
              <span className="text-[11px] text-on-surface-variant">
                Qtd Total Consumida
              </span>
              <p className="text-2xl font-bold text-on-surface mt-1">
                {data.summary.totalQuantity}
              </p>
            </CardContent>
          </Card>
          <Card className="border-surface-container">
            <CardContent className="p-4">
              <span className="text-[11px] text-on-surface-variant">
                Custo Base dos Lotes
              </span>
              <p className="text-xl font-bold text-on-surface mt-1">
                {formatBRL(data.summary.totalCost)}
              </p>
            </CardContent>
          </Card>
          <Card className="border-surface-container">
            <CardContent className="p-4">
              <span className="text-[11px] text-on-surface-variant">
                Valor Total Movimentado
              </span>
              <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                {formatBRL(data.summary.totalValue)}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Dedicated Discard / Loss Summary (excluded from regular demand/consumption) */}
        {data.discardSummary && data.discardSummary.totalQuantity > 0 && (
          <Card className="border-rose-500/30 bg-rose-500/5">
            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-bold text-rose-700 dark:text-rose-400">
                  Descartes / Perdas no Período (separados do consumo)
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-on-surface">
                  <span>
                    <strong>{data.discardSummary.totalQuantity}</strong> un. em{' '}
                    <strong>{data.discardSummary.totalLines}</strong>{' '}
                    lançamento(s)
                  </span>
                  <span className="text-rose-700 dark:text-rose-400 font-semibold">
                    Custo perdido: {formatBRL(data.discardSummary.totalCost)}
                  </span>
                </div>
                {data.discardSummary.byReason.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {data.discardSummary.byReason.map((r) => (
                      <span
                        key={r.reason}
                        className="inline-flex items-center rounded-full border border-rose-500/30 bg-surface px-2 py-0.5 text-[11px] font-medium text-on-surface"
                      >
                        {discardReasonLabel(r.reason)}: {r.quantity} un. (
                        {formatBRL(r.totalCost)})
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {operationKind !== 'DISCARD' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setOperationKind('DISCARD')
                    runFilter('DISCARD')
                  }}
                  className="shrink-0 h-8 text-xs border-rose-500/40 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                >
                  Ver detalhes dos descartes
                </Button>
              )}
            </CardContent>
          </Card>
        )}

        {/* Aggregations */}
        {(data.bySector.length > 0 || data.byCategory.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="border-surface-container">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-primary">
                  Consumo por Setor Real de Saída
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-1.5 text-xs">
                  {data.bySector.slice(0, 8).map((s) => (
                    <div
                      key={s.name}
                      className="flex items-center justify-between border-b border-outline/10 pb-1"
                    >
                      <span className="font-medium">{s.name}</span>
                      <span className="text-on-surface-variant">
                        {s.quantity} un. •{' '}
                        <strong className="text-on-surface">
                          {formatBRL(s.totalValue)}
                        </strong>
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="border-surface-container">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-primary">
                  Consumo por Categoria
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-1.5 text-xs">
                  {data.byCategory.slice(0, 8).map((c) => (
                    <div
                      key={c.name}
                      className="flex items-center justify-between border-b border-outline/10 pb-1"
                    >
                      <span className="font-medium">{c.name}</span>
                      <span className="text-on-surface-variant">
                        {c.quantity} un. •{' '}
                        <strong className="text-on-surface">
                          {formatBRL(c.totalValue)}
                        </strong>
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Full Detailed Lines Table */}
        <Card className="border-surface-container shadow-sm">
          <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-sm font-bold text-primary">
              Listagem Completa de Saídas ({data.lines.length})
            </CardTitle>
            <div className="print:hidden">
              <ColumnConfigPopover
                orderedColumns={colConfig.orderedColumns}
                visibleMap={colConfig.visibleMap}
                onToggle={colConfig.toggleColumn}
                onMove={colConfig.moveColumn}
                onReset={colConfig.resetColumns}
              />
            </div>
          </CardHeader>
          <CardContent>
            {data.lines.length === 0 ? (
              <div className="py-10 text-center text-xs text-on-surface-variant">
                Nenhuma saída encontrada para os filtros selecionados.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-surface-container-highest text-on-surface uppercase print:bg-zinc-100">
                    <tr>
                      {colConfig.visibleColumns.map((col) => (
                        <th
                          key={col.id}
                          className={`px-2.5 py-2 font-semibold ${
                            col.id === 'quantity' ||
                            col.id === 'unitCost' ||
                            col.id === 'totalCost' ||
                            col.id === 'unitValue' ||
                            col.id === 'totalValue'
                              ? 'text-right'
                              : ''
                          }`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-container print:divide-zinc-200">
                    {data.lines.map((l) => (
                      <tr key={l.id}>
                        {colConfig.visibleColumns.map((col) => {
                          switch (col.id) {
                            case 'date':
                              return (
                                <td
                                  key={col.id}
                                  className="px-2.5 py-2 whitespace-nowrap"
                                >
                                  <div>{formatDateBr(l.date)}</div>
                                  <div className="font-mono text-[10px] text-primary">
                                    {l.movementCode || 'Legado'}
                                  </div>
                                </td>
                              )
                            case 'unitSector':
                              return (
                                <td key={col.id} className="px-2.5 py-2">
                                  <div className="font-medium">
                                    {l.sectorName}
                                  </div>
                                  <div className="text-[10px] text-on-surface-variant">
                                    {l.unitName}
                                    {l.partnerName ? ` • ${l.partnerName}` : ''}
                                  </div>
                                </td>
                              )
                            case 'product':
                              return (
                                <td key={col.id} className="px-2.5 py-2">
                                  <div className="font-semibold">
                                    {l.itemName}
                                  </div>
                                  <div className="text-[10px] text-on-surface-variant">
                                    {l.brandName}
                                    {l.categoryName
                                      ? ` • ${l.categoryName}`
                                      : ''}
                                  </div>
                                </td>
                              )
                            case 'batch':
                              return (
                                <td
                                  key={col.id}
                                  className="px-2.5 py-2 font-mono"
                                >
                                  {l.batchNumber || '—'}
                                </td>
                              )
                            case 'requester':
                              return (
                                <td
                                  key={col.id}
                                  className="px-2.5 py-2 text-on-surface-variant"
                                >
                                  {l.requesterName || '—'}
                                </td>
                              )
                            case 'quantity':
                              return (
                                <td
                                  key={col.id}
                                  className="px-2.5 py-2 text-right font-bold whitespace-nowrap"
                                >
                                  {l.quantity} {l.unitOfMeasure}
                                </td>
                              )
                            case 'unitCost':
                              return (
                                <td
                                  key={col.id}
                                  className="px-2.5 py-2 text-right whitespace-nowrap text-on-surface-variant"
                                >
                                  {formatBRL(l.unitCost)}
                                </td>
                              )
                            case 'totalCost':
                              return (
                                <td
                                  key={col.id}
                                  className="px-2.5 py-2 text-right font-semibold whitespace-nowrap"
                                >
                                  {formatBRL(l.totalCost)}
                                </td>
                              )
                            case 'unitValue':
                              return (
                                <td
                                  key={col.id}
                                  className="px-2.5 py-2 text-right whitespace-nowrap"
                                >
                                  {formatBRL(l.unitValue)}
                                </td>
                              )
                            case 'totalValue':
                              return (
                                <td
                                  key={col.id}
                                  className="px-2.5 py-2 text-right font-bold whitespace-nowrap"
                                >
                                  {formatBRL(l.totalValue)}
                                </td>
                              )
                            default:
                              return null
                          }
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

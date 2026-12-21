'use client'

import { Button } from '@/components/ui/button'
import {
  ColumnConfigPopover,
  type ColumnDefinition,
  useColumnConfig,
} from '@/components/ui/column-config-popover'
import { Input } from '@/components/ui/input'
import type { ItemHistoryResponse } from '@/http/stock-inventory'

const HISTORY_COLUMNS: ColumnDefinition[] = [
  { id: 'code', label: 'Tran. No.', required: true },
  { id: 'date', label: 'Data/Hora' },
  { id: 'nature', label: 'Natureza' },
  { id: 'variant', label: 'Sub-item / Lote' },
  { id: 'unitValue', label: 'Vl. Unit.' },
  { id: 'totalValue', label: 'Vl. Total' },
  { id: 'quantity', label: 'Qtd.' },
  { id: 'counterparty', label: 'Setor / Cliente / Fornec.' },
  { id: 'operator', label: 'Responsável' },
]
import { Download, Loader2, Printer, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useReactToPrint } from 'react-to-print'
import { toast } from 'sonner'
import { fetchItemHistoryAction } from './actions'

interface Props {
  itemId: string
  itemName: string
  unitOfMeasure: string
  unitId: string
}

type HistoryNatureFilter =
  | 'ALL'
  | 'ENTRY'
  | 'EXIT_INTERNAL'
  | 'EXIT_SALE'
  | 'TRANSFER'
  | 'DISCARD'
  | 'ADJUSTMENT'

function formatBRL(val: number | null) {
  if (val === null || val === undefined) return '—'
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(val)
}

function formatDateTimeBr(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function natureLabel(nature: string, discardReason?: string | null) {
  switch (nature) {
    case 'ENTRY_XML':
      return 'Compra (NF-e XML)'
    case 'ENTRY_MANUAL':
      return 'Entrada Manual'
    case 'EXIT_INTERNAL':
      return 'Saída Interna'
    case 'EXIT_SALE':
      return 'Venda'
    case 'TRANSFER':
      return 'Transferência'
    case 'DISCARD': {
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
    case 'COST_ADJUSTMENT':
      return 'Ajuste de Custo'
    case 'STOCK_ADJUSTMENT':
      return 'Ajuste de Estoque'
    case 'STATUS_CHANGE':
      return 'Alteração de Status'
    default:
      return nature
  }
}

function natureBadgeClass(nature: string) {
  if (nature === 'ENTRY_XML' || nature === 'ENTRY_MANUAL') {
    return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
  }
  if (nature === 'EXIT_SALE') {
    return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border-indigo-500/30'
  }
  if (nature === 'TRANSFER') {
    return 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
  }
  if (nature === 'DISCARD') {
    return 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/35'
  }
  if (
    nature === 'COST_ADJUSTMENT' ||
    nature === 'STOCK_ADJUSTMENT' ||
    nature === 'STATUS_CHANGE'
  ) {
    return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30'
  }
  return 'bg-surface-container text-on-surface border-outline/25'
}

export function ItemHistoryPanel({
  itemId,
  itemName,
  unitOfMeasure,
  unitId,
}: Props) {
  const [data, setData] = useState<ItemHistoryResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [nature, setNature] = useState<HistoryNatureFilter>('ALL')
  const [includeAdjustments, setIncludeAdjustments] = useState(true)
  const colConfig = useColumnConfig(
    'stock:item-history-cols:v1',
    HISTORY_COLUMNS
  )

  const printRef = useRef<HTMLDivElement>(null)
  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Historico_${itemName.replace(/\s+/g, '_')}`,
  })

  const loadHistory = useCallback(async () => {
    setLoading(true)
    const res = await fetchItemHistoryAction(itemId, {
      unitId: unitId || undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      includeAdjustments,
      nature,
    })
    setLoading(false)
    if (res.success && res.data) {
      setData(res.data)
    } else if (res.message) {
      toast.error(res.message)
    }
  }, [itemId, unitId, startDate, endDate, includeAdjustments, nature])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  function handleExportCsv() {
    if (!data || data.events.length === 0) return
    const headers = [
      'Código',
      'Data/Hora',
      'Natureza',
      'Sub-item / Marca',
      'Lote',
      'Vl. Unitário',
      'Valor Total',
      'Quantidade',
      'Setor / Cliente / Fornecedor',
      'Responsável',
      'Observações',
    ]
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const rows = data.events.map((ev) => [
      ev.code || '',
      formatDateTimeBr(ev.date),
      natureLabel(ev.nature, ev.discardReason),
      ev.brandName || '',
      ev.batchNumber || '',
      ev.unitValue !== null ? ev.unitValue.toFixed(2).replace('.', ',') : '',
      ev.totalValue !== null ? ev.totalValue.toFixed(2).replace('.', ',') : '',
      ev.quantity !== null ? String(ev.quantity) : '',
      ev.sectorOrCounterparty || '',
      ev.operatorName || '',
      ev.notes || '',
    ])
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
    a.download = `historico_${itemName.toLowerCase().replace(/\s+/g, '_')}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-3">
      {/* Toolbar mirroring NEX Transações */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handlePrint()}
            disabled={!data || data.events.length === 0}
            className="h-8 gap-1.5 text-xs cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimir
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={!data || data.events.length === 0}
            className="h-8 gap-1.5 text-xs cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar
          </Button>
          <label className="flex items-center gap-1.5 text-xs text-on-surface-variant cursor-pointer ml-1">
            <input
              type="checkbox"
              checked={includeAdjustments}
              onChange={(e) => setIncludeAdjustments(e.target.checked)}
              className="h-3.5 w-3.5 accent-primary cursor-pointer"
            />
            Mostrar ajustes de cadastro
          </label>
        </div>

        <div className="flex items-center gap-1.5">
          <ColumnConfigPopover
            orderedColumns={colConfig.orderedColumns}
            visibleMap={colConfig.visibleMap}
            onToggle={colConfig.toggleColumn}
            onMove={colConfig.moveColumn}
            onReset={colConfig.resetColumns}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={loadHistory}
            disabled={loading}
            className="h-8 gap-1 text-xs cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
            />
            Atualizar
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="space-y-0.5">
          <span className="text-[10px] font-semibold uppercase text-on-surface-variant">
            Data Início
          </span>
          <Input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-8 text-xs bg-surface"
          />
        </div>
        <div className="space-y-0.5">
          <span className="text-[10px] font-semibold uppercase text-on-surface-variant">
            Data Fim
          </span>
          <Input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-8 text-xs bg-surface"
          />
        </div>
        <div className="space-y-0.5">
          <span className="text-[10px] font-semibold uppercase text-on-surface-variant">
            Natureza da Operação
          </span>
          <select
            value={nature}
            onChange={(e) => setNature(e.target.value as HistoryNatureFilter)}
            className="h-8 w-full rounded-md border border-outline bg-surface text-on-surface px-2 text-xs cursor-pointer"
          >
            <option value="ALL">Todas as Operações</option>
            <option value="ENTRY">Compras / Entradas</option>
            <option value="EXIT_INTERNAL">Saídas Internas</option>
            <option value="EXIT_SALE">Vendas / Conveniados</option>
            <option value="TRANSFER">Transferências</option>
            <option value="DISCARD">Descartes / Perdas</option>
            <option value="ADJUSTMENT">Ajustes (Custo/Estoque/Status)</option>
          </select>
        </div>
      </div>

      <div ref={printRef} className="space-y-3 print:p-4 print:text-black">
        <div className="hidden print:block border-b border-zinc-300 pb-2">
          <h3 className="text-base font-bold">
            MASTERCLIN — Histórico do Item: {itemName}
          </h3>
          <p className="text-xs text-zinc-600">
            Emitido em {new Date().toLocaleString('pt-BR')}
          </p>
        </div>

        {/* Summary KPIs */}
        {data && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-lg border border-outline/15 bg-surface-container-lowest p-2.5">
              <span className="text-[10px] text-on-surface-variant uppercase font-semibold">
                Entradas
              </span>
              <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                +{data.summary.totalEntriesQty} {unitOfMeasure}
              </p>
            </div>
            <div className="rounded-lg border border-outline/15 bg-surface-container-lowest p-2.5">
              <span className="text-[10px] text-on-surface-variant uppercase font-semibold">
                Saídas / Vendas
              </span>
              <p className="text-sm font-bold text-on-surface">
                -{data.summary.totalExitsQty} {unitOfMeasure}
              </p>
            </div>
            <div className="rounded-lg border border-outline/15 bg-surface-container-lowest p-2.5">
              <span className="text-[10px] text-on-surface-variant uppercase font-semibold">
                Descartes
              </span>
              <p className="text-sm font-bold text-rose-700 dark:text-rose-400">
                -{data.summary.totalDiscardQty} {unitOfMeasure}
              </p>
            </div>
            <div className="rounded-lg border border-outline/15 bg-surface-container-lowest p-2.5">
              <span className="text-[10px] text-on-surface-variant uppercase font-semibold">
                Valor Movimentado
              </span>
              <p className="text-sm font-bold text-primary">
                {formatBRL(data.summary.totalValue)}
              </p>
            </div>
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div className="flex items-center justify-center py-10 text-xs text-on-surface-variant gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            Carregando histórico de transações...
          </div>
        ) : !data || data.events.length === 0 ? (
          <div className="rounded-lg border border-dashed border-outline/30 py-10 text-center text-xs text-on-surface-variant">
            Nenhuma transação ou ajuste registrado para este item com os filtros
            selecionados.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-surface-container">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-container-highest text-on-surface text-[11px] uppercase">
                <tr>
                  {colConfig.visibleColumns.map((col) => (
                    <th
                      key={col.id}
                      className={`px-3 py-2 font-semibold ${
                        col.id === 'unitValue' ||
                        col.id === 'totalValue' ||
                        col.id === 'quantity'
                          ? 'text-right'
                          : ''
                      }`}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container">
                {data.events.map((ev) => (
                  <tr
                    key={ev.id}
                    className="hover:bg-surface-container-lowest transition-colors"
                  >
                    {colConfig.visibleColumns.map((col) => {
                      switch (col.id) {
                        case 'code':
                          return (
                            <td
                              key={col.id}
                              className="px-3 py-2 font-mono font-semibold text-primary whitespace-nowrap"
                            >
                              {ev.code || '—'}
                            </td>
                          )
                        case 'date':
                          return (
                            <td
                              key={col.id}
                              className="px-3 py-2 text-on-surface-variant whitespace-nowrap"
                            >
                              {formatDateTimeBr(ev.date)}
                            </td>
                          )
                        case 'nature':
                          return (
                            <td
                              key={col.id}
                              className="px-3 py-2 whitespace-nowrap"
                            >
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${natureBadgeClass(ev.nature)}`}
                              >
                                {natureLabel(ev.nature, ev.discardReason)}
                              </span>
                            </td>
                          )
                        case 'variant':
                          return (
                            <td
                              key={col.id}
                              className="px-3 py-2 text-on-surface whitespace-nowrap"
                            >
                              {ev.brandName || '—'}
                              {ev.batchNumber && (
                                <span className="ml-1 font-mono text-[10px] text-on-surface-variant">
                                  ({ev.batchNumber})
                                </span>
                              )}
                            </td>
                          )
                        case 'unitValue':
                          return (
                            <td
                              key={col.id}
                              className="px-3 py-2 text-right whitespace-nowrap text-on-surface-variant"
                            >
                              {formatBRL(ev.unitValue)}
                            </td>
                          )
                        case 'totalValue':
                          return (
                            <td
                              key={col.id}
                              className="px-3 py-2 text-right whitespace-nowrap font-semibold text-on-surface"
                            >
                              {formatBRL(ev.totalValue)}
                            </td>
                          )
                        case 'quantity':
                          return (
                            <td
                              key={col.id}
                              className="px-3 py-2 text-right whitespace-nowrap font-bold"
                            >
                              {ev.quantity !== null ? ev.quantity : '—'}
                            </td>
                          )
                        case 'counterparty':
                          return (
                            <td
                              key={col.id}
                              className="px-3 py-2 text-on-surface"
                            >
                              <div>{ev.sectorOrCounterparty || '—'}</div>
                              {ev.notes && (
                                <div className="text-[10px] text-on-surface-variant truncate max-w-[220px]">
                                  {ev.notes}
                                </div>
                              )}
                            </td>
                          )
                        case 'operator':
                          return (
                            <td
                              key={col.id}
                              className="px-3 py-2 text-on-surface-variant whitespace-nowrap"
                            >
                              {ev.operatorName || '—'}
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
      </div>
    </div>
  )
}

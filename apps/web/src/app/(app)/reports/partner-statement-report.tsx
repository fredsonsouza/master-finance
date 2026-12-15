'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { Unit } from '@/http/get-units'
import type {
  PartnerStatementReportResponse,
  PartnerSummary,
} from '@/http/stock-inventory'
import { Download, Handshake, Loader2, Printer, Search } from 'lucide-react'
import { useRef, useState } from 'react'
import { useReactToPrint } from 'react-to-print'
import { toast } from 'sonner'
import { fetchPartnerStatementReportAction } from './actions'

interface Props {
  initialData: PartnerStatementReportResponse
  partners: PartnerSummary[]
  units: Unit[]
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

export function PartnerStatementReport({
  initialData,
  partners,
  units,
}: Props) {
  const [data, setData] = useState<PartnerStatementReportResponse>(initialData)
  const [partnerId, setPartnerId] = useState('')
  const [unitId, setUnitId] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [loading, setLoading] = useState(false)

  const printRef = useRef<HTMLDivElement>(null)
  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Extrato_Conveniados_${new Date().toISOString().slice(0, 10)}`,
  })

  async function runFilter() {
    setLoading(true)
    const res = await fetchPartnerStatementReportAction({
      partnerId: partnerId || undefined,
      unitId: unitId || undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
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
      'Código Venda',
      'Conveniado',
      'Unidade',
      'Solicitante',
      'Produto',
      'Marca',
      'Lote',
      'Qtd',
      'Unid.',
      'Custo Lote Unit.',
      '% Aplicado',
      'Preço Venda Unit.',
      'Custo Total',
      'Total a Cobrar',
      'Margem (R$)',
    ]
    const escapeCell = (v: string) => `"${String(v).replace(/"/g, '""')}"`
    const rows = data.lines.map((l) => [
      formatDateBr(l.date),
      l.movementCode,
      l.partnerName,
      l.unitName,
      l.requesterName || '',
      l.itemName,
      l.brandName,
      l.batchNumber || '',
      String(l.quantity),
      l.unitOfMeasure,
      l.unitCost.toFixed(2).replace('.', ','),
      String(l.markupPercent).replace('.', ','),
      l.saleUnitPrice.toFixed(2).replace('.', ','),
      l.totalCost.toFixed(2).replace('.', ','),
      l.totalCharged.toFixed(2).replace('.', ','),
      l.marginValue.toFixed(2).replace('.', ','),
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
    a.download = `extrato_conveniados_${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const selectedPartnerObj = partners.find((p) => p.id === partnerId)

  return (
    <div className="space-y-4">
      <Card className="border-surface-container bg-surface shadow-sm">
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="space-y-1">
              <span className="text-[11px] font-medium text-on-surface-variant">
                Conveniado / Parceiro
              </span>
              <select
                value={partnerId}
                onChange={(e) => setPartnerId(e.target.value)}
                className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
              >
                <option value="">Todos os Conveniados</option>
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (+{p.defaultMarkupPercent}%)
                  </option>
                ))}
              </select>
            </div>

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
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline/10">
            <Button
              type="button"
              size="sm"
              onClick={runFilter}
              disabled={loading}
              className="h-9 gap-1.5 text-xs cursor-pointer"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              Gerar Extrato Financeiro
            </Button>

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
                Exportar Extrato PDF
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <div ref={printRef} className="space-y-4 print:p-6 print:text-black">
        <div className="hidden print:block border-b border-zinc-300 pb-3">
          <h2 className="text-lg font-bold">
            MASTERCLIN — Extrato de Repasses de Materiais a Conveniados
          </h2>
          <p className="text-xs text-zinc-600">
            Conveniado:{' '}
            <strong>
              {selectedPartnerObj?.name || 'Todos os Conveniados'}
            </strong>{' '}
            • Período: {startDate ? formatDateBr(startDate) : 'Início'} até{' '}
            {endDate ? formatDateBr(endDate) : 'Hoje'} • Emitido em{' '}
            {new Date().toLocaleString('pt-BR')}
          </p>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card className="border-surface-container">
            <CardContent className="p-4">
              <span className="text-[11px] text-on-surface-variant">
                Repasses / Qtd
              </span>
              <p className="text-xl font-bold text-on-surface mt-1">
                {data.summary.movementsCount} mov. ({data.summary.totalQuantity}{' '}
                un.)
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
          <Card className="border-indigo-500/30 bg-indigo-500/5">
            <CardContent className="p-4">
              <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">
                Total a Cobrar (Financeiro)
              </span>
              <p className="text-2xl font-bold text-indigo-700 dark:text-indigo-300 mt-1">
                {formatBRL(data.summary.totalCharged)}
              </p>
            </CardContent>
          </Card>
          <Card className="border-emerald-500/30 bg-emerald-500/5">
            <CardContent className="p-4">
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                Margem / Adicional
              </span>
              <p className="text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">
                {formatBRL(data.summary.totalMargin)}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Consolidated by Partner */}
        {data.byPartner.length > 0 && (
          <Card className="border-surface-container shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold text-primary flex items-center gap-2">
                <Handshake className="h-4 w-4" />
                Resumo Consolidado por Conveniado (Cobrança)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-container-highest text-on-surface uppercase print:bg-zinc-100">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Conveniado</th>
                      <th className="px-3 py-2 font-semibold">CNPJ / CPF</th>
                      <th className="px-3 py-2 text-right font-semibold">
                        Repasses
                      </th>
                      <th className="px-3 py-2 text-right font-semibold">
                        Qtd Itens
                      </th>
                      <th className="px-3 py-2 text-right font-semibold">
                        Custo Lotes
                      </th>
                      <th className="px-3 py-2 text-right font-semibold">
                        Margem
                      </th>
                      <th className="px-3 py-2 text-right font-semibold">
                        Total a Cobrar
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-container print:divide-zinc-200">
                    {data.byPartner.map((p) => (
                      <tr key={p.partnerId}>
                        <td className="px-3 py-2 font-semibold">
                          {p.partnerName}
                        </td>
                        <td className="px-3 py-2 font-mono text-on-surface-variant">
                          {p.partnerDocument || '—'}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {p.movementsCount}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {p.totalQuantity}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {formatBRL(p.totalCost)}
                        </td>
                        <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400 font-semibold">
                          {formatBRL(p.totalMargin)}
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-indigo-700 dark:text-indigo-400">
                          {formatBRL(p.totalCharged)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Itemized Billing Statement */}
        <Card className="border-surface-container shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-primary">
              Extrato Detalhado de Itens Repassados ({data.lines.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.lines.length === 0 ? (
              <div className="py-10 text-center text-xs text-on-surface-variant">
                Nenhuma venda/repasse a conveniados encontrada para o período
                selecionado.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-surface-container-highest text-on-surface uppercase print:bg-zinc-100">
                    <tr>
                      <th className="px-2.5 py-2 font-semibold">Data / Cód.</th>
                      <th className="px-2.5 py-2 font-semibold">Conveniado</th>
                      <th className="px-2.5 py-2 font-semibold">
                        Produto / Marca
                      </th>
                      <th className="px-2.5 py-2 font-semibold">Lote</th>
                      <th className="px-2.5 py-2 text-right font-semibold">
                        Qtd
                      </th>
                      <th className="px-2.5 py-2 text-right font-semibold">
                        Custo Lote
                      </th>
                      <th className="px-2.5 py-2 text-right font-semibold">
                        % Adic.
                      </th>
                      <th className="px-2.5 py-2 text-right font-semibold">
                        Venda Unit.
                      </th>
                      <th className="px-2.5 py-2 text-right font-semibold">
                        Total Cobrar
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-container print:divide-zinc-200">
                    {data.lines.map((l) => (
                      <tr key={l.id}>
                        <td className="px-2.5 py-2 whitespace-nowrap">
                          <div>{formatDateBr(l.date)}</div>
                          <div className="font-mono text-[10px] text-indigo-600 font-semibold">
                            {l.movementCode}
                          </div>
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="font-semibold">{l.partnerName}</div>
                          {l.requesterName && (
                            <div className="text-[10px] text-on-surface-variant">
                              Retirado por: {l.requesterName}
                            </div>
                          )}
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="font-semibold">{l.itemName}</div>
                          <div className="text-[10px] text-on-surface-variant">
                            {l.brandName}
                          </div>
                        </td>
                        <td className="px-2.5 py-2 font-mono">
                          {l.batchNumber || '—'}
                        </td>
                        <td className="px-2.5 py-2 text-right font-bold whitespace-nowrap">
                          {l.quantity} {l.unitOfMeasure}
                        </td>
                        <td className="px-2.5 py-2 text-right whitespace-nowrap">
                          {formatBRL(l.unitCost)}
                        </td>
                        <td className="px-2.5 py-2 text-right text-indigo-600 font-semibold whitespace-nowrap">
                          +{l.markupPercent}%
                        </td>
                        <td className="px-2.5 py-2 text-right whitespace-nowrap">
                          {formatBRL(l.saleUnitPrice)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-bold text-indigo-700 dark:text-indigo-400 whitespace-nowrap">
                          {formatBRL(l.totalCharged)}
                        </td>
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

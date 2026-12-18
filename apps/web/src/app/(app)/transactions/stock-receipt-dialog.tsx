'use client'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { StockMovement } from '@/http/stock-inventory'
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  Printer,
  ReceiptText,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { useReactToPrint } from 'react-to-print'
import { toast } from 'sonner'
import { confirmStockMovementReceiptAction } from './actions'

interface Props {
  movement: StockMovement | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onReceiptConfirmed?: () => void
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

function formatDateTimeBr(iso: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('pt-BR', { timeZone: 'America/Boa_Vista' })
}

export function StockReceiptDialog({
  movement,
  open,
  onOpenChange,
  onReceiptConfirmed,
}: Props) {
  const [paperFormat, setPaperFormat] = useState<'80mm' | 'a4'>('a4')
  const [isConfirming, setIsConfirming] = useState(false)
  const printRef = useRef<HTMLDivElement>(null)

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: movement ? `Comprovante_${movement.code}` : 'Comprovante',
  })

  if (!movement) return null

  const isThermal = paperFormat === '80mm'

  async function handleConfirmDigitalReceipt() {
    if (!movement) return
    setIsConfirming(true)
    const res = await confirmStockMovementReceiptAction(movement.id)
    if (res.success) {
      toast.success(
        `Recebimento digital do comprovante ${movement.code} confirmado!`
      )
      onReceiptConfirmed?.()
    } else {
      toast.error(res.message || 'Erro ao confirmar recebimento.')
    }
    setIsConfirming(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] !flex flex-col gap-0 !p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-outline/15 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg">
                <ReceiptText className="h-5 w-5 text-primary" />
                Comprovante Interno — {movement.code}
              </DialogTitle>
              <DialogDescription className="mt-0.5">
                Recibo não-fiscal de comprovação de entrega/movimentação de
                materiais. Escolha entre impressão em bobina térmica (80mm) ou
                folha A4.
              </DialogDescription>
            </div>

            <div className="inline-flex rounded-lg border border-outline/25 bg-surface-container-lowest p-1">
              <button
                type="button"
                onClick={() => setPaperFormat('a4')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  !isThermal
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Folha A4 / A5
              </button>
              <button
                type="button"
                onClick={() => setPaperFormat('80mm')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  isThermal
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <ReceiptText className="h-3.5 w-3.5" />
                Bobina 80mm
              </button>
            </div>
          </div>
        </DialogHeader>

        {/* Preview Stage */}
        <div className="flex-1 overflow-y-auto overflow-x-auto bg-surface-container-low p-3 sm:p-6">
          <div
            ref={printRef}
            className={`mx-auto bg-white text-zinc-900 shadow-sm border border-zinc-200 ${
              isThermal
                ? 'w-[302px] p-4 font-mono text-[11px] leading-snug'
                : 'w-full max-w-[740px] p-4 sm:p-8 font-sans text-xs leading-relaxed'
            }`}
          >
            {/* Header */}
            <div
              className={`border-b border-zinc-300 pb-3 mb-3 ${
                isThermal
                  ? 'text-center'
                  : 'flex items-start justify-between gap-4'
              }`}
            >
              <div>
                <p
                  className={`font-bold tracking-tight text-zinc-900 ${
                    isThermal ? 'text-sm' : 'text-lg'
                  }`}
                >
                  MASTERCLIN LABORATÓRIO
                </p>
                <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                  Comprovante Interno de Estoque • Sem Valor Fiscal
                </p>
              </div>
              <div className={isThermal ? 'mt-2' : 'text-right'}>
                <p
                  className={`font-bold font-mono text-zinc-900 ${
                    isThermal ? 'text-xs' : 'text-base'
                  }`}
                >
                  {movement.code}
                </p>
                <p className="text-[10px] text-zinc-600">
                  {movement.operationKind === 'ENTRY_XML'
                    ? `ENTRADA VIA NF-e ${movement.invoiceNumber ? `Nº ${movement.invoiceNumber}` : ''}`
                    : movement.operationKind === 'EXIT_SALE'
                      ? 'VENDA / REPASSE A CONVENIADO'
                      : movement.operationKind === 'TRANSFER'
                        ? 'TRANSFERÊNCIA ENTRE UNIDADES'
                        : movement.type === 'ENTRY'
                          ? 'ENTRADA DE ESTOQUE'
                          : 'SAÍDA / REPASSE DE MATERIAIS'}
                </p>
              </div>
            </div>

            {/* Metadata Grid */}
            <div
              className={`border-b border-dashed border-zinc-300 pb-3 mb-3 ${
                isThermal ? 'space-y-1' : 'grid grid-cols-2 gap-x-6 gap-y-1.5'
              }`}
            >
              <div>
                <span className="text-zinc-500">Data Mov.:</span>{' '}
                <strong className="text-zinc-900">
                  {formatDateBr(movement.date)}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500">Emissão:</span>{' '}
                <strong className="text-zinc-900">
                  {formatDateTimeBr(movement.createdAt)}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500">Unidade:</span>{' '}
                <strong className="text-zinc-900">
                  {movement.unit.name}
                  {movement.destinationUnit
                    ? ` → ${movement.destinationUnit.name}`
                    : ''}
                </strong>
              </div>
              {movement.partner ? (
                <div>
                  <span className="text-zinc-500">Conveniado:</span>{' '}
                  <strong className="text-zinc-900">
                    {movement.partner.name}
                  </strong>
                </div>
              ) : movement.supplier ? (
                <div>
                  <span className="text-zinc-500">Fornecedor:</span>{' '}
                  <strong className="text-zinc-900">
                    {movement.supplier.tradeName || movement.supplier.legalName}
                  </strong>
                </div>
              ) : (
                <div>
                  <span className="text-zinc-500">Setor Destino:</span>{' '}
                  <strong className="text-zinc-900">
                    {movement.sector?.name || 'Estoque'}
                  </strong>
                </div>
              )}
              <div>
                <span className="text-zinc-500">Operador Estoque:</span>{' '}
                <strong className="text-zinc-900">
                  {movement.operatorUser.name}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500">Solicitante / Recebedor:</span>{' '}
                <strong className="text-zinc-900">
                  {movement.requesterName || 'Não informado'}
                </strong>
              </div>
              {movement.notes && (
                <div className={isThermal ? '' : 'col-span-2'}>
                  <span className="text-zinc-500">Observações:</span>{' '}
                  <span className="text-zinc-800">{movement.notes}</span>
                </div>
              )}
            </div>

            {/* Items Section */}
            {isThermal ? (
              <div className="space-y-2 border-b border-dashed border-zinc-300 pb-3 mb-3">
                <div className="flex justify-between font-bold text-[10px] uppercase border-b border-zinc-300 pb-1">
                  <span>Item / Marca / Lote</span>
                  <span>Qtd x Unit</span>
                </div>
                {movement.items.map((line, idx) => (
                  <div key={line.id} className="space-y-0.5">
                    <div className="font-bold">
                      {idx + 1}. {line.item.name}
                    </div>
                    <div className="text-[10px] text-zinc-600 pl-2">
                      Marca: {line.variant?.brandName || 'Padrão'}
                      {line.stockBatch?.batchNumber
                        ? ` | Lote: ${line.stockBatch.batchNumber}`
                        : ''}
                      {line.stockBatch?.expirationDate
                        ? ` | Val: ${formatDateBr(line.stockBatch.expirationDate)}`
                        : ''}
                    </div>
                    {line.expiredOverrideConfirmed && (
                      <div className="text-[10px] font-bold text-rose-700 pl-2">
                        [!] Lote vencido autorizado
                        {line.expiredOverrideReason
                          ? `: ${line.expiredOverrideReason}`
                          : ''}
                      </div>
                    )}
                    <div className="flex justify-between pl-2">
                      <span>
                        {line.quantity} {line.item.unitOfMeasure} x{' '}
                        {formatBRL(line.value)}
                      </span>
                      <span className="font-bold">
                        {formatBRL(line.totalValue)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <table className="w-full text-left border-collapse mb-4">
                <thead>
                  <tr className="border-y border-zinc-300 bg-zinc-50 text-[10px] uppercase text-zinc-600">
                    <th className="py-2 px-2">#</th>
                    <th className="py-2 px-2">Produto / Marca</th>
                    <th className="py-2 px-2">Lote</th>
                    <th className="py-2 px-2">Validade</th>
                    <th className="py-2 px-2 text-right">Qtd</th>
                    <th className="py-2 px-2 text-right">Custo Unit.</th>
                    <th className="py-2 px-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {movement.items.map((line, idx) => (
                    <tr key={line.id}>
                      <td className="py-2 px-2 text-zinc-500">{idx + 1}</td>
                      <td className="py-2 px-2">
                        <div className="font-semibold text-zinc-900">
                          {line.item.name}
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          Marca: {line.variant?.brandName || 'Padrão'}
                        </div>
                        {line.expiredOverrideConfirmed && (
                          <div className="text-[10px] font-semibold text-rose-700 flex items-center gap-1 mt-0.5">
                            <AlertTriangle className="h-3 w-3" />
                            Lote vencido autorizado
                            {line.expiredOverrideReason
                              ? ` (${line.expiredOverrideReason})`
                              : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2 font-mono text-[11px]">
                        {line.stockBatch?.batchNumber || '—'}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        {formatDateBr(line.stockBatch?.expirationDate || null)}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold whitespace-nowrap">
                        {line.quantity} {line.item.unitOfMeasure}
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        {formatBRL(line.value)}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold whitespace-nowrap">
                        {formatBRL(line.totalValue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* Totals */}
            <div className="flex items-center justify-between border-b border-zinc-300 pb-3 mb-4 font-bold">
              <span>
                TOTAL ({movement.itemsCount}{' '}
                {movement.itemsCount === 1 ? 'item' : 'itens'} /{' '}
                {movement.totalQuantity} un.)
              </span>
              <span className={isThermal ? 'text-xs' : 'text-sm'}>
                {formatBRL(movement.totalValue)}
              </span>
            </div>

            {/* Digital Receipt Status / Physical Signature Block */}
            {movement.receiptStatus === 'CONFIRMED' && movement.receivedAt ? (
              <div className="rounded border border-emerald-300 bg-emerald-50 p-2.5 text-[11px] text-emerald-900 mb-4">
                <strong>Recebimento Digital Confirmado</strong> em{' '}
                {formatDateTimeBr(movement.receivedAt)}
                {movement.receivedByUser?.name
                  ? ` por ${movement.receivedByUser.name}`
                  : ''}
                .
              </div>
            ) : (
              <div className="text-[10px] text-zinc-500 mb-6">
                Declaro que conferi e recebi os materiais listados acima nas
                quantidades e lotes especificados.
              </div>
            )}

            <div
              className={
                isThermal
                  ? 'space-y-5 pt-4 text-center'
                  : 'grid grid-cols-2 gap-10 pt-8 text-center'
              }
            >
              <div>
                <div className="border-t border-zinc-400 pt-1 text-[10px] text-zinc-600">
                  {movement.operatorUser.name}
                  <br />
                  Responsável pelo Estoque
                </div>
              </div>
              <div>
                <div className="border-t border-zinc-400 pt-1 text-[10px] text-zinc-600">
                  {movement.requesterName || 'Assinatura do Recebedor'}
                  <br />
                  Recebedor / Conferência
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-t border-outline/15 bg-surface shrink-0">
          <div>
            {movement.type === 'EXIT' &&
              movement.receiptStatus === 'PENDING' && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleConfirmDigitalReceipt}
                  disabled={isConfirming}
                  className="gap-1.5 border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                >
                  {isConfirming ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  Confirmar Recebimento Digital
                </Button>
              )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="cursor-pointer"
            >
              Fechar
            </Button>
            <Button
              type="button"
              onClick={() => handlePrint()}
              className="gap-1.5 cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              Imprimir ({isThermal ? '80mm' : 'A4'})
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

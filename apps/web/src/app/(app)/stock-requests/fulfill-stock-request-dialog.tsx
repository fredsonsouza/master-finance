'use client'

import { ItemThumbnail } from '@/components/item-thumbnail'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type {
  ItemBatchesResponse,
  StockRequestRecord,
} from '@/http/stock-inventory'
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  PackageCheck,
  XCircle,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  fetchItemBatchesForRequestAction,
  fulfillStockRequestAction,
  rejectStockRequestAction,
} from './actions'

interface Props {
  request: StockRequestRecord | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onProcessed?: () => void
}

interface ApprovalRow {
  requestItemId: string
  itemId: string
  itemName: string
  unitOfMeasure: string
  hasImage?: boolean
  imageUpdatedAt?: string | null
  requestedQuantity: number
  approvedQuantity: string
  selectedBatchId: string // '' = Auto FEFO
  batchesData: ItemBatchesResponse | null
  availableValidStock: number
}

function formatDateBr(iso: string | null) {
  if (!iso) return 'Sem validade'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

export function FulfillStockRequestDialog({
  request,
  open,
  onOpenChange,
  onProcessed,
}: Props) {
  const [rows, setRows] = useState<ApprovalRow[]>([])
  const [loadingBatches, setLoadingBatches] = useState(false)
  const [reviewNotes, setReviewNotes] = useState('')
  const [isFulfilling, setIsFulfilling] = useState(false)
  const [isRejecting, setIsRejecting] = useState(false)

  useEffect(() => {
    if (!open || !request) return

    let active = true
    setLoadingBatches(true)
    setReviewNotes('')

    Promise.all(
      request.items.map(async (it) => {
        const res = await fetchItemBatchesForRequestAction(
          it.itemId,
          request.unit.id
        )
        const data = res.success ? res.data : null
        const validStock = (data?.variants || []).reduce(
          (sum, v) =>
            sum +
            v.batches
              .filter((b) => b.expirationStatus !== 'EXPIRED')
              .reduce((s, b) => s + b.currentQuantity, 0),
          0
        )

        return {
          requestItemId: it.id,
          itemId: it.itemId,
          itemName: it.itemName,
          unitOfMeasure: it.unitOfMeasure,
          hasImage: it.hasImage,
          imageUpdatedAt: it.imageUpdatedAt ?? null,
          requestedQuantity: it.requestedQuantity,
          approvedQuantity: String(Math.min(it.requestedQuantity, validStock)),
          selectedBatchId: '',
          batchesData: data,
          availableValidStock: validStock,
        }
      })
    ).then((loaded) => {
      if (active) {
        setRows(loaded)
        setLoadingBatches(false)
      }
    })

    return () => {
      active = false
    }
  }, [open, request])

  if (!request) return null

  function updateRow(idx: number, patch: Partial<ApprovalRow>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)))
  }

  async function handleFulfill() {
    if (!request) return

    const payloadItems = rows.map((r) => ({
      requestItemId: r.requestItemId,
      approvedQuantity: Math.max(
        0,
        Number.parseInt(r.approvedQuantity, 10) || 0
      ),
      stockBatchId: r.selectedBatchId || null,
    }))

    const totalApproved = payloadItems.reduce(
      (s, i) => s + i.approvedQuantity,
      0
    )
    if (totalApproved <= 0) {
      toast.error(
        'Aprove pelo menos 1 unidade de algum item ou recuse a solicitação.'
      )
      return
    }

    setIsFulfilling(true)
    const res = await fulfillStockRequestAction(request.id, {
      reviewNotes: reviewNotes.trim() || null,
      items: payloadItems,
    })
    setIsFulfilling(false)

    if (res.success && res.movementCode) {
      toast.success(
        `Solicitação ${request.code} atendida! Saída ${res.movementCode} gerada automaticamente.`
      )
      onOpenChange(false)
      onProcessed?.()
    } else {
      toast.error(res.message || 'Erro ao liberar materiais.')
    }
  }

  async function handleReject() {
    if (!request) return
    if (reviewNotes.trim().length < 3) {
      toast.error(
        'Informe o motivo da recusa no campo "Observação / Parecer do Estoque".'
      )
      return
    }
    setIsRejecting(true)
    const res = await rejectStockRequestAction(request.id, reviewNotes.trim())
    setIsRejecting(false)
    if (res.success) {
      toast.success(`Solicitação ${request.code} recusada.`)
      onOpenChange(false)
      onProcessed?.()
    } else {
      toast.error(res.message || 'Erro ao recusar solicitação.')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] !flex flex-col gap-0 !p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-outline/15 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <PackageCheck className="h-5 w-5 text-primary" />
            Avaliar e Liberar Solicitação — {request.code}
          </DialogTitle>
          <DialogDescription>
            Solicitante: <strong>{request.requesterUser.name}</strong> •{' '}
            {request.unit.name} / Setor <strong>{request.sector.name}</strong>.
            Ajuste as quantidades se necessário e libere para gerar a saída
            agrupada (SAI) via FEFO automaticamente.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {request.notes && (
            <div className="rounded-lg border border-outline/20 bg-surface-container-lowest px-4 py-2.5 text-xs">
              <strong className="text-on-surface">
                Observação do Solicitante:
              </strong>{' '}
              <span className="text-on-surface-variant">{request.notes}</span>
            </div>
          )}

          {loadingBatches ? (
            <div className="flex items-center justify-center py-12 text-xs text-on-surface-variant gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              Consultando saldos e lotes FEFO na unidade {request.unit.name}...
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-outline/15">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-container-highest text-on-surface uppercase">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Item</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Solicitado
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Saldo Válido
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold w-28">
                      Qtd Aprovada
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold">
                      Separação de Lote (FEFO)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline/15">
                  {rows.map((r, idx) => {
                    const flatBatches = (r.batchesData?.variants || []).flatMap(
                      (v) =>
                        v.batches
                          .filter((b) => b.expirationStatus !== 'EXPIRED')
                          .map((b) => ({ ...b, brandName: v.brandName }))
                    )
                    const lowStock = r.availableValidStock < r.requestedQuantity

                    return (
                      <tr key={r.requestItemId}>
                        <td className="px-3.5 py-3">
                          <div className="flex items-center gap-2.5">
                            <ItemThumbnail
                              itemId={r.itemId}
                              itemName={r.itemName}
                              hasImage={r.hasImage}
                              imageUpdatedAt={r.imageUpdatedAt}
                              size="md"
                              allowLightbox
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-on-surface">
                                {r.itemName}
                              </div>
                              {lowStock && (
                                <div className="text-[10px] text-amber-700 dark:text-amber-400 flex items-center gap-1 mt-0.5">
                                  <AlertTriangle className="h-3 w-3" />
                                  Saldo menor que o solicitado
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-right font-semibold whitespace-nowrap">
                          {r.requestedQuantity} {r.unitOfMeasure}
                        </td>
                        <td
                          className={`px-3.5 py-3 text-right font-bold whitespace-nowrap ${
                            r.availableValidStock <= 0
                              ? 'text-rose-600'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {r.availableValidStock} {r.unitOfMeasure}
                        </td>
                        <td className="px-3.5 py-3">
                          <Input
                            type="number"
                            min="0"
                            max={Math.max(0, r.availableValidStock)}
                            value={r.approvedQuantity}
                            onChange={(e) =>
                              updateRow(idx, {
                                approvedQuantity: e.target.value,
                              })
                            }
                            className="h-8 text-xs font-bold"
                          />
                        </td>
                        <td className="px-3.5 py-3">
                          <select
                            value={r.selectedBatchId}
                            onChange={(e) =>
                              updateRow(idx, {
                                selectedBatchId: e.target.value,
                              })
                            }
                            className="h-8 w-full rounded-md border border-outline bg-surface text-on-surface px-2 text-xs cursor-pointer"
                          >
                            <option value="">
                              Automático FEFO (1º Validade / 2º Lote)
                            </option>
                            {flatBatches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.brandName} •{' '}
                                {b.batchNumber
                                  ? `Lote ${b.batchNumber}`
                                  : 'Sem lote'}{' '}
                                • Val: {formatDateBr(b.expirationDate)} • Saldo:{' '}
                                {b.currentQuantity}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs">
              Observação / Parecer do Estoque (Obrigatório em caso de recusa)
            </Label>
            <Input
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="Ex: Liberado integralmente / Item X aguardando reposição / Motivo da recusa..."
              className="h-9 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-t border-outline/15 bg-surface shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={handleReject}
            disabled={isFulfilling || isRejecting || loadingBatches}
            className="gap-1.5 border-rose-500/40 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
          >
            {isRejecting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <XCircle className="h-4 w-4" />
            )}
            Recusar Solicitação
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isFulfilling || isRejecting}
              className="cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleFulfill}
              disabled={isFulfilling || isRejecting || loadingBatches}
              className="gap-1.5 cursor-pointer"
            >
              {isFulfilling ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Liberando...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Liberar e Gerar Saída (SAI)
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

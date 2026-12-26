'use client'

import { ItemThumbnail } from '@/components/item-thumbnail'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type {
  GetStockRequestsResponse,
  StockRequestCatalogResponse,
  StockRequestRecord,
  StockRequestStatus,
} from '@/http/stock-inventory'
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Loader2,
  PackageCheck,
  Search,
  Truck,
  X,
  XCircle,
} from 'lucide-react'
import { Fragment, useState } from 'react'
import { toast } from 'sonner'
import {
  cancelStockRequestAction,
  confirmStockRequestReceiptAction,
  fetchStockRequestsAction,
} from './actions'
import { CreateStockRequestDialog } from './create-stock-request-dialog'
import { FulfillStockRequestDialog } from './fulfill-stock-request-dialog'

interface Props {
  initialData: GetStockRequestsResponse
  catalog: StockRequestCatalogResponse
  currentUserId: string
  canManageStock: boolean
}

function formatDateTimeBr(iso: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('pt-BR', { timeZone: 'America/Boa_Vista' })
}

function renderStatusBadge(status: StockRequestStatus) {
  switch (status) {
    case 'PENDING':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-bold">
          <Clock className="h-3 w-3" />
          Pendente
        </span>
      )
    case 'DELIVERED':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-400 border border-sky-500/30 px-2.5 py-0.5 text-[10px] font-bold">
          <Truck className="h-3 w-3" />
          Liberada (Aguard. Receb.)
        </span>
      )
    case 'RECEIVED':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold">
          <CheckCircle2 className="h-3 w-3" />
          Recebida
        </span>
      )
    case 'REJECTED':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30 px-2.5 py-0.5 text-[10px] font-bold">
          <XCircle className="h-3 w-3" />
          Recusada
        </span>
      )
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-surface-container text-on-surface-variant px-2.5 py-0.5 text-[10px] font-semibold">
          Cancelada
        </span>
      )
  }
}

export function StockRequestsContent({
  initialData,
  catalog,
  currentUserId,
  canManageStock,
}: Props) {
  const [data, setData] = useState<GetStockRequestsResponse>(initialData)
  const [scope, setScope] = useState<'all' | 'mine'>(
    canManageStock ? 'all' : 'mine'
  )
  const [statusFilter, setStatusFilter] = useState<'' | StockRequestStatus>('')
  const [sectorId, setSectorId] = useState('')
  const [unitId, setUnitId] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [activeSearch, setActiveSearch] = useState('')

  const [isLoading, setIsLoading] = useState(false)
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [fulfillTarget, setFulfillTarget] = useState<StockRequestRecord | null>(
    null
  )
  const [busyId, setBusyId] = useState<string | null>(null)

  async function loadPage(
    page: number,
    overrides?: {
      scope?: 'all' | 'mine'
      status?: '' | StockRequestStatus
      sectorId?: string
      unitId?: string
      search?: string
    }
  ) {
    setIsLoading(true)
    const res = await fetchStockRequestsAction({
      page,
      perPage: data.pagination.perPage || 20,
      scope: overrides?.scope ?? scope,
      status: (overrides?.status ?? statusFilter) || undefined,
      sectorId: (overrides?.sectorId ?? sectorId) || undefined,
      unitId: (overrides?.unitId ?? unitId) || undefined,
      search: (overrides?.search ?? activeSearch) || undefined,
    })
    setIsLoading(false)
    if (res.success && res.data) {
      setData(res.data)
    } else if (res.message) {
      toast.error(res.message)
    }
  }

  async function handleConfirmReceipt(req: StockRequestRecord) {
    setBusyId(req.id)
    const res = await confirmStockRequestReceiptAction(req.id)
    setBusyId(null)
    if (res.success) {
      toast.success(
        `Recebimento da solicitação ${req.code} confirmado eletronicamente!`
      )
      await loadPage(data.pagination.page)
    } else {
      toast.error(res.message || 'Erro ao confirmar recebimento.')
    }
  }

  async function handleCancel(req: StockRequestRecord) {
    if (
      !window.confirm(`Deseja cancelar a solicitação de materiais ${req.code}?`)
    ) {
      return
    }
    setBusyId(req.id)
    const res = await cancelStockRequestAction(req.id)
    setBusyId(null)
    if (res.success) {
      toast.success(`Solicitação ${req.code} cancelada.`)
      await loadPage(data.pagination.page)
    } else {
      toast.error(res.message || 'Erro ao cancelar solicitação.')
    }
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-primary text-3xl font-bold">
            {canManageStock
              ? 'Solicitações de Materiais'
              : 'Minhas Solicitações de Materiais'}
          </h1>
          <p className="text-on-surface-variant">
            {canManageStock
              ? 'Fluxo sem papel: avalie pedidos dos setores, ajuste quantidades, libere gerando saída FEFO (SAI) e acompanhe o recebimento digital.'
              : 'Solicite insumos ao Estoque sem papel e confirme o recebimento eletronicamente assim que os materiais forem entregues.'}
          </p>
        </div>

        <CreateStockRequestDialog
          catalog={catalog}
          onCreated={() => loadPage(1)}
        />
      </div>

      {/* Scope Toggle (Managers only) */}
      {canManageStock && (
        <div className="inline-flex rounded-lg border border-outline/20 bg-surface-container-lowest p-1">
          <button
            type="button"
            onClick={() => {
              setScope('all')
              loadPage(1, { scope: 'all' })
            }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
              scope === 'all'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Fila do Estoque (Todos)
          </button>
          <button
            type="button"
            onClick={() => {
              setScope('mine')
              loadPage(1, { scope: 'mine' })
            }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
              scope === 'mine'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Somente Minhas Solicitações
          </button>
        </div>
      )}

      {/* KPI Status Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            const next = statusFilter === 'PENDING' ? '' : 'PENDING'
            setStatusFilter(next)
            loadPage(1, { status: next })
          }}
          className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
            statusFilter === 'PENDING'
              ? 'border-amber-500 bg-amber-500/15'
              : 'border-amber-500/25 bg-amber-500/5 hover:bg-amber-500/10'
          }`}
        >
          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
            Pendentes (Aguard. Estoque)
          </span>
          <p className="text-2xl font-bold text-amber-700 dark:text-amber-300 mt-1">
            {data.summary.pendingCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = statusFilter === 'DELIVERED' ? '' : 'DELIVERED'
            setStatusFilter(next)
            loadPage(1, { status: next })
          }}
          className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
            statusFilter === 'DELIVERED'
              ? 'border-sky-500 bg-sky-500/15'
              : 'border-sky-500/25 bg-sky-500/5 hover:bg-sky-500/10'
          }`}
        >
          <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">
            Liberadas (Aguard. Confirmação)
          </span>
          <p className="text-2xl font-bold text-sky-700 dark:text-sky-300 mt-1">
            {data.summary.deliveredCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = statusFilter === 'RECEIVED' ? '' : 'RECEIVED'
            setStatusFilter(next)
            loadPage(1, { status: next })
          }}
          className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
            statusFilter === 'RECEIVED'
              ? 'border-emerald-500 bg-emerald-500/15'
              : 'border-emerald-500/25 bg-emerald-500/5 hover:bg-emerald-500/10'
          }`}
        >
          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            Recebidas (Concluídas)
          </span>
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">
            {data.summary.receivedCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = statusFilter === 'REJECTED' ? '' : 'REJECTED'
            setStatusFilter(next)
            loadPage(1, { status: next })
          }}
          className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
            statusFilter === 'REJECTED'
              ? 'border-rose-500 bg-rose-500/15'
              : 'border-surface-container bg-surface hover:bg-surface-container-lowest'
          }`}
        >
          <span className="text-[11px] font-semibold text-on-surface-variant">
            Recusadas / Canceladas
          </span>
          <p className="text-2xl font-bold text-on-surface mt-1">
            {data.summary.rejectedCount}
          </p>
        </button>
      </div>

      {/* Filters */}
      <Card className="border-surface-container bg-surface shadow-sm">
        <CardContent className="p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const clean = searchInput.trim()
              setActiveSearch(clean)
              loadPage(1, { search: clean })
            }}
            className="flex flex-wrap items-center gap-2.5"
          >
            <div className="relative w-full sm:flex-1 sm:min-w-[220px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar por código (REQ-2026...), item, solicitante ou setor..."
                className="pl-9 h-9 text-xs bg-surface-container-lowest"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {catalog.units.length > 1 && (
              <select
                value={unitId}
                onChange={(e) => {
                  setUnitId(e.target.value)
                  loadPage(1, { unitId: e.target.value })
                }}
                className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
              >
                <option value="">Todas as Unidades</option>
                {catalog.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={sectorId}
              onChange={(e) => {
                setSectorId(e.target.value)
                loadPage(1, { sectorId: e.target.value })
              }}
              className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
            >
              <option value="">Todos os Setores</option>
              {catalog.sectors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                const val = e.target.value as '' | StockRequestStatus
                setStatusFilter(val)
                loadPage(1, { status: val })
              }}
              className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
            >
              <option value="">Todos os Status</option>
              <option value="PENDING">Pendente</option>
              <option value="DELIVERED">Liberada</option>
              <option value="RECEIVED">Recebida</option>
              <option value="REJECTED">Recusada</option>
              <option value="CANCELLED">Cancelada</option>
            </select>

            <Button
              type="submit"
              size="sm"
              disabled={isLoading}
              className="h-9 text-xs cursor-pointer"
            >
              {isLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                'Filtrar'
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Requests Table */}
      <Card className="border-surface-container shadow-sm">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <CardTitle className="text-lg font-bold text-primary">
            Solicitações Registradas ({data.pagination.totalCount})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-12 text-xs text-on-surface-variant gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              Carregando solicitações...
            </div>
          ) : data.requests.length === 0 ? (
            <div className="py-12 text-center text-sm text-on-surface-variant">
              Nenhuma solicitação encontrada. Clique em{' '}
              <strong>Nova Solicitação</strong> para pedir materiais ao Estoque.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-container-highest text-on-surface uppercase">
                    <tr>
                      <th className="w-8 px-3 py-3" />
                      <th className="px-3 py-3 font-semibold">Código / Data</th>
                      <th className="px-3 py-3 font-semibold">
                        Solicitante / Setor
                      </th>
                      <th className="px-3 py-3 font-semibold">Itens</th>
                      <th className="px-3 py-3 font-semibold">Status</th>
                      <th className="px-3 py-3 font-semibold">Saída Gerada</th>
                      <th className="px-3 py-3 text-right font-semibold">
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-container">
                    {data.requests.map((req) => {
                      const isExpanded = Boolean(expandedIds[req.id])
                      const isOwner = req.requesterUser.id === currentUserId
                      const totalRequested = req.items.reduce(
                        (s, i) => s + i.requestedQuantity,
                        0
                      )

                      return (
                        <Fragment key={req.id}>
                          <tr className="hover:bg-surface-container-lowest">
                            <td className="px-3 py-3">
                              <button
                                type="button"
                                onClick={() => toggleExpand(req.id)}
                                className="p-1 rounded hover:bg-surface-container text-on-surface-variant cursor-pointer"
                              >
                                {isExpanded ? (
                                  <ChevronUp className="h-4 w-4" />
                                ) : (
                                  <ChevronDown className="h-4 w-4" />
                                )}
                              </button>
                            </td>

                            <td className="px-3 py-3 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleExpand(req.id)}
                                className="font-mono font-bold text-primary hover:underline cursor-pointer"
                              >
                                {req.code}
                              </button>
                              <div className="text-[10px] text-on-surface-variant">
                                {formatDateTimeBr(req.createdAt)}
                              </div>
                            </td>

                            <td className="px-3 py-3">
                              <div className="font-semibold text-on-surface">
                                {req.requesterUser.name}
                              </div>
                              <div className="text-[11px] text-on-surface-variant">
                                {req.unit.name} • Setor {req.sector.name}
                              </div>
                            </td>

                            <td className="px-3 py-3">
                              <span className="font-semibold">
                                {req.items.length}{' '}
                                {req.items.length === 1 ? 'item' : 'itens'}
                              </span>
                              <span className="block text-[10px] text-on-surface-variant">
                                {totalRequested} un. solicitadas
                              </span>
                            </td>

                            <td className="px-3 py-3 whitespace-nowrap">
                              {renderStatusBadge(req.status)}
                            </td>

                            <td className="px-3 py-3 whitespace-nowrap">
                              {req.movement ? (
                                <span className="font-mono font-bold text-primary">
                                  {req.movement.code}
                                </span>
                              ) : (
                                <span className="text-on-surface-variant">
                                  —
                                </span>
                              )}
                            </td>

                            <td className="px-3 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {req.status === 'PENDING' && canManageStock && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => setFulfillTarget(req)}
                                    className="h-7 px-2.5 gap-1 text-[11px] cursor-pointer"
                                  >
                                    <PackageCheck className="h-3.5 w-3.5" />
                                    Avaliar / Liberar
                                  </Button>
                                )}

                                {req.status === 'DELIVERED' &&
                                  (isOwner || canManageStock) && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      disabled={busyId === req.id}
                                      onClick={() => handleConfirmReceipt(req)}
                                      className="h-7 px-2.5 gap-1 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                    >
                                      {busyId === req.id ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      ) : (
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                      )}
                                      Confirmar Recebimento
                                    </Button>
                                  )}

                                {req.status === 'PENDING' &&
                                  (isOwner || canManageStock) && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      disabled={busyId === req.id}
                                      onClick={() => handleCancel(req)}
                                      className="h-7 px-2 text-[11px] text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                                    >
                                      Cancelar
                                    </Button>
                                  )}
                              </div>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-surface-container-lowest/70">
                              <td colSpan={7} className="px-6 py-3 space-y-2">
                                <div className="rounded-md border border-outline/15 bg-surface overflow-x-auto">
                                  <table className="w-full text-left text-[11px]">
                                    <thead className="bg-surface-container text-on-surface-variant uppercase">
                                      <tr>
                                        <th className="px-3 py-2 font-semibold">
                                          Material
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                          Obs. do Pedido
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                          Qtd Solicitada
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                          Qtd Liberada
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-outline/10">
                                      {req.items.map((it) => (
                                        <tr key={it.id}>
                                          <td className="px-3 py-2 font-semibold">
                                            <div className="flex items-center gap-2.5">
                                              <ItemThumbnail
                                                itemId={it.itemId}
                                                itemName={it.itemName}
                                                hasImage={it.hasImage}
                                                imageUpdatedAt={
                                                  it.imageUpdatedAt
                                                }
                                                size="sm"
                                                allowLightbox
                                              />
                                              <span>{it.itemName}</span>
                                            </div>
                                          </td>
                                          <td className="px-3 py-2 text-on-surface-variant">
                                            {it.notes || '—'}
                                          </td>
                                          <td className="px-3 py-2 text-right font-medium">
                                            {it.requestedQuantity}{' '}
                                            {it.unitOfMeasure}
                                          </td>
                                          <td className="px-3 py-2 text-right font-bold text-primary">
                                            {it.approvedQuantity !== null
                                              ? `${it.approvedQuantity} ${it.unitOfMeasure}`
                                              : 'Aguardando'}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>

                                  {(req.notes ||
                                    req.reviewNotes ||
                                    req.receivedAt) && (
                                    <div className="px-3 py-2 border-t border-outline/10 bg-surface-container-lowest text-[11px] space-y-1 text-on-surface-variant">
                                      {req.notes && (
                                        <div>
                                          <strong>Obs. Solicitante:</strong>{' '}
                                          {req.notes}
                                        </div>
                                      )}
                                      {req.reviewNotes && (
                                        <div>
                                          <strong>Parecer do Estoque:</strong>{' '}
                                          {req.reviewNotes}
                                          {req.reviewedByUser
                                            ? ` (${req.reviewedByUser.name})`
                                            : ''}
                                        </div>
                                      )}
                                      {req.receivedAt && (
                                        <div className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                          Recebido eletronicamente em{' '}
                                          {formatDateTimeBr(req.receivedAt)}
                                          {req.receivedByUser
                                            ? ` por ${req.receivedByUser.name}`
                                            : ''}
                                          .
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {data.pagination.totalPages > 1 && (
                <div className="flex items-center justify-between pt-4 border-t border-outline/20 text-xs">
                  <div className="text-on-surface-variant">
                    Página <strong>{data.pagination.page}</strong> de{' '}
                    <strong>{data.pagination.totalPages}</strong>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={data.pagination.page <= 1 || isLoading}
                      onClick={() => loadPage(data.pagination.page - 1)}
                      className="h-8 gap-1 text-xs cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Anterior
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={
                        data.pagination.page >= data.pagination.totalPages ||
                        isLoading
                      }
                      onClick={() => loadPage(data.pagination.page + 1)}
                      className="h-8 gap-1 text-xs cursor-pointer"
                    >
                      Próxima
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Fulfillment Dialog (Stock Managers) */}
      <FulfillStockRequestDialog
        request={fulfillTarget}
        open={Boolean(fulfillTarget)}
        onOpenChange={(open) => {
          if (!open) setFulfillTarget(null)
        }}
        onProcessed={() => loadPage(data.pagination.page)}
      />
    </div>
  )
}

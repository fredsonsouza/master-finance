'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { Category } from '@/http/get-categories'
import type { Item } from '@/http/get-items'
import type { Sector } from '@/http/get-sectors'
import type { Unit } from '@/http/get-units'
import type {
  PartnerSummary,
  StockMovement,
  StockMovementPagination,
  StockOperationKind,
  StockReceiptStatus,
  StockRequesterInternalUser,
  StockRequesterThirdParty,
} from '@/http/stock-inventory'
import { filterSectorsByUnit } from '@/lib/sector-unit-filter'
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  FileCode2,
  Handshake,
  Loader2,
  PackageX,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Fragment, useState } from 'react'
import { toast } from 'sonner'
import {
  confirmStockMovementReceiptAction,
  deleteStockMovementAction,
  fetchStockMovementsAction,
} from './actions'
import { CreateStockMovementDialog } from './create-stock-movement-dialog'
import { ImportNfeDialog } from './import-nfe-dialog'
import { StockReceiptDialog } from './stock-receipt-dialog'

interface Props {
  initialMovements: StockMovement[]
  initialPagination: StockMovementPagination
  items: Item[]
  categories: Category[]
  sectors: Sector[]
  units: Unit[]
  initialThirdParties: StockRequesterThirdParty[]
  initialInternalUsers: StockRequesterInternalUser[]
  initialPartners: PartnerSummary[]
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

function renderOperationBadge(mov: StockMovement) {
  switch (mov.operationKind) {
    case 'ENTRY_XML':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-bold">
          <FileCode2 className="h-3 w-3" />
          NF-e XML
        </span>
      )
    case 'ENTRY_MANUAL':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-bold">
          <ArrowDownLeft className="h-3 w-3" />
          ENTRADA
        </span>
      )
    case 'EXIT_SALE':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 px-2 py-0.5 text-[10px] font-bold">
          <Handshake className="h-3 w-3" />
          VENDA
        </span>
      )
    case 'TRANSFER':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 px-2 py-0.5 text-[10px] font-bold">
          <ArrowLeftRight className="h-3 w-3" />
          TRANSF.
        </span>
      )
    case 'DISCARD':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-500/35 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[10px] font-bold">
          <PackageX className="h-3 w-3" />
          DESCARTE
        </span>
      )
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-400 px-2 py-0.5 text-[10px] font-bold">
          <ArrowUpRight className="h-3 w-3" />
          SAÍDA
        </span>
      )
  }
}

export function TransactionsContent({
  initialMovements,
  initialPagination,
  items,
  categories,
  sectors,
  units,
  initialThirdParties,
  initialInternalUsers,
  initialPartners,
}: Props) {
  const router = useRouter()
  const [movements, setMovements] = useState<StockMovement[]>(initialMovements)
  const [pagination, setPagination] =
    useState<StockMovementPagination>(initialPagination)

  // Filters
  const [searchInput, setSearchInput] = useState('')
  const [activeSearch, setActiveSearch] = useState('')
  const [unitId, setUnitId] = useState('')
  const [sectorId, setSectorId] = useState('')
  const [operationFilter, setOperationFilter] = useState<
    '' | StockOperationKind
  >('')
  const [receiptFilter, setReceiptFilter] = useState<'' | StockReceiptStatus>(
    ''
  )
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  const [isLoading, setIsLoading] = useState(false)
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [receiptMovement, setReceiptMovement] = useState<StockMovement | null>(
    null
  )

  async function loadPage(
    page: number,
    overrides?: {
      search?: string
      unitId?: string
      sectorId?: string
      operationKind?: '' | StockOperationKind
      receiptStatus?: '' | StockReceiptStatus
      startDate?: string
      endDate?: string
    }
  ) {
    setIsLoading(true)
    const s = overrides?.search ?? activeSearch
    const u = overrides?.unitId ?? unitId
    const sec = overrides?.sectorId ?? sectorId
    const op = overrides?.operationKind ?? operationFilter
    const r = overrides?.receiptStatus ?? receiptFilter
    const sd = overrides?.startDate ?? startDate
    const ed = overrides?.endDate ?? endDate

    const res = await fetchStockMovementsAction({
      page,
      perPage: pagination.perPage || 20,
      search: s || undefined,
      unitId: u || undefined,
      sectorId: sec || undefined,
      operationKind: op || undefined,
      receiptStatus: r || undefined,
      startDate: sd || undefined,
      endDate: ed || undefined,
    })

    if (res.success) {
      setMovements(res.movements)
      setPagination(res.pagination)
      setIsLoading(false)
      return res.movements
    }
    toast.error(res.message || 'Erro ao carregar movimentações.')
    setIsLoading(false)
    return null
  }

  async function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault()
    const clean = searchInput.trim()
    setActiveSearch(clean)
    await loadPage(1, { search: clean })
  }

  async function handleClearFilters() {
    setSearchInput('')
    setActiveSearch('')
    setUnitId('')
    setSectorId('')
    setOperationFilter('')
    setReceiptFilter('')
    setStartDate('')
    setEndDate('')
    await loadPage(1, {
      search: '',
      unitId: '',
      sectorId: '',
      operationKind: '',
      receiptStatus: '',
      startDate: '',
      endDate: '',
    })
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  async function handleConfirmReceipt(movement: StockMovement) {
    setConfirmingId(movement.id)
    const res = await confirmStockMovementReceiptAction(movement.id)
    setConfirmingId(null)
    if (res.success) {
      toast.success(`Recebimento de ${movement.code} confirmado!`)
      const refreshed = await loadPage(pagination.page)
      if (receiptMovement?.id === movement.id && refreshed) {
        const updated = refreshed.find((m) => m.id === movement.id)
        if (updated) setReceiptMovement(updated)
      }
    } else {
      toast.error(res.message || 'Erro ao confirmar recebimento.')
    }
  }

  async function handleDeleteMovement(movement: StockMovement) {
    const confirmed = window.confirm(
      `Deseja estornar e excluir a movimentação ${movement.code} (${movement.itemsCount} ${movement.itemsCount === 1 ? 'item' : 'itens'})?\n\nOs saldos dos lotes serão revertidos automaticamente.`
    )
    if (!confirmed) return

    setDeletingId(movement.id)
    const res = await deleteStockMovementAction(movement.id)
    setDeletingId(null)

    if (res.success) {
      toast.success(`Movimentação ${movement.code} estornada com sucesso!`)
      await loadPage(pagination.page)
    } else {
      toast.error(res.message || 'Erro ao estornar movimentação.')
    }
  }

  async function handleMovementCreated(
    movementId: string,
    _code: string,
    openReceiptAfter: boolean
  ) {
    const refreshed = await loadPage(1)
    if (openReceiptAfter && refreshed) {
      const created = refreshed.find((m) => m.id === movementId)
      if (created) {
        setReceiptMovement(created)
      }
    }
  }

  async function handleNfeImported() {
    await loadPage(1)
    router.refresh()
  }

  const hasActiveFilters = Boolean(
    activeSearch ||
      searchInput ||
      unitId ||
      sectorId ||
      operationFilter ||
      receiptFilter ||
      startDate ||
      endDate
  )

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-primary text-3xl font-bold">
            Movimentações de Estoque
          </h1>
          <p className="text-on-surface-variant">
            Histórico agrupado (ENT/SAI/VND/TRF), importação NF-e XML, controle
            FEFO por lote e comprovantes internos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ImportNfeDialog
            items={items}
            categories={categories}
            units={units}
            onImported={handleNfeImported}
          />
          <CreateStockMovementDialog
            items={items}
            sectors={sectors}
            units={units}
            initialThirdParties={initialThirdParties}
            initialInternalUsers={initialInternalUsers}
            initialPartners={initialPartners}
            onCreated={handleMovementCreated}
          />
        </div>
      </div>

      {/* Filters Card */}
      <Card className="border-surface-container bg-surface shadow-sm">
        <CardContent className="p-4 space-y-3">
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3"
          >
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar por código, NF, fornecedor, conveniado, produto, marca, lote ou solicitante..."
                className="pl-9 h-9 text-xs bg-surface-container-lowest"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {units.length > 1 && (
                <select
                  value={unitId}
                  onChange={(e) => {
                    setUnitId(e.target.value)
                    loadPage(1, { unitId: e.target.value })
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
                value={sectorId}
                onChange={(e) => {
                  setSectorId(e.target.value)
                  loadPage(1, { sectorId: e.target.value })
                }}
                className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
              >
                <option value="">Todos os Setores</option>
                {filterSectorsByUnit(sectors, unitId).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <select
                value={operationFilter}
                onChange={(e) => {
                  const val = e.target.value as '' | StockOperationKind
                  setOperationFilter(val)
                  loadPage(1, { operationKind: val })
                }}
                className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
              >
                <option value="">Todas as Modalidades</option>
                <option value="ENTRY_XML">Entrada via NF-e XML</option>
                <option value="ENTRY_MANUAL">Entrada Manual</option>
                <option value="EXIT_INTERNAL">Saída Interna</option>
                <option value="EXIT_SALE">Venda / Conveniado</option>
                <option value="TRANSFER">Transferência</option>
                <option value="DISCARD">Descarte / Perda</option>
              </select>

              <select
                value={receiptFilter}
                onChange={(e) => {
                  const val = e.target.value as '' | StockReceiptStatus
                  setReceiptFilter(val)
                  loadPage(1, { receiptStatus: val })
                }}
                className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
              >
                <option value="">Todos os Recibos</option>
                <option value="PENDING">Recibo Pendente</option>
                <option value="CONFIRMED">Recibo Confirmado</option>
              </select>
            </div>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-outline/10">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-on-surface-variant font-medium">
                Período:
              </span>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-8 w-36 text-xs bg-surface-container-lowest"
              />
              <span className="text-on-surface-variant">até</span>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-8 w-36 text-xs bg-surface-container-lowest"
              />
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={isLoading}
                onClick={() => {
                  const clean = searchInput.trim()
                  setActiveSearch(clean)
                  loadPage(1, { search: clean })
                }}
                className="h-8 gap-1.5 text-xs cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                Filtrar
              </Button>

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isLoading}
                  onClick={handleClearFilters}
                  className="h-8 text-xs cursor-pointer"
                >
                  Limpar
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Grouped Movements Table */}
      <Card className="border-surface-container shadow-sm">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3">
          <CardTitle className="text-lg font-bold text-primary">
            Histórico Agrupado de Movimentações
          </CardTitle>
          {pagination.totalCount > 0 && (
            <div className="text-xs text-on-surface-variant font-medium">
              Exibindo{' '}
              <strong className="text-on-surface">{movements.length}</strong> de{' '}
              <strong className="text-on-surface">
                {pagination.totalCount}
              </strong>{' '}
              movimentações
            </div>
          )}
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-12 text-on-surface-variant gap-2 text-sm">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              Carregando movimentações...
            </div>
          ) : movements.length === 0 ? (
            <div className="py-12 text-center text-sm text-on-surface-variant space-y-2">
              <p>Nenhuma movimentação encontrada para os filtros aplicados.</p>
              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearFilters}
                  className="text-xs text-primary underline cursor-pointer"
                >
                  Limpar filtros
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-container-highest text-on-surface uppercase">
                    <tr>
                      <th className="w-8 px-3 py-3" />
                      <th className="px-3 py-3 font-semibold">
                        Código / Modalidade
                      </th>
                      <th className="px-3 py-3 font-semibold">Data</th>
                      <th className="px-3 py-3 font-semibold">
                        Origem / Destino
                      </th>
                      <th className="px-3 py-3 font-semibold">
                        Parte / Solicitante
                      </th>
                      <th className="px-3 py-3 text-right font-semibold">
                        Itens / Valor
                      </th>
                      <th className="px-3 py-3 font-semibold">Recebimento</th>
                      <th className="px-3 py-3 text-right font-semibold">
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-container">
                    {movements.map((mov) => {
                      const isExpanded = Boolean(expandedIds[mov.id])
                      const isEntry = mov.type === 'ENTRY'
                      const isSale = mov.operationKind === 'EXIT_SALE'
                      const isDiscard = mov.operationKind === 'DISCARD'
                      const discardReasonLabel =
                        mov.discardReason === 'EXPIRATION'
                          ? 'Vencimento'
                          : mov.discardReason === 'DAMAGE'
                            ? 'Avaria'
                            : mov.discardReason === 'CONTAMINATION'
                              ? 'Contaminação'
                              : mov.discardReason === 'OTHER'
                                ? 'Outro'
                                : null
                      const hasExpiredOverride = mov.items.some(
                        (i) => i.expiredOverrideConfirmed
                      )

                      return (
                        <Fragment key={mov.id}>
                          <tr className="hover:bg-surface-container-lowest transition-colors">
                            <td className="px-3 py-3">
                              <button
                                type="button"
                                onClick={() => toggleExpand(mov.id)}
                                className="p-1 rounded hover:bg-surface-container text-on-surface-variant cursor-pointer"
                                title={
                                  isExpanded
                                    ? 'Recolher itens'
                                    : 'Ver itens desta movimentação'
                                }
                              >
                                {isExpanded ? (
                                  <ChevronUp className="h-4 w-4" />
                                ) : (
                                  <ChevronDown className="h-4 w-4" />
                                )}
                              </button>
                            </td>

                            <td className="px-3 py-3 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                {renderOperationBadge(mov)}
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(mov.id)}
                                  className="font-mono font-bold text-primary hover:underline cursor-pointer"
                                >
                                  {mov.code}
                                </button>
                                {hasExpiredOverride && (
                                  <span
                                    title="Contém saída de lote vencido autorizada"
                                    className="text-rose-600"
                                  >
                                    <AlertTriangle className="h-3.5 w-3.5" />
                                  </span>
                                )}
                              </div>
                              {mov.invoiceNumber && (
                                <div className="text-[10px] text-on-surface-variant font-mono mt-0.5">
                                  NF-e nº {mov.invoiceNumber}
                                </div>
                              )}
                              {isDiscard && discardReasonLabel && (
                                <div className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold mt-0.5">
                                  Motivo: {discardReasonLabel}
                                </div>
                              )}
                            </td>

                            <td className="px-3 py-3 whitespace-nowrap text-on-surface-variant">
                              {formatDateBr(mov.date)}
                            </td>

                            <td className="px-3 py-3">
                              <div className="font-semibold text-on-surface">
                                {mov.unit.name}
                                {mov.destinationUnit && (
                                  <span className="text-amber-700 dark:text-amber-400">
                                    {' '}
                                    → {mov.destinationUnit.name}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-on-surface-variant">
                                {mov.partner
                                  ? `Conveniado: ${mov.partner.name}`
                                  : mov.supplier
                                    ? `Fornecedor: ${mov.supplier.tradeName || mov.supplier.legalName}`
                                    : `Setor: ${mov.sector?.name || 'Estoque'}`}
                              </div>
                            </td>

                            <td className="px-3 py-3">
                              <div className="font-medium text-on-surface">
                                {mov.requesterName || (
                                  <span className="italic text-on-surface-variant">
                                    {isEntry
                                      ? 'Abastecimento'
                                      : 'Não informado'}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-on-surface-variant">
                                Op.: {mov.operatorUser.name}
                              </div>
                            </td>

                            <td className="px-3 py-3 text-right whitespace-nowrap">
                              <div className="font-bold text-on-surface">
                                {formatBRL(mov.totalValue)}
                              </div>
                              <div className="text-[11px] text-on-surface-variant">
                                {mov.itemsCount}{' '}
                                {mov.itemsCount === 1 ? 'item' : 'itens'} •{' '}
                                {mov.totalQuantity} un.
                              </div>
                            </td>

                            <td className="px-3 py-3 whitespace-nowrap">
                              {mov.receiptStatus === 'CONFIRMED' ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Confirmado
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/25 px-2 py-0.5 text-[10px] font-semibold">
                                  <Clock className="h-3 w-3" />
                                  Pendente
                                </span>
                              )}
                            </td>

                            <td className="px-3 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                {!isDiscard && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setReceiptMovement(mov)}
                                    className="h-7 px-2 gap-1 text-[11px] cursor-pointer"
                                    title="Visualizar e imprimir comprovante (80mm ou A4)"
                                  >
                                    <Printer className="h-3.5 w-3.5" />
                                    Recibo
                                  </Button>
                                )}

                                {!isEntry &&
                                  !isDiscard &&
                                  mov.receiptStatus === 'PENDING' && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      disabled={confirmingId === mov.id}
                                      onClick={() => handleConfirmReceipt(mov)}
                                      className="h-7 w-7 text-emerald-600 hover:bg-emerald-500/10 cursor-pointer"
                                      title="Confirmar recebimento digital"
                                    >
                                      {confirmingId === mov.id ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      ) : (
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                      )}
                                    </Button>
                                  )}

                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  disabled={deletingId === mov.id}
                                  onClick={() => handleDeleteMovement(mov)}
                                  className="h-7 w-7 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                                  title="Estornar e excluir movimentação"
                                >
                                  {deletingId === mov.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-3.5 w-3.5" />
                                  )}
                                </Button>
                              </div>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-surface-container-lowest/70">
                              <td colSpan={8} className="px-6 py-3">
                                <div className="rounded-md border border-outline/15 bg-surface overflow-x-auto">
                                  <table className="w-full text-left text-[11px]">
                                    <thead className="bg-surface-container text-on-surface-variant uppercase">
                                      <tr>
                                        <th className="px-3 py-2 font-semibold">
                                          Item Pai
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                          Marca / Sub-item
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                          Lote
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                          Validade
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                          Qtd
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                          {isSale
                                            ? 'Custo Lote / %'
                                            : 'Custo Unit.'}
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                          Subtotal
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-outline/10">
                                      {mov.items.map((line) => (
                                        <tr key={line.id}>
                                          <td className="px-3 py-2 font-semibold text-on-surface">
                                            {line.item.name}
                                            {line.expiredOverrideConfirmed && (
                                              <span className="ml-2 inline-flex items-center gap-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-400 px-1.5 py-0.5 text-[10px] font-semibold">
                                                <AlertTriangle className="h-2.5 w-2.5" />
                                                Vencido autorizado
                                                {line.expiredOverrideReason
                                                  ? ` (${line.expiredOverrideReason})`
                                                  : ''}
                                              </span>
                                            )}
                                          </td>
                                          <td className="px-3 py-2 text-on-surface-variant">
                                            {line.variant?.brandName ||
                                              'Padrão'}
                                          </td>
                                          <td className="px-3 py-2 font-mono">
                                            {line.stockBatch?.batchNumber ||
                                              '—'}
                                          </td>
                                          <td className="px-3 py-2">
                                            {formatDateBr(
                                              line.stockBatch?.expirationDate ||
                                                null
                                            )}
                                          </td>
                                          <td className="px-3 py-2 text-right font-bold">
                                            {line.quantity}{' '}
                                            {line.item.unitOfMeasure}
                                          </td>
                                          <td className="px-3 py-2 text-right">
                                            {isSale &&
                                            line.unitCost !== null ? (
                                              <div>
                                                <span>
                                                  {formatBRL(line.unitCost)}
                                                </span>
                                                {line.markupPercent !==
                                                  null && (
                                                  <span className="ml-1 text-indigo-600 font-semibold">
                                                    (+{line.markupPercent}%)
                                                  </span>
                                                )}
                                              </div>
                                            ) : (
                                              formatBRL(line.value)
                                            )}
                                          </td>
                                          <td className="px-3 py-2 text-right font-semibold text-primary">
                                            {formatBRL(line.totalValue)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                  {mov.notes && (
                                    <div className="px-3 py-2 border-t border-outline/10 text-[11px] text-on-surface-variant bg-surface-container-lowest">
                                      <strong>Observações:</strong> {mov.notes}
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

              {/* Pagination */}
              {pagination.totalPages > 1 && (
                <div className="flex items-center justify-between pt-4 border-t border-outline/20 text-xs">
                  <div className="text-on-surface-variant font-medium">
                    Página{' '}
                    <strong className="text-on-surface">
                      {pagination.page}
                    </strong>{' '}
                    de{' '}
                    <strong className="text-on-surface">
                      {pagination.totalPages}
                    </strong>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pagination.page <= 1 || isLoading}
                      onClick={() => loadPage(pagination.page - 1)}
                      className="h-8 gap-1 text-xs cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Anterior
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={
                        pagination.page >= pagination.totalPages || isLoading
                      }
                      onClick={() => loadPage(pagination.page + 1)}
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

      {/* Non-Fiscal Receipt Modal */}
      <StockReceiptDialog
        movement={receiptMovement}
        open={Boolean(receiptMovement)}
        onOpenChange={(open) => {
          if (!open) setReceiptMovement(null)
        }}
        onReceiptConfirmed={async () => {
          const refreshed = await loadPage(pagination.page)
          if (receiptMovement && refreshed) {
            const updated = refreshed.find((m) => m.id === receiptMovement.id)
            if (updated) setReceiptMovement(updated)
          }
        }}
      />
    </div>
  )
}

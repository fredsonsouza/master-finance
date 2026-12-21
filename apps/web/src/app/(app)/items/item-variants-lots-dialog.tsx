'use client'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Item } from '@/http/get-items'
import type { Unit } from '@/http/get-units'
import type {
  ExpirationStatus,
  ItemBatchesResponse,
  ItemVariantWithBatches,
} from '@/http/stock-inventory'
import {
  AlertTriangle,
  Barcode,
  Building2,
  Check,
  Edit3,
  History,
  Layers,
  Loader2,
  Package,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  createItemVariantAction,
  deleteItemVariantAction,
  fetchItemBatchesAction,
  updateItemVariantAction,
} from './actions'
import { ItemHistoryPanel } from './item-history-panel'
import { ItemKitPanel } from './item-kit-panel'

interface Props {
  item: Item
  allItems?: Item[]
  units: Unit[]
  canManage: boolean
  onChanged?: () => void
  initialTab?: 'variants' | 'lots' | 'history' | 'kit'
  triggerVariant?: 'default' | 'history-icon'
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

function renderExpirationPill(
  status: ExpirationStatus,
  daysUntilExpiration: number | null
) {
  switch (status) {
    case 'EXPIRED':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30 px-2 py-0.5 text-[11px] font-semibold">
          <AlertTriangle className="h-3 w-3" />
          Vencido
          {daysUntilExpiration !== null && daysUntilExpiration < 0
            ? ` (${Math.abs(daysUntilExpiration)}d)`
            : ' (hoje)'}
        </span>
      )
    case 'EXPIRING_SOON':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 px-2 py-0.5 text-[11px] font-semibold">
          Vence em {daysUntilExpiration}d
        </span>
      )
    case 'OK':
      return (
        <span className="inline-flex items-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-semibold">
          No prazo
        </span>
      )
    default:
      return (
        <span className="inline-flex items-center rounded-full bg-surface-container text-on-surface-variant px-2 py-0.5 text-[11px] font-medium">
          Sem validade
        </span>
      )
  }
}

export function ItemVariantsLotsDialog({
  item,
  allItems = [],
  units,
  canManage,
  onChanged,
  initialTab = 'variants',
  triggerVariant = 'default',
}: Props) {
  const [open, setOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<
    'variants' | 'lots' | 'history' | 'kit'
  >(initialTab)
  const [selectedUnitId, setSelectedUnitId] = useState('')
  const [includeEmpty, setIncludeEmpty] = useState(false)
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<ItemBatchesResponse | null>(null)

  // New variant inline form
  const [brandName, setBrandName] = useState('')
  const [ean, setEan] = useState('')
  const [sku, setSku] = useState('')
  const [ncm, setNcm] = useState('')
  const [isCreating, setIsCreating] = useState(false)

  // Edit variant inline state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editBrandName, setEditBrandName] = useState('')
  const [editEan, setEditEan] = useState('')
  const [editSku, setEditSku] = useState('')
  const [editNcm, setEditNcm] = useState('')
  const [isSavingEdit, setIsSavingEdit] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    const res = await fetchItemBatchesAction(item.id, {
      unitId: selectedUnitId || undefined,
      includeEmpty,
    })
    if (res.success && res.data) {
      setData(res.data)
    } else if (res.message) {
      toast.error(res.message)
    }
    setLoading(false)
  }, [item.id, selectedUnitId, includeEmpty])

  useEffect(() => {
    if (open) {
      loadData()
    }
  }, [open, loadData])

  async function handleCreateVariant(e: React.FormEvent) {
    e.preventDefault()
    if (!brandName.trim()) {
      toast.error('Informe o nome da marca/sub-item.')
      return
    }
    setIsCreating(true)
    const res = await createItemVariantAction(item.id, {
      brandName: brandName.trim(),
      ean: ean.trim() || null,
      sku: sku.trim() || null,
      ncm: ncm.trim() || null,
    })
    if (res.success) {
      toast.success(`Marca "${brandName.trim()}" cadastrada!`)
      setBrandName('')
      setEan('')
      setSku('')
      setNcm('')
      await loadData()
      onChanged?.()
    } else {
      toast.error(res.message || 'Erro ao cadastrar marca.')
    }
    setIsCreating(false)
  }

  function startEdit(v: ItemVariantWithBatches) {
    setEditingId(v.id)
    setEditBrandName(v.brandName)
    setEditEan(v.ean || '')
    setEditSku(v.sku || '')
    setEditNcm(v.ncm || '')
  }

  async function handleSaveEdit(variantId: string) {
    if (!editBrandName.trim()) {
      toast.error('Nome da marca é obrigatório.')
      return
    }
    setIsSavingEdit(true)
    const res = await updateItemVariantAction(item.id, variantId, {
      brandName: editBrandName.trim(),
      ean: editEan.trim() || null,
      sku: editSku.trim() || null,
      ncm: editNcm.trim() || null,
    })
    if (res.success) {
      toast.success('Sub-item atualizado!')
      setEditingId(null)
      await loadData()
      onChanged?.()
    } else {
      toast.error(res.message || 'Erro ao atualizar sub-item.')
    }
    setIsSavingEdit(false)
  }

  async function handleDeleteVariant(variant: ItemVariantWithBatches) {
    if (
      !window.confirm(
        `Deseja remover/desativar a marca "${variant.brandName}" deste produto?`
      )
    ) {
      return
    }
    const res = await deleteItemVariantAction(item.id, variant.id)
    if (res.success) {
      toast.success(`Marca "${variant.brandName}" removida.`)
      await loadData()
      onChanged?.()
    } else {
      toast.error(res.message || 'Não foi possível remover a marca.')
    }
  }

  const allBatches = (data?.variants || []).flatMap((v) =>
    v.batches.map((b) => ({
      ...b,
      brandName: v.brandName,
    }))
  )

  const variantsCount = item.variants?.length ?? 1

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {triggerVariant === 'history-icon' ? (
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 cursor-pointer text-on-surface-variant hover:text-primary"
            title="Ver histórico completo de transações e ajustes"
          >
            <History className="h-4 w-4" />
            <span className="sr-only">Histórico</span>
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs cursor-pointer border-primary/30 text-primary hover:bg-primary/10"
            title="Gerenciar Marcas/Sub-itens e consultar Lotes FEFO"
          >
            <Layers className="h-3.5 w-3.5" />
            Marcas / Lotes ({variantsCount})
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="max-w-4xl max-h-[90vh] !flex flex-col gap-0 !p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-outline/15 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg">
                <Package className="h-5 w-5 text-primary" />
                {item.name}
              </DialogTitle>
              <DialogDescription className="mt-0.5">
                Gerencie sub-itens/marcas (EAN, SKU, NCM) e acompanhe os lotes
                ativos ordenados por FEFO (1º Validade, 2º Lote).
              </DialogDescription>
            </div>
            {data && (
              <div className="rounded-lg bg-primary/10 px-3 py-1.5 text-right">
                <span className="block text-[10px] font-semibold uppercase text-primary/80">
                  Saldo Consolidado
                </span>
                <span className="text-sm font-bold text-primary">
                  {data.totalStock} {data.item.unitOfMeasure}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 pt-3">
            <button
              type="button"
              onClick={() => setActiveTab('variants')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'variants'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Sub-itens / Marcas ({data?.variants.length ?? variantsCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('lots')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'lots'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Lotes Ativos — FEFO ({allBatches.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Transações
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('kit')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'kit'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Kit / Combo{item.isKit ? ' • Ativo' : ''}
            </button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Unit Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-container-lowest border border-outline/15 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary" />
              <span className="text-xs font-medium text-on-surface-variant">
                Unidade:
              </span>
              <select
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value)}
                className="h-8 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs font-medium cursor-pointer"
              >
                <option value="">Todas as Unidades</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>

            {activeTab === 'lots' && (
              <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeEmpty}
                  onChange={(e) => setIncludeEmpty(e.target.checked)}
                  className="h-3.5 w-3.5 accent-primary cursor-pointer"
                />
                Exibir lotes zerados
              </label>
            )}
          </div>

          {activeTab === 'kit' ? (
            <ItemKitPanel
              item={item}
              allItems={allItems}
              canManage={canManage}
              onSaved={() => onChanged?.()}
            />
          ) : activeTab === 'history' ? (
            <ItemHistoryPanel
              itemId={item.id}
              itemName={item.name}
              unitOfMeasure={item.unitOfMeasure || 'UN'}
              unitId={selectedUnitId}
            />
          ) : loading ? (
            <div className="flex items-center justify-center py-12 text-on-surface-variant gap-2 text-sm">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              Carregando marcas e lotes...
            </div>
          ) : activeTab === 'variants' ? (
            <div className="space-y-4">
              {canManage && (
                <form
                  onSubmit={handleCreateVariant}
                  className="rounded-lg border border-primary/20 bg-primary/5 p-4 space-y-3"
                >
                  <div className="text-xs font-bold text-primary uppercase tracking-wide flex items-center gap-1.5">
                    <Plus className="h-3.5 w-3.5" />
                    Nova Marca / Sub-item
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Marca / Sub-item *</Label>
                      <Input
                        value={brandName}
                        onChange={(e) => setBrandName(e.target.value)}
                        placeholder="Ex: Medix, Biocon"
                        className="h-9 text-xs bg-surface"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">EAN / Cód. Barras</Label>
                      <Input
                        value={ean}
                        onChange={(e) => setEan(e.target.value)}
                        placeholder="789..."
                        className="h-9 text-xs font-mono bg-surface"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">SKU / Referência</Label>
                      <Input
                        value={sku}
                        onChange={(e) => setSku(e.target.value)}
                        placeholder="Ex: REF-102"
                        className="h-9 text-xs font-mono bg-surface"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">NCM</Label>
                      <div className="flex gap-1.5">
                        <Input
                          value={ncm}
                          onChange={(e) => setNcm(e.target.value)}
                          placeholder="Ex: 38221990"
                          className="h-9 text-xs font-mono bg-surface flex-1"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          disabled={isCreating}
                          className="h-9 px-3 text-xs cursor-pointer shrink-0"
                        >
                          {isCreating ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            'Adicionar'
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                </form>
              )}

              <div className="overflow-x-auto rounded-lg border border-outline/15">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-container-highest text-on-surface uppercase">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">
                        Marca / Sub-item
                      </th>
                      <th className="px-4 py-2.5 font-semibold">EAN</th>
                      <th className="px-4 py-2.5 font-semibold">SKU</th>
                      <th className="px-4 py-2.5 font-semibold">NCM</th>
                      <th className="px-4 py-2.5 text-right font-semibold">
                        Saldo
                      </th>
                      {canManage && (
                        <th className="px-4 py-2.5 text-right font-semibold">
                          Ações
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline/15">
                    {(data?.variants || []).map((v) => {
                      const isEditing = editingId === v.id
                      return (
                        <tr
                          key={v.id}
                          className="hover:bg-surface-container-lowest"
                        >
                          <td className="px-4 py-2.5 font-semibold">
                            {isEditing ? (
                              <Input
                                value={editBrandName}
                                onChange={(e) =>
                                  setEditBrandName(e.target.value)
                                }
                                className="h-8 text-xs"
                              />
                            ) : (
                              v.brandName
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-on-surface-variant">
                            {isEditing ? (
                              <Input
                                value={editEan}
                                onChange={(e) => setEditEan(e.target.value)}
                                className="h-8 text-xs font-mono"
                              />
                            ) : v.ean ? (
                              <span className="inline-flex items-center gap-1">
                                <Barcode className="h-3 w-3 text-primary" />
                                {v.ean}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-on-surface-variant">
                            {isEditing ? (
                              <Input
                                value={editSku}
                                onChange={(e) => setEditSku(e.target.value)}
                                className="h-8 text-xs font-mono"
                              />
                            ) : (
                              v.sku || '—'
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-on-surface-variant">
                            {isEditing ? (
                              <Input
                                value={editNcm}
                                onChange={(e) => setEditNcm(e.target.value)}
                                className="h-8 text-xs font-mono"
                              />
                            ) : (
                              v.ncm || '—'
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold text-primary">
                            {v.totalStock} {data?.item.unitOfMeasure || 'UN'}
                          </td>
                          {canManage && (
                            <td className="px-4 py-2.5 text-right">
                              {isEditing ? (
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 text-emerald-600 cursor-pointer"
                                    disabled={isSavingEdit}
                                    onClick={() => handleSaveEdit(v.id)}
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 cursor-pointer"
                                    onClick={() => setEditingId(null)}
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 cursor-pointer"
                                    onClick={() => startEdit(v)}
                                    title="Editar marca"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 text-rose-600 hover:text-rose-700 cursor-pointer"
                                    onClick={() => handleDeleteVariant(v)}
                                    title="Remover marca"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {allBatches.length === 0 ? (
                <div className="rounded-lg border border-dashed border-outline/30 py-10 text-center text-xs text-on-surface-variant">
                  Nenhum lote{' '}
                  {includeEmpty ? 'registrado' : 'com saldo disponível'} para os
                  filtros selecionados. Registre uma entrada em{' '}
                  <strong>Movimentações</strong> para criar lotes com validade.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-outline/15">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-container-highest text-on-surface uppercase">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">Marca</th>
                        <th className="px-3.5 py-2.5 font-semibold">Unidade</th>
                        <th className="px-3.5 py-2.5 font-semibold">Lote</th>
                        <th className="px-3.5 py-2.5 font-semibold">
                          Fabricação
                        </th>
                        <th className="px-3.5 py-2.5 font-semibold">
                          Validade
                        </th>
                        <th className="px-3.5 py-2.5 font-semibold">Status</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Custo Unit.
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Saldo
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline/15">
                      {allBatches.map((b) => (
                        <tr
                          key={b.id}
                          className="hover:bg-surface-container-lowest"
                        >
                          <td className="px-3.5 py-2.5 font-semibold">
                            {b.brandName}
                          </td>
                          <td className="px-3.5 py-2.5 text-on-surface-variant">
                            {b.unitName}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono">
                            {b.batchNumber || (
                              <span className="italic text-on-surface-variant">
                                Sem lote
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-on-surface-variant">
                            {formatDateBr(b.manufacturedAt)}
                          </td>
                          <td className="px-3.5 py-2.5 font-medium">
                            {formatDateBr(b.expirationDate)}
                          </td>
                          <td className="px-3.5 py-2.5">
                            {renderExpirationPill(
                              b.expirationStatus,
                              b.daysUntilExpiration
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-medium text-emerald-700 dark:text-emerald-400">
                            {formatBRL(b.unitCost)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-bold">
                            {b.currentQuantity}{' '}
                            <span className="text-[10px] font-normal text-on-surface-variant">
                              / {b.initialQuantity}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end px-6 py-3.5 border-t border-outline/15 bg-surface shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
            className="cursor-pointer"
          >
            Fechar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

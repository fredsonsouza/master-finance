'use client'

import { ItemThumbnail } from '@/components/item-thumbnail'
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
import type { StockRequestCatalogResponse } from '@/http/stock-inventory'
import { filterSectorsByUnit } from '@/lib/sector-unit-filter'
import {
  Building2,
  ClipboardPlus,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { createStockRequestAction } from './actions'

interface Props {
  catalog: StockRequestCatalogResponse
  onCreated?: () => void
}

interface RequestedLine {
  itemId: string
  itemName: string
  unitOfMeasure: string
  hasImage?: boolean
  imageUpdatedAt?: string | null
  requestedQuantity: number
  notes: string
}

export function CreateStockRequestDialog({ catalog, onCreated }: Props) {
  const [open, setOpen] = useState(false)
  const [unitId, setUnitId] = useState(catalog.units[0]?.id || '')
  const [sectorId, setSectorId] = useState('')
  const [notes, setNotes] = useState('')

  const [itemSearch, setItemSearch] = useState('')
  const [showDropdown, setShowDropdown] = useState(false)
  const [selectedItem, setSelectedItem] = useState<
    StockRequestCatalogResponse['items'][number] | null
  >(null)
  const [qtyInput, setQtyInput] = useState('1')
  const [lineNote, setLineNote] = useState('')

  const [lines, setLines] = useState<RequestedLine[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)

  const availableSectors = useMemo(
    () => filterSectorsByUnit(catalog.sectors, unitId),
    [catalog.sectors, unitId]
  )

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase()
    if (!q) return catalog.items.slice(0, 40)
    return catalog.items
      .filter(
        (it) =>
          it.name.toLowerCase().includes(q) ||
          it.categoryName?.toLowerCase().includes(q)
      )
      .slice(0, 40)
  }, [catalog.items, itemSearch])

  function handleAddLine() {
    if (!selectedItem) {
      toast.error('Selecione um item do catálogo.')
      return
    }
    const qty = Number.parseInt(qtyInput, 10)
    if (!qty || qty <= 0) {
      toast.error('Informe uma quantidade maior que zero.')
      return
    }

    setLines((prev) => {
      const existingIdx = prev.findIndex(
        (l) => l.itemId === selectedItem.id && !l.notes && !lineNote.trim()
      )
      if (existingIdx >= 0) {
        return prev.map((l, idx) =>
          idx === existingIdx
            ? { ...l, requestedQuantity: l.requestedQuantity + qty }
            : l
        )
      }
      return [
        ...prev,
        {
          itemId: selectedItem.id,
          itemName: selectedItem.name,
          unitOfMeasure: selectedItem.unitOfMeasure,
          hasImage: selectedItem.hasImage,
          imageUpdatedAt: selectedItem.imageUpdatedAt ?? null,
          requestedQuantity: qty,
          notes: lineNote.trim(),
        },
      ]
    })

    setSelectedItem(null)
    setItemSearch('')
    setQtyInput('1')
    setLineNote('')
  }

  function resetAll() {
    setSectorId('')
    setNotes('')
    setSelectedItem(null)
    setItemSearch('')
    setQtyInput('1')
    setLineNote('')
    setLines([])
    setShowDropdown(false)
  }

  async function handleSubmit() {
    if (!sectorId) {
      toast.error('Selecione o setor de destino.')
      return
    }
    if (lines.length === 0) {
      toast.error('Adicione pelo menos um item à solicitação.')
      return
    }

    setIsSubmitting(true)
    const res = await createStockRequestAction({
      unitId: unitId || undefined,
      sectorId,
      notes: notes.trim() || null,
      items: lines.map((l) => ({
        itemId: l.itemId,
        requestedQuantity: l.requestedQuantity,
        notes: l.notes || null,
      })),
    })
    setIsSubmitting(false)

    if (res.success && res.code) {
      toast.success(`Solicitação ${res.code} enviada ao Estoque com sucesso!`)
      resetAll()
      setOpen(false)
      onCreated?.()
    } else {
      toast.error(res.message || 'Erro ao enviar solicitação.')
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setShowDropdown(false)
      }}
    >
      <DialogTrigger asChild>
        <Button className="gap-2 cursor-pointer">
          <ClipboardPlus className="h-4 w-4" />
          Nova Solicitação
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-3xl max-h-[90vh] !flex flex-col gap-0 !p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-outline/15 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <ClipboardPlus className="h-5 w-5 text-primary" />
            Solicitar Materiais ao Estoque
          </DialogTitle>
          <DialogDescription>
            Monte seu pedido digital sem papel. O Estoque avaliará as
            quantidades, fará a separação por FEFO e você confirmará o
            recebimento pelo sistema.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Header fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-outline/15 bg-surface-container-lowest p-4">
            {catalog.units.length > 0 && (
              <div className="space-y-1">
                <Label className="text-xs flex items-center gap-1">
                  <Building2 className="h-3 w-3 text-primary" />
                  Unidade
                </Label>
                <select
                  value={unitId}
                  onChange={(e) => {
                    const nextUnitId = e.target.value
                    setUnitId(nextUnitId)
                    const validForUnit = filterSectorsByUnit(
                      catalog.sectors,
                      nextUnitId
                    )
                    if (
                      sectorId &&
                      !validForUnit.some((s) => s.id === sectorId)
                    ) {
                      setSectorId('')
                    }
                  }}
                  disabled={catalog.units.length <= 1}
                  className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer disabled:opacity-60"
                >
                  {catalog.units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs">Setor Solicitante *</Label>
              <select
                value={sectorId}
                onChange={(e) => setSectorId(e.target.value)}
                className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
              >
                <option value="">Selecione seu setor...</option>
                {availableSectors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Observação / Urgência (Opc.)</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Reposição semana, urgente..."
                className="h-9 text-xs bg-surface"
              />
            </div>
          </div>

          {/* Inline item adder */}
          <div className="rounded-lg border-2 border-primary/20 bg-surface p-4 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wide text-primary">
              Adicionar Itens ao Pedido
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-6 space-y-1 relative">
                <Label className="text-xs">Insumo / Material *</Label>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={itemSearch}
                    onFocus={() => setShowDropdown(true)}
                    onChange={(e) => {
                      setItemSearch(e.target.value)
                      setShowDropdown(true)
                      if (
                        selectedItem &&
                        e.target.value !== selectedItem.name
                      ) {
                        setSelectedItem(null)
                      }
                    }}
                    placeholder="Buscar item..."
                    className="h-9 pl-8 pr-7 text-xs"
                  />
                  {itemSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setItemSearch('')
                        setSelectedItem(null)
                        setShowDropdown(true)
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-on-surface-variant cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {showDropdown && (
                  <div className="absolute z-30 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-md border border-outline/25 bg-surface shadow-lg divide-y divide-outline/10">
                    {filteredItems.length === 0 ? (
                      <div className="p-3 text-xs text-on-surface-variant text-center">
                        Nenhum item encontrado.
                      </div>
                    ) : (
                      filteredItems.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => {
                            setSelectedItem(it)
                            setItemSearch(it.name)
                            setShowDropdown(false)
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-primary/10 transition-colors cursor-pointer flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ItemThumbnail
                              itemId={it.id}
                              itemName={it.name}
                              hasImage={it.hasImage}
                              imageUpdatedAt={it.imageUpdatedAt}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">
                                {it.name}
                              </div>
                              {it.categoryName && (
                                <div className="text-[10px] text-on-surface-variant">
                                  {it.categoryName}
                                </div>
                              )}
                            </div>
                          </div>
                          <span className="text-[10px] font-mono bg-surface-container px-1.5 py-0.5 rounded shrink-0">
                            {it.unitOfMeasure}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs">Qtd *</Label>
                <Input
                  type="number"
                  min="1"
                  value={qtyInput}
                  onChange={(e) => setQtyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAddLine()
                    }
                  }}
                  className="h-9 text-xs font-semibold"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs">Obs. (Opc.)</Label>
                <Input
                  value={lineNote}
                  onChange={(e) => setLineNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAddLine()
                    }
                  }}
                  placeholder="Tam./marca"
                  className="h-9 text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <Button
                  type="button"
                  onClick={handleAddLine}
                  disabled={!selectedItem}
                  className="h-9 w-full gap-1 text-xs cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Incluir
                </Button>
              </div>
            </div>
          </div>

          {/* Lines table */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
              Itens Solicitados ({lines.length})
            </p>
            {lines.length === 0 ? (
              <div className="rounded-lg border border-dashed border-outline/30 py-8 text-center text-xs text-on-surface-variant">
                Adicione os materiais que seu setor precisa usando o campo
                acima.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-outline/15">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-container-highest text-on-surface uppercase">
                    <tr>
                      <th className="px-3.5 py-2 font-semibold">Material</th>
                      <th className="px-3.5 py-2 font-semibold">Obs.</th>
                      <th className="px-3.5 py-2 text-right font-semibold">
                        Qtd Solicitada
                      </th>
                      <th className="px-3 py-2 text-right font-semibold">
                        Remover
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline/15">
                    {lines.map((l, idx) => (
                      <tr key={`${l.itemId}-${idx}`}>
                        <td className="px-3.5 py-2.5 font-semibold">
                          <div className="flex items-center gap-2.5">
                            <ItemThumbnail
                              itemId={l.itemId}
                              itemName={l.itemName}
                              hasImage={l.hasImage}
                              imageUpdatedAt={l.imageUpdatedAt}
                              size="sm"
                              allowLightbox
                            />
                            <span>{l.itemName}</span>
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-on-surface-variant">
                          {l.notes || '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-bold">
                          {l.requestedQuantity} {l.unitOfMeasure}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() =>
                              setLines((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="h-7 w-7 text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 px-6 py-4 border-t border-outline/15 bg-surface shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isSubmitting}
            className="cursor-pointer"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || lines.length === 0}
            className="gap-1.5 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Enviando...
              </>
            ) : (
              <>Enviar Solicitação ({lines.length})</>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

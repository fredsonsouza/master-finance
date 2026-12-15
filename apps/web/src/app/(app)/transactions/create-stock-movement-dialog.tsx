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
import type { Sector } from '@/http/get-sectors'
import type { Unit } from '@/http/get-units'
import type {
  ItemBatchesResponse,
  StockBatchInfo,
  StockRequesterInternalUser,
  StockRequesterThirdParty,
} from '@/http/stock-inventory'
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Barcode,
  Building2,
  Check,
  Loader2,
  Package,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  createStockMovementAction,
  createStockRequesterAction,
  fetchItemBatchesForTxAction,
  fetchStockRequestersAction,
  lookupBarcodeAction,
} from './actions'

interface Props {
  items: Item[]
  sectors: Sector[]
  units: Unit[]
  initialThirdParties: StockRequesterThirdParty[]
  initialInternalUsers: StockRequesterInternalUser[]
  onCreated?: (
    movementId: string,
    code: string,
    openReceiptAfter: boolean
  ) => void
}

interface QueuedLine {
  tempId: string
  itemId: string
  itemName: string
  unitOfMeasure: string
  variantId: string | null
  brandName: string
  stockBatchId: string | null
  batchNumber: string | null
  manufacturedAt: string | null
  expirationDate: string | null
  quantity: number
  value: number
  expiredOverrideConfirmed: boolean
  expiredOverrideReason: string | null
}

function formatBRL(val: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(val)
}

function toCurrencyMask(val: number) {
  if (!val || val <= 0) return ''
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(val)
}

function parseCurrencyMask(raw: string) {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return 0
  return Number(digits) / 100
}

function formatDateBr(iso: string | null) {
  if (!iso) return 'Sem validade'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

function getTodayYmd() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function CreateStockMovementDialog({
  items,
  sectors,
  units,
  initialThirdParties,
  initialInternalUsers,
  onCreated,
}: Props) {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<'ENTRY' | 'EXIT'>('EXIT')
  const [date, setDate] = useState(getTodayYmd())
  const [unitId, setUnitId] = useState(units[0]?.id || '')
  const [sectorId, setSectorId] = useState('')
  const [notes, setNotes] = useState('')
  const [openReceiptAfter, setOpenReceiptAfter] = useState(true)

  // Requesters state
  const [thirdParties, setThirdParties] =
    useState<StockRequesterThirdParty[]>(initialThirdParties)
  const [internalUsers, setInternalUsers] =
    useState<StockRequesterInternalUser[]>(initialInternalUsers)
  const [requesterSelection, setRequesterSelection] = useState('') // '', 'user:<id>', 'third:<id>', 'manual'
  const [manualRequesterName, setManualRequesterName] = useState('')

  // Quick-add third-party inline form
  const [showNewThirdParty, setShowNewThirdParty] = useState(false)
  const [newThirdName, setNewThirdName] = useState('')
  const [newThirdDoc, setNewThirdDoc] = useState('')
  const [newThirdPhone, setNewThirdPhone] = useState('')
  const [isCreatingThird, setIsCreatingThird] = useState(false)

  // Inline item entry state (NO per-item sub-modal!)
  const [barcodeInput, setBarcodeInput] = useState('')
  const [isLookingUpBarcode, setIsLookingUpBarcode] = useState(false)
  const [itemSearch, setItemSearch] = useState('')
  const [showItemDropdown, setShowItemDropdown] = useState(false)
  const [selectedItem, setSelectedItem] = useState<Item | null>(null)
  const [itemBatchesData, setItemBatchesData] =
    useState<ItemBatchesResponse | null>(null)
  const [loadingBatches, setLoadingBatches] = useState(false)

  const [selectedVariantId, setSelectedVariantId] = useState('')
  const [selectedBatchId, setSelectedBatchId] = useState('') // '' = auto-FEFO on EXIT

  // ENTRY lot fields
  const [entryBatchNumber, setEntryBatchNumber] = useState('')
  const [entryManufacturedAt, setEntryManufacturedAt] = useState('')
  const [entryExpirationDate, setEntryExpirationDate] = useState('')

  // Quantity & Unit Cost
  const [quantityInput, setQuantityInput] = useState('1')
  const [costMask, setCostMask] = useState('')

  // Expired lot confirmation guard
  const [pendingExpiredLine, setPendingExpiredLine] = useState<{
    batch: StockBatchInfo
    quantity: number
    unitCost: number
  } | null>(null)
  const [expiredConfirmedCheck, setExpiredConfirmedCheck] = useState(false)
  const [expiredReason, setExpiredReason] = useState('')

  // Queued lines
  const [lines, setLines] = useState<QueuedLine[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)

  const qtyInputRef = useRef<HTMLInputElement>(null)
  const barcodeInputRef = useRef<HTMLInputElement>(null)

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase()
    if (!q) return items.slice(0, 40)
    return items
      .filter((it) => {
        if (it.name.toLowerCase().includes(q)) return true
        if (it.description?.toLowerCase().includes(q)) return true
        if (
          it.variants?.some(
            (v) =>
              v.brandName.toLowerCase().includes(q) ||
              v.ean?.toLowerCase().includes(q) ||
              v.sku?.toLowerCase().includes(q)
          )
        ) {
          return true
        }
        return false
      })
      .slice(0, 40)
  }, [items, itemSearch])

  const selectedVariant = useMemo(() => {
    if (!itemBatchesData) return null
    return (
      itemBatchesData.variants.find((v) => v.id === selectedVariantId) ||
      itemBatchesData.variants[0] ||
      null
    )
  }, [itemBatchesData, selectedVariantId])

  const selectedBatch = useMemo(() => {
    if (!selectedVariant || !selectedBatchId) return null
    return selectedVariant.batches.find((b) => b.id === selectedBatchId) || null
  }, [selectedVariant, selectedBatchId])

  // Refresh requesters when unit changes
  useEffect(() => {
    if (!open || !unitId) return
    let active = true
    fetchStockRequestersAction(unitId).then((res) => {
      if (active && res.success) {
        setThirdParties(res.thirdParties)
        setInternalUsers(res.internalUsers)
      }
    })
    return () => {
      active = false
    }
  }, [open, unitId])

  // Load variants & FEFO batches whenever item, unit, or movement type changes
  async function loadItemBatches(
    item: Item,
    preferredVariantId?: string,
    overrideUnitId?: string,
    overrideType?: 'ENTRY' | 'EXIT'
  ) {
    const activeUnit = overrideUnitId ?? unitId
    const activeType = overrideType ?? type

    setLoadingBatches(true)
    const res = await fetchItemBatchesForTxAction(
      item.id,
      activeUnit || undefined
    )
    if (res.success && res.data) {
      setItemBatchesData(res.data)
      const variants = res.data.variants

      let chosenVariant = preferredVariantId
        ? variants.find((v) => v.id === preferredVariantId)
        : undefined
      if (!chosenVariant) {
        // On EXIT prefer first variant with positive stock
        chosenVariant =
          (activeType === 'EXIT'
            ? variants.find((v) => v.totalStock > 0)
            : undefined) || variants[0]
      }

      if (chosenVariant) {
        setSelectedVariantId(chosenVariant.id)
        if (activeType === 'EXIT') {
          const firstValid = chosenVariant.batches.find(
            (b) => b.expirationStatus !== 'EXPIRED' && b.currentQuantity > 0
          )
          const firstAny = chosenVariant.batches[0]
          const autoBatch = firstValid || firstAny || null
          setSelectedBatchId(autoBatch?.id || '')
          setCostMask(
            toCurrencyMask(
              autoBatch && autoBatch.unitCost > 0
                ? autoBatch.unitCost
                : item.value
            )
          )
        } else {
          setSelectedBatchId('')
          setCostMask(toCurrencyMask(item.value))
        }
      } else {
        setSelectedVariantId('')
        setSelectedBatchId('')
        setCostMask(toCurrencyMask(item.value))
      }
    } else {
      setItemBatchesData(null)
      setSelectedVariantId(item.variants?.[0]?.id || '')
      setSelectedBatchId('')
      setCostMask(toCurrencyMask(item.value))
    }
    setLoadingBatches(false)
  }

  function handleTypeSwitch(nextType: 'ENTRY' | 'EXIT') {
    if (lines.length > 0) {
      toast.info(
        'Limpe os itens adicionados antes de trocar entre Entrada e Saída.'
      )
      return
    }
    setType(nextType)
    setOpenReceiptAfter(nextType === 'EXIT')
    setPendingExpiredLine(null)
    if (selectedItem) {
      loadItemBatches(
        selectedItem,
        selectedVariantId || undefined,
        unitId,
        nextType
      )
    }
  }

  function handleUnitChange(nextUnitId: string) {
    setUnitId(nextUnitId)
    setPendingExpiredLine(null)
    if (selectedItem) {
      loadItemBatches(
        selectedItem,
        selectedVariantId || undefined,
        nextUnitId,
        type
      )
    }
  }

  function handleSelectItem(item: Item, preferredVariantId?: string) {
    setSelectedItem(item)
    setItemSearch(item.name)
    setShowItemDropdown(false)
    setPendingExpiredLine(null)
    setEntryBatchNumber('')
    setEntryManufacturedAt('')
    setEntryExpirationDate('')
    setQuantityInput('1')
    loadItemBatches(item, preferredVariantId)
    setTimeout(() => qtyInputRef.current?.focus(), 60)
  }

  function handleVariantChange(newVariantId: string) {
    setSelectedVariantId(newVariantId)
    setPendingExpiredLine(null)
    const variant = itemBatchesData?.variants.find((v) => v.id === newVariantId)
    if (type === 'EXIT' && variant) {
      const firstValid = variant.batches.find(
        (b) => b.expirationStatus !== 'EXPIRED' && b.currentQuantity > 0
      )
      const autoBatch = firstValid || variant.batches[0] || null
      setSelectedBatchId(autoBatch?.id || '')
      setCostMask(
        toCurrencyMask(
          autoBatch && autoBatch.unitCost > 0
            ? autoBatch.unitCost
            : selectedItem?.value || 0
        )
      )
    }
  }

  function handleBatchChange(newBatchId: string) {
    setSelectedBatchId(newBatchId)
    setPendingExpiredLine(null)
    const batch = selectedVariant?.batches.find((b) => b.id === newBatchId)
    if (batch && batch.unitCost > 0) {
      setCostMask(toCurrencyMask(batch.unitCost))
    }
  }

  async function handleBarcodeKeyDown(
    e: React.KeyboardEvent<HTMLInputElement>
  ) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const code = barcodeInput.trim()
    if (!code) return

    setIsLookingUpBarcode(true)
    const res = await lookupBarcodeAction(code)
    setIsLookingUpBarcode(false)

    if (res.success && res.match) {
      const matchedItem = items.find((i) => i.id === res.match!.itemId)
      if (matchedItem) {
        toast.success(
          `Encontrado: ${res.match.itemName} (${res.match.brandName})`
        )
        setBarcodeInput('')
        handleSelectItem(matchedItem, res.match.variantId)
        return
      }
    }
    toast.error(`Nenhum sub-item encontrado com o código "${code}".`)
  }

  function getAlreadyQueuedForBatch(batchId: string) {
    return lines
      .filter((l) => l.stockBatchId === batchId)
      .reduce((sum, l) => sum + l.quantity, 0)
  }

  function commitLine(params: {
    batch: StockBatchInfo | null
    quantity: number
    unitCost: number
    expiredOverrideConfirmed: boolean
    expiredOverrideReason: string | null
  }) {
    if (!selectedItem) return

    const brandName =
      selectedVariant?.brandName ||
      selectedItem.variants?.find((v) => v.id === selectedVariantId)
        ?.brandName ||
      'Padrão'

    const newLine: QueuedLine = {
      tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      itemId: selectedItem.id,
      itemName: selectedItem.name,
      unitOfMeasure: selectedItem.unitOfMeasure || 'UN',
      variantId: selectedVariant?.id || selectedVariantId || null,
      brandName,
      stockBatchId: type === 'EXIT' ? params.batch?.id || null : null,
      batchNumber:
        type === 'EXIT'
          ? params.batch?.batchNumber || null
          : entryBatchNumber.trim() || null,
      manufacturedAt:
        type === 'EXIT'
          ? params.batch?.manufacturedAt || null
          : entryManufacturedAt || null,
      expirationDate:
        type === 'EXIT'
          ? params.batch?.expirationDate || null
          : entryExpirationDate || null,
      quantity: params.quantity,
      value: params.unitCost,
      expiredOverrideConfirmed: params.expiredOverrideConfirmed,
      expiredOverrideReason: params.expiredOverrideReason,
    }

    setLines((prev) => [...prev, newLine])

    // Reset item entry bar for fast consecutive scanning/entry
    setSelectedItem(null)
    setItemSearch('')
    setItemBatchesData(null)
    setSelectedVariantId('')
    setSelectedBatchId('')
    setEntryBatchNumber('')
    setEntryManufacturedAt('')
    setEntryExpirationDate('')
    setQuantityInput('1')
    setCostMask('')
    setPendingExpiredLine(null)
    setExpiredConfirmedCheck(false)
    setExpiredReason('')
  }

  function handleAddLine() {
    if (!selectedItem) {
      toast.error('Selecione um item do catálogo.')
      return
    }

    const qty = Number.parseInt(quantityInput, 10)
    if (!qty || qty <= 0) {
      toast.error('Informe uma quantidade válida maior que zero.')
      return
    }

    const unitCost = parseCurrencyMask(costMask)

    if (type === 'EXIT') {
      if (selectedBatch) {
        const alreadyQueued = getAlreadyQueuedForBatch(selectedBatch.id)
        const remainingInBatch = selectedBatch.currentQuantity - alreadyQueued
        if (qty > remainingInBatch) {
          toast.error(
            `Saldo insuficiente no lote selecionado. Disponível: ${remainingInBatch}.`
          )
          return
        }

        if (selectedBatch.expirationStatus === 'EXPIRED') {
          setPendingExpiredLine({
            batch: selectedBatch,
            quantity: qty,
            unitCost: unitCost > 0 ? unitCost : selectedBatch.unitCost,
          })
          setExpiredConfirmedCheck(false)
          setExpiredReason('')
          return
        }

        commitLine({
          batch: selectedBatch,
          quantity: qty,
          unitCost: unitCost > 0 ? unitCost : selectedBatch.unitCost,
          expiredOverrideConfirmed: false,
          expiredOverrideReason: null,
        })
        return
      }

      // Auto-FEFO fallback check
      const validStock = (selectedVariant?.batches || [])
        .filter((b) => b.expirationStatus !== 'EXPIRED')
        .reduce(
          (sum, b) =>
            sum +
            Math.max(0, b.currentQuantity - getAlreadyQueuedForBatch(b.id)),
          0
        )

      if (validStock < qty) {
        toast.error(
          `Saldo válido insuficiente em "${selectedItem.name} (${selectedVariant?.brandName || 'Padrão'})". Disponível: ${validStock}.`
        )
        return
      }

      commitLine({
        batch: null,
        quantity: qty,
        unitCost,
        expiredOverrideConfirmed: false,
        expiredOverrideReason: null,
      })
      return
    }

    // ENTRY
    commitLine({
      batch: null,
      quantity: qty,
      unitCost,
      expiredOverrideConfirmed: false,
      expiredOverrideReason: null,
    })
  }

  function handleConfirmExpiredOverride() {
    if (!pendingExpiredLine || !expiredConfirmedCheck) {
      toast.error(
        'Marque a caixa de confirmação para autorizar a saída do lote vencido.'
      )
      return
    }
    commitLine({
      batch: pendingExpiredLine.batch,
      quantity: pendingExpiredLine.quantity,
      unitCost: pendingExpiredLine.unitCost,
      expiredOverrideConfirmed: true,
      expiredOverrideReason: expiredReason.trim() || null,
    })
  }

  async function handleQuickCreateThirdParty() {
    if (!newThirdName.trim()) {
      toast.error('Informe o nome do solicitante terceiro.')
      return
    }
    setIsCreatingThird(true)
    const res = await createStockRequesterAction({
      name: newThirdName.trim(),
      document: newThirdDoc.trim() || null,
      phone: newThirdPhone.trim() || null,
      unitId: unitId || null,
    })
    setIsCreatingThird(false)

    if (res.success && res.requester) {
      setThirdParties((prev) => [...prev, res.requester!])
      setRequesterSelection(`third:${res.requester.id}`)
      setNewThirdName('')
      setNewThirdDoc('')
      setNewThirdPhone('')
      setShowNewThirdParty(false)
      toast.success(`Solicitante "${res.requester.name}" cadastrado!`)
    } else {
      toast.error(res.message || 'Erro ao cadastrar terceiro.')
    }
  }

  function resetAll() {
    setLines([])
    setSelectedItem(null)
    setItemSearch('')
    setItemBatchesData(null)
    setSelectedVariantId('')
    setSelectedBatchId('')
    setEntryBatchNumber('')
    setEntryManufacturedAt('')
    setEntryExpirationDate('')
    setQuantityInput('1')
    setCostMask('')
    setPendingExpiredLine(null)
    setNotes('')
    setRequesterSelection('')
    setManualRequesterName('')
    setShowNewThirdParty(false)
  }

  async function handleSubmitMovement() {
    if (!unitId) {
      toast.error('Selecione a unidade.')
      return
    }
    if (type === 'EXIT' && !sectorId) {
      toast.error('Selecione o setor de destino para registrar a saída.')
      return
    }
    if (lines.length === 0) {
      toast.error('Adicione pelo menos um item à movimentação.')
      return
    }

    let requesterUserId: string | null = null
    let requesterThirdPartyId: string | null = null
    let requesterName: string | null = null

    if (type === 'EXIT') {
      if (requesterSelection.startsWith('user:')) {
        requesterUserId = requesterSelection.slice(5)
      } else if (requesterSelection.startsWith('third:')) {
        requesterThirdPartyId = requesterSelection.slice(6)
      } else if (
        requesterSelection === 'manual' &&
        manualRequesterName.trim()
      ) {
        requesterName = manualRequesterName.trim()
      }
    }

    setIsSubmitting(true)
    const res = await createStockMovementAction({
      type,
      operationKind: type === 'ENTRY' ? 'ENTRY_MANUAL' : 'EXIT_INTERNAL',
      date: new Date(`${date}T12:00:00Z`).toISOString(),
      unitId,
      sectorId: type === 'EXIT' ? sectorId : null,
      requesterUserId,
      requesterThirdPartyId,
      requesterName,
      notes: notes.trim() || null,
      items: lines.map((l) => ({
        itemId: l.itemId,
        variantId: l.variantId,
        stockBatchId: l.stockBatchId,
        quantity: l.quantity,
        value: l.value,
        batchNumber: l.batchNumber,
        manufacturedAt: l.manufacturedAt,
        expirationDate: l.expirationDate,
        expiredOverrideConfirmed: l.expiredOverrideConfirmed,
        expiredOverrideReason: l.expiredOverrideReason,
      })),
    })
    setIsSubmitting(false)

    if (res.success && res.movementId && res.code) {
      toast.success(`Movimentação ${res.code} registrada com sucesso!`)
      const shouldOpenReceipt = openReceiptAfter
      resetAll()
      setOpen(false)
      onCreated?.(res.movementId, res.code, shouldOpenReceipt)
    } else {
      toast.error(res.message || 'Erro ao registrar movimentação.')
    }
  }

  const grandTotal = lines.reduce((sum, l) => sum + l.value * l.quantity, 0)
  const totalQty = lines.reduce((sum, l) => sum + l.quantity, 0)

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) setShowItemDropdown(false)
      }}
    >
      <DialogTrigger asChild>
        <Button className="gap-2 cursor-pointer">
          <Plus className="h-4 w-4" />
          Nova Movimentação
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-5xl max-h-[93vh] !flex flex-col gap-0 !p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-outline/15 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
            <div>
              <DialogTitle className="text-lg flex items-center gap-2">
                <Package className="h-5 w-5 text-primary" />
                Registrar Movimentação de Estoque
              </DialogTitle>
              <DialogDescription className="mt-0.5">
                Lançamento rápido na mesma tela com seleção de marca/sub-item,
                sugestão automática FEFO (1º Validade / 2º Lote) e comprovante.
              </DialogDescription>
            </div>

            {/* Type Toggle */}
            <div className="inline-flex rounded-lg border border-outline/25 bg-surface-container-lowest p-1">
              <button
                type="button"
                onClick={() => handleTypeSwitch('EXIT')}
                className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  type === 'EXIT'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Saída / Repasse
              </button>
              <button
                type="button"
                onClick={() => handleTypeSwitch('ENTRY')}
                className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  type === 'ENTRY'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <ArrowDownLeft className="h-3.5 w-3.5" />
                Entrada no Estoque
              </button>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {/* Section 1: Movement Header Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-lg border border-outline/15 bg-surface-container-lowest p-4">
            <div className="space-y-1">
              <Label className="text-xs">Data *</Label>
              <Input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-9 text-xs bg-surface"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs flex items-center gap-1">
                <Building2 className="h-3 w-3 text-primary" />
                Unidade *
              </Label>
              <select
                value={unitId}
                onChange={(e) => handleUnitChange(e.target.value)}
                disabled={units.length <= 1 || lines.length > 0}
                className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer disabled:opacity-60"
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>

            {type === 'EXIT' ? (
              <div className="space-y-1">
                <Label className="text-xs">Setor de Destino *</Label>
                <select
                  value={sectorId}
                  onChange={(e) => setSectorId(e.target.value)}
                  className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="">Selecione o setor...</option>
                  {sectors.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-1">
                <Label className="text-xs">Destino</Label>
                <Input
                  value="Estoque Central (Automático)"
                  disabled
                  className="h-9 text-xs bg-surface-container"
                />
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs">Observações (Opcional)</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Reposição semanal, NF..."
                className="h-9 text-xs bg-surface"
              />
            </div>

            {/* Requester Selector (EXIT only) */}
            {type === 'EXIT' && (
              <div className="sm:col-span-2 lg:col-span-4 pt-2 border-t border-outline/10 space-y-2">
                <div className="flex flex-wrap items-end gap-2.5">
                  <div className="flex-1 min-w-[240px] space-y-1">
                    <Label className="text-xs">
                      Solicitante / Quem está retirando (Opcional)
                    </Label>
                    <select
                      value={requesterSelection}
                      onChange={(e) => setRequesterSelection(e.target.value)}
                      className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                    >
                      <option value="">Não informar solicitante</option>
                      {internalUsers.length > 0 && (
                        <optgroup label="Colaboradores Internos">
                          {internalUsers.map((u) => (
                            <option key={u.id} value={`user:${u.id}`}>
                              {u.name}
                              {u.unitName ? ` (${u.unitName})` : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {thirdParties.length > 0 && (
                        <optgroup label="Terceiros Cadastrados">
                          {thirdParties.map((t) => (
                            <option key={t.id} value={`third:${t.id}`}>
                              {t.name}
                              {t.unit?.name ? ` — ${t.unit.name}` : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <option value="manual">
                        ✎ Digitar nome manualmente (Avulso)...
                      </option>
                    </select>
                  </div>

                  {requesterSelection === 'manual' && (
                    <div className="flex-1 min-w-[200px] space-y-1">
                      <Label className="text-xs">Nome do Recebedor *</Label>
                      <Input
                        value={manualRequesterName}
                        onChange={(e) => setManualRequesterName(e.target.value)}
                        placeholder="Digite o nome completo..."
                        className="h-9 text-xs bg-surface"
                      />
                    </div>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowNewThirdParty((v) => !v)}
                    className="h-9 gap-1.5 text-xs cursor-pointer shrink-0 border-primary/40 text-primary hover:bg-primary/10"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    {showNewThirdParty ? 'Fechar Cadastro' : 'Novo Terceiro'}
                  </Button>
                </div>

                {showNewThirdParty && (
                  <div className="rounded-md border border-primary/25 bg-primary/5 p-3 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-[11px]">
                        Nome do Terceiro / Externo *
                      </Label>
                      <Input
                        value={newThirdName}
                        onChange={(e) => setNewThirdName(e.target.value)}
                        placeholder="Ex: Maria Souza (Clínica Parceira)"
                        className="h-8 text-xs bg-surface"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">CPF / Doc (Opc.)</Label>
                      <Input
                        value={newThirdDoc}
                        onChange={(e) => setNewThirdDoc(e.target.value)}
                        placeholder="000.000.000-00"
                        className="h-8 text-xs bg-surface"
                      />
                    </div>
                    <div className="flex gap-1.5">
                      <Input
                        value={newThirdPhone}
                        onChange={(e) => setNewThirdPhone(e.target.value)}
                        placeholder="Telefone (Opc.)"
                        className="h-8 text-xs bg-surface flex-1"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={isCreatingThird}
                        onClick={handleQuickCreateThirdParty}
                        className="h-8 px-2.5 text-xs cursor-pointer shrink-0"
                      >
                        {isCreatingThird ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          'Salvar'
                        )}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section 2: Fast Inline Item Entry Bar (No per-item sub-modal!) */}
          <div className="rounded-lg border-2 border-primary/25 bg-surface p-4 space-y-3.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-primary flex items-center gap-1.5">
                <Plus className="h-4 w-4" />
                Adicionar Item à Lista (Lançamento Rápido)
              </h3>

              {/* Barcode / EAN Quick Scanner */}
              <div className="flex items-center gap-1.5 w-full sm:w-72">
                <div className="relative flex-1">
                  <Barcode className="h-3.5 w-3.5 text-primary absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    ref={barcodeInputRef}
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    onKeyDown={handleBarcodeKeyDown}
                    placeholder="Bipar EAN/SKU + Enter..."
                    className="h-8 pl-8 text-xs font-mono bg-surface-container-lowest"
                    disabled={isLookingUpBarcode}
                  />
                </div>
                {isLookingUpBarcode && (
                  <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
                )}
              </div>
            </div>

            {/* Row A: Item Pai + Brand/Sub-item */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              {/* Searchable Item Pai Combobox */}
              <div className="md:col-span-7 space-y-1 relative">
                <Label className="text-xs">Item Pai (Produto) *</Label>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={itemSearch}
                    onFocus={() => setShowItemDropdown(true)}
                    onChange={(e) => {
                      setItemSearch(e.target.value)
                      setShowItemDropdown(true)
                      if (
                        selectedItem &&
                        e.target.value !== selectedItem.name
                      ) {
                        setSelectedItem(null)
                        setItemBatchesData(null)
                      }
                    }}
                    placeholder="Digite o nome do insumo, marca ou código..."
                    className="h-9 pl-8 pr-8 text-xs"
                  />
                  {itemSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setItemSearch('')
                        setSelectedItem(null)
                        setItemBatchesData(null)
                        setShowItemDropdown(true)
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {showItemDropdown && (
                  <div className="absolute z-30 left-0 right-0 mt-1 max-h-60 overflow-y-auto rounded-md border border-outline/25 bg-surface shadow-lg divide-y divide-outline/10">
                    {filteredItems.length === 0 ? (
                      <div className="p-3 text-xs text-on-surface-variant text-center">
                        Nenhum item encontrado.
                      </div>
                    ) : (
                      filteredItems.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => handleSelectItem(it)}
                          className="w-full text-left px-3 py-2 hover:bg-primary/10 transition-colors cursor-pointer flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-on-surface truncate">
                              {it.name}
                            </div>
                            <div className="text-[11px] text-on-surface-variant truncate">
                              {it.category?.name || 'Sem categoria'}
                              {it.variants && it.variants.length > 0
                                ? ` • Marcas: ${it.variants.map((v) => v.brandName).join(', ')}`
                                : ''}
                            </div>
                          </div>
                          <span className="text-[10px] font-mono bg-surface-container px-1.5 py-0.5 rounded shrink-0">
                            {it.unitOfMeasure || 'UN'}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Brand / Sub-item selector */}
              <div className="md:col-span-5 space-y-1">
                <Label className="text-xs flex items-center justify-between">
                  <span>Marca / Sub-item</span>
                  {loadingBatches && (
                    <Loader2 className="h-3 w-3 animate-spin text-primary" />
                  )}
                </Label>
                <select
                  value={selectedVariantId}
                  onChange={(e) => handleVariantChange(e.target.value)}
                  disabled={!selectedItem || loadingBatches}
                  className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer disabled:opacity-50"
                >
                  {!selectedItem ? (
                    <option value="">Selecione um item primeiro...</option>
                  ) : (itemBatchesData?.variants || []).length > 0 ? (
                    itemBatchesData!.variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.brandName} (Saldo: {v.totalStock}{' '}
                        {selectedItem.unitOfMeasure || 'UN'})
                      </option>
                    ))
                  ) : (
                    <option value="">Padrão</option>
                  )}
                </select>
              </div>
            </div>

            {/* Row B: Lot/Expiry (ENTRY vs EXIT FEFO) + Qty + Cost + Add */}
            {type === 'EXIT' ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-6 space-y-1">
                  <Label className="text-xs flex items-center justify-between">
                    <span>Lote (Ordem FEFO: 1º Validade / 2º Lote)</span>
                    {selectedBatch?.expirationStatus === 'EXPIRED' && (
                      <span className="text-[10px] font-bold text-rose-600 flex items-center gap-0.5">
                        <AlertTriangle className="h-3 w-3" />
                        Lote vencido!
                      </span>
                    )}
                  </Label>
                  <select
                    value={selectedBatchId}
                    onChange={(e) => handleBatchChange(e.target.value)}
                    disabled={!selectedItem || loadingBatches}
                    className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer disabled:opacity-50"
                  >
                    <option value="">
                      Automático FEFO (primeiros lotes válidos)
                    </option>
                    {(selectedVariant?.batches || []).map((b) => {
                      const already = getAlreadyQueuedForBatch(b.id)
                      const avail = Math.max(0, b.currentQuantity - already)
                      const expTag =
                        b.expirationStatus === 'EXPIRED'
                          ? ' [VENCIDO]'
                          : b.expirationStatus === 'EXPIRING_SOON'
                            ? ` [Vence ${b.daysUntilExpiration}d]`
                            : ''
                      return (
                        <option key={b.id} value={b.id} disabled={avail <= 0}>
                          {b.batchNumber ? `Lote ${b.batchNumber}` : 'Sem lote'}{' '}
                          • Val: {formatDateBr(b.expirationDate)} • Disp:{' '}
                          {avail} • {formatBRL(b.unitCost)}
                          {expTag}
                        </option>
                      )
                    })}
                  </select>
                </div>

                <div className="md:col-span-2 space-y-1">
                  <Label className="text-xs">Qtd *</Label>
                  <Input
                    ref={qtyInputRef}
                    type="number"
                    min="1"
                    value={quantityInput}
                    onChange={(e) => setQuantityInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleAddLine()
                      }
                    }}
                    disabled={!selectedItem}
                    className="h-9 text-xs font-semibold"
                  />
                </div>

                <div className="md:col-span-2 space-y-1">
                  <Label className="text-xs">Custo Unit. (R$)</Label>
                  <Input
                    value={costMask}
                    onChange={(e) => {
                      const val = parseCurrencyMask(e.target.value)
                      setCostMask(toCurrencyMask(val))
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleAddLine()
                      }
                    }}
                    placeholder="R$ 0,00"
                    disabled={!selectedItem}
                    className="h-9 text-xs"
                  />
                </div>

                <div className="md:col-span-2">
                  <Button
                    type="button"
                    onClick={handleAddLine}
                    disabled={!selectedItem}
                    className="h-9 w-full gap-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Adicionar
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-2 space-y-1">
                  <Label className="text-xs">Lote (Opc.)</Label>
                  <Input
                    value={entryBatchNumber}
                    onChange={(e) => setEntryBatchNumber(e.target.value)}
                    placeholder="Ex: 275187"
                    disabled={!selectedItem}
                    className="h-9 text-xs font-mono"
                  />
                </div>

                <div className="md:col-span-2 space-y-1">
                  <Label className="text-xs">Fabricação</Label>
                  <Input
                    type="date"
                    value={entryManufacturedAt}
                    onChange={(e) => setEntryManufacturedAt(e.target.value)}
                    disabled={!selectedItem}
                    className="h-9 text-xs"
                  />
                </div>

                <div className="md:col-span-2 space-y-1">
                  <Label
                    className={`text-xs ${
                      selectedItem?.requiresExpiration
                        ? 'text-amber-700 dark:text-amber-400 font-semibold'
                        : ''
                    }`}
                  >
                    Validade{selectedItem?.requiresExpiration ? ' *' : ''}
                  </Label>
                  <Input
                    type="date"
                    value={entryExpirationDate}
                    onChange={(e) => setEntryExpirationDate(e.target.value)}
                    disabled={!selectedItem}
                    className="h-9 text-xs"
                  />
                </div>

                <div className="md:col-span-2 space-y-1">
                  <Label className="text-xs">Qtd *</Label>
                  <Input
                    ref={qtyInputRef}
                    type="number"
                    min="1"
                    value={quantityInput}
                    onChange={(e) => setQuantityInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleAddLine()
                      }
                    }}
                    disabled={!selectedItem}
                    className="h-9 text-xs font-semibold"
                  />
                </div>

                <div className="md:col-span-2 space-y-1">
                  <Label className="text-xs">Custo Unit. (R$)</Label>
                  <Input
                    value={costMask}
                    onChange={(e) => {
                      const val = parseCurrencyMask(e.target.value)
                      setCostMask(toCurrencyMask(val))
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleAddLine()
                      }
                    }}
                    placeholder="R$ 0,00"
                    disabled={!selectedItem}
                    className="h-9 text-xs"
                  />
                </div>

                <div className="md:col-span-2">
                  <Button
                    type="button"
                    onClick={handleAddLine}
                    disabled={!selectedItem}
                    className="h-9 w-full gap-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Adicionar
                  </Button>
                </div>
              </div>
            )}

            {/* Expired Lot Explicit Confirmation Box */}
            {pendingExpiredLine && (
              <div className="rounded-lg border-2 border-rose-500/50 bg-rose-500/10 p-3.5 space-y-3">
                <div className="flex items-start gap-2.5 text-rose-800 dark:text-rose-300">
                  <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-rose-600" />
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold">
                      ATENÇÃO: Lote vencido selecionado!
                    </p>
                    <p>
                      O lote{' '}
                      <strong className="font-mono">
                        {pendingExpiredLine.batch.batchNumber || 'Sem número'}
                      </strong>{' '}
                      venceu em{' '}
                      <strong>
                        {formatDateBr(pendingExpiredLine.batch.expirationDate)}
                      </strong>
                      . Para prosseguir com o repasse, confirme explicitamente
                      abaixo (esta liberação ficará registrada na auditoria e no
                      comprovante).
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <label className="flex items-center gap-2 text-xs font-semibold text-rose-900 dark:text-rose-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={expiredConfirmedCheck}
                      onChange={(e) =>
                        setExpiredConfirmedCheck(e.target.checked)
                      }
                      className="h-4 w-4 accent-rose-600 cursor-pointer"
                    />
                    Confirmo a liberação deste lote vencido
                  </label>

                  <Input
                    value={expiredReason}
                    onChange={(e) => setExpiredReason(e.target.value)}
                    placeholder="Motivo / Aprovação (ex: Aprovado pelo analista clínico)"
                    className="h-8 text-xs bg-surface"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPendingExpiredLine(null)}
                    className="h-8 text-xs cursor-pointer"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!expiredConfirmedCheck}
                    onClick={handleConfirmExpiredOverride}
                    className="h-8 text-xs bg-rose-600 hover:bg-rose-700 text-white gap-1 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Autorizar e Adicionar à Lista
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Queued Lines Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
                Itens desta Movimentação ({lines.length})
              </h3>
              {lines.length > 0 && (
                <div className="text-xs font-semibold text-on-surface">
                  Total:{' '}
                  <span className="text-primary font-bold">
                    {totalQty} un. • {formatBRL(grandTotal)}
                  </span>
                </div>
              )}
            </div>

            {lines.length === 0 ? (
              <div className="rounded-lg border border-dashed border-outline/30 py-8 text-center text-xs text-on-surface-variant">
                Nenhum item adicionado ainda. Use a barra acima para bipar ou
                pesquisar itens e adicioná-los rapidamente.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-outline/15">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-container-highest text-on-surface uppercase">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold">
                        Produto / Marca
                      </th>
                      <th className="px-3.5 py-2.5 font-semibold">Lote</th>
                      <th className="px-3.5 py-2.5 font-semibold">Validade</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">
                        Qtd
                      </th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">
                        Custo Unit.
                      </th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">
                        Subtotal
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold">
                        Remover
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline/15">
                    {lines.map((line) => (
                      <tr
                        key={line.tempId}
                        className="hover:bg-surface-container-lowest"
                      >
                        <td className="px-3.5 py-2.5">
                          <div className="font-semibold text-on-surface">
                            {line.itemName}
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            Marca: {line.brandName}
                            {line.expiredOverrideConfirmed && (
                              <span className="ml-2 inline-flex items-center gap-0.5 text-rose-600 font-semibold">
                                <AlertTriangle className="h-3 w-3" />
                                Vencido autorizado
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 font-mono">
                          {line.batchNumber || (
                            <span className="italic text-on-surface-variant">
                              {type === 'EXIT' && !line.stockBatchId
                                ? 'Auto FEFO'
                                : 'Sem lote'}
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5">
                          {line.expirationDate
                            ? formatDateBr(line.expirationDate)
                            : '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-bold">
                          {line.quantity} {line.unitOfMeasure}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          {formatBRL(line.value)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-semibold text-primary">
                          {formatBRL(line.value * line.quantity)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() =>
                              setLines((prev) =>
                                prev.filter((l) => l.tempId !== line.tempId)
                              )
                            }
                            className="h-7 w-7 text-rose-600 hover:text-rose-700 cursor-pointer"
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

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-outline/15 bg-surface shrink-0">
          <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
            <input
              type="checkbox"
              checked={openReceiptAfter}
              onChange={(e) => setOpenReceiptAfter(e.target.checked)}
              className="h-4 w-4 accent-primary cursor-pointer"
            />
            Abrir comprovante de entrega (80mm / A4) imediatamente ao salvar
          </label>

          <div className="flex items-center gap-2">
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
              onClick={handleSubmitMovement}
              disabled={isSubmitting || lines.length === 0}
              className="gap-1.5 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Registrando...
                </>
              ) : (
                <>
                  Confirmar {type === 'ENTRY' ? 'Entrada' : 'Saída'} (
                  {lines.length})
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

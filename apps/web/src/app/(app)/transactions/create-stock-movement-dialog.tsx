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
import type { Item } from '@/http/get-items'
import type { Sector } from '@/http/get-sectors'
import type { Unit } from '@/http/get-units'
import type {
  ItemBatchesResponse,
  PartnerSummary,
  StockBatchInfo,
  StockDiscardReason,
  StockOperationKind,
  StockRequesterInternalUser,
  StockRequesterThirdParty,
} from '@/http/stock-inventory'
import { filterSectorsByUnit } from '@/lib/sector-unit-filter'
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Barcode,
  Building2,
  Check,
  Handshake,
  Loader2,
  Package,
  PackageX,
  Percent,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  createPartnerQuickAction,
  createStockMovementAction,
  createStockRequesterAction,
  fetchItemBatchesForTxAction,
  fetchItemKitForTxAction,
  fetchStockRequestersAction,
  lookupBarcodeAction,
} from './actions'

type MovementMode =
  | 'EXIT_INTERNAL'
  | 'EXIT_SALE'
  | 'TRANSFER'
  | 'DISCARD'
  | 'ENTRY_MANUAL'

interface Props {
  items: Item[]
  sectors: Sector[]
  units: Unit[]
  initialThirdParties: StockRequesterThirdParty[]
  initialInternalUsers: StockRequesterInternalUser[]
  initialPartners: PartnerSummary[]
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
  value: number // unit cost (for ENTRY/EXIT/TRANSFER) or lot cost base
  markupPercent: number | null
  saleUnitPrice: number | null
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
  initialPartners,
  onCreated,
}: Props) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<MovementMode>('EXIT_INTERNAL')
  const [date, setDate] = useState(getTodayYmd())
  const [unitId, setUnitId] = useState(units[0]?.id || '')
  const [destinationUnitId, setDestinationUnitId] = useState(units[1]?.id || '')
  const [sectorId, setSectorId] = useState('')
  const [discardReason, setDiscardReason] =
    useState<StockDiscardReason>('EXPIRATION')
  const [notes, setNotes] = useState('')
  const [openReceiptAfter, setOpenReceiptAfter] = useState(true)

  // Partners (Conveniados) state
  const [partners, setPartners] = useState<PartnerSummary[]>(initialPartners)
  const [partnerId, setPartnerId] = useState('')
  const [markupInput, setMarkupInput] = useState('0')
  const [showNewPartner, setShowNewPartner] = useState(false)
  const [newPartnerName, setNewPartnerName] = useState('')
  const [newPartnerDoc, setNewPartnerDoc] = useState('')
  const [newPartnerMarkup, setNewPartnerMarkup] = useState('15')
  const [isCreatingPartner, setIsCreatingPartner] = useState(false)

  // Requesters state
  const [thirdParties, setThirdParties] =
    useState<StockRequesterThirdParty[]>(initialThirdParties)
  const [internalUsers, setInternalUsers] =
    useState<StockRequesterInternalUser[]>(initialInternalUsers)
  const [requesterSelection, setRequesterSelection] = useState('')
  const [manualRequesterName, setManualRequesterName] = useState('')

  // Quick-add third-party inline form
  const [showNewThirdParty, setShowNewThirdParty] = useState(false)
  const [newThirdName, setNewThirdName] = useState('')
  const [newThirdDoc, setNewThirdDoc] = useState('')
  const [newThirdPhone, setNewThirdPhone] = useState('')
  const [isCreatingThird, setIsCreatingThird] = useState(false)

  // Inline item entry state
  const [barcodeInput, setBarcodeInput] = useState('')
  const [isLookingUpBarcode, setIsLookingUpBarcode] = useState(false)
  const [itemSearch, setItemSearch] = useState('')
  const [showItemDropdown, setShowItemDropdown] = useState(false)
  const [selectedItem, setSelectedItem] = useState<Item | null>(null)
  const [itemBatchesData, setItemBatchesData] =
    useState<ItemBatchesResponse | null>(null)
  const [loadingBatches, setLoadingBatches] = useState(false)

  const [selectedVariantId, setSelectedVariantId] = useState('')
  const [selectedBatchId, setSelectedBatchId] = useState('')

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
  const itemSearchInputRef = useRef<HTMLInputElement>(null)
  const [highlightedItemIndex, setHighlightedItemIndex] = useState(0)
  const [isExpandingKit, setIsExpandingKit] = useState(false)

  const isEntryMode = mode === 'ENTRY_MANUAL'
  const isSaleMode = mode === 'EXIT_SALE'
  const isTransferMode = mode === 'TRANSFER'
  const isDiscardMode = mode === 'DISCARD'
  const txType: 'ENTRY' | 'EXIT' = isEntryMode ? 'ENTRY' : 'EXIT'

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

  const currentBaseCost = useMemo(() => {
    const parsed = parseCurrencyMask(costMask)
    if (parsed > 0) return parsed
    if (selectedBatch && selectedBatch.unitCost > 0)
      return selectedBatch.unitCost
    return selectedItem?.value || 0
  }, [costMask, selectedBatch, selectedItem])

  const currentMarkupNum = useMemo(() => {
    const n = Number.parseFloat(markupInput.replace(',', '.'))
    return Number.isFinite(n) && n >= 0 ? n : 0
  }, [markupInput])

  const previewSaleUnitPrice = useMemo(() => {
    return Number((currentBaseCost * (1 + currentMarkupNum / 100)).toFixed(2))
  }, [currentBaseCost, currentMarkupNum])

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

  async function loadItemBatches(
    item: Item,
    preferredVariantId?: string,
    overrideUnitId?: string,
    overrideType?: 'ENTRY' | 'EXIT'
  ) {
    const activeUnit = overrideUnitId ?? unitId
    const activeType = overrideType ?? txType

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

  function handleModeSwitch(nextMode: MovementMode) {
    if (lines.length > 0) {
      toast.info('Limpe os itens adicionados antes de trocar a modalidade.')
      return
    }
    setMode(nextMode)
    setOpenReceiptAfter(nextMode !== 'ENTRY_MANUAL')
    setPendingExpiredLine(null)

    if (
      nextMode === 'TRANSFER' &&
      (!destinationUnitId || destinationUnitId === unitId)
    ) {
      const otherUnit = units.find((u) => u.id !== unitId)
      setDestinationUnitId(otherUnit?.id || '')
    }

    const nextType: 'ENTRY' | 'EXIT' =
      nextMode === 'ENTRY_MANUAL' ? 'ENTRY' : 'EXIT'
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
    const validSectors = filterSectorsByUnit(sectors, nextUnitId)
    if (sectorId && !validSectors.some((s) => s.id === sectorId)) {
      setSectorId('')
    }
    if (destinationUnitId === nextUnitId) {
      const other = units.find((u) => u.id !== nextUnitId)
      setDestinationUnitId(other?.id || '')
    }
    if (selectedItem) {
      loadItemBatches(
        selectedItem,
        selectedVariantId || undefined,
        nextUnitId,
        txType
      )
    }
  }

  function handlePartnerChange(newPartnerId: string) {
    setPartnerId(newPartnerId)
    const found = partners.find((p) => p.id === newPartnerId)
    if (found) {
      setMarkupInput(String(found.defaultMarkupPercent))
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
    if (txType === 'EXIT' && variant) {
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

    const appliedMarkup = isSaleMode ? currentMarkupNum : null
    const computedSalePrice = isSaleMode
      ? Number((params.unitCost * (1 + (appliedMarkup ?? 0) / 100)).toFixed(4))
      : null

    const newLine: QueuedLine = {
      tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      itemId: selectedItem.id,
      itemName: selectedItem.name,
      unitOfMeasure: selectedItem.unitOfMeasure || 'UN',
      variantId: selectedVariant?.id || selectedVariantId || null,
      brandName,
      stockBatchId: txType === 'EXIT' ? params.batch?.id || null : null,
      batchNumber:
        txType === 'EXIT'
          ? params.batch?.batchNumber || null
          : entryBatchNumber.trim() || null,
      manufacturedAt:
        txType === 'EXIT'
          ? params.batch?.manufacturedAt || null
          : entryManufacturedAt || null,
      expirationDate:
        txType === 'EXIT'
          ? params.batch?.expirationDate || null
          : entryExpirationDate || null,
      quantity: params.quantity,
      value: params.unitCost,
      markupPercent: appliedMarkup,
      saleUnitPrice: computedSalePrice,
      expiredOverrideConfirmed: params.expiredOverrideConfirmed,
      expiredOverrideReason: params.expiredOverrideReason,
    }

    setLines((prev) => [...prev, newLine])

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
    setHighlightedItemIndex(0)
    setTimeout(() => itemSearchInputRef.current?.focus(), 0)
  }

  async function expandKitIntoLines(kitItem: Item, kitQty: number) {
    setIsExpandingKit(true)
    const kitRes = await fetchItemKitForTxAction(kitItem.id)
    if (!kitRes.success || !kitRes.data || !kitRes.data.isKit) {
      setIsExpandingKit(false)
      toast.error(kitRes.message || 'Erro ao carregar componentes do kit.')
      return
    }
    if (kitRes.data.components.length === 0) {
      setIsExpandingKit(false)
      toast.error(`O kit "${kitItem.name}" não possui componentes cadastrados.`)
      return
    }

    const newLines: QueuedLine[] = []
    for (const comp of kitRes.data.components) {
      const neededQty = comp.quantity * kitQty
      let chosenVariantId: string | null = null
      let chosenBrandName = 'Padrão'
      let chosenBatchId: string | null = null
      let chosenBatchNumber: string | null = null
      let chosenMfg: string | null = null
      let chosenExp: string | null = null
      let baseCost = comp.unitCost

      if (txType === 'EXIT' && unitId) {
        const bRes = await fetchItemBatchesForTxAction(
          comp.componentItemId,
          unitId
        )
        if (bRes.success && bRes.data && bRes.data.variants.length > 0) {
          const variant =
            bRes.data.variants.find((v) => v.totalStock > 0) ??
            bRes.data.variants[0]
          chosenVariantId = variant.id
          chosenBrandName = variant.brandName
          const eligibleBatch = variant.batches.find(
            (b) =>
              (isDiscardMode || b.expirationStatus !== 'EXPIRED') &&
              b.currentQuantity >= neededQty
          )
          if (eligibleBatch) {
            chosenBatchId = eligibleBatch.id
            chosenBatchNumber = eligibleBatch.batchNumber
            chosenMfg = eligibleBatch.manufacturedAt
            chosenExp = eligibleBatch.expirationDate
            if (eligibleBatch.unitCost > 0) baseCost = eligibleBatch.unitCost
          }
        }
      }

      newLines.push({
        tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        itemId: comp.componentItemId,
        itemName: comp.componentItemName,
        unitOfMeasure: comp.unitOfMeasure,
        variantId: chosenVariantId,
        brandName: chosenBrandName,
        stockBatchId: chosenBatchId,
        batchNumber: chosenBatchNumber,
        manufacturedAt: chosenMfg,
        expirationDate: chosenExp,
        quantity: neededQty,
        value: baseCost,
        markupPercent: isSaleMode ? Number(markupInput) || 0 : null,
        saleUnitPrice: isSaleMode
          ? Number(
              (baseCost * (1 + (Number(markupInput) || 0) / 100)).toFixed(4)
            )
          : null,
        expiredOverrideConfirmed: false,
        expiredOverrideReason: null,
      })
    }

    setLines((prev) => [...prev, ...newLines])
    setIsExpandingKit(false)
    toast.success(
      `Kit "${kitItem.name}" (${kitQty}x) expandido em ${newLines.length} componente(s)!`
    )
    setSelectedItem(null)
    setItemSearch('')
    setItemBatchesData(null)
    setQuantityInput('1')
    setCostMask('')
    setHighlightedItemIndex(0)
    setTimeout(() => itemSearchInputRef.current?.focus(), 0)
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

    if (selectedItem.isKit) {
      void expandKitIntoLines(selectedItem, qty)
      return
    }

    const unitCost = parseCurrencyMask(costMask)

    if (txType === 'EXIT') {
      if (selectedBatch) {
        const alreadyQueued = getAlreadyQueuedForBatch(selectedBatch.id)
        const remainingInBatch = selectedBatch.currentQuantity - alreadyQueued
        if (qty > remainingInBatch) {
          toast.error(
            `Saldo insuficiente no lote selecionado. Disponível: ${remainingInBatch}.`
          )
          return
        }

        const effectiveCost = unitCost > 0 ? unitCost : selectedBatch.unitCost

        if (!isDiscardMode && selectedBatch.expirationStatus === 'EXPIRED') {
          setPendingExpiredLine({
            batch: selectedBatch,
            quantity: qty,
            unitCost: effectiveCost,
          })
          setExpiredConfirmedCheck(false)
          setExpiredReason('')
          return
        }

        commitLine({
          batch: selectedBatch,
          quantity: qty,
          unitCost: effectiveCost,
          expiredOverrideConfirmed: false,
          expiredOverrideReason: null,
        })
        return
      }

      const validStock = (selectedVariant?.batches || [])
        .filter((b) => isDiscardMode || b.expirationStatus !== 'EXPIRED')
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

  async function handleQuickCreatePartner() {
    if (!newPartnerName.trim()) {
      toast.error('Informe o nome do conveniado.')
      return
    }
    const pct = Number.parseFloat(newPartnerMarkup.replace(',', '.')) || 0
    setIsCreatingPartner(true)
    const res = await createPartnerQuickAction({
      name: newPartnerName.trim(),
      document: newPartnerDoc.trim() || null,
      defaultMarkupPercent: Math.max(0, pct),
    })
    setIsCreatingPartner(false)

    if (res.success && res.partner) {
      const created: PartnerSummary = {
        ...res.partner,
        movementsCount: 0,
        createdAt: new Date().toISOString(),
      }
      setPartners((prev) => [...prev, created])
      setPartnerId(created.id)
      setMarkupInput(String(created.defaultMarkupPercent))
      setNewPartnerName('')
      setNewPartnerDoc('')
      setNewPartnerMarkup('15')
      setShowNewPartner(false)
      toast.success(`Conveniado "${created.name}" cadastrado!`)
    } else {
      toast.error(res.message || 'Erro ao cadastrar conveniado.')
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
    setShowNewPartner(false)
  }

  async function handleSubmitMovement() {
    if (!unitId) {
      toast.error('Selecione a unidade.')
      return
    }
    if ((mode === 'EXIT_INTERNAL' || mode === 'DISCARD') && !sectorId) {
      toast.error(
        mode === 'DISCARD'
          ? 'Selecione o setor de origem do descarte.'
          : 'Selecione o setor de destino para registrar a saída.'
      )
      return
    }
    if (isSaleMode && !partnerId) {
      toast.error('Selecione o conveniado para registrar a venda/repasse.')
      return
    }
    if (isTransferMode) {
      if (!destinationUnitId || destinationUnitId === unitId) {
        toast.error(
          'Selecione uma unidade de destino diferente da unidade de origem.'
        )
        return
      }
    }
    if (lines.length === 0) {
      toast.error('Adicione pelo menos um item à movimentação.')
      return
    }

    let requesterUserId: string | null = null
    let requesterThirdPartyId: string | null = null
    let requesterName: string | null = null

    if (txType === 'EXIT') {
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
      type: txType,
      operationKind: mode as StockOperationKind,
      discardReason: isDiscardMode ? discardReason : null,
      date: new Date(`${date}T12:00:00Z`).toISOString(),
      unitId,
      destinationUnitId: isTransferMode ? destinationUnitId : null,
      sectorId:
        mode === 'EXIT_INTERNAL' || mode === 'DISCARD' ? sectorId : null,
      partnerId: isSaleMode ? partnerId : null,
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
        markupPercent: l.markupPercent,
        saleUnitPrice: l.saleUnitPrice,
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
      const shouldOpenReceipt = openReceiptAfter && !isDiscardMode
      resetAll()
      setOpen(false)
      onCreated?.(res.movementId, res.code, shouldOpenReceipt)
    } else {
      toast.error(res.message || 'Erro ao registrar movimentação.')
    }
  }

  const grandTotal = lines.reduce(
    (sum, l) =>
      sum + (isSaleMode ? (l.saleUnitPrice ?? l.value) : l.value) * l.quantity,
    0
  )
  const totalQty = lines.reduce((sum, l) => sum + l.quantity, 0)

  // Keyboard-first workflow: F2 save, F3 focus item search, Esc closes dropdown first
  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'F2') {
        e.preventDefault()
        if (!isSubmitting && lines.length > 0) {
          void handleSubmitMovement()
        }
      } else if (e.key === 'F3') {
        e.preventDefault()
        itemSearchInputRef.current?.focus()
        setShowItemDropdown(true)
      } else if (e.key === 'Escape' && showItemDropdown) {
        e.preventDefault()
        e.stopPropagation()
        setShowItemDropdown(false)
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  })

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
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-outline/15 shrink-0 space-y-3">
          <div className="pr-6">
            <DialogTitle className="text-lg flex items-center gap-2">
              <Package className="h-5 w-5 text-primary" />
              Registrar Movimentação de Estoque
            </DialogTitle>
            <DialogDescription className="mt-0.5">
              Lançamento rápido inline com FEFO (1º Validade / 2º Lote), venda a
              conveniados (% sobre custo do lote) e transferência entre
              unidades.
            </DialogDescription>
          </div>

          {/* 4-Mode Selector */}
          <div className="flex flex-wrap gap-1.5 rounded-lg border border-outline/25 bg-surface-container-lowest p-1 w-fit">
            <button
              type="button"
              onClick={() => handleModeSwitch('EXIT_INTERNAL')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'EXIT_INTERNAL'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              Saída Interna
            </button>

            <button
              type="button"
              onClick={() => handleModeSwitch('EXIT_SALE')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'EXIT_SALE'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Handshake className="h-3.5 w-3.5" />
              Venda / Conveniado
            </button>

            {units.length > 1 && (
              <button
                type="button"
                onClick={() => handleModeSwitch('TRANSFER')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'TRANSFER'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Transferência
              </button>
            )}

            <button
              type="button"
              onClick={() => handleModeSwitch('ENTRY_MANUAL')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'ENTRY_MANUAL'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <ArrowDownLeft className="h-3.5 w-3.5" />
              Entrada Manual
            </button>

            <button
              type="button"
              onClick={() => handleModeSwitch('DISCARD')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'DISCARD'
                  ? 'bg-rose-700 text-white shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <PackageX className="h-3.5 w-3.5" />
              Descarte
            </button>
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
                {isTransferMode ? 'Unidade de Origem *' : 'Unidade *'}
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

            {(mode === 'EXIT_INTERNAL' || mode === 'DISCARD') && (
              <div className="space-y-1">
                <Label className="text-xs">
                  {isDiscardMode
                    ? 'Setor / Origem do Descarte *'
                    : 'Setor de Destino *'}
                </Label>
                <select
                  value={sectorId}
                  onChange={(e) => setSectorId(e.target.value)}
                  className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="">Selecione o setor...</option>
                  {filterSectorsByUnit(sectors, unitId).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {isDiscardMode && (
              <div className="space-y-1">
                <Label className="text-xs text-rose-700 dark:text-rose-400 font-semibold">
                  Justificativa do Descarte *
                </Label>
                <select
                  value={discardReason}
                  onChange={(e) =>
                    setDiscardReason(e.target.value as StockDiscardReason)
                  }
                  className="h-9 w-full rounded-md border border-rose-500/40 bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="EXPIRATION">Vencimento</option>
                  <option value="DAMAGE">Avaria / Quebra</option>
                  <option value="CONTAMINATION">Contaminação</option>
                  <option value="OTHER">Outro (detalhar em obs.)</option>
                </select>
              </div>
            )}

            {isTransferMode && (
              <div className="space-y-1">
                <Label className="text-xs flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold">
                  <ArrowLeftRight className="h-3 w-3" />
                  Unidade de Destino *
                </Label>
                <select
                  value={destinationUnitId}
                  onChange={(e) => setDestinationUnitId(e.target.value)}
                  className="h-9 w-full rounded-md border border-amber-500/40 bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="">Selecione o destino...</option>
                  {units
                    .filter((u) => u.id !== unitId)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {isSaleMode && (
              <div className="space-y-1">
                <Label className="text-xs flex items-center justify-between text-indigo-700 dark:text-indigo-400 font-semibold">
                  <span className="flex items-center gap-1">
                    <Handshake className="h-3 w-3" />
                    Conveniado *
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowNewPartner((v) => !v)}
                    className="text-[10px] underline cursor-pointer"
                  >
                    {showNewPartner ? 'Fechar' : '+ Novo'}
                  </button>
                </Label>
                <select
                  value={partnerId}
                  onChange={(e) => handlePartnerChange(e.target.value)}
                  className="h-9 w-full rounded-md border border-indigo-500/40 bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="">Selecione o conveniado...</option>
                  {partners.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (+{p.defaultMarkupPercent}%)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {isEntryMode && (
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
                placeholder="Ex: Reposição semanal, repasse..."
                className="h-9 text-xs bg-surface"
              />
            </div>

            {/* Inline Quick-Add Partner */}
            {isSaleMode && showNewPartner && (
              <div className="sm:col-span-2 lg:col-span-4 rounded-md border border-indigo-500/30 bg-indigo-500/5 p-3 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-[11px]">Nome do Conveniado *</Label>
                  <Input
                    value={newPartnerName}
                    onChange={(e) => setNewPartnerName(e.target.value)}
                    placeholder="Ex: Clínica Parceira Vida"
                    className="h-8 text-xs bg-surface"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">CNPJ / CPF (Opc.)</Label>
                  <Input
                    value={newPartnerDoc}
                    onChange={(e) => setNewPartnerDoc(e.target.value)}
                    placeholder="00.000.000/0001-00"
                    className="h-8 text-xs bg-surface"
                  />
                </div>
                <div className="flex gap-1.5 items-end">
                  <div className="flex-1 space-y-1">
                    <Label className="text-[11px]">% Padrão</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.5"
                      value={newPartnerMarkup}
                      onChange={(e) => setNewPartnerMarkup(e.target.value)}
                      className="h-8 text-xs bg-surface"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isCreatingPartner}
                    onClick={handleQuickCreatePartner}
                    className="h-8 px-2.5 text-xs cursor-pointer shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white"
                  >
                    {isCreatingPartner ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      'Salvar'
                    )}
                  </Button>
                </div>
              </div>
            )}

            {/* Requester Selector (all EXIT modes) */}
            {txType === 'EXIT' && (
              <div className="sm:col-span-2 lg:col-span-4 pt-2 border-t border-outline/10 space-y-2">
                <div className="flex flex-wrap items-end gap-2.5">
                  <div className="w-full sm:flex-1 sm:min-w-[240px] space-y-1">
                    <Label className="text-xs">
                      Solicitante / Portador (Quem está retirando)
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
                    <div className="w-full sm:flex-1 sm:min-w-[200px] space-y-1">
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

          {/* Section 2: Fast Inline Item Entry Bar */}
          <div className="rounded-lg border-2 border-primary/25 bg-surface p-4 space-y-3.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-primary flex items-center gap-1.5">
                <Plus className="h-4 w-4" />
                Adicionar Item à Lista (Lançamento Rápido)
              </h3>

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

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-7 space-y-1 relative">
                <Label className="text-xs flex items-center justify-between gap-2">
                  <span>Item Pai (Produto) *</span>
                  <span className="text-[10px] font-mono text-on-surface-variant font-normal">
                    F3 focar • ↑↓ navegar • Enter selecionar
                  </span>
                </Label>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    ref={itemSearchInputRef}
                    value={itemSearch}
                    onFocus={() => setShowItemDropdown(true)}
                    onChange={(e) => {
                      setItemSearch(e.target.value)
                      setHighlightedItemIndex(0)
                      setShowItemDropdown(true)
                      if (
                        selectedItem &&
                        e.target.value !== selectedItem.name
                      ) {
                        setSelectedItem(null)
                        setItemBatchesData(null)
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault()
                        setShowItemDropdown(true)
                        setHighlightedItemIndex((prev) =>
                          filteredItems.length === 0
                            ? 0
                            : (prev + 1) % filteredItems.length
                        )
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault()
                        setShowItemDropdown(true)
                        setHighlightedItemIndex((prev) =>
                          filteredItems.length === 0
                            ? 0
                            : (prev - 1 + filteredItems.length) %
                              filteredItems.length
                        )
                      } else if (e.key === 'Enter' && showItemDropdown) {
                        const target = filteredItems[highlightedItemIndex]
                        if (target) {
                          e.preventDefault()
                          handleSelectItem(target)
                        }
                      } else if (e.key === 'Escape' && showItemDropdown) {
                        e.preventDefault()
                        e.stopPropagation()
                        setShowItemDropdown(false)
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
                      filteredItems.map((it, idx) => (
                        <button
                          key={it.id}
                          type="button"
                          onMouseEnter={() => setHighlightedItemIndex(idx)}
                          onClick={() => handleSelectItem(it)}
                          className={`w-full text-left px-3 py-2 transition-colors cursor-pointer flex items-center justify-between gap-2.5 ${
                            idx === highlightedItemIndex
                              ? 'bg-primary/15'
                              : 'hover:bg-primary/10'
                          }`}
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
                              <div className="text-xs font-semibold text-on-surface truncate flex items-center gap-1.5">
                                <span>{it.name}</span>
                                {it.isKit && (
                                  <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 dark:text-indigo-300">
                                    KIT
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-on-surface-variant truncate">
                                {it.category?.name || 'Sem categoria'}
                                {it.variants && it.variants.length > 0
                                  ? ` • Marcas: ${it.variants.map((v) => v.brandName).join(', ')}`
                                  : ''}
                              </div>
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

            {txType === 'EXIT' ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div
                    className={`${isSaleMode ? 'md:col-span-5' : 'md:col-span-6'} space-y-1`}
                  >
                    <Label className="text-xs flex items-center justify-between">
                      <span>Lote (Ordem FEFO: 1º Validade / 2º Lote)</span>
                      {selectedBatch?.expirationStatus === 'EXPIRED' && (
                        <span className="text-[10px] font-bold text-rose-600 flex items-center gap-0.5">
                          <AlertTriangle className="h-3 w-3" />
                          Vencido!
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
                            {b.batchNumber
                              ? `Lote ${b.batchNumber}`
                              : 'Sem lote'}{' '}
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
                    <Label className="text-xs">Custo Lote (R$)</Label>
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

                  {isSaleMode && (
                    <div className="md:col-span-1 space-y-1">
                      <Label className="text-xs flex items-center gap-0.5 text-indigo-700 dark:text-indigo-400">
                        <Percent className="h-3 w-3" />
                        Adic.
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.5"
                        value={markupInput}
                        onChange={(e) => setMarkupInput(e.target.value)}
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
                  )}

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

                {isSaleMode && selectedItem && (
                  <div className="rounded-md bg-indigo-500/10 border border-indigo-500/20 px-3 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2 text-indigo-900 dark:text-indigo-200">
                    <span>
                      Base do Lote:{' '}
                      <strong>{formatBRL(currentBaseCost)}</strong> +{' '}
                      <strong>{currentMarkupNum}%</strong>
                    </span>
                    <span>
                      Preço Unit. de Venda/Repasse:{' '}
                      <strong className="text-indigo-700 dark:text-indigo-300">
                        {formatBRL(previewSaleUnitPrice)}
                      </strong>
                    </span>
                  </div>
                )}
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
                      abaixo.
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
                        {isSaleMode ? 'Custo / %' : 'Custo Unit.'}
                      </th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">
                        {isSaleMode ? 'Venda / Sub.' : 'Subtotal'}
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold">
                        Remover
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline/15">
                    {lines.map((line) => {
                      const effectiveUnitPrice = isSaleMode
                        ? (line.saleUnitPrice ?? line.value)
                        : line.value
                      return (
                        <tr
                          key={line.tempId}
                          className="hover:bg-surface-container-lowest"
                        >
                          <td className="px-3.5 py-2.5">
                            {(() => {
                              const meta = items.find(
                                (it) => it.id === line.itemId
                              )
                              return (
                                <div className="flex items-center gap-2.5">
                                  <ItemThumbnail
                                    itemId={line.itemId}
                                    itemName={line.itemName}
                                    hasImage={meta?.hasImage}
                                    imageUpdatedAt={meta?.imageUpdatedAt}
                                    size="sm"
                                    allowLightbox
                                  />
                                  <div className="min-w-0">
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
                                  </div>
                                </div>
                              )
                            })()}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono">
                            {line.batchNumber || (
                              <span className="italic text-on-surface-variant">
                                {txType === 'EXIT' && !line.stockBatchId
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
                            {isSaleMode && line.markupPercent !== null && (
                              <span className="block text-[10px] text-indigo-600 font-semibold">
                                +{line.markupPercent}%
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-semibold text-primary">
                            {formatBRL(effectiveUnitPrice * line.quantity)}
                            {isSaleMode && (
                              <span className="block text-[10px] font-normal text-on-surface-variant">
                                ({formatBRL(effectiveUnitPrice)}/un)
                              </span>
                            )}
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
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-outline/15 bg-surface shrink-0">
          {!isDiscardMode ? (
            <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
              <input
                type="checkbox"
                checked={openReceiptAfter}
                onChange={(e) => setOpenReceiptAfter(e.target.checked)}
                className="h-4 w-4 accent-primary cursor-pointer"
              />
              Abrir comprovante de entrega (80mm / A4) imediatamente ao salvar
            </label>
          ) : (
            <span className="text-xs text-on-surface-variant">
              Registro interno de descarte (disponível em Relatórios, sem recibo
              impresso).
            </span>
          )}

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
              disabled={isSubmitting || isExpandingKit || lines.length === 0}
              className="gap-1.5 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Registrando...
                </>
              ) : (
                <>
                  Confirmar{' '}
                  {mode === 'ENTRY_MANUAL'
                    ? 'Entrada'
                    : mode === 'EXIT_SALE'
                      ? 'Venda'
                      : mode === 'TRANSFER'
                        ? 'Transferência'
                        : mode === 'DISCARD'
                          ? 'Descarte'
                          : 'Saída'}{' '}
                  ({lines.length})
                  <kbd className="ml-1 hidden sm:inline-flex items-center rounded bg-black/20 px-1.5 py-0.5 font-mono text-[10px]">
                    F2
                  </kbd>
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

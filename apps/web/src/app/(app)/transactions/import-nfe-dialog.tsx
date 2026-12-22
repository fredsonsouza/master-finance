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
import type { Category } from '@/http/get-categories'
import type { Item } from '@/http/get-items'
import type { Unit } from '@/http/get-units'
import type { ImportNfePayload, ParseNfeResponse } from '@/http/stock-inventory'
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileCode2,
  Link2,
  Loader2,
  Plus,
  Store,
  Trash2,
  Upload,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { importNfeXmlAction, parseNfeXmlAction } from './actions'

interface Props {
  items: Item[]
  categories: Category[]
  units: Unit[]
  onImported?: () => void
  /** Optional controlled mode for opening directly from SEFAZ NF-e Inbox */
  externalOpen?: boolean
  onExternalOpenChange?: (open: boolean) => void
  preloadedParseResult?: ParseNfeResponse | null
  defaultUnitId?: string | null
  hideTrigger?: boolean
}

interface EditableLot {
  batchNumber: string
  quantity: number
  manufacturedAt: string
  expirationDate: string
  source?: 'rastro' | 'regex' | 'manual'
}

interface EditableSplitRow {
  tempId: string
  selectedItemId: string
  selectedVariantId: string
  quantityPerPack: string
  costSharePercent: string
  batchNumber: string
  expirationDate: string
}

interface EditableXmlItem {
  nItem: number
  cProd: string
  xProd: string
  cEAN: string | null
  ncm: string | null
  uCom: string
  qCom: number
  vUnCom: number
  vProd: number
  vDesc: number
  vItemNet: number
  mode: 'link' | 'create' | 'split'
  suggestedSource: 'supplier_map' | 'ean' | null
  // link mode
  selectedItemId: string
  selectedVariantId: string
  newBrandName: string
  // create mode
  newItemName: string
  newItemUnit: string
  newItemCategoryId: string
  newItemBrandName: string
  newItemRequiresExpiration: boolean
  // split mode (1->N kit segregation)
  splits: EditableSplitRow[]
  // group mode (N->1 merge into single lot)
  groupKey: string
  // conversion & mapping
  conversionFactor: string
  saveMapping: boolean
  // lots
  lots: EditableLot[]
}

const UNIT_OPTIONS = ['UN', 'CX', 'KIT', 'FR', 'PCT', 'RL', 'ML', 'L']

function formatBRL(val: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(val)
}

function formatCnpj(cnpj: string) {
  const d = cnpj.replace(/\D/g, '')
  if (d.length !== 14) return cnpj
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
}

export function ImportNfeDialog({
  items,
  categories,
  units,
  onImported,
  externalOpen,
  onExternalOpenChange,
  preloadedParseResult,
  defaultUnitId,
  hideTrigger = false,
}: Props) {
  const [internalOpen, setInternalOpen] = useState(false)
  const open = externalOpen !== undefined ? externalOpen : internalOpen
  const setOpen = (next: boolean) => {
    if (onExternalOpenChange) onExternalOpenChange(next)
    else setInternalOpen(next)
  }

  const [isParsing, setIsParsing] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [parseResult, setParseResult] = useState<ParseNfeResponse | null>(null)
  const [unitId, setUnitId] = useState(
    (defaultUnitId && units.some((u) => u.id === defaultUnitId)
      ? defaultUnitId
      : units[0]?.id) || ''
  )
  const [entryDate, setEntryDate] = useState('')
  const [notes, setNotes] = useState('')
  const [rows, setRows] = useState<EditableXmlItem[]>([])

  const fileInputRef = useRef<HTMLInputElement>(null)

  const hydrateFromParsedResponse = useCallback(
    (data: ParseNfeResponse, preferredUnitId?: string | null) => {
      setParseResult(data)
      if (preferredUnitId && units.some((u) => u.id === preferredUnitId)) {
        setUnitId(preferredUnitId)
      } else if (units[0]?.id) {
        setUnitId((prev) => prev || units[0].id)
      }
      setEntryDate(
        data.parsed.issuedAt || new Date().toISOString().slice(0, 10)
      )
      setNotes(
        `NF-e nº ${data.parsed.invoiceNumber} — ${data.parsed.supplier.tradeName || data.parsed.supplier.legalName}`
      )

      const defaultBrand =
        data.parsed.supplier.tradeName?.trim() ||
        data.parsed.supplier.legalName.split(' ').slice(0, 2).join(' ') ||
        'Padrão'

      const mappedRows: EditableXmlItem[] = data.parsed.items.map((it) => {
        const sug = it.suggestedMapping
        const sugSplits = it.suggestedSplits ?? []
        const hasMemSplits = sugSplits.length > 0
        return {
          nItem: it.nItem,
          cProd: it.cProd,
          xProd: it.xProd,
          cEAN: it.cEAN,
          ncm: it.ncm,
          uCom: it.uCom,
          qCom: it.qCom,
          vUnCom: it.vUnCom,
          vProd: it.vProd,
          vDesc: it.vDesc,
          vItemNet: it.vItemNet,
          mode: hasMemSplits ? 'split' : sug ? 'link' : 'create',
          suggestedSource: hasMemSplits
            ? 'supplier_map'
            : (sug?.source ?? null),
          selectedItemId: sug?.itemId || '',
          selectedVariantId: sug?.variantId || '',
          newBrandName: '',
          newItemName: it.xProd,
          newItemUnit: UNIT_OPTIONS.includes(it.uCom) ? it.uCom : 'UN',
          newItemCategoryId: '',
          newItemBrandName: defaultBrand,
          newItemRequiresExpiration: it.lots.some((l) =>
            Boolean(l.expirationDate)
          ),
          splits: hasMemSplits
            ? sugSplits.map((sp, i) => ({
                tempId: `${it.nItem}-${i}-${sp.variantId}`,
                selectedItemId: sp.itemId,
                selectedVariantId: sp.variantId,
                quantityPerPack: String(sp.quantityPerPack),
                costSharePercent: String(sp.costSharePercent),
                batchNumber: '',
                expirationDate: '',
              }))
            : [],
          groupKey: '',
          conversionFactor: String(sug?.conversionFactor ?? 1),
          saveMapping: true,
          lots: it.lots.map((l) => ({
            batchNumber: l.batchNumber || '',
            quantity: l.quantity,
            manufacturedAt: l.manufacturedAt || '',
            expirationDate: l.expirationDate || '',
            source: l.source,
          })),
        }
      })

      setRows(mappedRows)
    },
    [units]
  )

  useEffect(() => {
    if (open && preloadedParseResult) {
      hydrateFromParsedResponse(preloadedParseResult, defaultUnitId)
    }
  }, [open, preloadedParseResult, defaultUnitId, hydrateFromParsedResponse])

  function resetState() {
    setParseResult(null)
    setRows([])
    setEntryDate('')
    setNotes('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function handleFileSelected(file: File) {
    if (!file.name.toLowerCase().endsWith('.xml')) {
      toast.error('Selecione um arquivo XML de NF-e válido (.xml).')
      return
    }
    setIsParsing(true)
    try {
      const xmlContent = await file.text()
      const res = await parseNfeXmlAction(xmlContent)
      if (!res.success || !res.data) {
        toast.error(res.message || 'Não foi possível ler o XML da NF-e.')
        setIsParsing(false)
        return
      }

      hydrateFromParsedResponse(res.data)
    } catch {
      toast.error('Erro ao ler o arquivo XML selecionado.')
    }
    setIsParsing(false)
  }

  function updateRow(index: number, patch: Partial<EditableXmlItem>) {
    setRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    )
  }

  function updateRowLot(
    rowIndex: number,
    lotIndex: number,
    patch: Partial<EditableLot>
  ) {
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== rowIndex) return row
        const nextLots = row.lots.map((lot, lIdx) =>
          lIdx === lotIndex ? { ...lot, ...patch } : lot
        )
        return { ...row, lots: nextLots }
      })
    )
  }

  function addManualLot(rowIndex: number) {
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== rowIndex) return row
        return {
          ...row,
          lots: [
            ...row.lots,
            {
              batchNumber: '',
              quantity: row.lots.length === 0 ? row.qCom : 1,
              manufacturedAt: '',
              expirationDate: '',
              source: 'manual',
            },
          ],
        }
      })
    )
  }

  function removeLot(rowIndex: number, lotIndex: number) {
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== rowIndex) return row
        return {
          ...row,
          lots: row.lots.filter((_, lIdx) => lIdx !== lotIndex),
        }
      })
    )
  }

  async function handleConfirmImport() {
    if (!parseResult) return
    if (parseResult.alreadyImported) {
      toast.error('Esta NF-e já foi importada anteriormente.')
      return
    }
    if (!unitId) {
      toast.error('Selecione a unidade de destino da entrada.')
      return
    }

    const payloadItems: ImportNfePayload['items'] = []

    for (const row of rows) {
      const factor = Number.parseFloat(row.conversionFactor.replace(',', '.'))
      if (!Number.isFinite(factor) || factor <= 0) {
        toast.error(
          `Informe um fator de conversão válido (> 0) no item #${row.nItem}.`
        )
        return
      }

      if (row.mode === 'split') {
        if (row.splits.length === 0) {
          toast.error(
            `Adicione pelo menos 1 componente na segregação do item #${row.nItem}.`
          )
          return
        }
        let sumPct = 0
        const payloadSplits: NonNullable<
          ImportNfePayload['items'][number]['splits']
        > = []
        for (let i = 0; i < row.splits.length; i++) {
          const sp = row.splits[i]
          if (!sp.selectedItemId) {
            toast.error(
              `Selecione o item do componente ${i + 1} na segregação do item #${row.nItem}.`
            )
            return
          }
          const qtyPack = Number.parseFloat(
            sp.quantityPerPack.replace(',', '.')
          )
          const pct = Number.parseFloat(sp.costSharePercent.replace(',', '.'))
          if (!Number.isFinite(qtyPack) || qtyPack <= 0) {
            toast.error(
              `Informe uma quantidade válida (> 0) no componente ${i + 1} do item #${row.nItem}.`
            )
            return
          }
          if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
            toast.error(
              `Informe um % de custo válido (0 a 100) no componente ${i + 1} do item #${row.nItem}.`
            )
            return
          }
          sumPct += pct
          const linkedComp = items.find((x) => x.id === sp.selectedItemId)
          const fallbackVar =
            sp.selectedVariantId || linkedComp?.variants?.[0]?.id || null
          payloadSplits.push({
            variantId: fallbackVar,
            existingItemId: fallbackVar ? null : sp.selectedItemId,
            quantityPerPack: qtyPack,
            costSharePercent: pct,
            batchNumber: sp.batchNumber.trim() || null,
            expirationDate: sp.expirationDate || null,
          })
        }
        if (Math.abs(sumPct - 100) > 0.15) {
          toast.error(
            `O rateio de custo do item #${row.nItem} deve somar 100% (atual: ${sumPct.toFixed(1)}%).`
          )
          return
        }
        payloadItems.push({
          cProd: row.cProd,
          xProd: row.xProd,
          uCom: row.uCom,
          qCom: row.qCom,
          vItemNet: row.vItemNet,
          ean: row.cEAN,
          ncm: row.ncm,
          conversionFactor: 1,
          saveMapping: row.saveMapping,
          splits: payloadSplits,
          lots: row.lots.map((l) => ({
            batchNumber: l.batchNumber.trim() || null,
            quantity: Number(l.quantity) > 0 ? Number(l.quantity) : row.qCom,
            manufacturedAt: l.manufacturedAt || null,
            expirationDate: l.expirationDate || null,
          })),
        })
      } else if (row.mode === 'link') {
        if (!row.selectedItemId) {
          toast.error(
            `Selecione o Item Pai para o item #${row.nItem} (${row.xProd}) ou altere para "Criar Novo Item".`
          )
          return
        }
        const useNewBrand = row.selectedVariantId === '__new__'
        if (useNewBrand && !row.newBrandName.trim()) {
          toast.error(
            `Informe o nome da nova marca/sub-item no item #${row.nItem}.`
          )
          return
        }

        payloadItems.push({
          cProd: row.cProd,
          xProd: row.xProd,
          uCom: row.uCom,
          qCom: row.qCom,
          vItemNet: row.vItemNet,
          ean: row.cEAN,
          ncm: row.ncm,
          conversionFactor: factor,
          saveMapping: row.saveMapping,
          groupKey: row.groupKey || null,
          variantId:
            !useNewBrand && row.selectedVariantId
              ? row.selectedVariantId
              : null,
          existingItemId:
            useNewBrand || !row.selectedVariantId ? row.selectedItemId : null,
          newBrandName: useNewBrand ? row.newBrandName.trim() : null,
          lots: row.lots.map((l) => ({
            batchNumber: l.batchNumber.trim() || null,
            quantity: Number(l.quantity) > 0 ? Number(l.quantity) : row.qCom,
            manufacturedAt: l.manufacturedAt || null,
            expirationDate: l.expirationDate || null,
          })),
        })
      } else {
        if (!row.newItemName.trim()) {
          toast.error(`Informe o nome do novo item pai no item #${row.nItem}.`)
          return
        }
        payloadItems.push({
          cProd: row.cProd,
          xProd: row.xProd,
          uCom: row.uCom,
          qCom: row.qCom,
          vItemNet: row.vItemNet,
          ean: row.cEAN,
          ncm: row.ncm,
          conversionFactor: factor,
          saveMapping: row.saveMapping,
          groupKey: row.groupKey || null,
          createNewItem: {
            name: row.newItemName.trim(),
            unitOfMeasure: row.newItemUnit || 'UN',
            categoryId: row.newItemCategoryId || null,
            requiresExpiration: row.newItemRequiresExpiration,
            brandName: row.newItemBrandName.trim() || 'Padrão',
          },
          lots: row.lots.map((l) => ({
            batchNumber: l.batchNumber.trim() || null,
            quantity: Number(l.quantity) > 0 ? Number(l.quantity) : row.qCom,
            manufacturedAt: l.manufacturedAt || null,
            expirationDate: l.expirationDate || null,
          })),
        })
      }
    }

    setIsImporting(true)
    const res = await importNfeXmlAction({
      nfeAccessKey: parseResult.parsed.accessKey,
      invoiceNumber: parseResult.parsed.invoiceNumber,
      date: new Date(`${entryDate}T12:00:00Z`).toISOString(),
      unitId,
      notes: notes.trim() || null,
      supplier: parseResult.parsed.supplier,
      items: payloadItems,
    })
    setIsImporting(false)

    if (res.success && res.code) {
      toast.success(
        `NF-e ${parseResult.parsed.invoiceNumber} importada! Código ${res.code} (${res.batchesCreated} ${res.batchesCreated === 1 ? 'lote criado' : 'lotes criados'}).`
      )
      resetState()
      setOpen(false)
      onImported?.()
    } else {
      toast.error(res.message || 'Erro ao concluir importação da NF-e.')
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) resetState()
      }}
    >
      {!hideTrigger && (
        <DialogTrigger asChild>
          <Button
            variant="outline"
            className="gap-2 cursor-pointer border-primary/40 text-primary hover:bg-primary/10"
          >
            <FileCode2 className="h-4 w-4" />
            Importar XML NF-e
          </Button>
        </DialogTrigger>
      )}

      <DialogContent className="max-w-5xl max-h-[93vh] !flex flex-col gap-0 !p-0 overflow-hidden">
        <DialogHeader className="px-4 sm:px-6 pt-5 pb-4 border-b border-outline/15 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <FileCode2 className="h-5 w-5 text-primary" />
            Importar Nota Fiscal Eletrônica (XML NF-e / FSist)
          </DialogTitle>
          <DialogDescription>
            Extração automática de fornecedor, descontos líquidos, lotes e
            validades (&lt;rastro&gt;), com fator de conversão (Caixa → Unidade)
            e de-para memorizado por CNPJ.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {!parseResult ? (
            <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-primary/30 bg-primary/5 py-14 px-6 text-center space-y-4">
              <div className="rounded-full bg-primary/15 p-4 text-primary">
                {isParsing ? (
                  <Loader2 className="h-8 w-8 animate-spin" />
                ) : (
                  <Upload className="h-8 w-8" />
                )}
              </div>
              <div className="space-y-1 max-w-md">
                <p className="text-sm font-bold text-on-surface">
                  Selecione o arquivo XML da NF-e (.xml)
                </p>
                <p className="text-xs text-on-surface-variant">
                  Compatível com XMLs baixados via FSist ou Portal NF-e 4.0. O
                  sistema lê automaticamente &lt;rastro&gt; (Lote, Fabricação e
                  Validade), descontos (vDesc) e impede importações duplicadas.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xml,text/xml,application/xml"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) handleFileSelected(file)
                }}
                className="hidden"
              />
              <Button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isParsing}
                className="gap-2 cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                {isParsing ? 'Lendo XML...' : 'Escolher Arquivo XML'}
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Anti-duplication Alert */}
              {parseResult.alreadyImported && (
                <div className="rounded-lg border-2 border-rose-500/50 bg-rose-500/10 p-4 flex items-start gap-3 text-rose-800 dark:text-rose-300">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-sm">
                      Importação bloqueada — NF-e já lançada!
                    </p>
                    <p>
                      A chave de acesso{' '}
                      <span className="font-mono font-semibold">
                        {parseResult.parsed.accessKey}
                      </span>{' '}
                      já foi importada anteriormente na movimentação{' '}
                      <strong className="font-mono">
                        {parseResult.existingMovement?.code}
                      </strong>
                      .
                    </p>
                  </div>
                </div>
              )}

              {/* Invoice & Supplier Header Summary */}
              <div className="rounded-lg border border-outline/20 bg-surface-container-lowest p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-on-surface">
                        {parseResult.parsed.supplier.tradeName ||
                          parseResult.parsed.supplier.legalName}
                      </span>
                      {parseResult.existingSupplier ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-semibold">
                          <CheckCircle2 className="h-3 w-3" />
                          Fornecedor já cadastrado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 text-primary px-2 py-0.5 text-[10px] font-semibold">
                          <Store className="h-3 w-3" />
                          Novo fornecedor (será salvo automaticamente)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      CNPJ: {formatCnpj(parseResult.parsed.supplier.cnpj)}
                      {parseResult.parsed.supplier.city
                        ? ` • ${parseResult.parsed.supplier.city}/${parseResult.parsed.supplier.state || ''}`
                        : ''}
                      {' • '}NF-e nº{' '}
                      <strong>{parseResult.parsed.invoiceNumber}</strong>
                      {parseResult.parsed.series
                        ? ` (Série ${parseResult.parsed.series})`
                        : ''}
                    </p>
                  </div>

                  <div className="text-right text-xs">
                    <div className="text-on-surface-variant">
                      Produtos:{' '}
                      <strong>
                        {formatBRL(parseResult.parsed.totals.totalProducts)}
                      </strong>
                      {parseResult.parsed.totals.totalDiscount > 0 && (
                        <span className="ml-2 text-emerald-700 dark:text-emerald-400 font-semibold">
                          Desconto: -
                          {formatBRL(parseResult.parsed.totals.totalDiscount)}
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-bold text-primary">
                      Valor Líquido NF:{' '}
                      {formatBRL(parseResult.parsed.totals.totalInvoice)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-outline/10">
                  <div className="space-y-1">
                    <Label className="text-xs flex items-center gap-1">
                      <Building2 className="h-3 w-3 text-primary" />
                      Unidade de Entrada *
                    </Label>
                    <select
                      value={unitId}
                      onChange={(e) => setUnitId(e.target.value)}
                      disabled={units.length <= 1}
                      className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer disabled:opacity-60"
                    >
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">Data da Entrada *</Label>
                    <Input
                      type="date"
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className="h-9 text-xs bg-surface"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">Observações</Label>
                    <Input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="h-9 text-xs bg-surface"
                    />
                  </div>
                </div>
              </div>

              {/* Items Review List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
                    Conferência dos Itens da NF-e ({rows.length})
                  </h3>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={resetState}
                    className="h-7 text-xs text-primary cursor-pointer"
                  >
                    Trocar arquivo XML
                  </Button>
                </div>

                {rows.map((row, rowIdx) => {
                  const factorNum =
                    Number.parseFloat(row.conversionFactor.replace(',', '.')) ||
                    1
                  const convertedQty = Math.max(
                    1,
                    Math.round(row.qCom * (factorNum > 0 ? factorNum : 1))
                  )
                  const realUnitCost =
                    convertedQty > 0 ? row.vItemNet / convertedQty : 0

                  const linkedItem = items.find(
                    (i) => i.id === row.selectedItemId
                  )
                  const outUnit =
                    row.mode === 'link'
                      ? linkedItem?.unitOfMeasure || 'UN'
                      : row.newItemUnit

                  return (
                    <div
                      key={`${row.nItem}-${row.cProd}`}
                      className="rounded-lg border border-outline/20 bg-surface p-4 space-y-3 shadow-xs"
                    >
                      {/* XML Line Header */}
                      <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-outline/10">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                              #{row.nItem}
                            </span>
                            <span className="font-mono text-[11px] text-on-surface-variant">
                              Cód: {row.cProd}
                            </span>
                            {row.ncm && (
                              <span className="font-mono text-[10px] text-on-surface-variant">
                                • NCM {row.ncm}
                              </span>
                            )}
                            {row.suggestedSource === 'supplier_map' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-semibold">
                                <Link2 className="h-3 w-3" />
                                De-Para Memorizado
                              </span>
                            )}
                            {row.suggestedSource === 'ean' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-400 px-2 py-0.5 text-[10px] font-semibold">
                                EAN reconhecido
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-bold text-on-surface">
                            {row.xProd}
                          </p>
                        </div>

                        <div className="text-right text-xs">
                          <div>
                            NF:{' '}
                            <strong>
                              {row.qCom} {row.uCom}
                            </strong>{' '}
                            × {formatBRL(row.vUnCom)}
                            {row.vDesc > 0 && (
                              <span className="ml-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">
                                (-{formatBRL(row.vDesc)} desc.)
                              </span>
                            )}
                          </div>
                          <div className="font-bold text-primary">
                            Líquido: {formatBRL(row.vItemNet)}
                          </div>
                        </div>
                      </div>

                      {/* Mapping Mode Toggle */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex rounded-md border border-outline/20 bg-surface-container-lowest p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => updateRow(rowIdx, { mode: 'link' })}
                            className={`rounded px-2.5 py-1 font-semibold cursor-pointer ${
                              row.mode === 'link'
                                ? 'bg-primary text-on-primary'
                                : 'text-on-surface-variant hover:text-on-surface'
                            }`}
                          >
                            Vincular a Item Existente
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateRow(rowIdx, { mode: 'create' })
                            }
                            className={`rounded px-2.5 py-1 font-semibold cursor-pointer ${
                              row.mode === 'create'
                                ? 'bg-primary text-on-primary'
                                : 'text-on-surface-variant hover:text-on-surface'
                            }`}
                          >
                            Criar Novo Item no Catálogo
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const nextSplits =
                                row.splits.length > 0
                                  ? row.splits
                                  : [
                                      {
                                        tempId: `${Date.now()}-1`,
                                        selectedItemId: '',
                                        selectedVariantId: '',
                                        quantityPerPack: '1',
                                        costSharePercent: '50',
                                        batchNumber: '',
                                        expirationDate: '',
                                      },
                                      {
                                        tempId: `${Date.now()}-2`,
                                        selectedItemId: '',
                                        selectedVariantId: '',
                                        quantityPerPack: '1',
                                        costSharePercent: '50',
                                        batchNumber: '',
                                        expirationDate: '',
                                      },
                                    ]
                              updateRow(rowIdx, {
                                mode: 'split',
                                groupKey: '',
                                splits: nextSplits,
                              })
                            }}
                            className={`rounded px-2.5 py-1 font-semibold cursor-pointer ${
                              row.mode === 'split'
                                ? 'bg-indigo-600 text-white'
                                : 'text-on-surface-variant hover:text-on-surface'
                            }`}
                          >
                            Segregar Kit (1→N)
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          {rows.length > 1 && row.mode !== 'split' && (
                            <div className="flex items-center gap-1 text-[11px]">
                              <span className="text-on-surface-variant">
                                Agrupar (N→1):
                              </span>
                              <select
                                value={row.groupKey}
                                onChange={(e) =>
                                  updateRow(rowIdx, {
                                    groupKey: e.target.value,
                                  })
                                }
                                className="h-7 rounded border border-outline bg-surface px-1.5 text-[11px] cursor-pointer"
                              >
                                <option value="">Individual</option>
                                <option value="Grupo A">Grupo A</option>
                                <option value="Grupo B">Grupo B</option>
                                <option value="Grupo C">Grupo C</option>
                              </select>
                            </div>
                          )}

                          <label className="flex items-center gap-1.5 text-[11px] text-on-surface-variant cursor-pointer">
                            <input
                              type="checkbox"
                              checked={row.saveMapping}
                              onChange={(e) =>
                                updateRow(rowIdx, {
                                  saveMapping: e.target.checked,
                                })
                              }
                              className="h-3.5 w-3.5 accent-primary cursor-pointer"
                            />
                            Memorizar regra p/ próximas NFs
                          </label>
                        </div>
                      </div>

                      {/* Mapping Fields */}
                      {row.mode === 'split' ? (
                        <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/5 p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                              Segregação de Kit (1 item da NF →{' '}
                              {row.splits.length} itens no estoque)
                              <span className="ml-2 font-normal text-on-surface-variant">
                                Rateio manual memorizado p/ este CNPJ • Lote e
                                validade herdados da NF (ou editáveis)
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  const totalQtyWeight = row.splits.reduce(
                                    (s, sp) =>
                                      s +
                                      (Number.parseFloat(
                                        sp.quantityPerPack.replace(',', '.')
                                      ) || 1),
                                    0
                                  )
                                  let acc = 0
                                  const next = row.splits.map((sp, i) => {
                                    const w =
                                      Number.parseFloat(
                                        sp.quantityPerPack.replace(',', '.')
                                      ) || 1
                                    const isLast = i === row.splits.length - 1
                                    const pct = isLast
                                      ? Number((100 - acc).toFixed(2))
                                      : Number(
                                          ((w / totalQtyWeight) * 100).toFixed(
                                            2
                                          )
                                        )
                                    acc += pct
                                    return {
                                      ...sp,
                                      costSharePercent: String(pct),
                                    }
                                  })
                                  updateRow(rowIdx, { splits: next })
                                }}
                                className="h-7 px-2 text-[10px] cursor-pointer"
                              >
                                Distribuir proporcional
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  updateRow(rowIdx, {
                                    splits: [
                                      ...row.splits,
                                      {
                                        tempId: `${Date.now()}-${row.splits.length}`,
                                        selectedItemId: '',
                                        selectedVariantId: '',
                                        quantityPerPack: '1',
                                        costSharePercent: '0',
                                        batchNumber: '',
                                        expirationDate: '',
                                      },
                                    ],
                                  })
                                }
                                className="h-7 px-2 text-[10px] gap-1 cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                                Componente
                              </Button>
                            </div>
                          </div>

                          <div className="space-y-2">
                            {row.splits.map((sp, spIdx) => {
                              const spItem = items.find(
                                (it) => it.id === sp.selectedItemId
                              )
                              const spVariants = spItem?.variants || []
                              const qPack =
                                Number.parseFloat(
                                  sp.quantityPerPack.replace(',', '.')
                                ) || 0
                              const pct =
                                Number.parseFloat(
                                  sp.costSharePercent.replace(',', '.')
                                ) || 0
                              const totalQtyOut = Math.max(
                                1,
                                Math.round(row.qCom * qPack)
                              )
                              const allocTotal = row.vItemNet * (pct / 100)
                              const unitOut =
                                qPack > 0 ? allocTotal / totalQtyOut : 0

                              return (
                                <div
                                  key={sp.tempId}
                                  className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end rounded-md border border-outline/15 bg-surface p-2.5"
                                >
                                  <div className="md:col-span-4 space-y-1">
                                    <span className="text-[10px] font-semibold text-on-surface-variant">
                                      Item Destino #{spIdx + 1} *
                                    </span>
                                    <select
                                      value={sp.selectedItemId}
                                      onChange={(e) => {
                                        const chosen = items.find(
                                          (it) => it.id === e.target.value
                                        )
                                        const next = row.splits.map((r, i) =>
                                          i === spIdx
                                            ? {
                                                ...r,
                                                selectedItemId: e.target.value,
                                                selectedVariantId:
                                                  chosen?.variants?.[0]?.id ||
                                                  '',
                                              }
                                            : r
                                        )
                                        updateRow(rowIdx, { splits: next })
                                      }}
                                      className="h-8 w-full rounded border border-outline bg-surface px-2 text-xs cursor-pointer"
                                    >
                                      <option value="">Selecione...</option>
                                      {items.map((it) => (
                                        <option key={it.id} value={it.id}>
                                          {it.name} ({it.unitOfMeasure || 'UN'})
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  <div className="md:col-span-2 space-y-1">
                                    <span className="text-[10px] font-semibold text-on-surface-variant">
                                      Marca / Sub-item
                                    </span>
                                    <select
                                      value={sp.selectedVariantId}
                                      onChange={(e) => {
                                        const next = row.splits.map((r, i) =>
                                          i === spIdx
                                            ? {
                                                ...r,
                                                selectedVariantId:
                                                  e.target.value,
                                              }
                                            : r
                                        )
                                        updateRow(rowIdx, { splits: next })
                                      }}
                                      disabled={!sp.selectedItemId}
                                      className="h-8 w-full rounded border border-outline bg-surface px-2 text-xs cursor-pointer disabled:opacity-50"
                                    >
                                      {spVariants.length === 0 ? (
                                        <option value="">Padrão</option>
                                      ) : (
                                        spVariants.map((v) => (
                                          <option key={v.id} value={v.id}>
                                            {v.brandName}
                                          </option>
                                        ))
                                      )}
                                    </select>
                                  </div>

                                  <div className="md:col-span-1 space-y-1">
                                    <span className="text-[10px] font-semibold text-on-surface-variant">
                                      Qtd/Kit
                                    </span>
                                    <Input
                                      value={sp.quantityPerPack}
                                      onChange={(e) => {
                                        const next = row.splits.map((r, i) =>
                                          i === spIdx
                                            ? {
                                                ...r,
                                                quantityPerPack: e.target.value,
                                              }
                                            : r
                                        )
                                        updateRow(rowIdx, { splits: next })
                                      }}
                                      className="h-8 text-xs text-right"
                                    />
                                  </div>

                                  <div className="md:col-span-2 space-y-1">
                                    <span className="text-[10px] font-semibold text-on-surface-variant">
                                      % Custo ({formatBRL(allocTotal)})
                                    </span>
                                    <Input
                                      value={sp.costSharePercent}
                                      onChange={(e) => {
                                        const next = row.splits.map((r, i) =>
                                          i === spIdx
                                            ? {
                                                ...r,
                                                costSharePercent:
                                                  e.target.value,
                                              }
                                            : r
                                        )
                                        updateRow(rowIdx, { splits: next })
                                      }}
                                      className="h-8 text-xs text-right"
                                    />
                                  </div>

                                  <div className="md:col-span-2 space-y-1">
                                    <span className="text-[10px] text-on-surface-variant">
                                      Validade (opc.)
                                    </span>
                                    <Input
                                      type="date"
                                      value={sp.expirationDate}
                                      onChange={(e) => {
                                        const next = row.splits.map((r, i) =>
                                          i === spIdx
                                            ? {
                                                ...r,
                                                expirationDate: e.target.value,
                                              }
                                            : r
                                        )
                                        updateRow(rowIdx, { splits: next })
                                      }}
                                      className="h-8 text-xs"
                                    />
                                  </div>

                                  <div className="md:col-span-1 flex items-center justify-end gap-1">
                                    <span className="text-[10px] text-on-surface-variant font-mono hidden md:inline">
                                      {totalQtyOut}x
                                    </span>
                                    {row.splits.length > 1 && (
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        onClick={() =>
                                          updateRow(rowIdx, {
                                            splits: row.splits.filter(
                                              (_, i) => i !== spIdx
                                            ),
                                          })
                                        }
                                        className="h-8 w-8 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </Button>
                                    )}
                                  </div>

                                  <div className="md:col-span-12 text-[10px] text-on-surface-variant flex justify-between">
                                    <span>
                                      Entrada gerada:{' '}
                                      <strong>{totalQtyOut} un.</strong> ×{' '}
                                      <strong>{formatBRL(unitOut)}</strong>
                                      /un.
                                    </span>
                                    <span>
                                      {sp.expirationDate
                                        ? 'Validade própria definida'
                                        : 'Herda lote/validade mais próxima da NF'}
                                    </span>
                                  </div>
                                </div>
                              )
                            })}
                          </div>

                          {(() => {
                            const sumPct = row.splits.reduce(
                              (s, sp) =>
                                s +
                                (Number.parseFloat(
                                  sp.costSharePercent.replace(',', '.')
                                ) || 0),
                              0
                            )
                            const ok = Math.abs(sumPct - 100) <= 0.15
                            return (
                              <div
                                className={`text-[11px] font-semibold flex items-center justify-between px-1 ${
                                  ok
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                <span>
                                  Soma do rateio: {sumPct.toFixed(2)}%{' '}
                                  {ok ? '✓ (Fecha 100%)' : '— deve somar 100%'}
                                </span>
                                <span>
                                  Total líquido da linha:{' '}
                                  {formatBRL(row.vItemNet)}
                                </span>
                              </div>
                            )
                          })()}
                        </div>
                      ) : row.mode === 'link' ? (
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                          <div className="md:col-span-6 space-y-1">
                            <Label className="text-[11px]">
                              Item Pai no Catálogo *
                            </Label>
                            <select
                              value={row.selectedItemId}
                              onChange={(e) => {
                                const newId = e.target.value
                                const chosen = items.find(
                                  (it) => it.id === newId
                                )
                                updateRow(rowIdx, {
                                  selectedItemId: newId,
                                  selectedVariantId:
                                    chosen?.variants?.[0]?.id || '',
                                })
                              }}
                              className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                            >
                              <option value="">Selecione o item pai...</option>
                              {items.map((it) => (
                                <option key={it.id} value={it.id}>
                                  {it.name} ({it.unitOfMeasure || 'UN'})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="md:col-span-4 space-y-1">
                            <Label className="text-[11px]">
                              Sub-item / Marca
                            </Label>
                            <select
                              value={row.selectedVariantId}
                              onChange={(e) =>
                                updateRow(rowIdx, {
                                  selectedVariantId: e.target.value,
                                })
                              }
                              disabled={!row.selectedItemId}
                              className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer disabled:opacity-50"
                            >
                              {(linkedItem?.variants || []).map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.brandName}
                                </option>
                              ))}
                              <option value="__new__">
                                + Criar nova marca neste item...
                              </option>
                            </select>
                          </div>

                          <div className="md:col-span-2 space-y-1">
                            <Label className="text-[11px]">
                              Fator ({row.uCom} → {outUnit})
                            </Label>
                            <Input
                              type="number"
                              min="0.01"
                              step="any"
                              value={row.conversionFactor}
                              onChange={(e) =>
                                updateRow(rowIdx, {
                                  conversionFactor: e.target.value,
                                })
                              }
                              className="h-9 text-xs font-semibold"
                            />
                          </div>

                          {row.selectedVariantId === '__new__' && (
                            <div className="md:col-span-6 space-y-1">
                              <Label className="text-[11px]">
                                Nome da Nova Marca/Sub-item *
                              </Label>
                              <Input
                                value={row.newBrandName}
                                onChange={(e) =>
                                  updateRow(rowIdx, {
                                    newBrandName: e.target.value,
                                  })
                                }
                                placeholder="Ex: Stago, Cabtec, Medix..."
                                className="h-8 text-xs"
                              />
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                          <div className="md:col-span-4 space-y-1">
                            <Label className="text-[11px]">
                              Nome do Novo Item Pai *
                            </Label>
                            <Input
                              value={row.newItemName}
                              onChange={(e) =>
                                updateRow(rowIdx, {
                                  newItemName: e.target.value,
                                })
                              }
                              className="h-9 text-xs"
                            />
                          </div>
                          <div className="md:col-span-2 space-y-1">
                            <Label className="text-[11px]">Marca</Label>
                            <Input
                              value={row.newItemBrandName}
                              onChange={(e) =>
                                updateRow(rowIdx, {
                                  newItemBrandName: e.target.value,
                                })
                              }
                              className="h-9 text-xs"
                            />
                          </div>
                          <div className="md:col-span-2 space-y-1">
                            <Label className="text-[11px]">Categoria</Label>
                            <select
                              value={row.newItemCategoryId}
                              onChange={(e) =>
                                updateRow(rowIdx, {
                                  newItemCategoryId: e.target.value,
                                })
                              }
                              className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2 text-xs cursor-pointer"
                            >
                              <option value="">Sem categoria</option>
                              {categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="md:col-span-2 space-y-1">
                            <Label className="text-[11px]">Unid. Saída</Label>
                            <select
                              value={row.newItemUnit}
                              onChange={(e) =>
                                updateRow(rowIdx, {
                                  newItemUnit: e.target.value,
                                })
                              }
                              className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2 text-xs cursor-pointer"
                            >
                              {UNIT_OPTIONS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="md:col-span-2 space-y-1">
                            <Label className="text-[11px]">
                              Fator ({row.uCom} → {row.newItemUnit})
                            </Label>
                            <Input
                              type="number"
                              min="0.01"
                              step="any"
                              value={row.conversionFactor}
                              onChange={(e) =>
                                updateRow(rowIdx, {
                                  conversionFactor: e.target.value,
                                })
                              }
                              className="h-9 text-xs font-semibold"
                            />
                          </div>
                        </div>
                      )}

                      {/* Live Conversion Result Strip */}
                      <div className="rounded-md bg-primary/5 border border-primary/15 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span>
                          Entrada calculada:{' '}
                          <strong className="text-primary">
                            {row.qCom} {row.uCom} × {factorNum} = {convertedQty}{' '}
                            {outUnit}
                          </strong>
                        </span>
                        <span>
                          Custo unitário líquido real:{' '}
                          <strong className="text-emerald-700 dark:text-emerald-400">
                            {formatBRL(realUnitCost)} / {outUnit}
                          </strong>
                        </span>
                      </div>

                      {/* Lots & Expiration Section */}
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-on-surface-variant">
                            Lotes e Validades{' '}
                            {row.lots.length === 0
                              ? '(Item sem validade/lote na NF — opcional)'
                              : `(${row.lots.length} detectado${row.lots.length > 1 ? 's' : ''})`}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => addManualLot(rowIdx)}
                            className="h-6 px-2 text-[11px] text-primary gap-1 cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                            Informar Lote/Validade
                          </Button>
                        </div>

                        {row.lots.map((lot, lotIdx) => (
                          <div
                            key={lotIdx}
                            className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded-md bg-surface-container-lowest border border-outline/15 p-2.5"
                          >
                            <div className="sm:col-span-3 space-y-0.5">
                              <Label className="text-[10px] flex items-center gap-1">
                                Nº Lote
                                {lot.source === 'rastro' && (
                                  <span className="text-emerald-600 font-bold">
                                    (&lt;rastro&gt;)
                                  </span>
                                )}
                              </Label>
                              <Input
                                value={lot.batchNumber}
                                onChange={(e) =>
                                  updateRowLot(rowIdx, lotIdx, {
                                    batchNumber: e.target.value,
                                  })
                                }
                                placeholder="Ex: 275243"
                                className="h-8 text-xs font-mono bg-surface"
                              />
                            </div>
                            <div className="sm:col-span-2 space-y-0.5">
                              <Label className="text-[10px]">
                                Qtd ({row.uCom})
                              </Label>
                              <Input
                                type="number"
                                min="0.01"
                                step="any"
                                value={lot.quantity}
                                onChange={(e) =>
                                  updateRowLot(rowIdx, lotIdx, {
                                    quantity: Number(e.target.value),
                                  })
                                }
                                className="h-8 text-xs bg-surface"
                              />
                            </div>
                            <div className="sm:col-span-3 space-y-0.5">
                              <Label className="text-[10px]">Fabricação</Label>
                              <Input
                                type="date"
                                value={lot.manufacturedAt}
                                onChange={(e) =>
                                  updateRowLot(rowIdx, lotIdx, {
                                    manufacturedAt: e.target.value,
                                  })
                                }
                                className="h-8 text-xs bg-surface"
                              />
                            </div>
                            <div className="sm:col-span-3 space-y-0.5">
                              <Label className="text-[10px]">Validade</Label>
                              <Input
                                type="date"
                                value={lot.expirationDate}
                                onChange={(e) =>
                                  updateRowLot(rowIdx, lotIdx, {
                                    expirationDate: e.target.value,
                                  })
                                }
                                className="h-8 text-xs bg-surface"
                              />
                            </div>
                            <div className="sm:col-span-1 flex justify-end">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => removeLot(rowIdx, lotIdx)}
                                className="h-8 w-8 text-rose-600 cursor-pointer"
                                title="Remover lote"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-outline/15 bg-surface shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isImporting}
            className="cursor-pointer"
          >
            Cancelar
          </Button>
          {parseResult && !parseResult.alreadyImported && (
            <Button
              type="button"
              onClick={handleConfirmImport}
              disabled={isImporting || rows.length === 0}
              className="gap-1.5 cursor-pointer"
            >
              {isImporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Importando NF-e...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Confirmar Entrada da NF-e ({rows.length}{' '}
                  {rows.length === 1 ? 'item' : 'itens'})
                </>
              )}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

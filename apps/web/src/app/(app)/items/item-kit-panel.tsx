'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Item } from '@/http/get-items'
import { Loader2, PackageCheck, Plus, Save, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { fetchItemKitAction, updateItemKitAction } from './actions'

interface Props {
  item: Item
  allItems: Item[]
  canManage: boolean
  onSaved?: () => void
}

interface DraftComponent {
  componentItemId: string
  componentItemName: string
  unitOfMeasure: string
  unitCost: number
  quantity: number
}

function formatBRL(val: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(val)
}

export function ItemKitPanel({ item, allItems, canManage, onSaved }: Props) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [isKit, setIsKit] = useState(Boolean(item.isKit))
  const [components, setComponents] = useState<DraftComponent[]>([])

  const [selectedAddId, setSelectedAddId] = useState('')
  const [addQty, setAddQty] = useState('1')

  const loadKit = useCallback(async () => {
    setLoading(true)
    const res = await fetchItemKitAction(item.id)
    setLoading(false)
    if (res.success && res.data) {
      setIsKit(res.data.isKit)
      setComponents(
        res.data.components.map((c) => ({
          componentItemId: c.componentItemId,
          componentItemName: c.componentItemName,
          unitOfMeasure: c.unitOfMeasure,
          unitCost: c.unitCost,
          quantity: c.quantity,
        }))
      )
    } else if (res.message) {
      toast.error(res.message)
    }
  }, [item.id])

  useEffect(() => {
    loadKit()
  }, [loadKit])

  const availableItems = useMemo(() => {
    const usedIds = new Set(components.map((c) => c.componentItemId))
    return allItems.filter(
      (it) =>
        it.id !== item.id &&
        it.active !== false &&
        !it.isKit &&
        !usedIds.has(it.id)
    )
  }, [allItems, components, item.id])

  const estimatedTotal = useMemo(
    () => components.reduce((s, c) => s + c.unitCost * c.quantity, 0),
    [components]
  )

  function handleAddComponent() {
    if (!selectedAddId) {
      toast.error('Selecione um item componente.')
      return
    }
    const found = allItems.find((it) => it.id === selectedAddId)
    if (!found) return
    const qty = Math.max(1, Number.parseInt(addQty || '1', 10) || 1)
    setComponents((prev) => [
      ...prev,
      {
        componentItemId: found.id,
        componentItemName: found.name,
        unitOfMeasure: found.unitOfMeasure || 'UN',
        unitCost: found.value || 0,
        quantity: qty,
      },
    ])
    setSelectedAddId('')
    setAddQty('1')
  }

  async function handleSave() {
    if (isKit && components.length === 0) {
      toast.error('Adicione pelo menos 1 componente ao Kit/Combo.')
      return
    }
    setSaving(true)
    const res = await updateItemKitAction(item.id, {
      isKit,
      components: isKit
        ? components.map((c) => ({
            componentItemId: c.componentItemId,
            quantity: c.quantity,
          }))
        : [],
    })
    setSaving(false)
    if (res.success) {
      toast.success(
        isKit
          ? 'Composição do Kit/Combo salva com sucesso!'
          : 'Configuração de Kit/Combo removida.'
      )
      onSaved?.()
    } else {
      toast.error(res.message || 'Erro ao salvar composição do kit.')
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10 text-xs text-on-surface-variant gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        Carregando composição do kit...
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <label className="flex items-start gap-3 rounded-lg border border-outline/20 bg-surface-container-lowest p-3.5 cursor-pointer">
        <input
          type="checkbox"
          disabled={!canManage}
          checked={isKit}
          onChange={(e) => setIsKit(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-primary cursor-pointer"
        />
        <div className="space-y-0.5 text-xs">
          <p className="font-bold text-on-surface flex items-center gap-1.5">
            <PackageCheck className="h-4 w-4 text-primary" />
            Este item é um Kit / Combo
          </p>
          <p className="text-on-surface-variant leading-snug">
            Ao selecionar este item em uma movimentação de estoque, seus
            componentes serão expandidos automaticamente com sugestão de lote
            FEFO individual para cada item.
          </p>
        </div>
      </label>

      {isKit && (
        <div className="space-y-3">
          {canManage && (
            <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-7 space-y-1">
                <span className="text-[11px] font-semibold text-primary">
                  Adicionar Item Componente
                </span>
                <select
                  value={selectedAddId}
                  onChange={(e) => setSelectedAddId(e.target.value)}
                  className="h-9 w-full rounded-md border border-outline bg-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="">Selecione um item simples...</option>
                  {availableItems.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({it.unitOfMeasure || 'UN'}) —{' '}
                      {formatBRL(it.value || 0)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 space-y-1">
                <span className="text-[11px] font-semibold text-primary">
                  Qtd / Kit
                </span>
                <Input
                  type="number"
                  min={1}
                  value={addQty}
                  onChange={(e) => setAddQty(e.target.value)}
                  className="h-9 text-xs bg-surface"
                />
              </div>
              <div className="sm:col-span-3">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleAddComponent}
                  className="w-full h-9 gap-1.5 text-xs cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Incluir
                </Button>
              </div>
            </div>
          )}

          {components.length === 0 ? (
            <div className="rounded-lg border border-dashed border-outline/30 py-8 text-center text-xs text-on-surface-variant">
              Nenhum componente adicionado ainda.
            </div>
          ) : (
            <div className="rounded-lg border border-surface-container overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-container-highest text-on-surface text-[11px] uppercase">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Componente</th>
                    <th className="px-3 py-2 text-right font-semibold w-28">
                      Qtd. no Kit
                    </th>
                    <th className="px-3 py-2 text-right font-semibold">
                      Custo Unit.
                    </th>
                    <th className="px-3 py-2 text-right font-semibold">
                      Subtotal
                    </th>
                    {canManage && (
                      <th className="px-3 py-2 text-right font-semibold w-14">
                        Ação
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container">
                  {components.map((c) => (
                    <tr key={c.componentItemId}>
                      <td className="px-3 py-2 font-medium text-on-surface">
                        {c.componentItemName}{' '}
                        <span className="text-[10px] text-on-surface-variant">
                          ({c.unitOfMeasure})
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        {canManage ? (
                          <Input
                            type="number"
                            min={1}
                            value={c.quantity}
                            onChange={(e) => {
                              const nextQty = Math.max(
                                1,
                                Number.parseInt(e.target.value || '1', 10) || 1
                              )
                              setComponents((prev) =>
                                prev.map((row) =>
                                  row.componentItemId === c.componentItemId
                                    ? { ...row, quantity: nextQty }
                                    : row
                                )
                              )
                            }}
                            className="h-7 w-20 ml-auto text-right text-xs bg-surface"
                          />
                        ) : (
                          c.quantity
                        )}
                      </td>
                      <td className="px-3 py-2 text-right text-on-surface-variant">
                        {formatBRL(c.unitCost)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-on-surface">
                        {formatBRL(c.unitCost * c.quantity)}
                      </td>
                      {canManage && (
                        <td className="px-3 py-2 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() =>
                              setComponents((prev) =>
                                prev.filter(
                                  (r) => r.componentItemId !== c.componentItemId
                                )
                              )
                            }
                            className="h-7 w-7 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="px-3 py-2 bg-surface-container-lowest border-t border-surface-container flex justify-between text-xs font-bold">
                <span className="text-on-surface-variant">
                  Custo Estimado do Kit (1 un.)
                </span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  {formatBRL(estimatedTotal)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {canManage && (
        <div className="flex justify-end pt-2">
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            disabled={saving}
            className="gap-1.5 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Salvar Kit / Combo
          </Button>
        </div>
      )}
    </div>
  )
}

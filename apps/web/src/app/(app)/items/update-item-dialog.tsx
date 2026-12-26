'use client'

import { ItemImagePicker } from '@/components/item-image-picker'
import { getItemImageSrc } from '@/components/item-thumbnail'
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
import { DollarSign, Edit, Loader2, Plus, Tag } from 'lucide-react'
import { useActionState, useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  createCategoryAction,
  updateItemAction,
  updateItemImageAction,
} from './actions'

const UNIT_OF_MEASURE_OPTIONS = [
  { value: 'UN', label: 'UN — Unidade' },
  { value: 'CX', label: 'CX — Caixa' },
  { value: 'KIT', label: 'KIT — Kit' },
  { value: 'FR', label: 'FR — Frasco' },
  { value: 'PCT', label: 'PCT — Pacote' },
  { value: 'RL', label: 'RL — Rolo' },
  { value: 'ML', label: 'ML — Mililitro' },
  { value: 'L', label: 'L — Litro' },
]

interface Props {
  item: Item
  categories: Category[]
  onUpdated?: () => void
}

export function UpdateItemDialog({
  item,
  categories: initialCategories,
  onUpdated,
}: Props) {
  const [open, setOpen] = useState(false)
  const [categories, setCategories] = useState<Category[]>(initialCategories)
  const [selectedCategoryId, setSelectedCategoryId] = useState(
    item.categoryId || ''
  )
  const [newCategoryName, setNewCategoryName] = useState('')
  const [isCreatingCategory, setIsCreatingCategory] = useState(false)
  const [unitOfMeasure, setUnitOfMeasure] = useState(item.unitOfMeasure || 'UN')
  const [requiresExpiration, setRequiresExpiration] = useState(
    Boolean(item.requiresExpiration)
  )
  const [isActive, setIsActive] = useState(item.active !== false)
  const initialImageUrl = getItemImageSrc(
    item.id,
    item.hasImage,
    item.imageUpdatedAt
  )
  const [imagePreview, setImagePreview] = useState<string | null>(
    initialImageUrl
  )
  const [pendingImageData, setPendingImageData] = useState<
    string | null | undefined
  >(undefined)

  const [valueMask, setValueMask] = useState(
    item.value > 0
      ? new Intl.NumberFormat('pt-BR', {
          style: 'currency',
          currency: 'BRL',
        }).format(item.value)
      : ''
  )

  useEffect(() => {
    setSelectedCategoryId(item.categoryId || '')
    setUnitOfMeasure(item.unitOfMeasure || 'UN')
    setRequiresExpiration(Boolean(item.requiresExpiration))
    setIsActive(item.active !== false)
    setImagePreview(
      getItemImageSrc(item.id, item.hasImage, item.imageUpdatedAt)
    )
    setPendingImageData(undefined)
    setValueMask(
      item.value > 0
        ? new Intl.NumberFormat('pt-BR', {
            style: 'currency',
            currency: 'BRL',
          }).format(item.value)
        : ''
    )
  }, [item])

  const [state, formAction, isPending] = useActionState(
    async (
      _prevState: { success: boolean; message: string | null },
      formData: FormData
    ) => {
      formData.set('categoryId', selectedCategoryId)
      formData.set('value', valueMask)
      formData.set('unitOfMeasure', unitOfMeasure)
      formData.set('requiresExpiration', requiresExpiration ? 'true' : 'false')
      formData.set('active', isActive ? 'true' : 'false')
      const result = await updateItemAction(formData)
      if (result.success) {
        if (pendingImageData !== undefined) {
          const imgRes = await updateItemImageAction(item.id, pendingImageData)
          if (!imgRes.success) {
            toast.warning(
              imgRes.message ||
                'Dados salvos, mas houve erro ao atualizar a foto.'
            )
            setOpen(false)
            setNewCategoryName('')
            onUpdated?.()
            return result
          }
        }
        toast.success('Item atualizado com sucesso!')
        setOpen(false)
        setNewCategoryName('')
        setPendingImageData(undefined)
        onUpdated?.()
      } else if (result.message) {
        toast.error(result.message)
      }
      return result
    },
    { success: false, message: null }
  )

  async function handleAddCategory(e: React.MouseEvent | React.KeyboardEvent) {
    e.preventDefault()
    e.stopPropagation()

    const name = newCategoryName.trim()
    if (!name) {
      toast.error('Digite o nome da categoria.')
      return
    }

    setIsCreatingCategory(true)
    const result = await createCategoryAction(name)
    if (result.success && result.category) {
      setCategories((prev) => {
        if (prev.some((c) => c.id === result.category!.id)) return prev
        return [...prev, result.category!]
      })
      setSelectedCategoryId(result.category.id)
      setNewCategoryName('')
      toast.success(`Categoria "${result.category.name}" criada e selecionada!`)
    } else {
      toast.error(result.message || 'Erro ao criar categoria.')
    }
    setIsCreatingCategory(false)
  }

  function handleValueChange(rawInput: string) {
    const numericDigits = rawInput.replace(/\D/g, '')
    if (!numericDigits) {
      setValueMask('')
      return
    }
    const numericValue = Number(numericDigits) / 100
    setValueMask(
      new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }).format(numericValue)
    )
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 cursor-pointer"
          title="Editar item"
        >
          <Edit className="h-4 w-4" />
          <span className="sr-only">Editar</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl max-h-[92vh] !flex flex-col gap-0 !p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-outline/15 shrink-0">
          <DialogTitle>Editar Item do Catálogo</DialogTitle>
          <DialogDescription>
            Atualize os dados do item pai, unidade de saída e parâmetros de
            estoque mínimo/ideal.
          </DialogDescription>
        </DialogHeader>

        <form
          action={formAction}
          className="flex flex-col flex-1 min-h-0 overflow-hidden"
        >
          <input type="hidden" name="id" value={item.id} />

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="name">Nome do Item *</Label>
                <Input
                  id="name"
                  name="name"
                  required
                  defaultValue={item.name}
                  placeholder="Ex: Luvas de Procedimento"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="unitOfMeasure">Unid. de Saída</Label>
                <select
                  id="unitOfMeasure"
                  value={unitOfMeasure}
                  onChange={(e) => setUnitOfMeasure(e.target.value)}
                  className="border-outline bg-surface text-on-surface focus-visible:border-primary focus-visible:ring-primary h-10 w-full cursor-pointer rounded-md border px-2.5 text-sm focus-visible:ring-1 focus-visible:outline-none"
                >
                  {UNIT_OF_MEASURE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  {!UNIT_OF_MEASURE_OPTIONS.some(
                    (o) => o.value === unitOfMeasure
                  ) && <option value={unitOfMeasure}>{unitOfMeasure}</option>}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="categoryId" className="flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5 text-primary" />
                Categoria
              </Label>
              <select
                id="categoryId"
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                className="border-outline bg-surface text-on-surface focus-visible:border-primary focus-visible:ring-primary h-10 w-full cursor-pointer rounded-md border px-3 py-2 text-sm focus-visible:ring-1 focus-visible:outline-none"
              >
                <option value="">Nenhuma Categoria</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>

              <div className="pt-1">
                <Label className="text-[11px] text-on-surface-variant block mb-1">
                  Ou adicione uma nova categoria:
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleAddCategory(e)
                      }
                    }}
                    placeholder="Nome da nova categoria..."
                    className="h-9 text-xs flex-1 bg-surface-container-lowest"
                    disabled={isCreatingCategory}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddCategory}
                    disabled={isCreatingCategory || !newCategoryName.trim()}
                    className="h-9 px-3 gap-1 text-xs cursor-pointer shrink-0 border-primary/40 hover:bg-primary/10 text-primary"
                    title="Criar Categoria"
                  >
                    {isCreatingCategory ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Criar
                  </Button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="value" className="flex items-center gap-1.5">
                  <DollarSign className="h-3.5 w-3.5 text-emerald-600" />
                  Custo Ref. Unitário (R$)
                </Label>
                <Input
                  id="value"
                  name="value"
                  value={valueMask}
                  onChange={(e) => handleValueChange(e.target.value)}
                  placeholder="R$ 0,00"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="quantity">Estoque Inicial (Legado)</Label>
                <Input
                  id="quantity"
                  name="quantity"
                  type="number"
                  min="0"
                  defaultValue={item.quantity}
                  placeholder="Ex: 50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="minQuantity">Estoque Mínimo</Label>
                <Input
                  id="minQuantity"
                  name="minQuantity"
                  type="number"
                  min="0"
                  defaultValue={item.minQuantity ?? ''}
                  placeholder="Ex: 10"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="idealQuantity">Estoque Ideal</Label>
                <Input
                  id="idealQuantity"
                  name="idealQuantity"
                  type="number"
                  min="0"
                  defaultValue={item.idealQuantity ?? ''}
                  placeholder="Ex: 50"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-md border border-outline/20 px-3.5 py-2.5 bg-surface-container-lowest">
              <div>
                <p className="text-xs font-semibold text-on-surface">
                  Controla Validade / Lotes Perecíveis
                </p>
                <p className="text-[11px] text-on-surface-variant">
                  Destaca alerta para reagentes e insumos com data de
                  vencimento.
                </p>
              </div>
              <input
                id="requiresExpiration"
                type="checkbox"
                checked={requiresExpiration}
                onChange={(e) => setRequiresExpiration(e.target.checked)}
                className="h-4 w-4 accent-primary cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between gap-4 rounded-md border border-outline/20 px-3.5 py-2.5 bg-surface-container-lowest">
              <div>
                <p className="text-xs font-semibold text-on-surface">
                  Item Ativo no Catálogo e Relatórios
                </p>
                <p className="text-[11px] text-on-surface-variant">
                  Itens inativos ficam ocultos por padrão em relatórios e
                  alertas de estoque.
                </p>
              </div>
              <input
                id="itemActive"
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-primary cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="description">Descrição (Opcional)</Label>
              <Input
                id="description"
                name="description"
                defaultValue={item.description || ''}
                placeholder="Ex: Caixa com 100 unidades"
              />
            </div>

            <ItemImagePicker
              previewUrl={imagePreview}
              onChange={(next) => {
                setImagePreview(next)
                setPendingImageData(next)
              }}
              disabled={isPending}
            />

            {state.message && !state.success && (
              <div className="bg-error-container text-on-error-container rounded-md p-3 text-sm">
                {state.message}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 px-6 py-4 border-t border-outline/15 bg-surface shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              className="bg-transparent text-on-surface hover:bg-surface-container cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isPending}
              className="cursor-pointer"
            >
              {isPending ? 'Salvando...' : 'Salvar Alterações'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

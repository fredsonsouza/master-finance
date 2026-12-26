'use client'

import { ItemImagePicker } from '@/components/item-image-picker'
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
import { DollarSign, Layers, Loader2, Plus, Tag } from 'lucide-react'
import { useActionState, useState } from 'react'
import { toast } from 'sonner'
import { createCategoryAction, createItemAction } from './actions'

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
  categories: Category[]
}

export function CreateItemDialog({ categories: initialCategories }: Props) {
  const [open, setOpen] = useState(false)
  const [categories, setCategories] = useState<Category[]>(initialCategories)
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [newCategoryName, setNewCategoryName] = useState('')
  const [isCreatingCategory, setIsCreatingCategory] = useState(false)
  const [valueMask, setValueMask] = useState('')
  const [unitOfMeasure, setUnitOfMeasure] = useState('UN')
  const [requiresExpiration, setRequiresExpiration] = useState(false)
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null)

  const [_state, formAction, isPending] = useActionState(
    async (
      _prevState: { success: boolean; message: string | null },
      formData: FormData
    ) => {
      formData.set('categoryId', selectedCategoryId)
      formData.set('value', valueMask)
      formData.set('unitOfMeasure', unitOfMeasure)
      formData.set('requiresExpiration', requiresExpiration ? 'true' : 'false')
      if (imageDataUrl) {
        formData.set('imageDataUrl', imageDataUrl)
      }
      const result = await createItemAction(formData)
      if (result.success) {
        if (result.message) {
          toast.warning(result.message)
        } else {
          toast.success('Item adicionado ao catálogo com sucesso!')
        }
        setOpen(false)
        setSelectedCategoryId('')
        setNewCategoryName('')
        setValueMask('')
        setUnitOfMeasure('UN')
        setRequiresExpiration(false)
        setImageDataUrl(null)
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
        <Button className="gap-2 cursor-pointer">
          <Plus className="h-4 w-4" />
          Novo Item
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl max-h-[92vh] !flex flex-col gap-0 !p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-outline/15 shrink-0">
          <DialogTitle>Adicionar Item Pai ao Catálogo</DialogTitle>
          <DialogDescription>
            Cadastre o produto genérico (item pai), seus níveis de estoque e a
            marca/sub-item inicial.
          </DialogDescription>
        </DialogHeader>

        <form
          action={formAction}
          className="flex flex-col flex-1 min-h-0 overflow-hidden"
        >
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="name">Nome do Item Pai *</Label>
                <Input
                  id="name"
                  name="name"
                  required
                  placeholder="Ex: Luva Nitrílica M, STA Neoptimal"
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
                </select>
              </div>
            </div>

            {/* Category selection and inline quick creation */}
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="value" className="flex items-center gap-1.5">
                  <DollarSign className="h-3.5 w-3.5 text-emerald-600" />
                  Custo Ref. (R$)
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
                <Label htmlFor="minQuantity">Estoque Mínimo</Label>
                <Input
                  id="minQuantity"
                  name="minQuantity"
                  type="number"
                  min="0"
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
                  placeholder="Ex: 50"
                />
              </div>
            </div>

            {/* Sub-item / Brand Initial Section */}
            <div className="rounded-lg border border-outline/20 bg-surface-container-lowest p-3.5 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-primary uppercase tracking-wide">
                <Layers className="h-3.5 w-3.5" />
                Marca / Sub-item Inicial (Opcional)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1 sm:col-span-1">
                  <Label htmlFor="initialBrandName" className="text-xs">
                    Marca / Fabricante
                  </Label>
                  <Input
                    id="initialBrandName"
                    name="initialBrandName"
                    placeholder="Padrão (ex: Medix)"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-1">
                  <Label htmlFor="initialEan" className="text-xs">
                    Código de Barras (EAN)
                  </Label>
                  <Input
                    id="initialEan"
                    name="initialEan"
                    placeholder="Ex: 7891234567890"
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1 sm:col-span-1">
                  <Label htmlFor="initialSku" className="text-xs">
                    Código Interno / SKU
                  </Label>
                  <Input
                    id="initialSku"
                    name="initialSku"
                    placeholder="Ex: REF-001"
                    className="h-9 text-xs font-mono"
                  />
                </div>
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

            <div className="space-y-1.5">
              <Label htmlFor="description">Descrição (Opcional)</Label>
              <Input
                id="description"
                name="description"
                placeholder="Ex: Embalagem de saída unitária ou detalhes técnicos"
              />
            </div>

            <ItemImagePicker
              previewUrl={imageDataUrl}
              onChange={setImageDataUrl}
              disabled={isPending}
            />
          </div>

          <div className="flex justify-end gap-2 px-6 py-4 border-t border-outline/15 bg-surface shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isPending}
              className="cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isPending}
              className="cursor-pointer"
            >
              {isPending ? 'Salvando...' : 'Salvar Item'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

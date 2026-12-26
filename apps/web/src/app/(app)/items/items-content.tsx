'use client'

import { ItemThumbnail } from '@/components/item-thumbnail'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { Category } from '@/http/get-categories'
import type { Item, ItemPagination } from '@/http/get-items'
import type { Unit } from '@/http/get-units'
import type { PartnerSummary, SupplierSummary } from '@/http/stock-inventory'
import {
  Building,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Handshake,
  Loader2,
  Package,
  Power,
  Search,
  Tag,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { fetchItemsAction, toggleItemActiveAction } from './actions'
import { ItemVariantsLotsDialog } from './item-variants-lots-dialog'
import { PartnersPanel } from './partners-panel'
import { SuppliersPanel } from './suppliers-panel'
import { UpdateItemDialog } from './update-item-dialog'

interface Props {
  initialItems: Item[]
  allItems?: Item[]
  initialPagination: ItemPagination
  categories: Category[]
  units: Unit[]
  initialSuppliers: SupplierSummary[]
  initialPartners: PartnerSummary[]
  canManage: boolean
}

export function ItemsContent({
  initialItems,
  allItems = initialItems,
  initialPagination,
  categories,
  units,
  initialSuppliers,
  initialPartners,
  canManage,
}: Props) {
  const [activeTab, setActiveTab] = useState<
    'catalog' | 'suppliers' | 'partners'
  >('catalog')
  const [items, setItems] = useState<Item[]>(initialItems)
  const [pagination, setPagination] =
    useState<ItemPagination>(initialPagination)

  const [searchInput, setSearchInput] = useState('')
  const [activeSearch, setActiveSearch] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  async function loadPage(
    page: number,
    search = activeSearch,
    categoryId = selectedCategoryId,
    includeInactive = showInactive
  ) {
    setIsLoading(true)
    const res = await fetchItemsAction({
      page,
      perPage: pagination.perPage || 20,
      search: search || undefined,
      categoryId: categoryId || undefined,
      active: includeInactive ? 'all' : 'true',
    })

    if (res.success && res.data) {
      setItems(res.data.items)
      setPagination(res.data.pagination)
    } else {
      toast.error(res.message || 'Erro ao carregar itens do catálogo.')
    }
    setIsLoading(false)
  }

  async function handleToggleActive(item: Item) {
    const nextActive = item.active === false
    setTogglingId(item.id)
    const res = await toggleItemActiveAction(item.id, nextActive)
    setTogglingId(null)
    if (res.success) {
      toast.success(
        nextActive
          ? `Item "${item.name}" reativado com sucesso.`
          : `Item "${item.name}" desativado com sucesso.`
      )
      await loadPage(pagination.page)
    } else {
      toast.error(res.message || 'Erro ao alterar status do item.')
    }
  }

  async function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault()
    setActiveSearch(searchInput.trim())
    await loadPage(1, searchInput.trim(), selectedCategoryId)
  }

  async function handleCategoryChange(categoryId: string) {
    setSelectedCategoryId(categoryId)
    await loadPage(1, activeSearch, categoryId)
  }

  async function handleClearFilters() {
    setSearchInput('')
    setActiveSearch('')
    setSelectedCategoryId('')
    await loadPage(1, '', '', showInactive)
  }

  return (
    <div className="space-y-6">
      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-outline/15 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'catalog'
              ? 'bg-primary text-on-primary shadow-xs'
              : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Package className="h-4 w-4" />
          Catálogo de Itens ({pagination.totalCount})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('suppliers')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'suppliers'
              ? 'bg-primary text-on-primary shadow-xs'
              : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Building className="h-4 w-4" />
          Fornecedores & Compras ({initialSuppliers.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('partners')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'partners'
              ? 'bg-primary text-on-primary shadow-xs'
              : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Handshake className="h-4 w-4" />
          Conveniados ({initialPartners.length})
        </button>
      </div>

      {activeTab === 'suppliers' ? (
        <SuppliersPanel
          initialSuppliers={initialSuppliers}
          canManage={canManage}
        />
      ) : activeTab === 'partners' ? (
        <PartnersPanel initialPartners={initialPartners} />
      ) : (
        <>
          {/* Search and Filters Control Bar */}
          <Card className="border-surface-container bg-surface shadow-sm">
            <CardContent className="p-4">
              <form
                onSubmit={handleSearchSubmit}
                className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4"
              >
                {/* Search Input */}
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
                  <Input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Buscar por nome do item, marca, EAN ou SKU..."
                    className="pl-9 h-10 text-sm bg-surface-container-lowest focus:ring-primary"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => setSearchInput('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Category Filter Dropdown */}
                <div className="flex items-center gap-2 shrink-0">
                  <Tag className="h-4 w-4 text-primary hidden sm:block" />
                  <select
                    value={selectedCategoryId}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className="h-10 rounded-md border border-outline bg-surface text-on-surface px-3 text-xs font-medium focus:ring-1 focus:ring-primary cursor-pointer w-full md:w-56"
                  >
                    <option value="">Todas as Categorias</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs font-medium text-on-surface-variant cursor-pointer shrink-0 whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={showInactive}
                    onChange={(e) => {
                      const next = e.target.checked
                      setShowInactive(next)
                      loadPage(1, activeSearch, selectedCategoryId, next)
                    }}
                    className="h-4 w-4 accent-primary cursor-pointer"
                  />
                  Mostrar inativos
                </label>

                {/* Action Buttons */}
                <div className="flex items-center gap-2">
                  <Button
                    type="submit"
                    disabled={isLoading}
                    className="h-10 text-xs font-semibold px-4 cursor-pointer gap-1.5"
                  >
                    {isLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                    Buscar
                  </Button>

                  {(activeSearch || selectedCategoryId || searchInput) && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleClearFilters}
                      disabled={isLoading}
                      className="h-10 text-xs font-medium px-3 cursor-pointer gap-1 text-on-surface-variant hover:text-on-surface"
                    >
                      Limpar
                    </Button>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Main Items Table */}
          <Card className="border-surface-container shadow-sm">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3">
              <CardTitle className="text-lg font-bold text-primary">
                Itens Cadastrados
              </CardTitle>

              {pagination.totalCount > 0 && (
                <div className="text-xs text-on-surface-variant font-medium">
                  Exibindo{' '}
                  <span className="font-bold text-on-surface">
                    {items.length}
                  </span>{' '}
                  de{' '}
                  <span className="font-bold text-on-surface">
                    {pagination.totalCount}
                  </span>{' '}
                  itens
                </div>
              )}
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex items-center justify-center py-12 text-on-surface-variant gap-2 text-sm">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  Carregando catálogo de itens...
                </div>
              ) : items.length === 0 ? (
                <div className="text-on-surface-variant py-10 text-center text-sm space-y-2">
                  <p>
                    Nenhum item encontrado no catálogo com os filtros aplicados.
                  </p>
                  {(activeSearch || selectedCategoryId) && (
                    <Button
                      variant="ghost"
                      onClick={handleClearFilters}
                      className="text-xs text-primary underline cursor-pointer"
                    >
                      Limpar filtros de pesquisa
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="relative overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-surface-container-highest text-on-surface text-xs uppercase">
                        <tr>
                          <th className="px-5 py-3 font-semibold">
                            Item Pai / Marcas
                          </th>
                          <th className="px-4 py-3 font-semibold">Categoria</th>
                          <th className="px-4 py-3 font-semibold">
                            Unid. / Mín.
                          </th>
                          <th className="px-4 py-3 text-right font-semibold">
                            Custo Ref.
                          </th>
                          <th className="px-4 py-3 text-right font-semibold">
                            Ações
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-surface-container divide-y">
                        {items.map((item) => {
                          const brandPreview = (item.variants || [])
                            .map((v) => v.brandName)
                            .slice(0, 3)
                            .join(', ')
                          const extraBrands = Math.max(
                            0,
                            (item.variants?.length ?? 0) - 3
                          )

                          return (
                            <tr
                              key={item.id}
                              className={`hover:bg-surface-container-lowest transition-colors ${
                                item.active === false ? 'opacity-60' : ''
                              }`}
                            >
                              <td className="px-5 py-3.5">
                                <div className="flex items-start gap-3">
                                  <ItemThumbnail
                                    itemId={item.id}
                                    itemName={item.name}
                                    hasImage={item.hasImage}
                                    imageUpdatedAt={item.imageUpdatedAt}
                                    size="md"
                                    allowLightbox
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-semibold text-on-surface">
                                        {item.name}
                                      </span>
                                      {item.active === false && (
                                        <span className="inline-flex items-center rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30 px-2 py-0.5 text-[10px] font-bold">
                                          Inativo
                                        </span>
                                      )}
                                      {item.isKit && (
                                        <span className="inline-flex items-center rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 px-2 py-0.5 text-[10px] font-bold">
                                          Kit / Combo
                                        </span>
                                      )}
                                      {item.requiresExpiration && (
                                        <span
                                          className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 px-2 py-0.5 text-[10px] font-semibold"
                                          title="Item perecível — controla data de validade"
                                        >
                                          <CalendarClock className="h-3 w-3" />
                                          Validade
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-xs text-on-surface-variant mt-0.5 flex flex-wrap items-center gap-x-2">
                                      {brandPreview && (
                                        <span>
                                          Marcas:{' '}
                                          <strong className="font-medium text-on-surface">
                                            {brandPreview}
                                            {extraBrands > 0
                                              ? ` +${extraBrands}`
                                              : ''}
                                          </strong>
                                        </span>
                                      )}
                                      {item.description && (
                                        <span className="truncate max-w-md opacity-80">
                                          • {item.description}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3.5">
                                {item.category?.name ? (
                                  <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                                    {item.category.name}
                                  </span>
                                ) : (
                                  <span className="text-on-surface-variant text-xs italic">
                                    Sem Categoria
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3.5 text-xs">
                                <div className="flex items-center gap-1.5">
                                  <span className="rounded bg-surface-container px-1.5 py-0.5 font-mono font-bold text-on-surface">
                                    {item.unitOfMeasure || 'UN'}
                                  </span>
                                  {item.minQuantity !== null &&
                                    item.minQuantity !== undefined && (
                                      <span className="text-on-surface-variant">
                                        Mín: <strong>{item.minQuantity}</strong>
                                      </span>
                                    )}
                                  {item.idealQuantity !== null &&
                                    item.idealQuantity !== undefined && (
                                      <span className="text-on-surface-variant">
                                        / Ideal:{' '}
                                        <strong>{item.idealQuantity}</strong>
                                      </span>
                                    )}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 text-right font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                {item.value > 0
                                  ? new Intl.NumberFormat('pt-BR', {
                                      style: 'currency',
                                      currency: 'BRL',
                                    }).format(item.value)
                                  : 'R$ 0,00'}
                              </td>
                              <td className="px-4 py-3.5 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <ItemVariantsLotsDialog
                                    item={item}
                                    allItems={allItems}
                                    units={units}
                                    canManage={canManage}
                                    onChanged={() => loadPage(pagination.page)}
                                  />
                                  <ItemVariantsLotsDialog
                                    item={item}
                                    allItems={allItems}
                                    units={units}
                                    canManage={canManage}
                                    initialTab="history"
                                    triggerVariant="history-icon"
                                    onChanged={() => loadPage(pagination.page)}
                                  />
                                  {canManage && (
                                    <>
                                      <UpdateItemDialog
                                        item={item}
                                        categories={categories}
                                        onUpdated={() =>
                                          loadPage(pagination.page)
                                        }
                                      />
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        disabled={togglingId === item.id}
                                        onClick={() => handleToggleActive(item)}
                                        className={`h-8 w-8 cursor-pointer ${
                                          item.active === false
                                            ? 'text-emerald-600 hover:bg-emerald-500/10'
                                            : 'text-on-surface-variant hover:text-rose-600 hover:bg-rose-500/10'
                                        }`}
                                        title={
                                          item.active === false
                                            ? 'Reativar item'
                                            : 'Desativar item'
                                        }
                                      >
                                        {togglingId === item.id ? (
                                          <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                          <Power className="h-4 w-4" />
                                        )}
                                      </Button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* PAGINATION CONTROLS */}
                  {pagination.totalPages > 1 && (
                    <div className="flex items-center justify-between pt-4 border-t border-outline/20 text-xs">
                      <div className="text-on-surface-variant font-medium">
                        Página{' '}
                        <span className="font-bold text-on-surface">
                          {pagination.page}
                        </span>{' '}
                        de{' '}
                        <span className="font-bold text-on-surface">
                          {pagination.totalPages}
                        </span>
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
                            pagination.page >= pagination.totalPages ||
                            isLoading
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
        </>
      )}
    </div>
  )
}

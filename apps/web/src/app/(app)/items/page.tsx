import { auth } from '@/auth/auth'
import { type Category, getCategories } from '@/http/get-categories'
import { type Item, getAllItems, getItems } from '@/http/get-items'
import { type Unit, getUnits } from '@/http/get-units'
import {
  type PartnerSummary,
  type SupplierSummary,
  getPartners,
  getSuppliers,
} from '@/http/stock-inventory'
import {
  getDefaultHomeRoute,
  hasAnyPermission,
  hasPermission,
} from '@/lib/permissions'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { CreateItemDialog } from './create-item-dialog'
import { ItemsContent } from './items-content'

export const metadata: Metadata = {
  title: 'Catálogo, Fornecedores e Conveniados - Master Admin',
  description:
    'Gerencie itens pai, marcas/sub-itens, lotes FEFO, fornecedores (CNPJ) e conveniados.',
}

export default async function ItemsPage() {
  const { user, token } = await auth()

  if (!hasAnyPermission(user, ['transactions:manage', 'items:manage'])) {
    redirect(getDefaultHomeRoute(user))
  }

  const canManage = hasPermission(user, 'items:manage')
  const hasAllUnits = hasPermission(user, 'scope:all_units')

  let items: Item[] = []
  let allItems: Item[] = []
  let pagination = { page: 1, perPage: 20, totalCount: 0, totalPages: 1 }
  let categories: Category[] = []
  let units: Unit[] = []
  let suppliers: SupplierSummary[] = []
  let partners: PartnerSummary[] = []

  try {
    const [
      itemsRes,
      allItemsList,
      categoriesRes,
      unitsRes,
      suppliersRes,
      partnersRes,
    ] = await Promise.all([
      getItems(token, { page: 1, perPage: 20, active: 'true' }).catch(() => ({
        items: [],
        pagination: { page: 1, perPage: 20, totalCount: 0, totalPages: 1 },
      })),
      getAllItems(token).catch(() => []),
      getCategories(token).catch(() => ({ categories: [] })),
      hasAllUnits
        ? getUnits(token).catch(() => ({ units: [] }))
        : Promise.resolve({
            units: user.unit
              ? [
                  {
                    id: user.unit.id,
                    name: user.unit.name,
                    createdAt: '',
                    updatedAt: '',
                  },
                ]
              : [],
          }),
      getSuppliers(token).catch(() => ({ suppliers: [] })),
      getPartners(token).catch(() => ({ partners: [] })),
    ])

    items = itemsRes.items
    allItems = allItemsList
    pagination = itemsRes.pagination
    categories = categoriesRes.categories
    units = unitsRes.units
    suppliers = suppliersRes.suppliers
    partners = partnersRes.partners
  } catch (err) {
    console.error('Error loading items page data:', err)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-primary text-3xl font-bold">
            Catálogo & Cadastros do Estoque
          </h1>
          <p className="text-on-surface-variant">
            Gerencie itens pai, marcas/sub-itens, lotes FEFO, fornecedores
            (CNPJ) e conveniados.
          </p>
        </div>
        {canManage && <CreateItemDialog categories={categories} />}
      </div>

      <ItemsContent
        initialItems={items}
        allItems={allItems}
        initialPagination={pagination}
        categories={categories}
        units={units}
        initialSuppliers={suppliers}
        initialPartners={partners}
        canManage={canManage}
      />
    </div>
  )
}

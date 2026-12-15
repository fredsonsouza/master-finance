import { auth } from '@/auth/auth'
import { type Category, getCategories } from '@/http/get-categories'
import { type Item, getItems } from '@/http/get-items'
import { type Unit, getUnits } from '@/http/get-units'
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
  title: 'Catálogo de Itens - Master Admin',
  description:
    'Gerencie os itens pai, marcas/sub-itens, códigos EAN e lotes FEFO do catálogo.',
}

export default async function ItemsPage() {
  const { user, token } = await auth()

  if (!hasAnyPermission(user, ['transactions:manage', 'items:manage'])) {
    redirect(getDefaultHomeRoute(user))
  }

  const canManage = hasPermission(user, 'items:manage')
  const hasAllUnits = hasPermission(user, 'scope:all_units')

  let items: Item[] = []
  let pagination = { page: 1, perPage: 20, totalCount: 0, totalPages: 1 }
  let categories: Category[] = []
  let units: Unit[] = []

  try {
    const [itemsRes, categoriesRes, unitsRes] = await Promise.all([
      getItems(token, { page: 1, perPage: 20 }).catch(() => ({
        items: [],
        pagination: { page: 1, perPage: 20, totalCount: 0, totalPages: 1 },
      })),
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
    ])

    items = itemsRes.items
    pagination = itemsRes.pagination
    categories = categoriesRes.categories
    units = unitsRes.units
  } catch (err) {
    console.error('Error loading items page data:', err)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-primary text-3xl font-bold">
            Catálogo
          </h1>
          <p className="text-on-surface-variant">
            Gerencie itens pai, marcas/sub-itens (EAN/SKU), parâmetros de
            estoque e lotes FEFO.
          </p>
        </div>
        {canManage && <CreateItemDialog categories={categories} />}
      </div>

      <ItemsContent
        initialItems={items}
        initialPagination={pagination}
        categories={categories}
        units={units}
        canManage={canManage}
      />
    </div>
  )
}

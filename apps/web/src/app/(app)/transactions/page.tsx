import { auth } from '@/auth/auth'
import { type Category, getCategories } from '@/http/get-categories'
import { type Item, getAllItems } from '@/http/get-items'
import { type Sector, getSectors } from '@/http/get-sectors'
import { type Unit, getUnits } from '@/http/get-units'
import {
  type PartnerSummary,
  type StockMovement,
  type StockMovementPagination,
  type StockRequesterInternalUser,
  type StockRequesterThirdParty,
  getPartners,
  getStockMovements,
  getStockRequesters,
} from '@/http/stock-inventory'
import { getDefaultHomeRoute, hasPermission } from '@/lib/permissions'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { TransactionsContent } from './transactions-content'

export const metadata: Metadata = {
  title: 'Movimentações de Estoque - Master Admin',
  description:
    'Controle agrupado de entradas, importação NF-e XML, saídas FEFO, vendas a conveniados e comprovantes.',
}

export default async function TransactionsPage() {
  const { user, token } = await auth()

  if (!hasPermission(user, 'transactions:manage')) {
    redirect(getDefaultHomeRoute(user))
  }

  const hasAllUnits = hasPermission(user, 'scope:all_units')

  let movements: StockMovement[] = []
  let pagination: StockMovementPagination = {
    page: 1,
    perPage: 20,
    totalCount: 0,
    totalPages: 1,
  }
  let items: Item[] = []
  let categories: Category[] = []
  let sectors: Sector[] = []
  let units: Unit[] = []
  let thirdParties: StockRequesterThirdParty[] = []
  let internalUsers: StockRequesterInternalUser[] = []
  let partners: PartnerSummary[] = []

  try {
    const [
      movRes,
      allItemsList,
      categoriesRes,
      sectorsRes,
      unitsRes,
      requestersRes,
      partnersRes,
    ] = await Promise.all([
      getStockMovements(token, { page: 1, perPage: 20 }).catch(() => ({
        movements: [],
        pagination: { page: 1, perPage: 20, totalCount: 0, totalPages: 1 },
      })),
      getAllItems(token).catch(() => []),
      getCategories(token).catch(() => ({ categories: [] })),
      getSectors(token).catch(() => ({ sectors: [] })),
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
      getStockRequesters(token).catch(() => ({
        thirdParties: [],
        internalUsers: [],
      })),
      getPartners(token).catch(() => ({ partners: [] })),
    ])

    movements = movRes.movements || []
    pagination = movRes.pagination || {
      page: 1,
      perPage: 20,
      totalCount: movements.length,
      totalPages: 1,
    }
    items = allItemsList || []
    categories = categoriesRes.categories || []
    sectors = sectorsRes.sectors || []
    units = unitsRes.units || []
    thirdParties = requestersRes.thirdParties || []
    internalUsers = requestersRes.internalUsers || []
    partners = partnersRes.partners || []
  } catch (err) {
    console.error('Error loading transactions page data:', err)
  }

  return (
    <TransactionsContent
      initialMovements={movements}
      initialPagination={pagination}
      items={items}
      categories={categories}
      sectors={sectors}
      units={units}
      initialThirdParties={thirdParties}
      initialInternalUsers={internalUsers}
      initialPartners={partners}
    />
  )
}

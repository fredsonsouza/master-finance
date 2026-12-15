import { auth } from '@/auth/auth'
import { type Category, getCategories } from '@/http/get-categories'
import { type Item, getAllItems } from '@/http/get-items'
import { type Unit, getUnits } from '@/http/get-units'
import {
  type StockExpirationAuditResponse,
  type StockLevelsAuditResponse,
  getStockExpirationAudit,
  getStockLevelsAudit,
} from '@/http/stock-inventory'
import {
  getDefaultHomeRoute,
  hasAnyPermission,
  hasPermission,
} from '@/lib/permissions'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { StockAuditContent } from './stock-audit-content'

export const metadata: Metadata = {
  title: 'Validades & Níveis de Estoque - Master Admin',
  description:
    'Conferência de validades e lotes (FEFO) com checklist imprimível e controle de estoque mínimo/ideal.',
}

export default async function StockAuditPage() {
  const { user, token } = await auth()

  if (
    !hasAnyPermission(user, [
      'transactions:manage',
      'items:manage',
      'reports:view',
    ])
  ) {
    redirect(getDefaultHomeRoute(user))
  }

  const hasAllUnits = hasPermission(user, 'scope:all_units')

  let expData: StockExpirationAuditResponse = {
    summary: {
      expiredCount: 0,
      expiring30Count: 0,
      expiring60Count: 0,
      okCount: 0,
      noExpirationCount: 0,
      totalQuantity: 0,
      totalValue: 0,
      atRiskValue: 0,
    },
    batches: [],
  }
  let levelsData: StockLevelsAuditResponse = {
    summary: {
      belowMinCount: 0,
      belowIdealCount: 0,
      okCount: 0,
      unconfiguredCount: 0,
    },
    items: [],
  }
  let categories: Category[] = []
  let items: Item[] = []
  let units: Unit[] = []

  try {
    const [expRes, lvlRes, catRes, allItems, unitsRes] = await Promise.all([
      getStockExpirationAudit(token).catch(() => expData),
      getStockLevelsAudit(token).catch(() => levelsData),
      getCategories(token).catch(() => ({ categories: [] })),
      getAllItems(token).catch(() => []),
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

    expData = expRes
    levelsData = lvlRes
    categories = catRes.categories
    items = allItems
    units = unitsRes.units
  } catch (err) {
    console.error('Error loading stock audit page:', err)
  }

  return (
    <StockAuditContent
      initialExpirationData={expData}
      initialLevelsData={levelsData}
      categories={categories}
      items={items}
      units={units}
    />
  )
}

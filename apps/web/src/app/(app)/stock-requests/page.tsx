import { auth } from '@/auth/auth'
import {
  type GetStockRequestsResponse,
  type StockRequestCatalogResponse,
  getStockRequestCatalog,
  getStockRequests,
} from '@/http/stock-inventory'
import { hasPermission } from '@/lib/permissions'
import type { Metadata } from 'next'
import { StockRequestsContent } from './stock-requests-content'

export const metadata: Metadata = {
  title: 'Solicitações de Materiais - Master Admin',
  description:
    'Solicitações digitais de insumos ao Estoque com liberação automática FEFO e confirmação eletrônica de recebimento.',
}

export default async function StockRequestsPage() {
  const { user, token } = await auth()
  const canManageStock = hasPermission(user, 'transactions:manage')

  let initialData: GetStockRequestsResponse = {
    summary: {
      pendingCount: 0,
      deliveredCount: 0,
      receivedCount: 0,
      rejectedCount: 0,
    },
    requests: [],
    pagination: { page: 1, perPage: 20, totalCount: 0, totalPages: 1 },
  }

  let catalog: StockRequestCatalogResponse = {
    items: [],
    sectors: [],
    units: [],
  }

  try {
    const [reqRes, catRes] = await Promise.all([
      getStockRequests(token, { page: 1, perPage: 20 }).catch(
        () => initialData
      ),
      getStockRequestCatalog(token).catch(() => catalog),
    ])
    initialData = reqRes
    catalog = catRes
  } catch (err) {
    console.error('Error loading stock requests page:', err)
  }

  return (
    <StockRequestsContent
      initialData={initialData}
      catalog={catalog}
      currentUserId={user.id}
      canManageStock={canManageStock}
    />
  )
}

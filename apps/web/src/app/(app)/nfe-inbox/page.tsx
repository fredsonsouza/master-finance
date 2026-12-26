import { auth } from '@/auth/auth'
import { type Category, getCategories } from '@/http/get-categories'
import { type Item, getItems } from '@/http/get-items'
import { type Unit, getUnits } from '@/http/get-units'
import {
  type FiscalCertificateItem,
  type SefazInboxResponse,
  type SefazTagItem,
  getSefazCertificates,
  getSefazInbox,
  getSefazTags,
} from '@/http/sefaz'
import {
  getDefaultHomeRoute,
  hasAnyPermission,
  hasPermission,
} from '@/lib/permissions'
import { redirect } from 'next/navigation'
import { NfeInboxContent } from './nfe-inbox-content'

export default async function NfeInboxPage() {
  const { token, user } = await auth()

  if (
    !hasAnyPermission(user, [
      'sefaz:inbox',
      'sefaz:manage',
      'transactions:manage',
    ])
  ) {
    redirect(getDefaultHomeRoute(user))
  }

  let certificates: FiscalCertificateItem[] = []
  let tags: SefazTagItem[] = []
  let inbox: SefazInboxResponse = {
    summary: {
      readyCount: 0,
      pendingXmlCount: 0,
      importedCount: 0,
      discardedCount: 0,
      cancelledCount: 0,
      totalCount: 0,
    },
    pagination: { page: 1, perPage: 25, totalCount: 0, totalPages: 1 },
    documents: [],
  }
  let items: Item[] = []
  let categories: Category[] = []
  let units: Unit[] = []

  try {
    const [certsRes, inboxRes, tagsRes, itemsRes, categoriesRes, unitsRes] =
      await Promise.all([
        getSefazCertificates(token).catch(() => ({
          encryptionKeyConfigured: false,
          certificates: [],
        })),
        getSefazInbox(token, { status: 'ALL', page: 1, perPage: 25 }).catch(
          () => inbox
        ),
        getSefazTags(token).catch(() => ({ tags: [] })),
        getItems(token).catch(() => ({ items: [] })),
        getCategories(token).catch(() => ({ categories: [] })),
        getUnits(token).catch(() => ({ units: [] })),
      ])

    certificates = certsRes.certificates
    inbox = inboxRes
    tags = tagsRes.tags
    items = itemsRes.items
    categories = categoriesRes.categories
    units = unitsRes.units
  } catch (err) {
    console.error(err)
  }

  return (
    <NfeInboxContent
      initialCertificates={certificates}
      initialInbox={inbox}
      initialTags={tags}
      items={items}
      categories={categories}
      units={units}
      isAdmin={hasPermission(user, 'sefaz:manage')}
    />
  )
}

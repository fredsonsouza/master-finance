import { prisma } from './prisma'

export async function logAction({
  userId,
  action,
  resource,
  resourceId,
  details,
  tx,
}: {
  userId: string
  action: 'CREATE' | 'UPDATE' | 'DELETE'
  resource:
    | 'USER'
    | 'UNIT'
    | 'SECTOR'
    | 'DEPARTMENT'
    | 'ITEM'
    | 'TRANSACTION'
    | 'CASH_CLOSURE'
    | 'COLLECTION'
    | 'AUTH'
    | 'HR_REPORT'
    | 'EMPLOYEE'
    | 'EMPLOYEE_REQUEST'
    | 'EMPLOYEE_SUBMISSION'
    | 'STOCK_MOVEMENT'
    | 'STOCK_REQUESTER'
    | 'SUPPLIER'
    | 'PARTNER'
    | 'STOCK_REQUEST'
    | 'FISCAL_CERTIFICATE'
    | 'SEFAZ_INBOX'
  resourceId?: string
  details: string
  tx?: any
}) {
  try {
    const client = tx || prisma
    await client.auditLog.create({
      data: {
        userId,
        action,
        resource,
        resourceId,
        details,
      },
    })
  } catch (error) {
    console.error('Failed to create audit log:', error)
  }
}

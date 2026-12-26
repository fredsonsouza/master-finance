import { auth } from '@/http/middlewares/auth'
import { logAction } from '@/lib/audit'
import {
  encryptFiscalCredentials,
  parsePkcs12Certificate,
  resolveFiscalEncryptionKey,
} from '@/lib/fiscal-crypto'
import { prisma } from '@/lib/prisma'
import {
  fetchInvoiceByAccessKey,
  manifestScienceAndFetchXml,
  syncCertificateByNsu,
} from '@/services/sefaz-sync'
import { type Permission, hasAnyPermission, hasPermission } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { BadRequestError } from '../_errors/bad-request-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'
import { enrichParsedNfeForImport } from '../transactions/nfe-import'

async function requireAdmin(getCurrentUserId: () => Promise<string>) {
  const userId = await getCurrentUserId()
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw new UnauthorizedError()
  const canManageSefaz = hasPermission(
    { role: user.role, permissions: user.permissions as Permission[] },
    'sefaz:manage'
  )
  if (!canManageSefaz) {
    throw new UnauthorizedError(
      'Você não tem permissão para gerenciar certificados digitais A1 da SEFAZ.'
    )
  }
  return user
}

async function requireStockManager(getCurrentUserId: () => Promise<string>) {
  const userId = await getCurrentUserId()
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw new UnauthorizedError()

  const canAccessInbox = hasAnyPermission(
    { role: user.role, permissions: user.permissions as Permission[] },
    ['sefaz:inbox', 'sefaz:manage', 'transactions:manage']
  )
  if (!canAccessInbox) {
    throw new UnauthorizedError(
      'Você não tem permissão para acessar a Caixa de Entrada de NF-es (SEFAZ).'
    )
  }
  return user
}

function isEncryptionKeyConfigured(): boolean {
  try {
    resolveFiscalEncryptionKey()
    return true
  } catch {
    return false
  }
}

function parseOptionalRange(startDate?: string, endDate?: string) {
  if (!startDate && !endDate) return undefined
  const range: { gte?: Date; lte?: Date } = {}
  if (startDate) {
    const d = new Date(startDate)
    if (!Number.isNaN(d.getTime())) {
      d.setUTCHours(0, 0, 0, 0)
      range.gte = d
    }
  }
  if (endDate) {
    const d = new Date(endDate)
    if (!Number.isNaN(d.getTime())) {
      d.setUTCHours(23, 59, 59, 999)
      range.lte = d
    }
  }
  return Object.keys(range).length > 0 ? range : undefined
}

const SEFAZ_TAG_COLORS = [
  'emerald',
  'amber',
  'slate',
  'rose',
  'blue',
  'violet',
  'sky',
  'teal',
  'orange',
] as const

export async function sefazRoutes(app: FastifyInstance) {
  // 1. List configured A1 Certificates (safe metadata only — never exposes encrypted binary/password)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/sefaz/certificates',
      {
        schema: {
          tags: ['sefaz'],
          summary:
            'List configured SEFAZ A1 certificates and health metrics (safe metadata only)',
          security: [{ bearerAuth: [] }],
          response: {
            200: z.object({
              encryptionKeyConfigured: z.boolean(),
              certificates: z.array(
                z.object({
                  id: z.string().uuid(),
                  cnpj: z.string(),
                  label: z.string().nullable(),
                  companyName: z.string(),
                  ufCode: z.string(),
                  environment: z.enum(['PRODUCTION', 'HOMOLOGATION']),
                  defaultUnitId: z.string().uuid().nullable(),
                  defaultUnitName: z.string().nullable(),
                  serialNumber: z.string().nullable(),
                  issuer: z.string().nullable(),
                  validFrom: z.date(),
                  validUntil: z.date(),
                  isExpired: z.boolean(),
                  expiringSoon: z.boolean(),
                  daysUntilExpiry: z.number().int(),
                  lastNsu: z.string(),
                  maxNsu: z.string().nullable(),
                  lastSyncAt: z.date().nullable(),
                  nextAllowedSyncAt: z.date().nullable(),
                  lastSyncStatus: z.string().nullable(),
                  lastSyncMessage: z.string().nullable(),
                  autoSyncEnabled: z.boolean(),
                  syncIntervalMinutes: z.number().int(),
                  autoManifestScience: z.boolean(),
                  active: z.boolean(),
                  readyCount: z.number().int(),
                  pendingXmlCount: z.number().int(),
                  recentLogs: z.array(
                    z.object({
                      id: z.string().uuid(),
                      triggeredBy: z.enum(['AUTO', 'MANUAL']),
                      cStat: z.string(),
                      xMotivo: z.string(),
                      ultNsu: z.string().nullable(),
                      maxNsu: z.string().nullable(),
                      documentsProcessed: z.number().int(),
                      newInvoicesCount: z.number().int(),
                      createdAt: z.date(),
                    })
                  ),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        await requireStockManager(request.getCurrentUserId)

        const certs = await prisma.fiscalCertificate.findMany({
          include: {
            defaultUnit: { select: { name: true } },
            syncLogs: {
              orderBy: { createdAt: 'desc' },
              take: 5,
            },
          },
          orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
        })

        const countsRaw = await prisma.sefazInboxDocument.groupBy({
          by: ['certificateId', 'inboxStatus'],
          _count: { _all: true },
        })

        const countsMap = new Map<string, { ready: number; pending: number }>()
        for (const row of countsRaw) {
          const entry = countsMap.get(row.certificateId) ?? {
            ready: 0,
            pending: 0,
          }
          if (row.inboxStatus === 'READY_TO_IMPORT') {
            entry.ready = row._count._all
          } else if (row.inboxStatus === 'PENDING_XML') {
            entry.pending = row._count._all
          }
          countsMap.set(row.certificateId, entry)
        }

        const now = Date.now()
        const certificates = certs.map((c) => {
          const daysUntilExpiry = Math.ceil(
            (c.validUntil.getTime() - now) / (1000 * 60 * 60 * 24)
          )
          const isExpired = c.validUntil.getTime() <= now
          const expiringSoon = !isExpired && daysUntilExpiry <= 30
          const counts = countsMap.get(c.id) ?? { ready: 0, pending: 0 }

          return {
            id: c.id,
            cnpj: c.cnpj,
            label: c.label,
            companyName: c.companyName,
            ufCode: c.ufCode,
            environment: c.environment,
            defaultUnitId: c.defaultUnitId,
            defaultUnitName: c.defaultUnit?.name ?? null,
            serialNumber: c.serialNumber,
            issuer: c.issuer,
            validFrom: c.validFrom,
            validUntil: c.validUntil,
            isExpired,
            expiringSoon,
            daysUntilExpiry,
            lastNsu: c.lastNsu,
            maxNsu: c.maxNsu,
            lastSyncAt: c.lastSyncAt,
            nextAllowedSyncAt: c.nextAllowedSyncAt,
            lastSyncStatus: c.lastSyncStatus,
            lastSyncMessage: c.lastSyncMessage,
            autoSyncEnabled: c.autoSyncEnabled,
            syncIntervalMinutes: c.syncIntervalMinutes,
            autoManifestScience: c.autoManifestScience,
            active: c.active,
            readyCount: counts.ready,
            pendingXmlCount: counts.pending,
            recentLogs: c.syncLogs,
          }
        })

        return reply.status(200).send({
          encryptionKeyConfigured: isEncryptionKeyConfigured(),
          certificates,
        })
      }
    )

  // 2. Upload / Register or Renew A1 Certificate (.pfx) — ADMIN ONLY
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/sefaz/certificates',
      {
        schema: {
          tags: ['sefaz'],
          summary:
            'Upload and encrypt an ICP-Brasil A1 (.pfx) certificate (ADMIN only). Supports renewal preserving lastNsu.',
          security: [{ bearerAuth: [] }],
          body: z.object({
            pfxBase64: z.string().min(64, 'Arquivo .pfx inválido.'),
            password: z.string().min(1, 'Informe a senha do certificado A1.'),
            label: z.string().max(80).nullable().optional(),
            ufCode: z.string().length(2).default('14'),
            environment: z
              .enum(['PRODUCTION', 'HOMOLOGATION'])
              .default('PRODUCTION'),
            defaultUnitId: z.string().uuid().nullable().optional(),
            autoSyncEnabled: z.boolean().default(false),
            syncIntervalMinutes: z
              .number()
              .int()
              .min(70)
              .max(1440)
              .default(180),
            renewIfExists: z.boolean().default(false),
          }),
          response: {
            201: z.object({
              id: z.string().uuid(),
              cnpj: z.string(),
              companyName: z.string(),
              validUntil: z.date(),
              renewed: z.boolean(),
            }),
          },
        },
      },
      async (request, reply) => {
        const admin = await requireAdmin(request.getCurrentUserId)

        if (!isEncryptionKeyConfigured()) {
          throw new BadRequestError(
            'A variável de ambiente FISCAL_ENCRYPTION_KEY (mín. 32 caracteres) não está configurada no servidor (.env).'
          )
        }

        const {
          pfxBase64,
          password,
          label,
          ufCode,
          environment,
          defaultUnitId,
          autoSyncEnabled,
          syncIntervalMinutes,
          renewIfExists,
        } = request.body

        const cleanB64 = pfxBase64.replace(/^data:[^;]+;base64,/, '').trim()
        const pfxBuffer = Buffer.from(cleanB64, 'base64')

        let parsed: ReturnType<typeof parsePkcs12Certificate>
        try {
          parsed = parsePkcs12Certificate(pfxBuffer, password)
        } catch (err) {
          throw new BadRequestError(
            err instanceof Error
              ? err.message
              : 'Erro ao validar o arquivo .pfx.'
          )
        }

        if (parsed.isExpired) {
          throw new BadRequestError(
            `O certificado do CNPJ ${parsed.cnpj} (${parsed.companyName}) venceu em ${parsed.validUntil.toLocaleDateString('pt-BR')}. Envie um certificado A1 válido.`
          )
        }

        if (defaultUnitId) {
          const unit = await prisma.unit.findUnique({
            where: { id: defaultUnitId },
          })
          if (!unit) {
            throw new BadRequestError(
              'Unidade padrão selecionada não encontrada.'
            )
          }
        }

        const encrypted = encryptFiscalCredentials(pfxBuffer, password)

        const existing = await prisma.fiscalCertificate.findUnique({
          where: { cnpj: parsed.cnpj },
        })

        if (existing) {
          if (!renewIfExists) {
            throw new BadRequestError(
              `Já existe um certificado cadastrado para o CNPJ ${parsed.cnpj} (${existing.companyName}). Use a opção "Renovar Certificado" para atualizar o .pfx preservando o histórico e o NSU.`
            )
          }

          const updated = await prisma.fiscalCertificate.update({
            where: { id: existing.id },
            data: {
              companyName: parsed.companyName,
              ...(label !== undefined ? { label: label?.trim() || null } : {}),
              ufCode,
              environment,
              ...(defaultUnitId !== undefined ? { defaultUnitId } : {}),
              encryptedPfx: encrypted.encryptedPfx,
              encryptedPassword: encrypted.encryptedPassword,
              encryptionIv: encrypted.encryptionIv,
              encryptionAuthTag: encrypted.encryptionAuthTag,
              serialNumber: parsed.serialNumber,
              issuer: parsed.issuer,
              validFrom: parsed.validFrom,
              validUntil: parsed.validUntil,
              active: true,
            },
          })

          await logAction({
            userId: admin.id,
            action: 'UPDATE',
            resource: 'FISCAL_CERTIFICATE',
            resourceId: updated.id,
            details: `Renovou Certificado Digital A1 do CNPJ ${updated.cnpj} (${updated.companyName}) — validade até ${updated.validUntil.toISOString().slice(0, 10)}, preservando lastNsu ${updated.lastNsu}.`,
          })

          return reply.status(201).send({
            id: updated.id,
            cnpj: updated.cnpj,
            companyName: updated.companyName,
            validUntil: updated.validUntil,
            renewed: true,
          })
        }

        const created = await prisma.fiscalCertificate.create({
          data: {
            cnpj: parsed.cnpj,
            label: label?.trim() || null,
            companyName: parsed.companyName,
            ufCode,
            environment,
            defaultUnitId: defaultUnitId || null,
            encryptedPfx: encrypted.encryptedPfx,
            encryptedPassword: encrypted.encryptedPassword,
            encryptionIv: encrypted.encryptionIv,
            encryptionAuthTag: encrypted.encryptionAuthTag,
            serialNumber: parsed.serialNumber,
            issuer: parsed.issuer,
            validFrom: parsed.validFrom,
            validUntil: parsed.validUntil,
            autoSyncEnabled,
            syncIntervalMinutes,
            autoManifestScience: false,
            active: true,
          },
        })

        await logAction({
          userId: admin.id,
          action: 'CREATE',
          resource: 'FISCAL_CERTIFICATE',
          resourceId: created.id,
          details: `Cadastrou Certificado Digital A1 do CNPJ ${created.cnpj} (${created.companyName}, ambiente ${created.environment}) — validade até ${created.validUntil.toISOString().slice(0, 10)}.`,
        })

        return reply.status(201).send({
          id: created.id,
          cnpj: created.cnpj,
          companyName: created.companyName,
          validUntil: created.validUntil,
          renewed: false,
        })
      }
    )

  // 3. Update A1 Certificate settings (label, unit, auto-sync, interval, active) — ADMIN ONLY
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/sefaz/certificates/:id',
      {
        schema: {
          tags: ['sefaz'],
          summary: 'Update SEFAZ A1 certificate configuration (ADMIN only)',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            label: z.string().max(80).nullable().optional(),
            ufCode: z.string().length(2).optional(),
            environment: z.enum(['PRODUCTION', 'HOMOLOGATION']).optional(),
            defaultUnitId: z.string().uuid().nullable().optional(),
            autoSyncEnabled: z.boolean().optional(),
            syncIntervalMinutes: z.number().int().min(70).max(1440).optional(),
            active: z.boolean().optional(),
          }),
          response: {
            200: z.object({ id: z.string().uuid() }),
          },
        },
      },
      async (request, reply) => {
        const admin = await requireAdmin(request.getCurrentUserId)
        const { id } = request.params

        const existing = await prisma.fiscalCertificate.findUnique({
          where: { id },
        })
        if (!existing) {
          throw new BadRequestError('Certificado digital não encontrado.')
        }

        const updated = await prisma.fiscalCertificate.update({
          where: { id },
          data: {
            ...(request.body.label !== undefined
              ? { label: request.body.label?.trim() || null }
              : {}),
            ...(request.body.ufCode !== undefined
              ? { ufCode: request.body.ufCode }
              : {}),
            ...(request.body.environment !== undefined
              ? { environment: request.body.environment }
              : {}),
            ...(request.body.defaultUnitId !== undefined
              ? { defaultUnitId: request.body.defaultUnitId }
              : {}),
            ...(request.body.autoSyncEnabled !== undefined
              ? { autoSyncEnabled: request.body.autoSyncEnabled }
              : {}),
            ...(request.body.syncIntervalMinutes !== undefined
              ? { syncIntervalMinutes: request.body.syncIntervalMinutes }
              : {}),
            ...(request.body.active !== undefined
              ? { active: request.body.active }
              : {}),
          },
        })

        await logAction({
          userId: admin.id,
          action: 'UPDATE',
          resource: 'FISCAL_CERTIFICATE',
          resourceId: updated.id,
          details: `Atualizou configurações SEFAZ do CNPJ ${updated.cnpj} (${updated.label || updated.companyName}): ativo=${updated.active}, autoSync=${updated.autoSyncEnabled} (${updated.syncIntervalMinutes}min).`,
        })

        return reply.status(200).send({ id: updated.id })
      }
    )

  // 4. Delete A1 Certificate — ADMIN ONLY
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .delete(
      '/sefaz/certificates/:id',
      {
        schema: {
          tags: ['sefaz'],
          summary: 'Remove SEFAZ A1 certificate (ADMIN only)',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const admin = await requireAdmin(request.getCurrentUserId)
        const { id } = request.params

        const existing = await prisma.fiscalCertificate.findUnique({
          where: { id },
        })
        if (!existing) {
          throw new BadRequestError('Certificado digital não encontrado.')
        }

        await prisma.fiscalCertificate.delete({ where: { id } })

        await logAction({
          userId: admin.id,
          action: 'DELETE',
          resource: 'FISCAL_CERTIFICATE',
          resourceId: id,
          details: `Removeu Certificado Digital A1 do CNPJ ${existing.cnpj} (${existing.companyName}).`,
        })

        return reply.status(204).send(null)
      }
    )

  // 5. Manual Sync by NSU for a single CNPJ (with anti-656 protection)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/sefaz/certificates/:id/sync',
      {
        schema: {
          tags: ['sefaz'],
          summary:
            'Synchronize incoming NF-es for a CNPJ via SEFAZ NFeDistribuicaoDFe (with anti-656 lock)',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          response: {
            200: z.object({
              certificateId: z.string().uuid(),
              cnpj: z.string(),
              cStat: z.string(),
              xMotivo: z.string(),
              ultNsu: z.string(),
              maxNsu: z.string().nullable(),
              documentsProcessed: z.number().int(),
              newInvoicesCount: z.number().int(),
              updatedInvoicesCount: z.number().int(),
              nextAllowedSyncAt: z.date().nullable(),
              reachedEnd: z.boolean(),
              throttledBy656: z.boolean(),
            }),
          },
        },
      },
      async (request, reply) => {
        const user = await requireStockManager(request.getCurrentUserId)
        const result = await syncCertificateByNsu({
          certificateId: request.params.id,
          triggeredBy: 'MANUAL',
          userId: user.id,
        })
        return reply.status(200).send(result)
      }
    )

  // 6. Direct Fetch by 44-digit Access Key (consChNFe — bypasses ultNSU contention!)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/sefaz/certificates/:id/fetch-by-key',
      {
        schema: {
          tags: ['sefaz'],
          summary:
            'Fetch a specific NF-e XML directly by 44-digit access key (consChNFe) without colliding with ultNSU',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            accessKey: z.string().min(44),
            sendScienceIfNeeded: z.boolean().default(true),
          }),
          response: {
            200: z.object({
              cStat: z.string(),
              xMotivo: z.string(),
              documentId: z.string().uuid().nullable(),
              xmlAvailable: z.boolean(),
              message: z.string(),
            }),
          },
        },
      },
      async (request, reply) => {
        const user = await requireStockManager(request.getCurrentUserId)
        const result = await fetchInvoiceByAccessKey({
          certificateId: request.params.id,
          accessKey: request.body.accessKey,
          sendScienceIfNeeded: request.body.sendScienceIfNeeded,
          userId: user.id,
        })
        return reply.status(200).send(result)
      }
    )

  // 7. List NF-e Inbox documents with KPI counts and filters
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/sefaz/inbox',
      {
        schema: {
          tags: ['sefaz'],
          summary:
            'List SEFAZ NF-e Inbox documents with filters and KPI counts',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            certificateId: z.string().uuid().optional(),
            tagId: z.string().optional(),
            status: z
              .enum([
                'ALL',
                'READY_TO_IMPORT',
                'PENDING_XML',
                'IMPORTED',
                'DISCARDED',
                'CANCELLED',
              ])
              .default('ALL'),
            search: z.string().optional(),
            startDate: z.string().optional(),
            endDate: z.string().optional(),
            page: z.coerce.number().int().min(1).default(1),
            perPage: z.coerce.number().int().min(1).max(100).default(25),
          }),
          response: {
            200: z.object({
              summary: z.object({
                readyCount: z.number().int(),
                pendingXmlCount: z.number().int(),
                importedCount: z.number().int(),
                discardedCount: z.number().int(),
                cancelledCount: z.number().int(),
                totalCount: z.number().int(),
              }),
              pagination: z.object({
                page: z.number().int(),
                perPage: z.number().int(),
                totalCount: z.number().int(),
                totalPages: z.number().int(),
              }),
              documents: z.array(
                z.object({
                  id: z.string().uuid(),
                  accessKey: z.string(),
                  nsu: z.string().nullable(),
                  schemaType: z.enum(['RES_NFE', 'PROC_NFE']),
                  invoiceNumber: z.string().nullable(),
                  series: z.string().nullable(),
                  issuedAt: z.date().nullable(),
                  supplierCnpj: z.string(),
                  supplierName: z.string(),
                  totalValue: z.number(),
                  nfeSituation: z.enum(['AUTHORIZED', 'CANCELLED', 'DENIED']),
                  manifestationStatus: z.enum([
                    'NONE',
                    'SCIENCE_SENT',
                    'CONFIRMED',
                  ]),
                  inboxStatus: z.enum([
                    'PENDING_XML',
                    'READY_TO_IMPORT',
                    'IMPORTED',
                    'DISCARDED',
                    'CANCELLED',
                  ]),
                  hasXml: z.boolean(),
                  notes: z.string().nullable(),
                  hasNotes: z.boolean(),
                  isInterstate: z.boolean(),
                  internmentStatus: z.enum([
                    'NOT_APPLICABLE',
                    'PENDING',
                    'CONFIRMED',
                    'NOT_FOUND',
                  ]),
                  internmentCheckedAt: z.date().nullable(),
                  tag: z
                    .object({
                      id: z.string().uuid(),
                      name: z.string(),
                      color: z.string(),
                    })
                    .nullable(),
                  discardReason: z.string().nullable(),
                  discardedAt: z.date().nullable(),
                  certificate: z.object({
                    id: z.string().uuid(),
                    cnpj: z.string(),
                    label: z.string().nullable(),
                    companyName: z.string(),
                    defaultUnitId: z.string().uuid().nullable(),
                    defaultUnitName: z.string().nullable(),
                  }),
                  importedMovement: z
                    .object({
                      id: z.string().uuid(),
                      code: z.string(),
                      date: z.date(),
                    })
                    .nullable(),
                  createdAt: z.date(),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        await requireStockManager(request.getCurrentUserId)

        const {
          certificateId,
          tagId,
          status,
          search,
          startDate,
          endDate,
          page,
          perPage,
        } = request.query

        const term = search?.trim()
        const dateRange = parseOptionalRange(startDate, endDate)

        const tagFilter =
          tagId === 'NONE'
            ? { tagId: null }
            : tagId && tagId !== 'ALL'
              ? { tagId }
              : {}

        const baseWhere: Record<string, unknown> = {
          ...(certificateId ? { certificateId } : {}),
          ...tagFilter,
          ...(dateRange ? { issuedAt: dateRange } : {}),
          ...(term
            ? {
                OR: [
                  { supplierName: { contains: term, mode: 'insensitive' } },
                  {
                    supplierCnpj: {
                      contains: term.replace(/\D/g, '') || term,
                    },
                  },
                  { invoiceNumber: { contains: term, mode: 'insensitive' } },
                  { accessKey: { contains: term.replace(/\D/g, '') || term } },
                ],
              }
            : {}),
        }

        const listWhere = {
          ...baseWhere,
          ...(status !== 'ALL' ? { inboxStatus: status } : {}),
        }

        const [groupedCounts, totalCount, docs] = await Promise.all([
          prisma.sefazInboxDocument.groupBy({
            by: ['inboxStatus'],
            where: baseWhere,
            _count: { _all: true },
          }),
          prisma.sefazInboxDocument.count({ where: listWhere }),
          prisma.sefazInboxDocument.findMany({
            where: listWhere,
            select: {
              id: true,
              accessKey: true,
              nsu: true,
              schemaType: true,
              invoiceNumber: true,
              series: true,
              issuedAt: true,
              supplierCnpj: true,
              supplierName: true,
              totalValue: true,
              nfeSituation: true,
              manifestationStatus: true,
              inboxStatus: true,
              xmlContent: true,
              notes: true,
              internmentStatus: true,
              internmentCheckedAt: true,
              tag: {
                select: {
                  id: true,
                  name: true,
                  color: true,
                },
              },
              discardReason: true,
              discardedAt: true,
              createdAt: true,
              certificate: {
                select: {
                  id: true,
                  cnpj: true,
                  label: true,
                  companyName: true,
                  defaultUnitId: true,
                  defaultUnit: { select: { name: true } },
                },
              },
              importedMovement: {
                select: { id: true, code: true, date: true },
              },
            },
            orderBy: [{ issuedAt: 'desc' }, { createdAt: 'desc' }],
            skip: (page - 1) * perPage,
            take: perPage,
          }),
        ])

        const summary = {
          readyCount: 0,
          pendingXmlCount: 0,
          importedCount: 0,
          discardedCount: 0,
          cancelledCount: 0,
          totalCount: 0,
        }
        for (const row of groupedCounts) {
          summary.totalCount += row._count._all
          if (row.inboxStatus === 'READY_TO_IMPORT')
            summary.readyCount = row._count._all
          else if (row.inboxStatus === 'PENDING_XML')
            summary.pendingXmlCount = row._count._all
          else if (row.inboxStatus === 'IMPORTED')
            summary.importedCount = row._count._all
          else if (row.inboxStatus === 'DISCARDED')
            summary.discardedCount = row._count._all
          else if (row.inboxStatus === 'CANCELLED')
            summary.cancelledCount = row._count._all
        }

        return reply.status(200).send({
          summary,
          pagination: {
            page,
            perPage,
            totalCount,
            totalPages: Math.max(1, Math.ceil(totalCount / perPage)),
          },
          documents: docs.map((d) => ({
            id: d.id,
            accessKey: d.accessKey,
            nsu: d.nsu,
            schemaType: d.schemaType,
            invoiceNumber: d.invoiceNumber,
            series: d.series,
            issuedAt: d.issuedAt,
            supplierCnpj: d.supplierCnpj,
            supplierName: d.supplierName,
            totalValue: d.totalValue,
            nfeSituation: d.nfeSituation,
            manifestationStatus: d.manifestationStatus,
            inboxStatus: d.inboxStatus,
            hasXml: Boolean(d.xmlContent),
            notes: d.notes ?? null,
            hasNotes: Boolean(d.notes?.trim()),
            isInterstate: !d.accessKey.startsWith('14'),
            internmentStatus: d.accessKey.startsWith('14')
              ? ('NOT_APPLICABLE' as const)
              : d.internmentStatus,
            internmentCheckedAt: d.internmentCheckedAt ?? null,
            tag: d.tag
              ? {
                  id: d.tag.id,
                  name: d.tag.name,
                  color: d.tag.color,
                }
              : null,
            discardReason: d.discardReason,
            discardedAt: d.discardedAt,
            certificate: {
              id: d.certificate.id,
              cnpj: d.certificate.cnpj,
              label: d.certificate.label,
              companyName: d.certificate.companyName,
              defaultUnitId: d.certificate.defaultUnitId,
              defaultUnitName: d.certificate.defaultUnit?.name ?? null,
            },
            importedMovement: d.importedMovement,
            createdAt: d.createdAt,
          })),
        })
      }
    )

  // 8. Manual Ciência da Operação (210210) + Fetch full XML
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/sefaz/inbox/:id/manifest-science',
      {
        schema: {
          tags: ['sefaz'],
          summary:
            'Manually send Ciência da Operação (210210) and download full XML (consChNFe)',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          response: {
            200: z.object({
              documentId: z.string().uuid(),
              manifestationStatus: z.enum([
                'NONE',
                'SCIENCE_SENT',
                'CONFIRMED',
              ]),
              inboxStatus: z.enum([
                'PENDING_XML',
                'READY_TO_IMPORT',
                'IMPORTED',
                'DISCARDED',
                'CANCELLED',
              ]),
              xmlAvailable: z.boolean(),
              message: z.string(),
            }),
          },
        },
      },
      async (request, reply) => {
        const user = await requireStockManager(request.getCurrentUserId)
        const result = await manifestScienceAndFetchXml({
          documentId: request.params.id,
          userId: user.id,
        })
        return reply.status(200).send(result)
      }
    )

  // 9. Prepare Inbox Document for Phase 2 ImportNfeDialog
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/sefaz/inbox/:id/prepare-import',
      {
        schema: {
          tags: ['sefaz'],
          summary:
            'Parse a SEFAZ Inbox XML document and return the enriched payload ready for ImportNfeDialog',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
        },
      },
      async (request, reply) => {
        await requireStockManager(request.getCurrentUserId)

        const doc = await prisma.sefazInboxDocument.findUnique({
          where: { id: request.params.id },
          include: {
            certificate: { select: { defaultUnitId: true } },
          },
        })
        if (!doc) {
          throw new BadRequestError('Documento NF-e não encontrado.')
        }
        if (
          doc.nfeSituation === 'CANCELLED' ||
          doc.inboxStatus === 'CANCELLED'
        ) {
          throw new BadRequestError(
            'Esta NF-e foi cancelada pelo emitente na SEFAZ e não pode ser importada no estoque.'
          )
        }
        if (!doc.xmlContent) {
          throw new BadRequestError(
            'Esta nota ainda é um resumo (resNFe). Clique primeiro em "Dar Ciência e Baixar XML" para obter o XML completo.'
          )
        }

        const enriched = await enrichParsedNfeForImport(doc.xmlContent)
        return reply.status(200).send({
          defaultUnitId: doc.certificate.defaultUnitId,
          ...enriched,
        })
      }
    )

  // 10. Download Official XML file (for Financial / Accounting)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/sefaz/inbox/:id/xml',
      {
        schema: {
          tags: ['sefaz'],
          summary:
            'Download official NF-e XML file for accounting or financial archiving',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
        },
      },
      async (request, reply) => {
        await requireStockManager(request.getCurrentUserId)

        const doc = await prisma.sefazInboxDocument.findUnique({
          where: { id: request.params.id },
          select: { accessKey: true, xmlContent: true },
        })
        if (!doc) {
          throw new BadRequestError('Documento NF-e não encontrado.')
        }
        if (!doc.xmlContent) {
          throw new BadRequestError(
            'XML completo ainda não disponível para esta nota. Clique em "Dar Ciência e Baixar XML" primeiro.'
          )
        }

        return reply
          .header('Content-Type', 'application/xml; charset=utf-8')
          .header(
            'Content-Disposition',
            `attachment; filename="NFe-${doc.accessKey}.xml"`
          )
          .send(doc.xmlContent)
      }
    )

  // 11. Discard non-inventory NF-e (without requiring Ciência!)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/sefaz/inbox/:id/discard',
      {
        schema: {
          tags: ['sefaz'],
          summary: 'Mark an NF-e as discarded (not inventory)',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            reason: z.string().min(2, 'Informe o motivo do descarte.').max(200),
          }),
          response: {
            200: z.object({ id: z.string().uuid(), inboxStatus: z.string() }),
          },
        },
      },
      async (request, reply) => {
        const user = await requireStockManager(request.getCurrentUserId)
        const doc = await prisma.sefazInboxDocument.findUnique({
          where: { id: request.params.id },
        })
        if (!doc) {
          throw new BadRequestError('Documento NF-e não encontrado.')
        }
        if (doc.inboxStatus === 'IMPORTED') {
          throw new BadRequestError(
            'Esta NF-e já foi importada no estoque e não pode ser descartada.'
          )
        }

        const updated = await prisma.sefazInboxDocument.update({
          where: { id: doc.id },
          data: {
            inboxStatus: 'DISCARDED',
            discardReason: request.body.reason.trim(),
            discardedByUserId: user.id,
            discardedAt: new Date(),
          },
        })

        await logAction({
          userId: user.id,
          action: 'UPDATE',
          resource: 'SEFAZ_INBOX',
          resourceId: doc.id,
          details: `Descartou NF-e ${doc.invoiceNumber || doc.accessKey} (${doc.supplierName}) da Caixa de Entrada — motivo: ${request.body.reason.trim()}.`,
        })

        return reply.status(200).send({
          id: updated.id,
          inboxStatus: updated.inboxStatus,
        })
      }
    )

  // 12. Restore discarded NF-e back to inbox
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/sefaz/inbox/:id/restore',
      {
        schema: {
          tags: ['sefaz'],
          summary: 'Restore a discarded NF-e back to the active inbox',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          response: {
            200: z.object({ id: z.string().uuid(), inboxStatus: z.string() }),
          },
        },
      },
      async (request, reply) => {
        const user = await requireStockManager(request.getCurrentUserId)
        const doc = await prisma.sefazInboxDocument.findUnique({
          where: { id: request.params.id },
        })
        if (!doc) {
          throw new BadRequestError('Documento NF-e não encontrado.')
        }
        if (doc.inboxStatus !== 'DISCARDED') {
          throw new BadRequestError(
            'Apenas notas descartadas podem ser restauradas.'
          )
        }

        const nextStatus =
          doc.nfeSituation === 'CANCELLED'
            ? 'CANCELLED'
            : doc.xmlContent
              ? 'READY_TO_IMPORT'
              : 'PENDING_XML'

        const updated = await prisma.sefazInboxDocument.update({
          where: { id: doc.id },
          data: {
            inboxStatus: nextStatus,
            discardReason: null,
            discardedByUserId: null,
            discardedAt: null,
          },
        })

        await logAction({
          userId: user.id,
          action: 'UPDATE',
          resource: 'SEFAZ_INBOX',
          resourceId: doc.id,
          details: `Restaurou NF-e ${doc.invoiceNumber || doc.accessKey} (${doc.supplierName}) para a Caixa de Entrada (${nextStatus}).`,
        })

        return reply.status(200).send({
          id: updated.id,
          inboxStatus: updated.inboxStatus,
        })
      }
    )

  // 13. Save or clear operational notes on an NF-e inbox document
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/sefaz/inbox/:id/notes',
      {
        schema: {
          tags: ['sefaz'],
          summary: 'Update or clear notes on an NF-e inbox document',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            notes: z.string().max(1000).nullable(),
          }),
          response: {
            200: z.object({
              id: z.string().uuid(),
              notes: z.string().nullable(),
              hasNotes: z.boolean(),
            }),
          },
        },
      },
      async (request, reply) => {
        const user = await requireStockManager(request.getCurrentUserId)
        const doc = await prisma.sefazInboxDocument.findUnique({
          where: { id: request.params.id },
        })
        if (!doc) {
          throw new BadRequestError('Documento NF-e não encontrado.')
        }

        const cleanedNotes = request.body.notes?.trim() || null
        const updated = await prisma.sefazInboxDocument.update({
          where: { id: doc.id },
          data: { notes: cleanedNotes },
        })

        await logAction({
          userId: user.id,
          action: 'UPDATE',
          resource: 'SEFAZ_INBOX',
          resourceId: doc.id,
          details: cleanedNotes
            ? `Atualizou observação da NF-e ${doc.invoiceNumber || doc.accessKey} (${doc.supplierName}).`
            : `Removeu observação da NF-e ${doc.invoiceNumber || doc.accessKey} (${doc.supplierName}).`,
        })

        return reply.status(200).send({
          id: updated.id,
          notes: updated.notes ?? null,
          hasNotes: Boolean(updated.notes?.trim()),
        })
      }
    )

  // 14. Update SEFAZ-RR internment status for interstate NF-es (UF != 14)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/sefaz/inbox/:id/internment',
      {
        schema: {
          tags: ['sefaz'],
          summary:
            'Update SEFAZ-RR internment confirmation status for an interstate NF-e',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            status: z.enum(['PENDING', 'CONFIRMED', 'NOT_FOUND']),
          }),
          response: {
            200: z.object({
              id: z.string().uuid(),
              internmentStatus: z.enum([
                'NOT_APPLICABLE',
                'PENDING',
                'CONFIRMED',
                'NOT_FOUND',
              ]),
              internmentCheckedAt: z.date(),
            }),
          },
        },
      },
      async (request, reply) => {
        const user = await requireStockManager(request.getCurrentUserId)
        const doc = await prisma.sefazInboxDocument.findUnique({
          where: { id: request.params.id },
        })
        if (!doc) {
          throw new BadRequestError('Documento NF-e não encontrado.')
        }
        if (doc.accessKey.startsWith('14')) {
          throw new BadRequestError(
            'NF-es emitidas em Roraima (UF 14) não exigem consulta de internamento.'
          )
        }

        const checkedAt = new Date()
        const updated = await prisma.sefazInboxDocument.update({
          where: { id: doc.id },
          data: {
            internmentStatus: request.body.status,
            internmentCheckedAt: checkedAt,
          },
        })

        const statusLabel =
          request.body.status === 'CONFIRMED'
            ? 'Confirmada em RR'
            : request.body.status === 'NOT_FOUND'
              ? 'Não apresentada à SEFAZ-RR'
              : 'Aguardando internamento'

        await logAction({
          userId: user.id,
          action: 'UPDATE',
          resource: 'SEFAZ_INBOX',
          resourceId: doc.id,
          details: `Atualizou internamento SEFAZ-RR da NF-e ${doc.invoiceNumber || doc.accessKey}: ${statusLabel}.`,
        })

        return reply.status(200).send({
          id: updated.id,
          internmentStatus: updated.internmentStatus,
          internmentCheckedAt: checkedAt,
        })
      }
    )

  // 13. List custom SEFAZ destination tags
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/sefaz/tags',
      {
        schema: {
          tags: ['sefaz'],
          summary: 'List custom SEFAZ destination tags',
          security: [{ bearerAuth: [] }],
          response: {
            200: z.object({
              tags: z.array(
                z.object({
                  id: z.string().uuid(),
                  name: z.string(),
                  color: z.string(),
                  sortOrder: z.number().int(),
                  active: z.boolean(),
                  documentsCount: z.number().int(),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        await requireStockManager(request.getCurrentUserId)

        const tags = await prisma.sefazTag.findMany({
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          include: {
            _count: {
              select: { documents: true },
            },
          },
        })

        return reply.status(200).send({
          tags: tags.map((t) => ({
            id: t.id,
            name: t.name,
            color: t.color,
            sortOrder: t.sortOrder,
            active: t.active,
            documentsCount: t._count.documents,
          })),
        })
      }
    )

  // 14. Create a custom SEFAZ destination tag
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/sefaz/tags',
      {
        schema: {
          tags: ['sefaz'],
          summary: 'Create a custom SEFAZ destination tag',
          security: [{ bearerAuth: [] }],
          body: z.object({
            name: z.string().trim().min(1, 'Informe o nome da tag.').max(40),
            color: z.enum(SEFAZ_TAG_COLORS).default('blue'),
          }),
          response: {
            201: z.object({
              tag: z.object({
                id: z.string().uuid(),
                name: z.string(),
                color: z.string(),
                sortOrder: z.number().int(),
                active: z.boolean(),
                documentsCount: z.number().int(),
              }),
            }),
          },
        },
      },
      async (request, reply) => {
        const user = await requireStockManager(request.getCurrentUserId)
        const name = request.body.name.trim()

        const existing = await prisma.sefazTag.findFirst({
          where: { name: { equals: name, mode: 'insensitive' } },
          select: { id: true },
        })
        if (existing) {
          throw new BadRequestError(`Já existe uma tag chamada "${name}".`)
        }

        const last = await prisma.sefazTag.findFirst({
          orderBy: { sortOrder: 'desc' },
          select: { sortOrder: true },
        })

        const created = await prisma.sefazTag.create({
          data: {
            name,
            color: request.body.color,
            sortOrder: (last?.sortOrder ?? 0) + 1,
          },
        })

        await logAction({
          userId: user.id,
          action: 'CREATE',
          resource: 'SEFAZ_INBOX',
          resourceId: created.id,
          details: `Criou a tag SEFAZ "${created.name}" (${created.color}).`,
        })

        return reply.status(201).send({
          tag: {
            id: created.id,
            name: created.name,
            color: created.color,
            sortOrder: created.sortOrder,
            active: created.active,
            documentsCount: 0,
          },
        })
      }
    )

  // 15. Update a custom SEFAZ destination tag
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/sefaz/tags/:id',
      {
        schema: {
          tags: ['sefaz'],
          summary: 'Update a custom SEFAZ destination tag',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            name: z.string().trim().min(1).max(40).optional(),
            color: z.enum(SEFAZ_TAG_COLORS).optional(),
            active: z.boolean().optional(),
            sortOrder: z.number().int().min(0).max(999).optional(),
          }),
          response: {
            200: z.object({
              tag: z.object({
                id: z.string().uuid(),
                name: z.string(),
                color: z.string(),
                sortOrder: z.number().int(),
                active: z.boolean(),
                documentsCount: z.number().int(),
              }),
            }),
          },
        },
      },
      async (request, reply) => {
        const user = await requireStockManager(request.getCurrentUserId)
        const existing = await prisma.sefazTag.findUnique({
          where: { id: request.params.id },
        })
        if (!existing) {
          throw new BadRequestError('Tag não encontrada.')
        }

        if (request.body.name) {
          const dup = await prisma.sefazTag.findFirst({
            where: {
              id: { not: existing.id },
              name: { equals: request.body.name.trim(), mode: 'insensitive' },
            },
            select: { id: true },
          })
          if (dup) {
            throw new BadRequestError(
              `Já existe outra tag chamada "${request.body.name.trim()}".`
            )
          }
        }

        const updated = await prisma.sefazTag.update({
          where: { id: existing.id },
          data: {
            ...(request.body.name !== undefined
              ? { name: request.body.name.trim() }
              : {}),
            ...(request.body.color !== undefined
              ? { color: request.body.color }
              : {}),
            ...(request.body.active !== undefined
              ? { active: request.body.active }
              : {}),
            ...(request.body.sortOrder !== undefined
              ? { sortOrder: request.body.sortOrder }
              : {}),
          },
          include: {
            _count: { select: { documents: true } },
          },
        })

        await logAction({
          userId: user.id,
          action: 'UPDATE',
          resource: 'SEFAZ_INBOX',
          resourceId: updated.id,
          details: `Atualizou a tag SEFAZ "${updated.name}".`,
        })

        return reply.status(200).send({
          tag: {
            id: updated.id,
            name: updated.name,
            color: updated.color,
            sortOrder: updated.sortOrder,
            active: updated.active,
            documentsCount: updated._count.documents,
          },
        })
      }
    )

  // 16. Delete a custom SEFAZ destination tag (unlinks NF-es safely via SetNull)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .delete(
      '/sefaz/tags/:id',
      {
        schema: {
          tags: ['sefaz'],
          summary: 'Delete a custom SEFAZ destination tag',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          response: {
            200: z.object({ success: z.boolean() }),
          },
        },
      },
      async (request, reply) => {
        const user = await requireStockManager(request.getCurrentUserId)
        const existing = await prisma.sefazTag.findUnique({
          where: { id: request.params.id },
          select: { id: true, name: true },
        })
        if (!existing) {
          throw new BadRequestError('Tag não encontrada.')
        }

        await prisma.sefazTag.delete({ where: { id: existing.id } })

        await logAction({
          userId: user.id,
          action: 'DELETE',
          resource: 'SEFAZ_INBOX',
          resourceId: existing.id,
          details: `Excluiu a tag SEFAZ "${existing.name}".`,
        })

        return reply.status(200).send({ success: true })
      }
    )

  // 17. Assign or clear the single tag of a SEFAZ NF-e document
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/sefaz/inbox/:id/tag',
      {
        schema: {
          tags: ['sefaz'],
          summary: 'Assign or remove the destination tag of an inbox NF-e',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            tagId: z.string().uuid().nullable(),
          }),
          response: {
            200: z.object({
              id: z.string().uuid(),
              tag: z
                .object({
                  id: z.string().uuid(),
                  name: z.string(),
                  color: z.string(),
                })
                .nullable(),
            }),
          },
        },
      },
      async (request, reply) => {
        const user = await requireStockManager(request.getCurrentUserId)
        const doc = await prisma.sefazInboxDocument.findUnique({
          where: { id: request.params.id },
          select: { id: true, invoiceNumber: true, accessKey: true },
        })
        if (!doc) {
          throw new BadRequestError('Documento NF-e não encontrado.')
        }

        let targetTag: { id: string; name: string; color: string } | null = null
        if (request.body.tagId) {
          const found = await prisma.sefazTag.findUnique({
            where: { id: request.body.tagId },
            select: { id: true, name: true, color: true },
          })
          if (!found) {
            throw new BadRequestError('Tag selecionada não encontrada.')
          }
          targetTag = found
        }

        const updated = await prisma.sefazInboxDocument.update({
          where: { id: doc.id },
          data: { tagId: targetTag ? targetTag.id : null },
          select: { id: true },
        })

        await logAction({
          userId: user.id,
          action: 'UPDATE',
          resource: 'SEFAZ_INBOX',
          resourceId: doc.id,
          details: targetTag
            ? `Definiu a tag "${targetTag.name}" na NF-e ${doc.invoiceNumber || doc.accessKey}.`
            : `Removeu a tag da NF-e ${doc.invoiceNumber || doc.accessKey}.`,
        })

        return reply.status(200).send({
          id: updated.id,
          tag: targetTag,
        })
      }
    )
}

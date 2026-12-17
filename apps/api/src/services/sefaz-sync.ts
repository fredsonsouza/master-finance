import { BadRequestError } from '@/http/routes/_errors/bad-request-error'
import { logAction } from '@/lib/audit'
import {
  decryptFiscalCredentials,
  parsePkcs12Certificate,
} from '@/lib/fiscal-crypto'
import { prisma } from '@/lib/prisma'
import { type ParsedDfeDocument, SefazDfeClient, padNsu } from './sefaz-client'

const SEFAZ_COOLDOWN_MINUTES = 65
const MAX_BATCHES_PER_SYNC = 5
const activeCertificateSyncs = new Set<string>()

export interface SyncCertificateResult {
  certificateId: string
  cnpj: string
  cStat: string
  xMotivo: string
  ultNsu: string
  maxNsu: string | null
  documentsProcessed: number
  newInvoicesCount: number
  updatedInvoicesCount: number
  nextAllowedSyncAt: Date | null
  reachedEnd: boolean
  throttledBy656: boolean
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60 * 1000)
}

function formatHourMinute(date: Date): string {
  // Display in BRT (UTC-03:00) or Amazon (UTC-04:00) — use America/Boa_Vista since clinic is in RR
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Boa_Vista',
    }).format(date)
  } catch {
    return date.toISOString().slice(11, 16)
  }
}

async function ingestDfeDocument(
  certificateId: string,
  doc: ParsedDfeDocument
): Promise<{ created: boolean; updated: boolean }> {
  if (doc.kind === 'OTHER') {
    return { created: false, updated: false }
  }

  if (doc.kind === 'EVENT') {
    const existing = await prisma.sefazInboxDocument.findUnique({
      where: { accessKey: doc.accessKey },
    })
    if (!existing) {
      return { created: false, updated: false }
    }

    // Cancellation event (110111 = Cancelamento, 110112 = Cancelamento por substituição)
    if (doc.eventType === '110111' || doc.eventType === '110112') {
      await prisma.sefazInboxDocument.update({
        where: { id: existing.id },
        data: {
          nfeSituation: 'CANCELLED',
          ...(existing.inboxStatus !== 'IMPORTED'
            ? { inboxStatus: 'CANCELLED' }
            : {}),
        },
      })
      return { created: false, updated: true }
    }

    // External Manifestation events (another ERP/accounting already sent Ciência/Confirmação)
    if (doc.eventType === '210210' && existing.manifestationStatus === 'NONE') {
      await prisma.sefazInboxDocument.update({
        where: { id: existing.id },
        data: { manifestationStatus: 'SCIENCE_SENT' },
      })
      return { created: false, updated: true }
    }
    if (doc.eventType === '210200') {
      await prisma.sefazInboxDocument.update({
        where: { id: existing.id },
        data: { manifestationStatus: 'CONFIRMED' },
      })
      return { created: false, updated: true }
    }

    return { created: false, updated: false }
  }

  // Check if this NF-e was ALREADY imported into inventory (e.g. manually via FSist)
  const existingMovement = await prisma.stockMovement.findUnique({
    where: { nfeAccessKey: doc.accessKey },
    select: { id: true },
  })

  const existingInbox = await prisma.sefazInboxDocument.findUnique({
    where: { accessKey: doc.accessKey },
  })

  if (doc.kind === 'PROC_NFE') {
    if (!existingInbox) {
      await prisma.sefazInboxDocument.create({
        data: {
          certificateId,
          accessKey: doc.accessKey,
          nsu: doc.nsu,
          schemaType: 'PROC_NFE',
          invoiceNumber: doc.invoiceNumber,
          series: doc.series,
          issuedAt: doc.issuedAt,
          supplierCnpj: doc.supplierCnpj,
          supplierName: doc.supplierName,
          totalValue: doc.totalValue,
          nfeSituation: 'AUTHORIZED',
          manifestationStatus: 'SCIENCE_SENT',
          inboxStatus: existingMovement ? 'IMPORTED' : 'READY_TO_IMPORT',
          xmlContent: doc.rawXml,
          importedMovementId: existingMovement?.id ?? null,
        },
      })
      return { created: true, updated: false }
    }

    // Upgrade existing RES_NFE (or refresh XML) while preserving DISCARDED/CANCELLED/IMPORTED states
    let nextStatus = existingInbox.inboxStatus
    if (existingMovement) {
      nextStatus = 'IMPORTED'
    } else if (existingInbox.nfeSituation === 'CANCELLED') {
      nextStatus = 'CANCELLED'
    } else if (existingInbox.inboxStatus === 'PENDING_XML') {
      nextStatus = 'READY_TO_IMPORT'
    }

    await prisma.sefazInboxDocument.update({
      where: { id: existingInbox.id },
      data: {
        nsu: doc.nsu || existingInbox.nsu,
        schemaType: 'PROC_NFE',
        invoiceNumber: doc.invoiceNumber ?? existingInbox.invoiceNumber,
        series: doc.series ?? existingInbox.series,
        issuedAt: doc.issuedAt ?? existingInbox.issuedAt,
        supplierCnpj: doc.supplierCnpj || existingInbox.supplierCnpj,
        supplierName: doc.supplierName || existingInbox.supplierName,
        totalValue: doc.totalValue || existingInbox.totalValue,
        xmlContent: doc.rawXml,
        inboxStatus: nextStatus,
        importedMovementId:
          existingMovement?.id ?? existingInbox.importedMovementId,
      },
    })
    return { created: false, updated: true }
  }

  // doc.kind === 'RES_NFE'
  const invoiceNumberFromKey = String(
    Number.parseInt(doc.accessKey.slice(25, 34), 10) || ''
  )
  const seriesFromKey = String(
    Number.parseInt(doc.accessKey.slice(22, 25), 10) || ''
  )

  if (!existingInbox) {
    let initialStatus: 'PENDING_XML' | 'IMPORTED' | 'CANCELLED' = 'PENDING_XML'
    if (existingMovement) initialStatus = 'IMPORTED'
    else if (doc.nfeSituation === 'CANCELLED') initialStatus = 'CANCELLED'

    await prisma.sefazInboxDocument.create({
      data: {
        certificateId,
        accessKey: doc.accessKey,
        nsu: doc.nsu,
        schemaType: 'RES_NFE',
        invoiceNumber: invoiceNumberFromKey || null,
        series: seriesFromKey || null,
        issuedAt: doc.issuedAt,
        supplierCnpj: doc.supplierCnpj,
        supplierName: doc.supplierName,
        totalValue: doc.totalValue,
        nfeSituation: doc.nfeSituation,
        manifestationStatus: 'NONE',
        inboxStatus: initialStatus,
        importedMovementId: existingMovement?.id ?? null,
      },
    })
    return { created: true, updated: false }
  }

  // Already exists: never downgrade a PROC_NFE back to RES_NFE, only refresh situation/import link
  let nextStatus = existingInbox.inboxStatus
  if (existingMovement) {
    nextStatus = 'IMPORTED'
  } else if (
    doc.nfeSituation === 'CANCELLED' &&
    existingInbox.inboxStatus !== 'IMPORTED'
  ) {
    nextStatus = 'CANCELLED'
  }

  await prisma.sefazInboxDocument.update({
    where: { id: existingInbox.id },
    data: {
      nfeSituation: doc.nfeSituation,
      inboxStatus: nextStatus,
      importedMovementId:
        existingMovement?.id ?? existingInbox.importedMovementId,
    },
  })
  return { created: false, updated: true }
}

/**
 * Synchronizes incoming NF-es for a single CNPJ via `NFeDistribuicaoDFe` (`ultNSU`),
 * strictly honoring the SEFAZ anti-656 cooldown (65 min) to safely coexist with
 * other systems (accounting/ERP/NEX) querying the same CNPJ.
 */
export async function syncCertificateByNsu(params: {
  certificateId: string
  triggeredBy: 'AUTO' | 'MANUAL'
  userId?: string
  client?: SefazDfeClient
}): Promise<SyncCertificateResult> {
  const { certificateId, triggeredBy, userId } = params
  const client = params.client ?? new SefazDfeClient()

  if (activeCertificateSyncs.has(certificateId)) {
    throw new BadRequestError(
      'Já existe uma sincronização em andamento para este CNPJ. Aguarde a conclusão.'
    )
  }

  const cert = await prisma.fiscalCertificate.findUnique({
    where: { id: certificateId },
  })
  if (!cert) {
    throw new BadRequestError('Certificado digital não encontrado.')
  }
  if (!cert.active) {
    throw new BadRequestError('Este certificado digital está desativado.')
  }

  const now = new Date()
  if (cert.validUntil <= now) {
    throw new BadRequestError(
      `O Certificado Digital A1 do CNPJ ${cert.cnpj} está vencido. Faça a renovação nas Configurações antes de sincronizar.`
    )
  }

  // Strict Anti-656 cooldown check
  if (cert.nextAllowedSyncAt && cert.nextAllowedSyncAt > now) {
    const allowedAtLabel = formatHourMinute(cert.nextAllowedSyncAt)
    throw new BadRequestError(
      `Proteção anti-bloqueio SEFAZ (erro 656): nova consulta para este CNPJ liberada às ${allowedAtLabel}. Para baixar uma nota específica agora sem aguardar a janela de NSU, use "Buscar por Chave".`
    )
  }

  activeCertificateSyncs.add(certificateId)
  try {
    const { pfxBuffer, password } = decryptFiscalCredentials({
      encryptedPfx: cert.encryptedPfx,
      encryptedPassword: cert.encryptedPassword,
      encryptionIv: cert.encryptionIv,
      encryptionAuthTag: cert.encryptionAuthTag,
    })
    const parsedCert = parsePkcs12Certificate(pfxBuffer, password)

    let currentNsu = padNsu(cert.lastNsu)
    let latestMaxNsu: string | null = cert.maxNsu
    let finalCStat = '137'
    let finalXMotivo = 'Nenhum documento localizado'
    let totalProcessed = 0
    let newInvoicesCount = 0
    let updatedInvoicesCount = 0
    let reachedEnd = false
    let throttledBy656 = false

    for (let batch = 0; batch < MAX_BATCHES_PER_SYNC; batch++) {
      const response = await client.distribuicaoDFeByNsu({
        environment: cert.environment,
        ufCode: cert.ufCode,
        cnpj: cert.cnpj,
        ultNsu: currentNsu,
        keyPem: parsedCert.keyPem,
        certPem: parsedCert.certPem,
        caPems: parsedCert.caPems,
      })

      finalCStat = response.cStat
      finalXMotivo = response.xMotivo

      if (response.maxNsu) {
        latestMaxNsu = response.maxNsu
      }

      // Advance NSU monotonically (never regress)
      if (response.ultNsu && response.ultNsu > currentNsu) {
        currentNsu = response.ultNsu
      }

      if (response.cStat === '656') {
        throttledBy656 = true
        finalXMotivo =
          'Consumo indevido (656): outro sistema ou consulta recente já acessou este CNPJ na SEFAZ. Nova janela liberada em 65 minutos.'
        reachedEnd = true
        break
      }

      if (response.cStat === '137') {
        reachedEnd = true
        break
      }

      if (response.cStat !== '138') {
        reachedEnd = true
        break
      }

      for (const doc of response.documents) {
        totalProcessed++
        const { created, updated } = await ingestDfeDocument(cert.id, doc)
        if (created) newInvoicesCount++
        if (updated) updatedInvoicesCount++
      }

      // Stop as soon as ultNSU catches up with maxNSU (SEFAZ requires 1h wait after this!)
      if (!response.maxNsu || currentNsu >= response.maxNsu) {
        reachedEnd = true
        break
      }

      // If SEFAZ returned 0 docs in a 138 response, avoid infinite loops
      if (response.documents.length === 0) {
        reachedEnd = true
        break
      }
    }

    const finishedAt = new Date()
    // Apply 65-min cooldown whenever we hit 137, 656, or ultNSU === maxNSU
    const nextAllowedSyncAt =
      reachedEnd || throttledBy656
        ? addMinutes(finishedAt, SEFAZ_COOLDOWN_MINUTES)
        : null

    await prisma.$transaction([
      prisma.fiscalCertificate.update({
        where: { id: cert.id },
        data: {
          lastNsu: currentNsu,
          maxNsu: latestMaxNsu,
          lastSyncAt: finishedAt,
          nextAllowedSyncAt,
          lastSyncStatus: finalCStat,
          lastSyncMessage: finalXMotivo,
        },
      }),
      prisma.sefazSyncLog.create({
        data: {
          certificateId: cert.id,
          triggeredBy,
          cStat: finalCStat,
          xMotivo: finalXMotivo,
          ultNsu: currentNsu,
          maxNsu: latestMaxNsu,
          documentsProcessed: totalProcessed,
          newInvoicesCount,
        },
      }),
    ])

    if (userId) {
      await logAction({
        userId,
        action: 'UPDATE',
        resource: 'SEFAZ_INBOX',
        resourceId: cert.id,
        details: `Sincronizou SEFAZ DF-e do CNPJ ${cert.cnpj} (${cert.label || cert.companyName}): cStat ${finalCStat} — ${totalProcessed} doc(s), ${newInvoicesCount} nova(s) NF-e(s).`,
      })
    }

    return {
      certificateId: cert.id,
      cnpj: cert.cnpj,
      cStat: finalCStat,
      xMotivo: finalXMotivo,
      ultNsu: currentNsu,
      maxNsu: latestMaxNsu,
      documentsProcessed: totalProcessed,
      newInvoicesCount,
      updatedInvoicesCount,
      nextAllowedSyncAt,
      reachedEnd,
      throttledBy656,
    }
  } finally {
    activeCertificateSyncs.delete(certificateId)
  }
}

/**
 * Manually sends event `210210 — Ciência da Operação` (accepting `cStat 573` duplicate
 * if another ERP already manifested it) and immediately queries `consChNFe` to download
 * the full `procNFe` XML.
 */
export async function manifestScienceAndFetchXml(params: {
  documentId: string
  userId: string
  client?: SefazDfeClient
}) {
  const { documentId, userId } = params
  const client = params.client ?? new SefazDfeClient()

  const doc = await prisma.sefazInboxDocument.findUnique({
    where: { id: documentId },
    include: { certificate: true },
  })
  if (!doc) {
    throw new BadRequestError(
      'Documento NF-e não encontrado na Caixa de Entrada.'
    )
  }
  if (doc.xmlContent) {
    return {
      documentId: doc.id,
      manifestationStatus: doc.manifestationStatus,
      inboxStatus: doc.inboxStatus,
      xmlAvailable: true,
      message: 'O XML completo desta NF-e já está disponível.',
    }
  }
  if (!doc.certificate.active || doc.certificate.validUntil <= new Date()) {
    throw new BadRequestError(
      'O Certificado Digital A1 vinculado a este CNPJ está inativo ou vencido.'
    )
  }

  const { pfxBuffer, password } = decryptFiscalCredentials({
    encryptedPfx: doc.certificate.encryptedPfx,
    encryptedPassword: doc.certificate.encryptedPassword,
    encryptionIv: doc.certificate.encryptionIv,
    encryptionAuthTag: doc.certificate.encryptionAuthTag,
  })
  const parsedCert = parsePkcs12Certificate(pfxBuffer, password)

  let scienceMsg = ''
  // Step 1: Send Ciência (210210) if not yet marked manifested
  if (doc.manifestationStatus === 'NONE') {
    const eventRes = await client.manifestScience({
      environment: doc.certificate.environment,
      cnpj: doc.certificate.cnpj,
      accessKey: doc.accessKey,
      keyPem: parsedCert.keyPem,
      certPem: parsedCert.certPem,
      caPems: parsedCert.caPems,
    })

    if (!eventRes.isSuccess) {
      throw new BadRequestError(
        `SEFAZ recusou a Ciência da Operação (cStat ${eventRes.eventCStat}): ${eventRes.eventXMotivo}`
      )
    }

    await prisma.sefazInboxDocument.update({
      where: { id: doc.id },
      data: { manifestationStatus: 'SCIENCE_SENT' },
    })

    scienceMsg = eventRes.isAlreadyManifested
      ? 'Ciência já havia sido registrada anteriormente (outro sistema).'
      : 'Ciência da Operação registrada na SEFAZ.'
  }

  // Step 2: Query full XML via consChNFe (does NOT affect ultNSU cursor!)
  const fetchRes = await client.distribuicaoDFeByAccessKey({
    environment: doc.certificate.environment,
    ufCode: doc.certificate.ufCode,
    cnpj: doc.certificate.cnpj,
    accessKey: doc.accessKey,
    keyPem: parsedCert.keyPem,
    certPem: parsedCert.certPem,
    caPems: parsedCert.caPems,
  })

  const procDoc = fetchRes.documents.find((d) => d.kind === 'PROC_NFE')
  if (procDoc) {
    await ingestDfeDocument(doc.certificateId, procDoc)
    const updated = await prisma.sefazInboxDocument.findUnique({
      where: { id: doc.id },
    })

    await logAction({
      userId,
      action: 'UPDATE',
      resource: 'SEFAZ_INBOX',
      resourceId: doc.id,
      details: `Manifestou Ciência (210210) e baixou XML completo da NF-e ${updated?.invoiceNumber || doc.accessKey} (${doc.supplierName}).`,
    })

    return {
      documentId: doc.id,
      manifestationStatus: updated?.manifestationStatus ?? 'SCIENCE_SENT',
      inboxStatus: updated?.inboxStatus ?? 'READY_TO_IMPORT',
      xmlAvailable: true,
      message: `${scienceMsg ? `${scienceMsg} ` : ''}XML completo baixado e pronto para importação!`,
    }
  }

  await logAction({
    userId,
    action: 'UPDATE',
    resource: 'SEFAZ_INBOX',
    resourceId: doc.id,
    details: `Manifestou Ciência (210210) para NF-e ${doc.accessKey} (${doc.supplierName}); XML ainda em liberação pela SEFAZ (cStat ${fetchRes.cStat}).`,
  })

  return {
    documentId: doc.id,
    manifestationStatus: 'SCIENCE_SENT' as const,
    inboxStatus: doc.inboxStatus,
    xmlAvailable: false,
    message: `${scienceMsg ? `${scienceMsg} ` : ''}A SEFAZ pode levar alguns segundos para liberar o XML completo (retorno ${fetchRes.cStat}: ${fetchRes.xMotivo}). Clique novamente em "Baixar XML" em instantes.`,
  }
}

/**
 * Direct query by 44-digit NF-e Access Key (`consChNFe`) without advancing or colliding
 * with `ultNSU` (ideal when another system already queries `distNSU` on the same CNPJ).
 */
export async function fetchInvoiceByAccessKey(params: {
  certificateId: string
  accessKey: string
  sendScienceIfNeeded: boolean
  userId: string
  client?: SefazDfeClient
}) {
  const { certificateId, sendScienceIfNeeded, userId } = params
  const client = params.client ?? new SefazDfeClient()
  const cleanKey = params.accessKey.replace(/\D/g, '')

  if (cleanKey.length !== 44) {
    throw new BadRequestError(
      'Informe uma chave de acesso válida com exatamente 44 dígitos numéricos.'
    )
  }

  const cert = await prisma.fiscalCertificate.findUnique({
    where: { id: certificateId },
  })
  if (!cert || !cert.active) {
    throw new BadRequestError('Certificado digital não encontrado ou inativo.')
  }
  if (cert.validUntil <= new Date()) {
    throw new BadRequestError(
      `O Certificado Digital A1 do CNPJ ${cert.cnpj} está vencido.`
    )
  }

  const { pfxBuffer, password } = decryptFiscalCredentials({
    encryptedPfx: cert.encryptedPfx,
    encryptedPassword: cert.encryptedPassword,
    encryptionIv: cert.encryptionIv,
    encryptionAuthTag: cert.encryptionAuthTag,
  })
  const parsedCert = parsePkcs12Certificate(pfxBuffer, password)

  let scienceSent = false
  if (sendScienceIfNeeded) {
    const eventRes = await client.manifestScience({
      environment: cert.environment,
      cnpj: cert.cnpj,
      accessKey: cleanKey,
      keyPem: parsedCert.keyPem,
      certPem: parsedCert.certPem,
      caPems: parsedCert.caPems,
    })
    if (!eventRes.isSuccess) {
      throw new BadRequestError(
        `SEFAZ recusou a Ciência da Operação (cStat ${eventRes.eventCStat}): ${eventRes.eventXMotivo}`
      )
    }
    scienceSent = true
  }

  const fetchRes = await client.distribuicaoDFeByAccessKey({
    environment: cert.environment,
    ufCode: cert.ufCode,
    cnpj: cert.cnpj,
    accessKey: cleanKey,
    keyPem: parsedCert.keyPem,
    certPem: parsedCert.certPem,
    caPems: parsedCert.caPems,
  })

  if (fetchRes.cStat === '656') {
    throw new BadRequestError(
      'SEFAZ retornou Consumo Indevido (656) para este CNPJ. Aguarde 1 hora antes de nova consulta.'
    )
  }

  for (const d of fetchRes.documents) {
    await ingestDfeDocument(cert.id, d)
  }

  const saved = await prisma.sefazInboxDocument.findUnique({
    where: { accessKey: cleanKey },
  })

  if (saved && scienceSent && saved.manifestationStatus === 'NONE') {
    await prisma.sefazInboxDocument.update({
      where: { id: saved.id },
      data: { manifestationStatus: 'SCIENCE_SENT' },
    })
  }

  await logAction({
    userId,
    action: 'CREATE',
    resource: 'SEFAZ_INBOX',
    resourceId: saved?.id ?? cert.id,
    details: `Consultou NF-e por chave ${cleanKey} no CNPJ ${cert.cnpj}: cStat ${fetchRes.cStat} (${fetchRes.documents.length} doc).`,
  })

  return {
    cStat: fetchRes.cStat,
    xMotivo: fetchRes.xMotivo,
    documentId: saved?.id ?? null,
    xmlAvailable: Boolean(saved?.xmlContent),
    message: saved?.xmlContent
      ? 'NF-e localizada e XML completo salvo na Caixa de Entrada!'
      : scienceSent
        ? `Ciência registrada, porém a SEFAZ ainda está disponibilizando o XML (${fetchRes.cStat}: ${fetchRes.xMotivo}). Tente buscar novamente em alguns segundos.`
        : `Retorno SEFAZ (${fetchRes.cStat}): ${fetchRes.xMotivo}`,
  }
}

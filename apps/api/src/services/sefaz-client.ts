import https from 'node:https'
import tls from 'node:tls'
import { gunzipSync } from 'node:zlib'
import { cleanPemCertificateBody } from '@/lib/fiscal-crypto'
import { parseNfeXml } from '@/utils/nfe-parser'
import { SignedXml } from 'xml-crypto'

export type SefazEnv = 'PRODUCTION' | 'HOMOLOGATION'

export const SEFAZ_ENDPOINTS = {
  PRODUCTION: {
    distribuicaoDFe:
      'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
    recepcaoEvento:
      'https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx',
  },
  HOMOLOGATION: {
    distribuicaoDFe:
      'https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
    recepcaoEvento:
      'https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx',
  },
} as const

export const SOAP_ACTIONS = {
  distribuicaoDFe:
    'http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse',
  recepcaoEvento:
    'http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEventoNF',
} as const

export interface SefazResNfeDocument {
  kind: 'RES_NFE'
  nsu: string
  schema: string
  accessKey: string
  supplierCnpj: string
  supplierName: string
  issuedAt: Date | null
  totalValue: number
  nfeSituation: 'AUTHORIZED' | 'CANCELLED' | 'DENIED'
  rawXml: string
}

export interface SefazProcNfeDocument {
  kind: 'PROC_NFE'
  nsu: string
  schema: string
  accessKey: string
  invoiceNumber: string | null
  series: string | null
  supplierCnpj: string
  supplierName: string
  issuedAt: Date | null
  totalValue: number
  rawXml: string
}

export interface SefazEventDocument {
  kind: 'EVENT'
  nsu: string
  schema: string
  accessKey: string
  eventType: string // 110111/110112 cancelamento, 210210 ciência, 210200 confirmação
  description: string | null
  rawXml: string
}

export interface SefazOtherDocument {
  kind: 'OTHER'
  nsu: string
  schema: string
  rawXml: string
}

export type ParsedDfeDocument =
  | SefazResNfeDocument
  | SefazProcNfeDocument
  | SefazEventDocument
  | SefazOtherDocument

export interface DistribuicaoDFeResult {
  cStat: string
  xMotivo: string
  ultNsu: string | null
  maxNsu: string | null
  documents: ParsedDfeDocument[]
}

export interface RecepcaoEventoResult {
  batchCStat: string
  batchXMotivo: string
  eventCStat: string
  eventXMotivo: string
  protocol: string | null
  isSuccess: boolean
  isAlreadyManifested: boolean
}

export type SefazTransportFn = (params: {
  url: string
  soapAction: string
  xmlBody: string
  keyPem: string
  certPem: string
  caPems?: string[]
  timeoutMs?: number
}) => Promise<string>

function decodeXmlText(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim()
}

function extractTag(xml: string, tag: string): string | null {
  const regex = new RegExp(
    `<(?:[a-zA-Z0-9_]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_]+:)?${tag}>`,
    'i'
  )
  const m = regex.exec(xml)
  return m ? decodeXmlText(m[1]) : null
}

function extractBlock(xml: string, tag: string): string | null {
  const regex = new RegExp(
    `<(?:[a-zA-Z0-9_]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_]+:)?${tag}>`,
    'i'
  )
  const m = regex.exec(xml)
  return m ? m[1] : null
}

export function padNsu(nsu: string | number): string {
  const digits = String(nsu ?? '0').replace(/\D/g, '')
  return digits.padStart(15, '0').slice(-15)
}

export function formatSefazDateTime(date = new Date()): string {
  // Brasília standard UTC-03:00 (SEFAZ Ambiente Nacional expects offset without ms)
  const brt = new Date(date.getTime() - 3 * 60 * 60 * 1000)
  return `${brt.toISOString().slice(0, 19)}-03:00`
}

export function buildDistribuicaoDFeByNsuEnvelope(params: {
  environment: SefazEnv
  ufCode: string
  cnpj: string
  ultNsu: string
}): string {
  const tpAmb = params.environment === 'PRODUCTION' ? '1' : '2'
  const cnpj = params.cnpj.replace(/\D/g, '').padStart(14, '0').slice(-14)
  const ufCode = params.ufCode.replace(/\D/g, '').slice(0, 2) || '14'
  const ultNsu = padNsu(params.ultNsu)

  return `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDadosMsg><distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><tpAmb>${tpAmb}</tpAmb><cUFAutor>${ufCode}</cUFAutor><CNPJ>${cnpj}</CNPJ><distNSU><ultNSU>${ultNsu}</ultNSU></distNSU></distDFeInt></nfeDadosMsg></nfeDistDFeInteresse></soap12:Body></soap12:Envelope>`
}

export function buildDistribuicaoDFeByKeyEnvelope(params: {
  environment: SefazEnv
  ufCode: string
  cnpj: string
  accessKey: string
}): string {
  const tpAmb = params.environment === 'PRODUCTION' ? '1' : '2'
  const cnpj = params.cnpj.replace(/\D/g, '').padStart(14, '0').slice(-14)
  const ufCode = params.ufCode.replace(/\D/g, '').slice(0, 2) || '14'
  const chNFe = params.accessKey.replace(/\D/g, '')

  if (chNFe.length !== 44) {
    throw new Error(
      'A chave de acesso da NF-e deve conter exatamente 44 dígitos.'
    )
  }

  return `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDadosMsg><distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><tpAmb>${tpAmb}</tpAmb><cUFAutor>${ufCode}</cUFAutor><CNPJ>${cnpj}</CNPJ><consChNFe><chNFe>${chNFe}</chNFe></consChNFe></distDFeInt></nfeDadosMsg></nfeDistDFeInteresse></soap12:Body></soap12:Envelope>`
}

/**
 * Builds and digitally signs (XMLDSig RSA-SHA1 / C14N) the SEFAZ event
 * `210210 — Ciencia da Operacao` wrapped in a SOAP 1.2 envelope.
 */
export function buildManifestScienceEventEnvelope(params: {
  environment: SefazEnv
  cnpj: string
  accessKey: string
  keyPem: string
  certPem: string
  eventDate?: Date
  lotId?: string
}): string {
  const tpAmb = params.environment === 'PRODUCTION' ? '1' : '2'
  const cnpj = params.cnpj.replace(/\D/g, '').padStart(14, '0').slice(-14)
  const chNFe = params.accessKey.replace(/\D/g, '')
  if (chNFe.length !== 44) {
    throw new Error(
      'A chave de acesso da NF-e deve conter exatamente 44 dígitos.'
    )
  }

  const tpEvento = '210210'
  const nSeqEvento = '1'
  const infEventoId = `ID${tpEvento}${chNFe}${nSeqEvento.padStart(2, '0')}`
  const dhEvento = formatSefazDateTime(params.eventDate ?? new Date())
  const idLote =
    (params.lotId ?? String(Date.now())).replace(/\D/g, '').slice(-15) || '1'

  const eventoXml = `<evento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><infEvento Id="${infEventoId}"><cOrgao>91</cOrgao><tpAmb>${tpAmb}</tpAmb><CNPJ>${cnpj}</CNPJ><chNFe>${chNFe}</chNFe><dhEvento>${dhEvento}</dhEvento><tpEvento>${tpEvento}</tpEvento><nSeqEvento>${nSeqEvento}</nSeqEvento><verEvento>1.00</verEvento><detEvento versao="1.00"><descEvento>Ciencia da Operacao</descEvento></detEvento></infEvento></evento>`

  const certBody = cleanPemCertificateBody(params.certPem)
  const signer = new SignedXml({
    privateKey: params.keyPem,
    publicCert: params.certPem,
    signatureAlgorithm: 'http://www.w3.org/2000/09/xmldsig#rsa-sha1',
    canonicalizationAlgorithm:
      'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
    getKeyInfoContent: () =>
      `<X509Data><X509Certificate>${certBody}</X509Certificate></X509Data>`,
  })

  signer.addReference({
    xpath: "//*[local-name(.)='infEvento']",
    transforms: [
      'http://www.w3.org/2000/09/xmldsig#enveloped-signature',
      'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
    ],
    digestAlgorithm: 'http://www.w3.org/2000/09/xmldsig#sha1',
  })

  signer.computeSignature(eventoXml, {
    location: {
      reference: "//*[local-name(.)='infEvento']",
      action: 'after',
    },
  })

  const signedEventoXml = signer
    .getSignedXml()
    .replace(/^<\?xml[^>]*\?>\s*/i, '')

  return `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4"><envEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><idLote>${idLote}</idLote>${signedEventoXml}</envEvento></nfeDadosMsg></soap12:Body></soap12:Envelope>`
}

function parseSafeDate(raw: string | null): Date | null {
  if (!raw) return null
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? `${raw}T12:00:00.000Z`
    : raw
  const d = new Date(normalized)
  return Number.isNaN(d.getTime()) ? null : d
}

function parseDocZipContent(
  nsu: string,
  schema: string,
  rawXml: string
): ParsedDfeDocument {
  const lowerSchema = schema.toLowerCase()

  // 1. Full NF-e (procNFe)
  if (
    lowerSchema.includes('procnfe') ||
    /<(?:[a-z0-9_]+:)?nfeProc\b/i.test(rawXml)
  ) {
    try {
      const parsed = parseNfeXml(rawXml)
      return {
        kind: 'PROC_NFE',
        nsu,
        schema,
        accessKey: parsed.accessKey,
        invoiceNumber: parsed.invoiceNumber || null,
        series: parsed.series || null,
        supplierCnpj: parsed.supplier.cnpj,
        supplierName:
          parsed.supplier.tradeName ||
          parsed.supplier.legalName ||
          'Fornecedor',
        issuedAt: parseSafeDate(parsed.issuedAt),
        totalValue: parsed.totals.totalInvoice,
        rawXml,
      }
    } catch {
      // Fallback extraction if non-standard procNFe
      const chNFe =
        extractTag(rawXml, 'chNFe')?.replace(/\D/g, '') ||
        rawXml.match(/Id="NFe(\d{44})"/i)?.[1] ||
        ''
      const emitBlock = extractBlock(rawXml, 'emit') || ''
      const ideBlock = extractBlock(rawXml, 'ide') || ''
      const totalBlock = extractBlock(rawXml, 'ICMSTot') || ''
      if (chNFe.length === 44) {
        return {
          kind: 'PROC_NFE',
          nsu,
          schema,
          accessKey: chNFe,
          invoiceNumber: extractTag(ideBlock, 'nNF'),
          series: extractTag(ideBlock, 'serie'),
          supplierCnpj: (extractTag(emitBlock, 'CNPJ') || '').replace(
            /\D/g,
            ''
          ),
          supplierName:
            extractTag(emitBlock, 'xFant') ||
            extractTag(emitBlock, 'xNome') ||
            'Fornecedor',
          issuedAt: parseSafeDate(extractTag(ideBlock, 'dhEmi')),
          totalValue:
            Number.parseFloat(extractTag(totalBlock, 'vNF') || '0') || 0,
          rawXml,
        }
      }
    }
  }

  // 2. NF-e Summary (resNFe)
  if (
    lowerSchema.includes('resnfe') ||
    /<(?:[a-z0-9_]+:)?resNFe\b/i.test(rawXml)
  ) {
    const accessKey = (extractTag(rawXml, 'chNFe') || '').replace(/\D/g, '')
    const supplierCnpj = (
      extractTag(rawXml, 'CNPJ') ||
      extractTag(rawXml, 'CPF') ||
      ''
    ).replace(/\D/g, '')
    const supplierName = extractTag(rawXml, 'xNome') || 'Fornecedor'
    const issuedAt = parseSafeDate(extractTag(rawXml, 'dhEmi'))
    const totalValue = Number.parseFloat(extractTag(rawXml, 'vNF') || '0') || 0
    const cSitNFe = extractTag(rawXml, 'cSitNFe')

    let nfeSituation: 'AUTHORIZED' | 'CANCELLED' | 'DENIED' = 'AUTHORIZED'
    if (cSitNFe === '3') nfeSituation = 'CANCELLED'
    else if (cSitNFe === '2') nfeSituation = 'DENIED'

    if (accessKey.length === 44) {
      return {
        kind: 'RES_NFE',
        nsu,
        schema,
        accessKey,
        supplierCnpj,
        supplierName,
        issuedAt,
        totalValue,
        nfeSituation,
        rawXml,
      }
    }
  }

  // 3. Events (procEventoNFe / resEvento — cancellations, manifestations, CC-e)
  if (
    lowerSchema.includes('evento') ||
    /<(?:[a-z0-9_]+:)?(?:procEventoNFe|resEvento)\b/i.test(rawXml)
  ) {
    const accessKey = (extractTag(rawXml, 'chNFe') || '').replace(/\D/g, '')
    const eventType = (extractTag(rawXml, 'tpEvento') || '').trim()
    const description =
      extractTag(rawXml, 'xEvento') || extractTag(rawXml, 'descEvento')
    if (accessKey.length === 44 && eventType) {
      return {
        kind: 'EVENT',
        nsu,
        schema,
        accessKey,
        eventType,
        description,
        rawXml,
      }
    }
  }

  return {
    kind: 'OTHER',
    nsu,
    schema,
    rawXml,
  }
}

export function parseDistribuicaoDFeResponse(
  soapXml: string
): DistribuicaoDFeResult {
  const retBlock = extractBlock(soapXml, 'retDistDFeInt')
  if (!retBlock) {
    const fault =
      extractTag(soapXml, 'Text') ||
      extractTag(soapXml, 'faultstring') ||
      'Resposta inesperada da SEFAZ (retDistDFeInt ausente).'
    throw new Error(`SEFAZ DF-e: ${fault}`)
  }

  const cStat = extractTag(retBlock, 'cStat') || '999'
  const xMotivo = extractTag(retBlock, 'xMotivo') || 'Sem mensagem da SEFAZ'
  const ultNsuRaw = extractTag(retBlock, 'ultNSU')
  const maxNsuRaw = extractTag(retBlock, 'maxNSU')

  const documents: ParsedDfeDocument[] = []
  const docZipRegex =
    /<(?:[a-zA-Z0-9_]+:)?docZip([^>]*)>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?docZip>/gi

  let match: RegExpExecArray | null = docZipRegex.exec(retBlock)
  while (match !== null) {
    const attrs = match[1] || ''
    const base64Body = (match[2] || '').replace(/\s+/g, '')
    const nsuMatch = attrs.match(/NSU="([^"]+)"/i)
    const schemaMatch = attrs.match(/schema="([^"]+)"/i)
    const nsu = padNsu(nsuMatch?.[1] || '0')
    const schema = schemaMatch?.[1] || ''

    try {
      const gzipped = Buffer.from(base64Body, 'base64')
      const xmlText = gunzipSync(gzipped).toString('utf8')
      documents.push(parseDocZipContent(nsu, schema, xmlText))
    } catch {
      // Skip malformed docZip without aborting the batch
    }

    match = docZipRegex.exec(retBlock)
  }

  return {
    cStat,
    xMotivo,
    ultNsu: ultNsuRaw ? padNsu(ultNsuRaw) : null,
    maxNsu: maxNsuRaw ? padNsu(maxNsuRaw) : null,
    documents,
  }
}

export function parseRecepcaoEventoResponse(
  soapXml: string
): RecepcaoEventoResult {
  const retEnvBlock = extractBlock(soapXml, 'retEnvEvento')
  if (!retEnvBlock) {
    const fault =
      extractTag(soapXml, 'Text') ||
      extractTag(soapXml, 'faultstring') ||
      'Resposta inesperada da SEFAZ (retEnvEvento ausente).'
    throw new Error(`SEFAZ Evento: ${fault}`)
  }

  const retEventoBlock = extractBlock(retEnvBlock, 'retEvento')
  const headerPart = retEventoBlock
    ? retEnvBlock.slice(0, retEnvBlock.indexOf('<retEvento'))
    : retEnvBlock

  const batchCStat = extractTag(headerPart, 'cStat') || '999'
  const batchXMotivo =
    extractTag(headerPart, 'xMotivo') || 'Sem mensagem da SEFAZ'

  const infEventoBlock = retEventoBlock
    ? extractBlock(retEventoBlock, 'infEvento') || retEventoBlock
    : ''

  const eventCStat = extractTag(infEventoBlock, 'cStat') || batchCStat
  const eventXMotivo = extractTag(infEventoBlock, 'xMotivo') || batchXMotivo
  const protocol = extractTag(infEventoBlock, 'nProt')

  // 135 = Evento registrado e vinculado a NF-e
  // 136 = Evento registrado, mas não vinculado a NF-e
  // 573 = Duplicidade de Evento (outro sistema já manifestou Ciência!)
  const isAlreadyManifested = eventCStat === '573'
  const isSuccess =
    eventCStat === '135' || eventCStat === '136' || isAlreadyManifested

  return {
    batchCStat,
    batchXMotivo,
    eventCStat,
    eventXMotivo,
    protocol,
    isSuccess,
    isAlreadyManifested,
  }
}

export const defaultSefazTransport: SefazTransportFn = ({
  url,
  soapAction,
  xmlBody,
  keyPem,
  certPem,
  caPems = [],
  timeoutMs = 30_000,
}) => {
  return new Promise((resolve, reject) => {
    const target = new URL(url)
    const bodyBuffer = Buffer.from(xmlBody, 'utf8')

    // Combine Node default root store + ICP-Brasil CAs embedded in the user's A1 `.pfx`
    const trustedCas =
      caPems.length > 0 ? [...tls.rootCertificates, ...caPems] : undefined

    const req = https.request(
      {
        hostname: target.hostname,
        port: target.port ? Number(target.port) : 443,
        path: `${target.pathname}${target.search}`,
        method: 'POST',
        key: keyPem,
        cert: certPem,
        ...(trustedCas ? { ca: trustedCas } : {}),
        rejectUnauthorized: true,
        minVersion: 'TLSv1.2',
        timeout: timeoutMs,
        headers: {
          'Content-Type': `application/soap+xml; charset=utf-8; action="${soapAction}"`,
          'Content-Length': bodyBuffer.length,
          'User-Agent': 'MasterAdmin-SEFAZ-DFe/1.0',
        },
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          if (
            res.statusCode &&
            res.statusCode >= 500 &&
            !text.includes('ret')
          ) {
            reject(
              new Error(
                `SEFAZ indisponível temporariamente (HTTP ${res.statusCode}).`
              )
            )
            return
          }
          resolve(text)
        })
      }
    )

    req.on('timeout', () => {
      req.destroy()
      reject(
        new Error(
          'Tempo esgotado (timeout) ao comunicar com o WebService da SEFAZ.'
        )
      )
    })

    req.on('error', (err) => {
      reject(
        new Error(
          `Falha de conexão mTLS com a SEFAZ: ${err.message || 'erro de rede'}`
        )
      )
    })

    req.write(bodyBuffer)
    req.end()
  })
}

export class SefazDfeClient {
  private readonly transport: SefazTransportFn

  constructor(transport: SefazTransportFn = defaultSefazTransport) {
    this.transport = transport
  }

  async distribuicaoDFeByNsu(params: {
    environment: SefazEnv
    ufCode: string
    cnpj: string
    ultNsu: string
    keyPem: string
    certPem: string
    caPems?: string[]
  }): Promise<DistribuicaoDFeResult> {
    const xmlBody = buildDistribuicaoDFeByNsuEnvelope(params)
    const responseXml = await this.transport({
      url: SEFAZ_ENDPOINTS[params.environment].distribuicaoDFe,
      soapAction: SOAP_ACTIONS.distribuicaoDFe,
      xmlBody,
      keyPem: params.keyPem,
      certPem: params.certPem,
      caPems: params.caPems,
    })
    return parseDistribuicaoDFeResponse(responseXml)
  }

  async distribuicaoDFeByAccessKey(params: {
    environment: SefazEnv
    ufCode: string
    cnpj: string
    accessKey: string
    keyPem: string
    certPem: string
    caPems?: string[]
  }): Promise<DistribuicaoDFeResult> {
    const xmlBody = buildDistribuicaoDFeByKeyEnvelope(params)
    const responseXml = await this.transport({
      url: SEFAZ_ENDPOINTS[params.environment].distribuicaoDFe,
      soapAction: SOAP_ACTIONS.distribuicaoDFe,
      xmlBody,
      keyPem: params.keyPem,
      certPem: params.certPem,
      caPems: params.caPems,
    })
    return parseDistribuicaoDFeResponse(responseXml)
  }

  async manifestScience(params: {
    environment: SefazEnv
    cnpj: string
    accessKey: string
    keyPem: string
    certPem: string
    caPems?: string[]
  }): Promise<RecepcaoEventoResult> {
    const xmlBody = buildManifestScienceEventEnvelope(params)
    const responseXml = await this.transport({
      url: SEFAZ_ENDPOINTS[params.environment].recepcaoEvento,
      soapAction: SOAP_ACTIONS.recepcaoEvento,
      xmlBody,
      keyPem: params.keyPem,
      certPem: params.certPem,
      caPems: params.caPems,
    })
    return parseRecepcaoEventoResponse(responseXml)
  }
}

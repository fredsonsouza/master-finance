export interface ParsedNfeLot {
  batchNumber: string | null
  quantity: number
  manufacturedAt: string | null // YYYY-MM-DD
  expirationDate: string | null // YYYY-MM-DD
  source: 'rastro' | 'regex'
}

export interface ParsedNfeItem {
  nItem: number
  cProd: string
  cEAN: string | null
  xProd: string
  ncm: string | null
  cfop: string | null
  uCom: string
  qCom: number
  vUnCom: number
  vProd: number
  vDesc: number
  vFrete: number
  vIpi: number
  vOutro: number
  vItemNet: number
  netUnitCost: number
  infAdProd: string | null
  lots: ParsedNfeLot[]
}

export interface ParsedNfeSupplier {
  cnpj: string
  legalName: string
  tradeName: string | null
  phone: string | null
  city: string | null
  state: string | null
}

export interface ParsedNfe {
  accessKey: string
  invoiceNumber: string
  series: string | null
  issuedAt: string // ISO date or YYYY-MM-DD
  supplier: ParsedNfeSupplier
  totals: {
    totalProducts: number
    totalDiscount: number
    totalFreight: number
    totalInvoice: number
  }
  items: ParsedNfeItem[]
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    )
    .trim()
}

function extractFirstBlock(xml: string, tag: string): string | null {
  const regex = new RegExp(
    `<(?:[a-zA-Z0-9_]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_]+:)?${tag}>`,
    'i'
  )
  const match = regex.exec(xml)
  return match ? match[1] : null
}

function extractAllBlocks(xml: string, tag: string): string[] {
  const regex = new RegExp(
    `<(?:[a-zA-Z0-9_]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_]+:)?${tag}>`,
    'gi'
  )
  const results: string[] = []
  let match: RegExpExecArray | null = regex.exec(xml)
  while (match !== null) {
    results.push(match[0])
    match = regex.exec(xml)
  }
  return results
}

function extractTagText(xml: string, tag: string): string | null {
  const block = extractFirstBlock(xml, tag)
  if (block === null) return null
  const decoded = decodeXmlEntities(block)
  return decoded.length > 0 ? decoded : null
}

function extractTagNumber(xml: string, tag: string): number {
  const raw = extractTagText(xml, tag)
  if (!raw) return 0
  const parsed = Number.parseFloat(raw.replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : 0
}

function normalizeYmdDate(raw: string | null): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed
  }
  // DD/MM/YYYY
  const brFull = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed)
  if (brFull) {
    return `${brFull[3]}-${brFull[2]}-${brFull[1]}`
  }
  // MM/YYYY -> last day of that month
  const brMonthYear = /^(\d{2})\/(\d{4})$/.exec(trimmed)
  if (brMonthYear) {
    const month = Number.parseInt(brMonthYear[1], 10)
    const year = Number.parseInt(brMonthYear[2], 10)
    if (month >= 1 && month <= 12) {
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
      return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
    }
  }
  // MM/YY -> last day of 20YY-MM
  const brMonthShortYear = /^(\d{2})\/(\d{2})$/.exec(trimmed)
  if (brMonthShortYear) {
    const month = Number.parseInt(brMonthShortYear[1], 10)
    const year = 2000 + Number.parseInt(brMonthShortYear[2], 10)
    if (month >= 1 && month <= 12) {
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
      return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
    }
  }
  return null
}

function parseFallbackLotFromText(
  text: string,
  defaultQty: number
): ParsedNfeLot | null {
  if (!text.trim()) return null

  const lotMatch =
    /(?:lote|lt\.?|l:)\s*[:#-]?\s*([A-Z0-9][A-Z0-9./-]{1,30})/i.exec(text)
  const valMatch =
    /(?:val(?:idade)?|venc(?:imento)?|v:)\s*[:#-]?\s*(\d{2}\/\d{2}\/\d{4}|\d{2}\/\d{4}|\d{2}\/\d{2}|\d{4}-\d{2}-\d{2})/i.exec(
      text
    )
  const fabMatch =
    /(?:fab(?:rica[cç][aã]o)?|f:)\s*[:#-]?\s*(\d{2}\/\d{2}\/\d{4}|\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})/i.exec(
      text
    )

  const batchNumber = lotMatch?.[1]?.trim() || null
  const expirationDate = normalizeYmdDate(valMatch?.[1] || null)
  const manufacturedAt = normalizeYmdDate(fabMatch?.[1] || null)

  if (!batchNumber && !expirationDate) {
    return null
  }

  return {
    batchNumber,
    quantity: defaultQty,
    manufacturedAt,
    expirationDate,
    source: 'regex',
  }
}

export function normalizeCnpj(raw: string): string {
  return raw.replace(/\D/g, '')
}

export function calculateConvertedUnitCost(
  netItemTotal: number,
  qCom: number,
  conversionFactor: number
): { convertedQuantity: number; netUnitCost: number } {
  const safeFactor =
    Number.isFinite(conversionFactor) && conversionFactor > 0
      ? conversionFactor
      : 1
  const convertedQuantity = Math.max(1, Math.round(qCom * safeFactor))
  const netUnitCost =
    convertedQuantity > 0
      ? Number((netItemTotal / convertedQuantity).toFixed(4))
      : 0
  return { convertedQuantity, netUnitCost }
}

export function parseNfeXml(xmlInput: string): ParsedNfe {
  if (!xmlInput || typeof xmlInput !== 'string') {
    throw new Error('Conteúdo XML inválido ou vazio.')
  }

  // Strip digital signature block to avoid false tag collisions
  const xml = xmlInput.replace(/<Signature[\s\S]*?<\/Signature>/gi, '')

  const infNFeMatch = /<infNFe([^>]*)>([\s\S]*?)<\/infNFe>/i.exec(xml)
  if (!infNFeMatch) {
    throw new Error(
      'Arquivo XML não reconhecido como NF-e válida (tag <infNFe> não encontrada).'
    )
  }

  const infNFeAttrs = infNFeMatch[1] || ''
  const infNFeContent = infNFeMatch[2] || ''

  // Extract 44-digit NF-e access key from <chNFe> or infNFe Id="NFe..."
  let accessKey = extractTagText(xml, 'chNFe')?.replace(/\D/g, '') || ''
  if (accessKey.length !== 44) {
    const idAttr = /Id\s*=\s*["'](?:NFe)?(\d{44})["']/i.exec(infNFeAttrs)
    if (idAttr?.[1]) {
      accessKey = idAttr[1]
    }
  }

  if (accessKey.length !== 44) {
    throw new Error(
      'Não foi possível identificar a Chave de Acesso (44 dígitos) da NF-e.'
    )
  }

  const ideBlock = extractFirstBlock(infNFeContent, 'ide') || ''
  const invoiceNumber = extractTagText(ideBlock, 'nNF') || ''
  const series = extractTagText(ideBlock, 'serie')
  const rawIssuedAt =
    extractTagText(ideBlock, 'dhEmi') || extractTagText(ideBlock, 'dEmi')
  const issuedAt = rawIssuedAt
    ? rawIssuedAt.slice(0, 10)
    : new Date().toISOString().slice(0, 10)

  const emitBlock = extractFirstBlock(infNFeContent, 'emit') || ''
  const cnpjRaw =
    extractTagText(emitBlock, 'CNPJ') || extractTagText(emitBlock, 'CPF') || ''
  const cnpj = normalizeCnpj(cnpjRaw)
  const legalName = extractTagText(emitBlock, 'xNome') || 'Fornecedor XML'
  const tradeName = extractTagText(emitBlock, 'xFant')
  const enderEmit = extractFirstBlock(emitBlock, 'enderEmit') || ''
  const phone = extractTagText(enderEmit, 'fone')
  const city = extractTagText(enderEmit, 'xMun')
  const state = extractTagText(enderEmit, 'UF')

  if (!cnpj) {
    throw new Error(
      'Não foi possível identificar o CNPJ do fornecedor (emitente) no XML.'
    )
  }

  const totalBlock =
    extractFirstBlock(infNFeContent, 'ICMSTot') ||
    extractFirstBlock(infNFeContent, 'total') ||
    ''
  const totals = {
    totalProducts: Number(extractTagNumber(totalBlock, 'vProd').toFixed(2)),
    totalDiscount: Number(extractTagNumber(totalBlock, 'vDesc').toFixed(2)),
    totalFreight: Number(extractTagNumber(totalBlock, 'vFrete').toFixed(2)),
    totalInvoice: Number(
      (
        extractTagNumber(totalBlock, 'vNF') ||
        extractTagNumber(infNFeContent, 'vNFTot')
      ).toFixed(2)
    ),
  }

  const detBlocks = extractAllBlocks(infNFeContent, 'det')
  if (detBlocks.length === 0) {
    throw new Error('A NF-e não possui itens (<det>) para importação.')
  }

  const items: ParsedNfeItem[] = detBlocks.map((detXml, index) => {
    const nItemMatch = /nItem\s*=\s*["'](\d+)["']/i.exec(detXml)
    const nItem = nItemMatch ? Number.parseInt(nItemMatch[1], 10) : index + 1

    const prodBlock = extractFirstBlock(detXml, 'prod') || ''
    const impostoBlock = extractFirstBlock(detXml, 'imposto') || ''

    const cProd = extractTagText(prodBlock, 'cProd') || `ITEM-${nItem}`
    const rawEan = extractTagText(prodBlock, 'cEAN')
    const cEAN =
      rawEan && rawEan.toUpperCase() !== 'SEM GTIN' && /\d{8,14}/.test(rawEan)
        ? rawEan
        : null
    const xProd = extractTagText(prodBlock, 'xProd') || `Produto ${nItem}`
    const ncm = extractTagText(prodBlock, 'NCM')
    const cfop = extractTagText(prodBlock, 'CFOP')
    const uCom = (extractTagText(prodBlock, 'uCom') || 'UN').toUpperCase()
    const qCom = extractTagNumber(prodBlock, 'qCom')
    const vUnCom = extractTagNumber(prodBlock, 'vUnCom')
    const vProd = extractTagNumber(prodBlock, 'vProd')
    const vDesc = extractTagNumber(prodBlock, 'vDesc')
    const vFrete = extractTagNumber(prodBlock, 'vFrete')
    const vOutro = extractTagNumber(prodBlock, 'vOutro')
    const vIpi = extractTagNumber(impostoBlock, 'vIPI')

    const computedNet = Number(
      Math.max(0, vProd - vDesc + vFrete + vIpi + vOutro).toFixed(2)
    )
    const netUnitCost =
      qCom > 0 ? Number((computedNet / qCom).toFixed(4)) : vUnCom

    const infAdProd = extractTagText(detXml, 'infAdProd')

    // 1. Parse official NF-e 4.0 <rastro> elements
    const rastroBlocks = extractAllBlocks(prodBlock, 'rastro')
    const lots: ParsedNfeLot[] = []

    for (const rastroXml of rastroBlocks) {
      const batchNumber = extractTagText(rastroXml, 'nLote')
      const qLote = extractTagNumber(rastroXml, 'qLote')
      const manufacturedAt = normalizeYmdDate(extractTagText(rastroXml, 'dFab'))
      const expirationDate = normalizeYmdDate(extractTagText(rastroXml, 'dVal'))

      if (batchNumber || expirationDate || manufacturedAt) {
        lots.push({
          batchNumber,
          quantity: qLote > 0 ? qLote : qCom,
          manufacturedAt,
          expirationDate,
          source: 'rastro',
        })
      }
    }

    // 2. Fallback regex on <infAdProd> and <xProd> when no <rastro> is present
    if (lots.length === 0) {
      const combinedText = [infAdProd, xProd].filter(Boolean).join(' ')
      const fallbackLot = parseFallbackLotFromText(combinedText, qCom)
      if (fallbackLot) {
        lots.push(fallbackLot)
      }
    }

    return {
      nItem,
      cProd,
      cEAN,
      xProd,
      ncm,
      cfop,
      uCom,
      qCom,
      vUnCom,
      vProd,
      vDesc,
      vFrete,
      vIpi,
      vOutro,
      vItemNet: computedNet,
      netUnitCost,
      infAdProd,
      lots,
    }
  })

  return {
    accessKey,
    invoiceNumber,
    series,
    issuedAt,
    supplier: {
      cnpj,
      legalName,
      tradeName,
      phone,
      city,
      state,
    },
    totals,
    items,
  }
}

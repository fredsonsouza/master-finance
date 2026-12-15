import { describe, expect, it } from 'vitest'
import { calculateConvertedUnitCost, parseNfeXml } from './nfe-parser'

const CABTEC_NFE_XML = `
<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
  <NFe xmlns="http://www.portalfiscal.inf.br/nfe">
    <infNFe versao="4.00" Id="NFe31261204727341000114550020000636821540532321">
      <ide>
        <serie>2</serie>
        <nNF>63682</nNF>
        <dhEmi>2026-12-11T10:26:00-03:00</dhEmi>
      </ide>
      <emit>
        <CNPJ>04727341000114</CNPJ>
        <xNome>CABTEC SUPRIMENTOS TECNOL. EM ETIQUETAS E ROT. ADES. LTDA</xNome>
        <xFant>CABTEC SUPRIMENTOS</xFant>
        <enderEmit>
          <xMun>BELO HORIZONTE</xMun>
          <UF>MG</UF>
          <fone>3121259000</fone>
        </enderEmit>
      </emit>
      <det nItem="1">
        <prod>
          <cProd>RAMEAPR10110074</cProd>
          <cEAN>SEM GTIN</cEAN>
          <xProd>RIBBON AR MISTO EXTERNO APR1 110MMX74M</xProd>
          <NCM>96121000</NCM>
          <CFOP>6108</CFOP>
          <uCom>UN</uCom>
          <qCom>90.0000</qCom>
          <vUnCom>14.9900000000</vUnCom>
          <vProd>1349.10</vProd>
          <vDesc>225.00</vDesc>
        </prod>
        <imposto><IPI><IPITrib><vIPI>0</vIPI></IPITrib></IPI></imposto>
        <vItem>1124.10</vItem>
      </det>
      <total>
        <ICMSTot>
          <vProd>1349.10</vProd>
          <vFrete>0</vFrete>
          <vDesc>225.00</vDesc>
          <vNF>1124.10</vNF>
        </ICMSTot>
      </total>
    </infNFe>
  </NFe>
  <protNFe versao="4.00">
    <infProt>
      <chNFe>31261204727341000114550020000636821540532321</chNFe>
    </infProt>
  </protNFe>
</nfeProc>
`

const DIAGNOCEL_NFE_XML = `
<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
  <NFe xmlns="http://www.portalfiscal.inf.br/nfe">
    <infNFe Id="NFe23261201490595000173550010001683621030611403" versao="4.00">
      <ide>
        <serie>1</serie>
        <nNF>168362</nNF>
        <dhEmi>2026-12-14T13:52:12-03:00</dhEmi>
      </ide>
      <emit>
        <CNPJ>01490595000173</CNPJ>
        <xNome>DIAGNOCEL COMERCIO E REPRESENTACOES LTDA</xNome>
        <enderEmit>
          <xMun>FORTALEZA</xMun>
          <UF>CE</UF>
          <fone>8534623600</fone>
        </enderEmit>
      </emit>
      <det nItem="1">
        <prod>
          <cProd>27425</cProd>
          <cEAN>SEM GTIN</cEAN>
          <xProd>AGITADOR MAGNETICO BRANCO (PARA STA NEOPLASTINE)</xProd>
          <NCM>90279099</NCM>
          <CFOP>6102</CFOP>
          <uCom>KIT</uCom>
          <qCom>2</qCom>
          <vUnCom>84</vUnCom>
          <vProd>168</vProd>
        </prod>
        <imposto></imposto>
      </det>
      <det nItem="2">
        <prod>
          <cProd>00679</cProd>
          <cEAN>SEM GTIN</cEAN>
          <xProd>STA COAG CONTROL N+P 2 X 12 X 1 ML</xProd>
          <NCM>38221990</NCM>
          <CFOP>6102</CFOP>
          <uCom>CX</uCom>
          <qCom>6</qCom>
          <vUnCom>400</vUnCom>
          <vProd>2400</vProd>
          <rastro>
            <nLote>275243</nLote>
            <qLote>6</qLote>
            <dFab>2026-02-28</dFab>
            <dVal>2028-02-29</dVal>
          </rastro>
        </prod>
        <imposto></imposto>
      </det>
      <det nItem="3">
        <prod>
          <cProd>01163</cProd>
          <cEAN>SEM GTIN</cEAN>
          <xProd>STA NEOPTIMAL 5 6 X 5 ML</xProd>
          <NCM>38221990</NCM>
          <CFOP>6102</CFOP>
          <uCom>KIT</uCom>
          <qCom>6</qCom>
          <vUnCom>202.9200000000</vUnCom>
          <vProd>1217.52</vProd>
          <rastro>
            <nLote>275187</nLote>
            <qLote>6</qLote>
            <dFab>2026-02-28</dFab>
            <dVal>2028-02-29</dVal>
          </rastro>
        </prod>
        <imposto></imposto>
      </det>
      <total>
        <ICMSTot>
          <vProd>3785.52</vProd>
          <vFrete>0</vFrete>
          <vDesc>0</vDesc>
          <vNF>3785.52</vNF>
        </ICMSTot>
      </total>
    </infNFe>
  </NFe>
</nfeProc>
`

describe('NF-e 4.0 XML Parser (calibrated on Cabtec & Diagnocel)', () => {
  it('extracts Cabtec NF 63682 net unit cost with vDesc=225.00 and empty lots for non-expiring Ribbon', () => {
    const parsed = parseNfeXml(CABTEC_NFE_XML)

    expect(parsed.accessKey).toBe(
      '31261204727341000114550020000636821540532321'
    )
    expect(parsed.invoiceNumber).toBe('63682')
    expect(parsed.issuedAt).toBe('2026-12-11')
    expect(parsed.supplier.cnpj).toBe('04727341000114')
    expect(parsed.supplier.tradeName).toBe('CABTEC SUPRIMENTOS')
    expect(parsed.totals.totalDiscount).toBe(225)
    expect(parsed.totals.totalInvoice).toBe(1124.1)

    expect(parsed.items).toHaveLength(1)
    const ribbon = parsed.items[0]
    expect(ribbon.cProd).toBe('RAMEAPR10110074')
    expect(ribbon.cEAN).toBeNull()
    expect(ribbon.qCom).toBe(90)
    expect(ribbon.vUnCom).toBe(14.99)
    expect(ribbon.vDesc).toBe(225)
    expect(ribbon.vItemNet).toBe(1124.1)
    expect(ribbon.netUnitCost).toBe(12.49)
    expect(ribbon.lots).toEqual([])
  })

  it('extracts Diagnocel NF 168362 items including official <rastro> lots and non-expiring equipment item', () => {
    const parsed = parseNfeXml(DIAGNOCEL_NFE_XML)

    expect(parsed.accessKey).toBe(
      '23261201490595000173550010001683621030611403'
    )
    expect(parsed.invoiceNumber).toBe('168362')
    expect(parsed.supplier.cnpj).toBe('01490595000173')
    expect(parsed.items).toHaveLength(3)

    // Item 1: Agitador (no <rastro>)
    expect(parsed.items[0].cProd).toBe('27425')
    expect(parsed.items[0].lots).toEqual([])

    // Item 2: STA COAG CONTROL (with <rastro> 275243)
    expect(parsed.items[1].cProd).toBe('00679')
    expect(parsed.items[1].uCom).toBe('CX')
    expect(parsed.items[1].qCom).toBe(6)
    expect(parsed.items[1].lots).toEqual([
      {
        batchNumber: '275243',
        quantity: 6,
        manufacturedAt: '2026-02-28',
        expirationDate: '2028-02-29',
        source: 'rastro',
      },
    ])

    // Conversion factor check: 6 CX x 24 = 144 UN at R$ 16.6667/UN
    const converted = calculateConvertedUnitCost(
      parsed.items[1].vItemNet,
      parsed.items[1].qCom,
      24
    )
    expect(converted.convertedQuantity).toBe(144)
    expect(converted.netUnitCost).toBeCloseTo(16.6667, 4)

    // Item 3: STA NEOPTIMAL (with <rastro> 275187)
    expect(parsed.items[2].lots[0].batchNumber).toBe('275187')
    expect(parsed.items[2].lots[0].expirationDate).toBe('2028-02-29')
  })

  it('falls back to regex parsing on infAdProd when supplier omits <rastro>', () => {
    const regexXml = `
      <NFe>
        <infNFe Id="NFe11111111111111111111111111111111111111111111">
          <ide><nNF>999</nNF><dhEmi>2026-12-15T10:00:00-03:00</dhEmi></ide>
          <emit><CNPJ>12345678000199</CNPJ><xNome>TESTE LAB LTDA</xNome></emit>
          <det nItem="1">
            <prod>
              <cProd>P01</cProd>
              <cEAN>7891234567890</cEAN>
              <xProd>LUVA NITRILICA M</xProd>
              <uCom>CX</uCom>
              <qCom>10</qCom>
              <vUnCom>30</vUnCom>
              <vProd>300</vProd>
            </prod>
            <infAdProd>Lote: ABC-9988 Fab: 01/05/2026 Val: 05/2028</infAdProd>
          </det>
          <total><ICMSTot><vProd>300</vProd><vNF>300</vNF></ICMSTot></total>
        </infNFe>
      </NFe>
    `

    const parsed = parseNfeXml(regexXml)
    expect(parsed.items[0].cEAN).toBe('7891234567890')
    expect(parsed.items[0].lots).toEqual([
      {
        batchNumber: 'ABC-9988',
        quantity: 10,
        manufacturedAt: '2026-05-01',
        expirationDate: '2028-05-31',
        source: 'regex',
      },
    ])
  })

  it('throws clear error on invalid XML', () => {
    expect(() => parseNfeXml('<html />')).toThrow(/NF-e válida/i)
  })
})

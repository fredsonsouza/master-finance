import { gzipSync } from 'node:zlib'
import forge from 'node-forge'
import { describe, expect, it } from 'vitest'
import {
  buildDistribuicaoDFeByKeyEnvelope,
  buildDistribuicaoDFeByNsuEnvelope,
  buildManifestScienceEventEnvelope,
  padNsu,
  parseDistribuicaoDFeResponse,
  parseRecepcaoEventoResponse,
} from './sefaz-client'

function zipBase64(xml: string): string {
  return gzipSync(Buffer.from(xml, 'utf8')).toString('base64')
}

function createTestPemKeyPair() {
  const keys = forge.pki.rsa.generateKeyPair(1024)
  const cert = forge.pki.createCertificate()
  cert.publicKey = keys.publicKey
  cert.serialNumber = '01'
  cert.validity.notBefore = new Date()
  cert.validity.notAfter = new Date(Date.now() + 86400_000)
  cert.setSubject([{ name: 'commonName', value: 'TESTE:07461260000375' }])
  cert.setIssuer([{ name: 'commonName', value: 'AC TESTE' }])
  cert.sign(keys.privateKey, forge.md.sha256.create())

  return {
    keyPem: forge.pki.privateKeyToPem(keys.privateKey),
    certPem: forge.pki.certificateToPem(cert),
  }
}

describe('sefaz-client', () => {
  const ACCESS_KEY = '23261201490595000173550010001683621030611403'

  it('builds SOAP 1.2 envelopes for distNSU and consChNFe with padded 15-digit NSU', () => {
    expect(padNsu('42')).toBe('000000000000042')

    const nsuEnv = buildDistribuicaoDFeByNsuEnvelope({
      environment: 'PRODUCTION',
      ufCode: '14',
      cnpj: '07.461.260/0003-75',
      ultNsu: '125',
    })
    expect(nsuEnv).toContain('<tpAmb>1</tpAmb>')
    expect(nsuEnv).toContain('<cUFAutor>14</cUFAutor>')
    expect(nsuEnv).toContain('<CNPJ>07461260000375</CNPJ>')
    expect(nsuEnv).toContain('<ultNSU>000000000000125</ultNSU>')

    const keyEnv = buildDistribuicaoDFeByKeyEnvelope({
      environment: 'HOMOLOGATION',
      ufCode: '14',
      cnpj: '07461260000375',
      accessKey: ACCESS_KEY,
    })
    expect(keyEnv).toContain('<tpAmb>2</tpAmb>')
    expect(keyEnv).toContain(`<chNFe>${ACCESS_KEY}</chNFe>`)
  })

  it('signs event 210210 (Ciencia da Operacao) using XMLDSig RSA-SHA1', () => {
    const { keyPem, certPem } = createTestPemKeyPair()

    const signedEnvelope = buildManifestScienceEventEnvelope({
      environment: 'PRODUCTION',
      cnpj: '07461260000375',
      accessKey: ACCESS_KEY,
      keyPem,
      certPem,
      lotId: '998877',
    })

    expect(signedEnvelope).toContain(`Id="ID210210${ACCESS_KEY}01"`)
    expect(signedEnvelope).toContain('<cOrgao>91</cOrgao>')
    expect(signedEnvelope).toContain('<tpEvento>210210</tpEvento>')
    expect(signedEnvelope).toContain(
      '<descEvento>Ciencia da Operacao</descEvento>'
    )
    expect(signedEnvelope).toContain('<Signature ')
    expect(signedEnvelope).toContain('<DigestValue>')
    expect(signedEnvelope).toContain('<SignatureValue>')
    expect(signedEnvelope).toContain('<X509Certificate>')
  })

  it('parses NFeDistribuicaoDFe docZip payloads (resNFe, procNFe, cancellation event)', () => {
    const resNfeXml = `
      <resNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">
        <chNFe>${ACCESS_KEY}</chNFe>
        <CNPJ>01490595000173</CNPJ>
        <xNome>DIAGNOCEL COMERCIO LTDA</xNome>
        <dhEmi>2026-12-10T10:20:00-03:00</dhEmi>
        <tpNF>1</tpNF>
        <vNF>1840.50</vNF>
        <cSitNFe>1</cSitNFe>
      </resNFe>`

    const procNfeXml = `
      <nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
        <NFe>
          <infNFe Id="NFe31261204727341000114550020000636821540532321" versao="4.00">
            <ide><nNF>63682</nNF><serie>2</serie><dhEmi>2026-12-11T09:00:00-03:00</dhEmi></ide>
            <emit><CNPJ>04727341000114</CNPJ><xNome>CABTEC LTDA</xNome><xFant>CABTEC</xFant></emit>
            <det nItem="1">
              <prod><cProd>RIB-01</cProd><xProd>RIBBON CERA</xProd><uCom>UN</uCom><qCom>10</qCom><vUnCom>25.00</vUnCom><vProd>250.00</vProd></prod>
            </det>
            <total><ICMSTot><vProd>250.00</vProd><vDesc>0.00</vDesc><vFrete>0.00</vFrete><vNF>250.00</vNF></ICMSTot></total>
          </infNFe>
        </NFe>
      </nfeProc>`

    const cancelEventXml = `
      <procEventoNFe versao="1.00" xmlns="http://www.portalfiscal.inf.br/nfe">
        <evento versao="1.00">
          <infEvento>
            <chNFe>${ACCESS_KEY}</chNFe>
            <tpEvento>110111</tpEvento>
            <detEvento versao="1.00"><descEvento>Cancelamento</descEvento></detEvento>
          </infEvento>
        </evento>
      </procEventoNFe>`

    const soapResponse = `
      <soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope">
        <soap:Body>
          <nfeDistDFeInteresseResponse>
            <nfeDistDFeInteresseResult>
              <retDistDFeInt versao="1.01" xmlns="http://www.portalfiscal.inf.br/nfe">
                <tpAmb>1</tpAmb>
                <cStat>138</cStat>
                <xMotivo>Documento localizado</xMotivo>
                <ultNSU>000000000000010</ultNSU>
                <maxNSU>000000000000010</maxNSU>
                <loteDistDFeInt>
                  <docZip NSU="000000000000008" schema="resNFe_v1.01.xsd">${zipBase64(resNfeXml)}</docZip>
                  <docZip NSU="000000000000009" schema="procNFe_v4.00.xsd">${zipBase64(procNfeXml)}</docZip>
                  <docZip NSU="000000000000010" schema="procEventoNFe_v1.00.xsd">${zipBase64(cancelEventXml)}</docZip>
                </loteDistDFeInt>
              </retDistDFeInt>
            </nfeDistDFeInteresseResult>
          </nfeDistDFeInteresseResponse>
        </soap:Body>
      </soap:Envelope>`

    const result = parseDistribuicaoDFeResponse(soapResponse)
    expect(result.cStat).toBe('138')
    expect(result.ultNsu).toBe('000000000000010')
    expect(result.maxNsu).toBe('000000000000010')
    expect(result.documents).toHaveLength(3)

    expect(result.documents[0]).toMatchObject({
      kind: 'RES_NFE',
      accessKey: ACCESS_KEY,
      supplierCnpj: '01490595000173',
      supplierName: 'DIAGNOCEL COMERCIO LTDA',
      totalValue: 1840.5,
      nfeSituation: 'AUTHORIZED',
    })

    expect(result.documents[1]).toMatchObject({
      kind: 'PROC_NFE',
      accessKey: '31261204727341000114550020000636821540532321',
      invoiceNumber: '63682',
      series: '2',
      supplierCnpj: '04727341000114',
      supplierName: 'CABTEC',
      totalValue: 250,
    })

    expect(result.documents[2]).toMatchObject({
      kind: 'EVENT',
      accessKey: ACCESS_KEY,
      eventType: '110111',
    })
  })

  it('parses cStat 656 (Consumo Indevido) and cStat 573 (Duplicate Ciência) gracefully', () => {
    const soap656 = `
      <retDistDFeInt xmlns="http://www.portalfiscal.inf.br/nfe">
        <cStat>656</cStat>
        <xMotivo>Rejeicao: Consumo Indevido</xMotivo>
        <ultNSU>000000000000050</ultNSU>
        <maxNSU>000000000000050</maxNSU>
      </retDistDFeInt>`

    const res656 = parseDistribuicaoDFeResponse(soap656)
    expect(res656.cStat).toBe('656')
    expect(res656.documents).toHaveLength(0)

    const soap573 = `
      <retEnvEvento xmlns="http://www.portalfiscal.inf.br/nfe">
        <cStat>128</cStat>
        <xMotivo>Lote de Evento Processado</xMotivo>
        <retEvento versao="1.00">
          <infEvento>
            <cStat>573</cStat>
            <xMotivo>Rejeicao: Duplicidade de Evento</xMotivo>
          </infEvento>
        </retEvento>
      </retEnvEvento>`

    const res573 = parseRecepcaoEventoResponse(soap573)
    expect(res573.eventCStat).toBe('573')
    expect(res573.isSuccess).toBe(true)
    expect(res573.isAlreadyManifested).toBe(true)
  })
})

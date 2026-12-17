import forge from 'node-forge'
import { describe, expect, it } from 'vitest'
import {
  cleanPemCertificateBody,
  decryptFiscalCredentials,
  encryptFiscalCredentials,
  parsePkcs12Certificate,
} from './fiscal-crypto'

function createSyntheticPfx(
  cn: string,
  password: string,
  daysValid = 365
): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(1024)
  const cert = forge.pki.createCertificate()
  cert.publicKey = keys.publicKey
  cert.serialNumber = '0123456789ABCDEF'
  const now = new Date()
  cert.validity.notBefore = new Date(now.getTime() - 60 * 1000)
  cert.validity.notAfter = new Date(
    now.getTime() + daysValid * 24 * 60 * 60 * 1000
  )
  const attrs = [
    { name: 'commonName', value: cn },
    { name: 'countryName', value: 'BR' },
    { name: 'organizationName', value: 'ICP-Brasil' },
  ]
  cert.setSubject(attrs)
  cert.setIssuer([{ name: 'commonName', value: 'AC SERASA RFB v5' }])
  cert.sign(keys.privateKey, forge.md.sha256.create())

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, {
    algorithm: '3des',
  })
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes()
  return Buffer.from(p12Der, 'binary')
}

describe('fiscal-crypto', () => {
  const TEST_KEY =
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'

  it('encrypts and decrypts PFX + password using AES-256-GCM with distinct IVs', () => {
    const samplePfx = Buffer.from('binary-pfx-payload-example-1234567890')
    const encrypted = encryptFiscalCredentials(
      samplePfx,
      'MinhaSenhaA1!@#',
      TEST_KEY
    )

    expect(encrypted.encryptedPfx).not.toContain('binary-pfx-payload')
    expect(encrypted.encryptedPassword).not.toContain('MinhaSenhaA1')
    expect(encrypted.encryptedPassword.startsWith('v1:')).toBe(true)

    const passIv = encrypted.encryptedPassword.split(':')[1]
    expect(passIv).not.toBe(encrypted.encryptionIv)

    const decrypted = decryptFiscalCredentials(encrypted, TEST_KEY)
    expect(decrypted.pfxBuffer.equals(samplePfx)).toBe(true)
    expect(decrypted.password).toBe('MinhaSenhaA1!@#')
  })

  it('rejects decryption with wrong key or tampered ciphertext', () => {
    const encrypted = encryptFiscalCredentials(
      Buffer.from('secret-pfx'),
      'pass123',
      TEST_KEY
    )
    const wrongKey =
      'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210'

    expect(() => decryptFiscalCredentials(encrypted, wrongKey)).toThrow()

    const tampered = {
      ...encrypted,
      encryptedPfx: Buffer.from('tampered').toString('base64'),
    }
    expect(() => decryptFiscalCredentials(tampered, TEST_KEY)).toThrow()
  })

  it('parses an A1 PKCS#12 (.pfx) certificate and extracts ICP-Brasil CNPJ and metadata', () => {
    const pfx = createSyntheticPfx(
      'CORREIA & ALENCAR LTDA:07461260000375',
      'senha-teste-2026',
      180
    )

    const parsed = parsePkcs12Certificate(pfx, 'senha-teste-2026')

    expect(parsed.cnpj).toBe('07461260000375')
    expect(parsed.companyName).toBe('CORREIA & ALENCAR LTDA')
    expect(parsed.issuer).toBe('AC SERASA RFB v5')
    expect(parsed.isExpired).toBe(false)
    expect(parsed.daysUntilExpiry).toBeGreaterThan(170)
    expect(parsed.keyPem).toContain('BEGIN RSA PRIVATE KEY')
    expect(parsed.certPem).toContain('BEGIN CERTIFICATE')
    expect(cleanPemCertificateBody(parsed.certPem)).not.toContain('BEGIN')
  })

  it('throws clear error when password is wrong for .pfx', () => {
    const pfx = createSyntheticPfx('CLINICA TESTE:11222333000181', 'correta123')
    expect(() => parsePkcs12Certificate(pfx, 'errada999')).toThrow(
      /senha está correta/i
    )
  })
})

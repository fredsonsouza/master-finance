import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto'
import forge from 'node-forge'

export interface ParsedA1Certificate {
  cnpj: string
  companyName: string
  serialNumber: string | null
  issuer: string | null
  validFrom: Date
  validUntil: Date
  isExpired: boolean
  daysUntilExpiry: number
  keyPem: string
  certPem: string
  caPems: string[]
}

export interface EncryptedFiscalCredentials {
  encryptedPfx: string
  encryptedPassword: string
  encryptionIv: string
  encryptionAuthTag: string
}

const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 12

export function resolveFiscalEncryptionKey(rawKey?: string): Buffer {
  const secret = (rawKey ?? process.env.FISCAL_ENCRYPTION_KEY ?? '').trim()
  if (!secret || secret.length < 32) {
    throw new Error(
      'Chave FISCAL_ENCRYPTION_KEY não configurada ou muito curta (mínimo 32 caracteres) no ambiente do servidor.'
    )
  }

  // Exact 64-char hex string -> raw 32 bytes
  if (/^[0-9a-fA-F]{64}$/.test(secret)) {
    return Buffer.from(secret, 'hex')
  }

  // Base64 decoding to exactly 32 bytes
  try {
    const b64 = Buffer.from(secret, 'base64')
    if (b64.length === 32 && b64.toString('base64') === secret) {
      return b64
    }
  } catch {
    // fallback to SHA-256 derivation
  }

  return createHash('sha256').update(secret, 'utf8').digest()
}

function encryptSingle(
  plaintext: Buffer,
  key: Buffer
): { iv: string; authTag: string; ciphertext: string } {
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const authTag = cipher.getAuthTag()
  return {
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
    ciphertext: encrypted.toString('base64'),
  }
}

function decryptSingle(
  ciphertextBase64: string,
  ivHex: string,
  authTagHex: string,
  key: Buffer
): Buffer {
  const iv = Buffer.from(ivHex, 'hex')
  const authTag = Buffer.from(authTagHex, 'hex')
  const ciphertext = Buffer.from(ciphertextBase64, 'base64')
  const decipher = createDecipheriv(ALGORITHM, key, iv)
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()])
}

/**
 * Encrypts the A1 `.pfx` binary and its password using AES-256-GCM
 * with distinct random 96-bit IVs (no nonce reuse).
 */
export function encryptFiscalCredentials(
  pfxBuffer: Buffer,
  password: string,
  rawKey?: string
): EncryptedFiscalCredentials {
  const key = resolveFiscalEncryptionKey(rawKey)
  const encPfx = encryptSingle(pfxBuffer, key)
  const encPass = encryptSingle(Buffer.from(password, 'utf8'), key)

  return {
    encryptedPfx: encPfx.ciphertext,
    encryptionIv: encPfx.iv,
    encryptionAuthTag: encPfx.authTag,
    encryptedPassword: `v1:${encPass.iv}:${encPass.authTag}:${encPass.ciphertext}`,
  }
}

export function decryptFiscalCredentials(
  creds: EncryptedFiscalCredentials,
  rawKey?: string
): { pfxBuffer: Buffer; password: string } {
  const key = resolveFiscalEncryptionKey(rawKey)
  const pfxBuffer = decryptSingle(
    creds.encryptedPfx,
    creds.encryptionIv,
    creds.encryptionAuthTag,
    key
  )

  const parts = creds.encryptedPassword.split(':')
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Formato de senha fiscal criptografada inválido.')
  }
  const [, passIv, passTag, passCipher] = parts
  const password = decryptSingle(passCipher, passIv, passTag, key).toString(
    'utf8'
  )

  return { pfxBuffer, password }
}

/**
 * Extracts 14-digit ICP-Brasil CNPJ from SubjectAltName OID 2.16.76.1.3.3
 * or from CN ("RAZAO SOCIAL:07461260000375") / subject attributes.
 */
function extractCnpjFromCertificate(
  cert: forge.pki.Certificate
): string | null {
  // 1. Check SubjectAltName extension for ICP-Brasil PJ CNPJ OID 2.16.76.1.3.3
  try {
    const sanExt = cert.getExtension('subjectAltName') as
      | { altNames?: Array<{ type?: number; value?: unknown }> }
      | undefined
    if (sanExt?.altNames) {
      for (const alt of sanExt.altNames) {
        if (alt.type === 0 && alt.value) {
          // otherName ASN.1 structure
          const raw = JSON.stringify(alt.value)
          const oidIdx = raw.indexOf('2.16.76.1.3.3')
          if (oidIdx !== -1) {
            const digits = raw.slice(oidIdx + 13).match(/\d{14}/)
            if (digits) return digits[0]
          }
          // Direct ASN.1 traversal when forge preserves asn1 node
          const node = alt.value as forge.asn1.Asn1
          if (node && Array.isArray(node.value)) {
            const oidNode = node.value[0]
            const valNode = node.value[1]
            if (oidNode && typeof oidNode.value === 'string') {
              const oidStr = forge.asn1.derToOid(oidNode.value)
              if (oidStr === '2.16.76.1.3.3' && valNode) {
                const rawVal = extractAsn1String(valNode)
                const m = rawVal?.replace(/\D/g, '').match(/\d{14}/)
                if (m) return m[0]
              }
            }
          }
        }
      }
    }
  } catch {
    // Fallback to CN parsing
  }

  // 2. Check Common Name (standard ICP-Brasil format: "RAZAO SOCIAL LTDA:12345678000199")
  const cn = cert.subject.getField('CN')?.value
  if (typeof cn === 'string') {
    const colonMatch = cn.match(/:(\d{14})\b/)
    if (colonMatch) return colonMatch[1]
    const any14 = cn.replace(/[./-]/g, '').match(/\d{14}/)
    if (any14) return any14[0]
  }

  // 3. Fallback: scan all subject attributes
  for (const attr of cert.subject.attributes) {
    if (typeof attr.value === 'string') {
      const m = attr.value.replace(/[./-]/g, '').match(/\d{14}/)
      if (m) return m[0]
    }
  }

  return null
}

function extractAsn1String(node: forge.asn1.Asn1): string | null {
  if (typeof node.value === 'string') return node.value
  if (Array.isArray(node.value)) {
    for (const child of node.value) {
      const res = extractAsn1String(child)
      if (res) return res
    }
  }
  return null
}

function extractCompanyNameFromCertificate(
  cert: forge.pki.Certificate
): string {
  const cn = cert.subject.getField('CN')?.value
  if (typeof cn === 'string' && cn.trim()) {
    const cleaned = cn.split(':')[0]?.trim()
    if (cleaned) return cleaned
  }
  const org = cert.subject.getField('O')?.value
  if (typeof org === 'string' && org.trim()) {
    return org.trim()
  }
  return 'Empresa (Certificado A1)'
}

/**
 * Parses and validates an ICP-Brasil A1 PKCS#12 (.pfx / .p12) certificate in memory.
 */
export function parsePkcs12Certificate(
  pfxBuffer: Buffer,
  password: string
): ParsedA1Certificate {
  if (!pfxBuffer || pfxBuffer.length < 64) {
    throw new Error('Arquivo .pfx inválido ou corrompido.')
  }

  let p12: forge.pkcs12.Pkcs12Pfx
  try {
    const p12Der = forge.util.createBuffer(pfxBuffer.toString('binary'))
    const p12Asn1 = forge.asn1.fromDer(p12Der)
    p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, password)
  } catch {
    throw new Error(
      'Não foi possível abrir o certificado .pfx. Verifique se a senha está correta e se o arquivo é um Certificado Digital A1 válido.'
    )
  }

  // Extract private key
  const keyBags =
    p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[
      forge.pki.oids.pkcs8ShroudedKeyBag
    ] ||
    p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ||
    []

  const privateKey = keyBags.find((b) => b.key)?.key
  if (!privateKey) {
    throw new Error(
      'O arquivo .pfx não contém uma chave privada válida (Certificado A1).'
    )
  }

  // Extract X.509 certificates
  const certBags =
    p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ||
    []
  const certs = certBags
    .map((b) => b.cert)
    .filter((c): c is forge.pki.Certificate => Boolean(c))

  if (certs.length === 0) {
    throw new Error('Nenhum certificado X.509 encontrado no arquivo .pfx.')
  }

  // Identify leaf certificate (the one whose public key matches the private key, or first non-CA)
  const pubN = (privateKey as forge.pki.rsa.PrivateKey).n?.toString(16)
  let leafCert = certs.find((c) => {
    const cPub = c.publicKey as forge.pki.rsa.PublicKey
    return pubN && cPub?.n?.toString(16) === pubN
  })
  if (!leafCert) {
    leafCert =
      certs.find((c) => {
        const bc = c.getExtension('basicConstraints') as
          | { cA?: boolean }
          | undefined
        return !bc?.cA
      }) || certs[0]
  }

  const caPems = certs
    .filter((c) => c !== leafCert)
    .map((c) => forge.pki.certificateToPem(c))

  const cnpj = extractCnpjFromCertificate(leafCert)
  if (!cnpj || cnpj.length !== 14) {
    throw new Error(
      'Não foi possível identificar um CNPJ (e-CNPJ ICP-Brasil) neste certificado A1.'
    )
  }

  const companyName = extractCompanyNameFromCertificate(leafCert)
  const validFrom = leafCert.validity.notBefore
  const validUntil = leafCert.validity.notAfter
  const now = new Date()
  const msDiff = validUntil.getTime() - now.getTime()
  const daysUntilExpiry = Math.ceil(msDiff / (1000 * 60 * 60 * 24))
  const isExpired = validUntil.getTime() <= now.getTime()

  const issuerCn =
    leafCert.issuer.getField('CN')?.value ||
    leafCert.issuer.getField('O')?.value ||
    null

  return {
    cnpj,
    companyName,
    serialNumber: leafCert.serialNumber || null,
    issuer: typeof issuerCn === 'string' ? issuerCn : null,
    validFrom,
    validUntil,
    isExpired,
    daysUntilExpiry,
    keyPem: forge.pki.privateKeyToPem(privateKey),
    certPem: forge.pki.certificateToPem(leafCert),
    caPems,
  }
}

export function cleanPemCertificateBody(certPem: string): string {
  return certPem
    .replace(/-----BEGIN CERTIFICATE-----/g, '')
    .replace(/-----END CERTIFICATE-----/g, '')
    .replace(/\r?\n|\s+/g, '')
}

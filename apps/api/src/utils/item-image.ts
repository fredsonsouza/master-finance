import { BadRequestError } from '@/http/routes/_errors/bad-request-error'

export const MAX_ITEM_IMAGE_BYTES = 500 * 1024 // 500 KB binary
export const MAX_ITEM_IMAGE_STRING_LENGTH = 720_000 // ~500 KB in Base64 + header

const DATA_URI_REGEX =
  /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\r\n]+)$/i

const PNG_MAGIC_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const JPEG_MAGIC_BYTES = [0xff, 0xd8, 0xff]
const RIFF_MAGIC_BYTES = [0x52, 0x49, 0x46, 0x46] // "RIFF"
const WEBP_MAGIC_BYTES = [0x57, 0x45, 0x42, 0x50] // "WEBP" at offset 8

function hasMagicBytes(
  buffer: Buffer,
  signature: number[],
  offset = 0
): boolean {
  if (buffer.byteLength < offset + signature.length) return false
  for (let i = 0; i < signature.length; i++) {
    if (buffer[offset + i] !== signature[i]) return false
  }
  return true
}

export interface ParsedItemImage {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
  data: Buffer
  sizeBytes: number
}

/**
 * Valida, verifica a assinatura binária (Magic Bytes) e decodifica a imagem do item.
 * Aceita JPEG, PNG ou WebP em Data URI Base64 (até 500 KB binário).
 * Retorna null quando imageDataUrl é null ou vazio (remoção da imagem).
 */
export function parseAndValidateItemImage(
  imageDataUrl: string | null
): ParsedItemImage | null {
  if (imageDataUrl === null) return null

  const trimmed = imageDataUrl.trim()
  if (trimmed.length === 0) return null

  if (trimmed.length > MAX_ITEM_IMAGE_STRING_LENGTH) {
    throw new BadRequestError(
      'A imagem do item excede o tamanho máximo permitido de 500KB.'
    )
  }

  const match = DATA_URI_REGEX.exec(trimmed)
  if (!match) {
    throw new BadRequestError(
      'Formato de imagem inválido. Utilize apenas imagens JPEG, PNG ou WebP.'
    )
  }

  const rawFormat = match[1].toLowerCase()
  const cleanBase64 = match[2].replace(/[\r\n\s]+/g, '')

  if (cleanBase64.length === 0 || cleanBase64.length % 4 !== 0) {
    throw new BadRequestError('Codificação Base64 da imagem está malformada.')
  }

  const buffer = Buffer.from(cleanBase64, 'base64')

  if (buffer.byteLength < 16) {
    throw new BadRequestError(
      'O arquivo de imagem enviado está vazio ou incompleto.'
    )
  }

  if (buffer.byteLength > MAX_ITEM_IMAGE_BYTES) {
    throw new BadRequestError(
      'A imagem do item excede o tamanho máximo permitido de 500KB.'
    )
  }

  const isJpeg = rawFormat === 'jpeg' || rawFormat === 'jpg'
  const isPng = rawFormat === 'png'
  const isWebp = rawFormat === 'webp'

  if (isJpeg && !hasMagicBytes(buffer, JPEG_MAGIC_BYTES)) {
    throw new BadRequestError(
      'O conteúdo binário não corresponde a uma imagem JPEG válida.'
    )
  }

  if (isPng && !hasMagicBytes(buffer, PNG_MAGIC_BYTES)) {
    throw new BadRequestError(
      'O conteúdo binário não corresponde a uma imagem PNG válida.'
    )
  }

  if (
    isWebp &&
    (!hasMagicBytes(buffer, RIFF_MAGIC_BYTES, 0) ||
      !hasMagicBytes(buffer, WEBP_MAGIC_BYTES, 8))
  ) {
    throw new BadRequestError(
      'O conteúdo binário não corresponde a uma imagem WebP válida.'
    )
  }

  const mimeType: ParsedItemImage['mimeType'] = isJpeg
    ? 'image/jpeg'
    : isPng
      ? 'image/png'
      : 'image/webp'

  return {
    mimeType,
    data: buffer,
    sizeBytes: buffer.byteLength,
  }
}

export type PodiumCardFormat = 'portrait' | 'story'

export interface PodiumCardRenderOptions {
  position: number // 1, 2, 3
  displayName: string
  unitName: string | null
  podiumMonth: string // YYYY-MM
  satisfactionRate: number
  totalEvaluations: number
  photoSrc: string
  photoZoom: number // 1.0 to 2.0
  photoOffsetX: number // -100 to 100 (%)
  photoOffsetY: number // -100 to 100 (%)
  showMonthInSeal: boolean
  showMetricsSubtitle: boolean
  format: PodiumCardFormat
}

export interface UnifiedPodiumSlotOptions {
  position: 1 | 2 | 3
  displayName: string
  photoSrc: string | null
  photoZoom: number // 1.0 to 2.0
  photoOffsetX: number // -100 to 100 (%)
  photoOffsetY: number // -100 to 100 (%)
}

export interface UnifiedPodiumCardOptions {
  slots: UnifiedPodiumSlotOptions[]
  unitName: string | null
  podiumMonth: string // YYYY-MM
  showUnitAndMonth: boolean
  format: PodiumCardFormat
}

const TEMPLATE_SRC = '/images/podium-card-template.png'
const UNIFIED_TEMPLATE_SRC = '/images/podium-unified-template.png'
const UNIFIED_MEDALS_SRC = '/images/podium-unified-medals.png'
const TEMPLATE_NATIVE_W = 819
const TEMPLATE_NATIVE_H = 1024

// Exact normalized coordinates measured from the unified Top-3 template (819 x 1024)
const UNIFIED_SLOTS_METRICS: Record<
  1 | 2 | 3,
  {
    photoX: number
    photoY: number
    photoW: number
    photoH: number
    nameLeftX: number
    nameRightX: number
    nameCenterY: number
  }
> = {
  1: {
    photoX: 305 / TEMPLATE_NATIVE_W,
    photoY: 275 / TEMPLATE_NATIVE_H,
    photoW: 221 / TEMPLATE_NATIVE_W,
    photoH: 253 / TEMPLATE_NATIVE_H,
    nameLeftX: 311 / TEMPLATE_NATIVE_W,
    nameRightX: 462 / TEMPLATE_NATIVE_W,
    nameCenterY: 561 / TEMPLATE_NATIVE_H,
  },
  2: {
    photoX: 168 / TEMPLATE_NATIVE_W,
    photoY: 607 / TEMPLATE_NATIVE_H,
    photoW: 221 / TEMPLATE_NATIVE_W,
    photoH: 253 / TEMPLATE_NATIVE_H,
    nameLeftX: 174 / TEMPLATE_NATIVE_W,
    nameRightX: 330 / TEMPLATE_NATIVE_W,
    nameCenterY: 893 / TEMPLATE_NATIVE_H,
  },
  3: {
    photoX: 451 / TEMPLATE_NATIVE_W,
    photoY: 607 / TEMPLATE_NATIVE_H,
    photoW: 221 / TEMPLATE_NATIVE_W,
    photoH: 253 / TEMPLATE_NATIVE_H,
    nameLeftX: 457 / TEMPLATE_NATIVE_W,
    nameRightX: 615 / TEMPLATE_NATIVE_W,
    nameCenterY: 893 / TEMPLATE_NATIVE_H,
  },
}

const MONTH_SHORT_PT = [
  'JAN',
  'FEV',
  'MAR',
  'ABR',
  'MAI',
  'JUN',
  'JUL',
  'AGO',
  'SET',
  'OUT',
  'NOV',
  'DEZ',
] as const

// Exact normalized coordinates measured from the official template (819 x 1024)
const TEMPLATE_METRICS = {
  // Center rounded photo window
  photoX: 171 / TEMPLATE_NATIVE_W,
  photoY: 223 / TEMPLATE_NATIVE_H,
  photoW: 476 / TEMPLATE_NATIVE_W,
  photoH: 384 / TEMPLATE_NATIVE_H,
  photoRadius: 10 / TEMPLATE_NATIVE_W,

  // Bottom-left white pill for Winner Name (right side overlaps gold medal at x~508)
  namePillLeftX: 96 / TEMPLATE_NATIVE_W,
  namePillRightX: 492 / TEMPLATE_NATIVE_W,
  namePillTopY: 756 / TEMPLATE_NATIVE_H,
  namePillBottomY: 837 / TEMPLATE_NATIVE_H,

  // Bottom-right golden rosette medallion center & inner gold disc radius
  medalCenterX: 631.5 / TEMPLATE_NATIVE_W,
  medalCenterY: 753 / TEMPLATE_NATIVE_H,
  medalInnerRadius: 94 / TEMPLATE_NATIVE_W,
} as const

const imageCache = new Map<string, Promise<HTMLImageElement | null>>()

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null)

  const isStaticAsset = src.startsWith('/')
  if (isStaticAsset && imageCache.has(src)) {
    return imageCache.get(src)!
  }

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image()
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })

  if (isStaticAsset) {
    imageCache.set(src, promise)
  }

  return promise
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

interface TemplateViewport {
  x: number
  y: number
  w: number
  h: number
}

function drawTemplateBase(
  ctx: CanvasRenderingContext2D,
  template: HTMLImageElement | null,
  canvasWidth: number,
  canvasHeight: number
): TemplateViewport {
  const baseW = canvasWidth
  const baseH = Math.round(
    canvasWidth * (TEMPLATE_NATIVE_H / TEMPLATE_NATIVE_W)
  ) // 1080 -> 1350
  const offsetY = Math.round((canvasHeight - baseH) / 2)

  // Deep Masterclin blue background matching the template edges (for 9:16 story extensions)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, canvasHeight)
  bgGrad.addColorStop(0, '#013a86')
  bgGrad.addColorStop(0.5, '#014396')
  bgGrad.addColorStop(1, '#013378')
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, canvasWidth, canvasHeight)

  if (template?.complete && template.naturalHeight > 0) {
    ctx.drawImage(template, 0, offsetY, baseW, baseH)

    if (offsetY > 0) {
      const fadeH = 72
      const topFade = ctx.createLinearGradient(0, offsetY, 0, offsetY + fadeH)
      topFade.addColorStop(0, '#013d8c')
      topFade.addColorStop(1, 'rgba(1, 61, 140, 0)')
      ctx.fillStyle = topFade
      ctx.fillRect(0, offsetY, baseW, fadeH)

      const botY = offsetY + baseH
      const botFade = ctx.createLinearGradient(0, botY - fadeH, 0, botY)
      botFade.addColorStop(0, 'rgba(1, 53, 124, 0)')
      botFade.addColorStop(1, '#01357c')
      ctx.fillStyle = botFade
      ctx.fillRect(0, botY - fadeH, baseW, fadeH)
    }
  }

  return { x: 0, y: offsetY, w: baseW, h: baseH }
}

function drawRoundedCoverPhoto(
  ctx: CanvasRenderingContext2D,
  photo: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  zoom: number,
  offsetXPercent: number,
  offsetYPercent: number
) {
  ctx.save()
  roundRect(ctx, x, y, w, h, radius)
  ctx.clip()

  const natW = photo.naturalWidth || photo.width
  const natH = photo.naturalHeight || photo.height

  const baseScale = Math.max(w / natW, h / natH)
  const scale = baseScale * Math.max(1, Math.min(2, zoom))
  const drawW = natW * scale
  const drawH = natH * scale

  const maxShiftX = Math.max(0, (drawW - w) / 2)
  const maxShiftY = Math.max(0, (drawH - h) / 2)
  const clampedX = Math.max(-100, Math.min(100, offsetXPercent))
  const clampedY = Math.max(-100, Math.min(100, offsetYPercent))

  const drawX = x + (w - drawW) / 2 + (clampedX / 100) * maxShiftX
  const drawY = y + (h - drawH) / 2 + (clampedY / 100) * maxShiftY

  ctx.drawImage(photo, drawX, drawY, drawW, drawH)
  ctx.restore()
}

function formatMonthYearShort(podiumMonth: string): string {
  const [yearStr, monthStr] = podiumMonth.split('-')
  const monthIdx = Number.parseInt(monthStr, 10) - 1
  if (Number.isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11 || !yearStr) {
    return ''
  }
  return `${MONTH_SHORT_PT[monthIdx]}/${yearStr}`
}

function drawGoldenMedalRank(
  ctx: CanvasRenderingContext2D,
  viewport: TemplateViewport,
  position: number,
  monthBadge: string | null
) {
  const cx = viewport.x + TEMPLATE_METRICS.medalCenterX * viewport.w
  const cy = viewport.y + TEMPLATE_METRICS.medalCenterY * viewport.h
  const innerR = TEMPLATE_METRICS.medalInnerRadius * viewport.w

  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  const rankNum = `${position}º`
  const hasMonth = Boolean(monthBadge)

  // Subtle embossed highlight behind dark bronze text for realistic stamped gold look
  const numY = hasMonth ? cy - innerR * 0.24 : cy - innerR * 0.14
  const labelY = hasMonth ? cy + innerR * 0.26 : cy + innerR * 0.36
  const monthY = cy + innerR * 0.57

  // 1. Rank Number (1º / 2º / 3º)
  ctx.font = `900 ${Math.round(innerR * 0.72)}px "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif`
  ctx.fillStyle = 'rgba(255, 248, 220, 0.65)'
  ctx.fillText(rankNum, cx, numY + 2)
  ctx.fillStyle = '#5c3a06'
  ctx.fillText(rankNum, cx, numY)

  // 2. "LUGAR"
  ctx.font = `800 ${Math.round(innerR * 0.25)}px "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif`
  ctx.fillStyle = 'rgba(255, 248, 220, 0.55)'
  ctx.fillText('LUGAR', cx, labelY + 1.5)
  ctx.fillStyle = '#6b4509'
  ctx.fillText('LUGAR', cx, labelY)

  // 3. Optional Month/Year stamp (e.g. DEZ/2026)
  if (monthBadge) {
    // Thin decorative divider line
    ctx.strokeStyle = 'rgba(107, 69, 9, 0.35)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(cx - innerR * 0.38, cy + innerR * 0.42)
    ctx.lineTo(cx + innerR * 0.38, cy + innerR * 0.42)
    ctx.stroke()

    ctx.font = `800 ${Math.round(innerR * 0.165)}px "Inter", system-ui, -apple-system, sans-serif`
    ctx.fillStyle = '#5c3a06'
    ctx.fillText(monthBadge, cx, monthY)
  }

  ctx.restore()
}

export async function renderPodiumCard(
  canvas: HTMLCanvasElement,
  options: PodiumCardRenderOptions,
  signal?: { isCancelled: () => boolean }
): Promise<void> {
  const isStory = options.format === 'story'
  const width = 1080
  const height = isStory ? 1920 : 1350

  const [template, photo] = await Promise.all([
    loadImage(TEMPLATE_SRC),
    loadImage(options.photoSrc),
  ])

  if (signal?.isCancelled()) return

  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // 1. Official Masterclin Podium Base Template
  const viewport = drawTemplateBase(ctx, template, width, height)

  // 2. Winner Photo inside Center Rounded Frame
  const photoX = viewport.x + TEMPLATE_METRICS.photoX * viewport.w
  const photoY = viewport.y + TEMPLATE_METRICS.photoY * viewport.h
  const photoW = TEMPLATE_METRICS.photoW * viewport.w
  const photoH = TEMPLATE_METRICS.photoH * viewport.h
  const photoRadius = TEMPLATE_METRICS.photoRadius * viewport.w

  if (photo?.complete && photo.naturalHeight > 0) {
    drawRoundedCoverPhoto(
      ctx,
      photo,
      photoX,
      photoY,
      photoW,
      photoH,
      photoRadius,
      options.photoZoom,
      options.photoOffsetX,
      options.photoOffsetY
    )
  }

  // 3. Winner Name inside Bottom-Left White Pill
  const pillLeft = viewport.x + TEMPLATE_METRICS.namePillLeftX * viewport.w
  const pillRight = viewport.x + TEMPLATE_METRICS.namePillRightX * viewport.w
  const pillTop = viewport.y + TEMPLATE_METRICS.namePillTopY * viewport.h
  const pillBottom = viewport.y + TEMPLATE_METRICS.namePillBottomY * viewport.h
  const pillCenterX = (pillLeft + pillRight) / 2
  const pillCenterY = (pillTop + pillBottom) / 2
  const maxNameW = pillRight - pillLeft

  const displayName = options.displayName.trim() || 'Atendente'
  const subtitleParts: string[] = []
  if (options.showMetricsSubtitle) {
    if (options.unitName) subtitleParts.push(options.unitName)
    subtitleParts.push(`${options.satisfactionRate}% Satisfação`)
  }
  const subtitleText = subtitleParts.join(' • ')

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  if (subtitleText) {
    let nameSize = 44
    while (nameSize > 24) {
      ctx.font = `800 ${nameSize}px "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif`
      if (ctx.measureText(displayName).width <= maxNameW) break
      nameSize -= 2
    }
    ctx.fillStyle = '#3f9fe0'
    ctx.fillText(displayName, pillCenterX, pillCenterY - 14)

    let subSize = 19
    while (subSize > 13) {
      ctx.font = `700 ${subSize}px "Inter", system-ui, -apple-system, sans-serif`
      if (ctx.measureText(subtitleText).width <= maxNameW) break
      subSize -= 1
    }
    ctx.fillStyle = '#1f3e7a'
    ctx.fillText(subtitleText, pillCenterX, pillCenterY + 24)
  } else {
    let nameSize = 56
    while (nameSize > 26) {
      ctx.font = `800 ${nameSize}px "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif`
      if (ctx.measureText(displayName).width <= maxNameW) break
      nameSize -= 2
    }
    ctx.fillStyle = '#3f9fe0'
    ctx.fillText(displayName, pillCenterX, pillCenterY + 2)
  }

  ctx.textBaseline = 'alphabetic'

  // 4. Podium Position inside the Golden Medallion Seal
  const monthBadge = options.showMonthInSeal
    ? formatMonthYearShort(options.podiumMonth)
    : null
  drawGoldenMedalRank(ctx, viewport, options.position, monthBadge || null)
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const lines: string[] = []
  let current = words[0]

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate
    } else {
      lines.push(current)
      current = words[i]
      if (lines.length === maxLines - 1) {
        let rest = words.slice(i).join(' ')
        while (
          rest.length > 3 &&
          ctx.measureText(`${rest}…`).width > maxWidth
        ) {
          rest = rest.slice(0, -1).trimEnd()
        }
        lines.push(
          ctx.measureText(words.slice(i).join(' ')).width <= maxWidth
            ? words.slice(i).join(' ')
            : `${rest}…`
        )
        return lines
      }
    }
  }
  lines.push(current)
  return lines
}

export async function renderUnifiedPodiumCard(
  canvas: HTMLCanvasElement,
  options: UnifiedPodiumCardOptions,
  signal?: { isCancelled: () => boolean }
): Promise<void> {
  const isStory = options.format === 'story'
  const width = 1080
  const height = isStory ? 1920 : 1350

  const [template, medalsOverlay, ...loadedPhotos] = await Promise.all([
    loadImage(UNIFIED_TEMPLATE_SRC),
    loadImage(UNIFIED_MEDALS_SRC),
    ...options.slots.map((slot) =>
      slot.photoSrc ? loadImage(slot.photoSrc) : Promise.resolve(null)
    ),
  ])

  if (signal?.isCancelled()) return

  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // 1. Official Masterclin Unified Top-3 Template Base
  const viewport = drawTemplateBase(ctx, template, width, height)

  // 2. Draw each winner photo into its Polaroid window
  options.slots.forEach((slot, idx) => {
    const metrics = UNIFIED_SLOTS_METRICS[slot.position]
    const photo = loadedPhotos[idx]
    if (!metrics || !photo?.complete || photo.naturalHeight === 0) return

    const px = viewport.x + metrics.photoX * viewport.w
    const py = viewport.y + metrics.photoY * viewport.h
    const pw = metrics.photoW * viewport.w
    const ph = metrics.photoH * viewport.h

    drawRoundedCoverPhoto(
      ctx,
      photo,
      px,
      py,
      pw,
      ph,
      0,
      slot.photoZoom,
      slot.photoOffsetX,
      slot.photoOffsetY
    )
  })

  // 3. Re-composite the crisp 1 / 2 / 3 medals ON TOP of the bottom-right corner of the photos
  if (medalsOverlay?.complete && medalsOverlay.naturalHeight > 0) {
    ctx.drawImage(medalsOverlay, viewport.x, viewport.y, viewport.w, viewport.h)
  }

  // 4. Draw each winner's name centered in the bottom-left white strip of their Polaroid
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  for (const slot of options.slots) {
    const metrics = UNIFIED_SLOTS_METRICS[slot.position]
    if (!metrics) continue

    const leftX = viewport.x + metrics.nameLeftX * viewport.w
    const rightX = viewport.x + metrics.nameRightX * viewport.w
    const centerX = (leftX + rightX) / 2
    const centerY = viewport.y + metrics.nameCenterY * viewport.h
    const maxW = rightX - leftX

    const name = slot.displayName.trim() || 'Atendente'

    // Try single line first (28px down to 20px), then fall back to 2 clean lines
    let fontSize = 28
    let singleLineFits = false
    while (fontSize >= 20) {
      ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif`
      if (ctx.measureText(name).width <= maxW) {
        singleLineFits = true
        break
      }
      fontSize -= 1
    }

    ctx.fillStyle = '#111827'
    if (singleLineFits) {
      ctx.fillText(name, centerX, centerY)
    } else {
      ctx.font =
        '700 20px "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif'
      const lines = wrapLines(ctx, name, maxW, 2)
      const lineH = 24
      const startY = centerY - ((lines.length - 1) * lineH) / 2
      lines.forEach((line, lineIdx) => {
        ctx.fillText(line, centerX, startY + lineIdx * lineH)
      })
    }
  }

  // 5. Optional Unit + Month pill at the very bottom
  if (options.showUnitAndMonth) {
    const monthLabel = formatMonthYearShort(options.podiumMonth)
    const parts = [
      options.unitName ? options.unitName.toUpperCase() : null,
      monthLabel || null,
    ].filter(Boolean)

    if (parts.length > 0) {
      const badgeText = parts.join(' • ')
      ctx.font =
        '700 20px "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif'
      const pillW = ctx.measureText(badgeText).width + 44
      const pillH = 40
      const pillX = viewport.x + (viewport.w - pillW) / 2
      const pillY = viewport.y + (968 / TEMPLATE_NATIVE_H) * viewport.h

      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)'
      roundRect(ctx, pillX, pillY, pillW, pillH, pillH / 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(232, 198, 120, 0.55)'
      ctx.lineWidth = 1.5
      ctx.stroke()

      ctx.fillStyle = '#ffffff'
      ctx.fillText(
        badgeText,
        viewport.x + viewport.w / 2,
        pillY + pillH / 2 + 1
      )
    }
  }

  ctx.textBaseline = 'alphabetic'
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Falha ao gerar imagem PNG.'))
          return
        }
        resolve(blob)
      },
      'image/png',
      1
    )
  })
}

export async function downloadCanvasPng(
  canvas: HTMLCanvasElement,
  filename: string
): Promise<void> {
  const blob = await canvasToPngBlob(canvas)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function copyCanvasPngToClipboard(
  canvas: HTMLCanvasElement
): Promise<void> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof ClipboardItem === 'undefined'
  ) {
    throw new Error(
      'Seu navegador não suporta cópia direta de imagem. Use o botão Baixar PNG.'
    )
  }
  const blob = await canvasToPngBlob(canvas)
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
}

export async function shareCanvasPng(
  canvas: HTMLCanvasElement,
  filename: string,
  title: string
): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.share) {
    return false
  }
  const blob = await canvasToPngBlob(canvas)
  const file = new File([blob], filename, { type: 'image/png' })
  if (navigator.canShare && !navigator.canShare({ files: [file] })) {
    return false
  }
  await navigator.share({
    title,
    files: [file],
  })
  return true
}

export function slugifyFilename(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

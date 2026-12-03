import type { EmployeeBirthdayItem } from '@/http/employees'

export type BirthdayCardFormat = 'portrait' | 'story'

export const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const

export interface IndividualCardOptions {
  displayName: string
  roleTitle: string
  unitName: string | null
  departmentName: string | null
  birthDay: number
  birthMonth: number
  photoSrc: string
  photoZoom: number // 1.0 to 2.0
  photoOffsetX: number // -100 to 100 (%)
  photoOffsetY: number // -100 to 100 (%)
  showDayInRibbon: boolean
  showSubtitle: boolean
  format: BirthdayCardFormat
}

export interface CollectiveCardOptions {
  month: number
  employees: EmployeeBirthdayItem[]
  filterLabel: string | null
  format: BirthdayCardFormat
}

const TEMPLATE_SRC = '/images/birthday-card-template.png'
const TEMPLATE_NATIVE_W = 819
const TEMPLATE_NATIVE_H = 1024

// Exact normalized coordinates measured from the official template (819 x 1024)
const TEMPLATE_METRICS = {
  // Curved light-blue ribbon center (where "MÊS" sits)
  ribbonCenterX: 405 / TEMPLATE_NATIVE_W,
  ribbonCenterY: 204 / TEMPLATE_NATIVE_H,
  ribbonMaxTextWidth: 236 / TEMPLATE_NATIVE_W,

  // White Polaroid outer frame
  polaroidX: 214 / TEMPLATE_NATIVE_W,
  polaroidY: 273 / TEMPLATE_NATIVE_H,
  polaroidW: 383 / TEMPLATE_NATIVE_W,
  polaroidH: 530 / TEMPLATE_NATIVE_H,

  // Inner photo window inside Polaroid
  photoX: 225 / TEMPLATE_NATIVE_W,
  photoY: 291 / TEMPLATE_NATIVE_H,
  photoW: 361 / TEMPLATE_NATIVE_W,
  photoH: 439 / TEMPLATE_NATIVE_H,

  // Bottom white strip of Polaroid (where "Nome" sits)
  nameStripTopY: 730 / TEMPLATE_NATIVE_H,
  nameStripBottomY: 802 / TEMPLATE_NATIVE_H,
  nameCenterX: 405.5 / TEMPLATE_NATIVE_W,
  nameMaxWidth: 344 / TEMPLATE_NATIVE_W,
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

  // Deep Masterclin blue background matching the template edges (used for 9:16 story extensions)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, canvasHeight)
  bgGrad.addColorStop(0, '#013c8a')
  bgGrad.addColorStop(0.5, '#014499')
  bgGrad.addColorStop(1, '#01347a')
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, canvasWidth, canvasHeight)

  if (template?.complete && template.naturalHeight > 0) {
    ctx.drawImage(template, 0, offsetY, baseW, baseH)

    // Smoothly blend top/bottom edges if rendering in 9:16 Story format
    if (offsetY > 0) {
      const fadeH = 72
      const topFade = ctx.createLinearGradient(0, offsetY, 0, offsetY + fadeH)
      topFade.addColorStop(0, '#013e8e')
      topFade.addColorStop(1, 'rgba(1, 62, 142, 0)')
      ctx.fillStyle = topFade
      ctx.fillRect(0, offsetY, baseW, fadeH)

      const botY = offsetY + baseH
      const botFade = ctx.createLinearGradient(0, botY - fadeH, 0, botY)
      botFade.addColorStop(0, 'rgba(1, 55, 128, 0)')
      botFade.addColorStop(1, '#013780')
      ctx.fillStyle = botFade
      ctx.fillRect(0, botY - fadeH, baseW, fadeH)
    }
  }

  return { x: 0, y: offsetY, w: baseW, h: baseH }
}

function drawRibbonText(
  ctx: CanvasRenderingContext2D,
  viewport: TemplateViewport,
  text: string
) {
  const cx = viewport.x + TEMPLATE_METRICS.ribbonCenterX * viewport.w
  const cy = viewport.y + TEMPLATE_METRICS.ribbonCenterY * viewport.h
  const maxW = TEMPLATE_METRICS.ribbonMaxTextWidth * viewport.w

  let fontSize = 56
  const minFontSize = 24
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  while (fontSize > minFontSize) {
    ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif`
    if (ctx.measureText(text).width <= maxW) break
    fontSize -= 2
  }

  ctx.fillStyle = '#03317e'
  ctx.fillText(text, cx, cy)
  ctx.textBaseline = 'alphabetic'
}

function drawPolaroidPhoto(
  ctx: CanvasRenderingContext2D,
  photo: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom: number,
  offsetXPercent: number,
  offsetYPercent: number
) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.closePath()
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

export async function renderIndividualBirthdayCard(
  canvas: HTMLCanvasElement,
  options: IndividualCardOptions,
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

  // 1. Official Masterclin Template Base
  const viewport = drawTemplateBase(ctx, template, width, height)

  // 2. Month (or Day + Month) inside the curved light-blue ribbon
  const monthName = (MONTH_NAMES_PT[options.birthMonth - 1] ?? '').toUpperCase()
  const ribbonLabel = options.showDayInRibbon
    ? `${String(options.birthDay).padStart(2, '0')} DE ${monthName}`
    : monthName
  drawRibbonText(ctx, viewport, ribbonLabel)

  // 3. Employee Photo inside Polaroid window
  const photoX = viewport.x + TEMPLATE_METRICS.photoX * viewport.w
  const photoY = viewport.y + TEMPLATE_METRICS.photoY * viewport.h
  const photoW = TEMPLATE_METRICS.photoW * viewport.w
  const photoH = TEMPLATE_METRICS.photoH * viewport.h

  if (photo?.complete && photo.naturalHeight > 0) {
    drawPolaroidPhoto(
      ctx,
      photo,
      photoX,
      photoY,
      photoW,
      photoH,
      options.photoZoom,
      options.photoOffsetX,
      options.photoOffsetY
    )
  }

  // 4. Employee Name (and optional role/unit subtitle) in Polaroid bottom white strip
  const stripTop = viewport.y + TEMPLATE_METRICS.nameStripTopY * viewport.h
  const stripBottom =
    viewport.y + TEMPLATE_METRICS.nameStripBottomY * viewport.h
  const stripCenterY = (stripTop + stripBottom) / 2
  const nameCenterX = viewport.x + TEMPLATE_METRICS.nameCenterX * viewport.w
  const maxNameW = TEMPLATE_METRICS.nameMaxWidth * viewport.w

  const displayName = options.displayName.trim() || 'Colaborador'
  const subtitleParts: string[] = []
  if (options.showSubtitle) {
    if (options.roleTitle.trim()) subtitleParts.push(options.roleTitle.trim())
    if (options.unitName) subtitleParts.push(options.unitName)
  }
  const subtitleText = subtitleParts.join(' • ')

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  if (subtitleText) {
    let nameSize = 36
    while (nameSize > 22) {
      ctx.font = `600 ${nameSize}px "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif`
      if (ctx.measureText(displayName).width <= maxNameW) break
      nameSize -= 2
    }
    ctx.fillStyle = '#0b3b75'
    ctx.fillText(displayName, nameCenterX, stripCenterY - 14)

    let subSize = 19
    while (subSize > 13) {
      ctx.font = `500 ${subSize}px "Inter", system-ui, -apple-system, sans-serif`
      if (ctx.measureText(subtitleText).width <= maxNameW) break
      subSize -= 1
    }
    ctx.fillStyle = '#476b99'
    ctx.fillText(subtitleText, nameCenterX, stripCenterY + 21)
  } else {
    let nameSize = 52
    while (nameSize > 24) {
      ctx.font = `500 ${nameSize}px "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif`
      if (ctx.measureText(displayName).width <= maxNameW) break
      nameSize -= 2
    }
    ctx.fillStyle = '#0b3b75'
    ctx.fillText(displayName, nameCenterX, stripCenterY + 2)
  }

  ctx.textBaseline = 'alphabetic'
}

export async function renderCollectiveBirthdayCard(
  canvas: HTMLCanvasElement,
  options: CollectiveCardOptions,
  signal?: { isCancelled: () => boolean }
): Promise<void> {
  const isStory = options.format === 'story'
  const width = 1080
  const height = isStory ? 1920 : 1350

  const template = await loadImage(TEMPLATE_SRC)
  if (signal?.isCancelled()) return

  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // 1. Official Masterclin Template Base
  const viewport = drawTemplateBase(ctx, template, width, height)

  // 2. Month name inside the official curved ribbon
  const monthName = (MONTH_NAMES_PT[options.month - 1] ?? '').toUpperCase()
  drawRibbonText(ctx, viewport, monthName)

  // 3. White Polaroid / Editorial Panel area
  // Expands horizontally only when needed for 2-column layout (many birthdays) while preserving balloons
  const items = options.employees
  const useTwoColumns = items.length > 10

  const panelW = useTwoColumns
    ? Math.round(viewport.w * 0.74)
    : Math.round(TEMPLATE_METRICS.polaroidW * viewport.w)
  const panelX = Math.round(
    viewport.x + TEMPLATE_METRICS.nameCenterX * viewport.w - panelW / 2
  )
  const panelY = Math.round(
    viewport.y + TEMPLATE_METRICS.polaroidY * viewport.h
  )
  const panelH = Math.round(TEMPLATE_METRICS.polaroidH * viewport.h)

  if (useTwoColumns) {
    ctx.save()
    ctx.shadowColor = 'rgba(0, 20, 60, 0.25)'
    ctx.shadowBlur = 24
    ctx.shadowOffsetY = 8
    ctx.fillStyle = '#ffffff'
    roundRect(ctx, panelX, panelY, panelW, panelH, 10)
    ctx.fill()
    ctx.restore()
  }

  const innerPadX = useTwoColumns ? 26 : 24
  const innerPadTop = 22
  const innerPadBottom = 22
  let cursorY = panelY + innerPadTop

  // Optional Unit / Department Filter Header inside white panel
  if (options.filterLabel) {
    const pillText = options.filterLabel.toUpperCase()
    ctx.font = '700 16px "Inter", system-ui, -apple-system, sans-serif'
    const pillW = Math.min(
      panelW - innerPadX * 2,
      ctx.measureText(pillText).width + 32
    )
    const pillH = 30
    const pillX = panelX + (panelW - pillW) / 2
    ctx.fillStyle = '#e6f0fa'
    roundRect(ctx, pillX, cursorY, pillW, pillH, 15)
    ctx.fill()
    ctx.fillStyle = '#03317e'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(pillText, panelX + panelW / 2, cursorY + pillH / 2 + 1)
    ctx.textBaseline = 'alphabetic'
    cursorY += pillH + 16
  }

  const listX = panelX + innerPadX
  const listW = panelW - innerPadX * 2
  const availableH = panelY + panelH - innerPadBottom - cursorY

  if (items.length === 0) {
    ctx.fillStyle = '#476b99'
    ctx.font = '600 22px "Inter", system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      'Nenhum aniversariante neste mês.',
      panelX + panelW / 2,
      cursorY + availableH / 2
    )
    ctx.textBaseline = 'alphabetic'
    return
  }

  const columns = useTwoColumns ? 2 : 1
  const colGap = 18
  const colW = columns === 2 ? (listW - colGap) / 2 : listW
  const rowsPerCol = Math.ceil(items.length / columns)
  const rowGap = rowsPerCol > 12 ? 7 : 10
  const rawRowH = (availableH - (rowsPerCol - 1) * rowGap) / rowsPerCol
  const rowH = Math.max(36, Math.min(68, rawRowH))

  const totalGridH = rowsPerCol * rowH + (rowsPerCol - 1) * rowGap
  const startY = cursorY + Math.max(0, (availableH - totalGridH) / 2)

  const compact = rowH < 50
  const nameSize = compact ? (columns === 2 ? 15 : 18) : columns === 2 ? 17 : 21
  const metaSize = compact ? 11 : 13
  const badgeW = compact ? 54 : 66
  const badgeH = Math.min(rowH - 10, compact ? 26 : 36)

  items.forEach((emp, index) => {
    const col = columns === 2 ? Math.floor(index / rowsPerCol) : 0
    const row = columns === 2 ? index % rowsPerCol : index

    const rx = listX + col * (colW + colGap)
    const ry = startY + row * (rowH + rowGap)

    ctx.fillStyle = row % 2 === 0 ? '#f1f6fc' : '#ffffff'
    roundRect(ctx, rx, ry, colW, rowH, 10)
    ctx.fill()
    ctx.strokeStyle = '#cfe1f5'
    ctx.lineWidth = 1.5
    ctx.stroke()

    // Day/Month Badge
    const bx = rx + 10
    const by = ry + (rowH - badgeH) / 2
    ctx.fillStyle = '#03317e'
    roundRect(ctx, bx, by, badgeW, badgeH, 8)
    ctx.fill()

    const dayStr = `${String(emp.birthDay).padStart(2, '0')}/${String(emp.birthMonth).padStart(2, '0')}`
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `800 ${compact ? 13 : 16}px "Inter", system-ui, -apple-system, sans-serif`
    ctx.fillText(dayStr, bx + badgeW / 2, by + badgeH / 2 + 1)

    // Name + Unit/Dept
    const textX = bx + badgeW + 12
    const maxTextW = rx + colW - textX - 10
    const unitOrDept = [emp.unit?.name, emp.department?.name]
      .filter(Boolean)
      .join(' • ')

    ctx.textAlign = 'left'
    ctx.fillStyle = '#0b3b75'
    ctx.font = `700 ${nameSize}px "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif`

    let nameToDraw = emp.fullName
    while (
      nameToDraw.length > 4 &&
      ctx.measureText(nameToDraw).width > maxTextW
    ) {
      nameToDraw = `${nameToDraw.slice(0, -2).trimEnd()}…`
    }

    if (unitOrDept && !compact) {
      ctx.fillText(nameToDraw, textX, ry + rowH / 2 - 8)
      ctx.fillStyle = '#476b99'
      ctx.font = `500 ${metaSize}px "Inter", system-ui, -apple-system, sans-serif`
      let metaToDraw = unitOrDept
      while (
        metaToDraw.length > 4 &&
        ctx.measureText(metaToDraw).width > maxTextW
      ) {
        metaToDraw = `${metaToDraw.slice(0, -2).trimEnd()}…`
      }
      ctx.fillText(metaToDraw, textX, ry + rowH / 2 + 12)
    } else {
      ctx.fillText(nameToDraw, textX, ry + rowH / 2 + 1)
    }
  })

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

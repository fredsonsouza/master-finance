'use client'

import { Button } from '@/components/ui/button'
import { Camera, ImagePlus, Loader2, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'

const MAX_DIMENSION = 640
const MAX_OUTPUT_BYTES = 480 * 1024 // Stay comfortably below API 500 KB limit

async function compressImageToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error(
      'Selecione um arquivo de imagem válido (JPEG, PNG ou WebP).'
    )
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () =>
        reject(new Error('Não foi possível ler a imagem selecionada.'))
      el.src = objectUrl
    })

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height))
    const targetW = Math.max(1, Math.round(img.width * scale))
    const targetH = Math.max(1, Math.round(img.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Seu navegador não suporta processamento de imagem.')
    }

    // Preserve white background for transparent PNGs converted to JPEG fallback
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, targetW, targetH)
    ctx.drawImage(img, 0, 0, targetW, targetH)

    // Prefer WebP (smaller), fallback to JPEG if browser encodes PNG instead
    const mimeCandidates: ('image/webp' | 'image/jpeg')[] = [
      'image/webp',
      'image/jpeg',
    ]
    const qualities = [0.82, 0.72, 0.6, 0.48]

    for (const mime of mimeCandidates) {
      for (const quality of qualities) {
        const dataUrl = canvas.toDataURL(mime, quality)
        if (!dataUrl.startsWith(`data:${mime};base64,`)) continue
        const base64Len = dataUrl.length - dataUrl.indexOf(',') - 1
        const approxBytes = Math.floor((base64Len * 3) / 4)
        if (approxBytes <= MAX_OUTPUT_BYTES) {
          return dataUrl
        }
      }
    }

    throw new Error(
      'Mesmo após compressão, a imagem ficou acima de 500 KB. Escolha outra foto.'
    )
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

interface ItemImagePickerProps {
  /** Current preview URL (either server proxy URL or data:image/...). */
  previewUrl: string | null
  /** Called with new data URL when selected, or null when removed. */
  onChange: (nextDataUrl: string | null) => void
  disabled?: boolean
  label?: string
}

export function ItemImagePicker({
  previewUrl,
  onChange,
  disabled = false,
  label = 'Foto de Identificação (Opcional)',
}: ItemImagePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [processing, setProcessing] = useState(false)

  async function processFile(file: File | null | undefined) {
    if (!file) return
    setProcessing(true)
    try {
      const dataUrl = await compressImageToDataUrl(file)
      onChange(dataUrl)
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Erro ao processar a imagem.'
      )
    } finally {
      setProcessing(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    const items = e.clipboardData?.items
    if (!items) return
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        e.preventDefault()
        const file = item.getAsFile()
        void processFile(file)
        return
      }
    }
  }

  return (
    <div
      className="rounded-lg border border-surface-container bg-surface-container-lowest p-3 space-y-2"
      onPaste={handlePaste}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-on-surface flex items-center gap-1.5">
          <Camera className="h-3.5 w-3.5 text-primary" />
          {label}
        </span>
        <span className="text-[10px] text-on-surface-variant">
          JPG, PNG ou WebP • Ctrl+V
        </span>
      </div>

      <div className="flex items-center gap-3">
        <div className="relative h-16 w-16 shrink-0 rounded-lg border border-surface-container bg-white dark:bg-slate-900 overflow-hidden flex items-center justify-center">
          {processing ? (
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          ) : previewUrl ? (
            <img
              src={previewUrl}
              alt="Pré-visualização do item"
              className="h-full w-full object-contain p-0.5"
            />
          ) : (
            <ImagePlus className="h-5 w-5 text-on-surface-variant/50" />
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              disabled={disabled || processing}
              onChange={(e) => void processFile(e.target.files?.[0])}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || processing}
              onClick={() => inputRef.current?.click()}
              className="h-8 text-xs border-primary/30 text-primary hover:bg-primary/10"
            >
              <ImagePlus className="mr-1.5 h-3.5 w-3.5" />
              {previewUrl ? 'Trocar foto' : 'Enviar foto'}
            </Button>
            {previewUrl && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled || processing}
                onClick={() => onChange(null)}
                className="h-8 text-xs border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
              >
                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                Remover
              </Button>
            )}
          </div>
          <p className="text-[11px] text-on-surface-variant leading-snug">
            Redimensionada automaticamente (máx. 640px) para carregamento rápido
            no catálogo, buscas e solicitações.
          </p>
        </div>
      </div>
    </div>
  )
}

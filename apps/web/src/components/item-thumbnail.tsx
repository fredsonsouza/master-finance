'use client'

import { Package, X, ZoomIn } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

export function getItemImageSrc(
  itemId: string,
  hasImage?: boolean,
  imageUpdatedAt?: string | null
): string | null {
  if (!hasImage) return null
  const version = imageUpdatedAt
    ? String(new Date(imageUpdatedAt).getTime())
    : ''
  return version
    ? `/api/items/${encodeURIComponent(itemId)}/image?v=${encodeURIComponent(version)}`
    : `/api/items/${encodeURIComponent(itemId)}/image`
}

interface ItemThumbnailProps {
  itemId: string
  itemName: string
  hasImage?: boolean
  imageUpdatedAt?: string | null
  size?: 'xs' | 'sm' | 'md' | 'lg'
  allowLightbox?: boolean
  className?: string
}

const SIZE_MAP = {
  xs: { box: 'h-7 w-7 rounded-md', icon: 'h-3.5 w-3.5' },
  sm: { box: 'h-9 w-9 rounded-lg', icon: 'h-4 w-4' },
  md: { box: 'h-10 w-10 rounded-lg', icon: 'h-4.5 w-4.5' },
  lg: { box: 'h-12 w-12 rounded-lg', icon: 'h-5 w-5' },
}

export function ItemThumbnail({
  itemId,
  itemName,
  hasImage,
  imageUpdatedAt,
  size = 'md',
  allowLightbox = false,
  className = '',
}: ItemThumbnailProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!lightboxOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setLightboxOpen(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [lightboxOpen])

  const rawSrc = getItemImageSrc(itemId, hasImage, imageUpdatedAt)
  const src = rawSrc && failedSrc === rawSrc ? null : rawSrc
  const dims = SIZE_MAP[size]

  if (!src) {
    return (
      <div
        className={`shrink-0 ${dims.box} border border-surface-container bg-surface-container-low text-on-surface-variant/50 flex items-center justify-center ${className}`}
        title="Sem foto cadastrada"
      >
        <Package className={dims.icon} />
      </div>
    )
  }

  const imgEl = (
    <img
      src={src}
      alt={`Foto de ${itemName}`}
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(src)}
      className="h-full w-full object-contain p-0.5 bg-white dark:bg-slate-900"
    />
  )

  return (
    <>
      {allowLightbox ? (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setLightboxOpen(true)
          }}
          className={`group relative shrink-0 ${dims.box} border border-surface-container bg-white dark:bg-slate-900 overflow-hidden cursor-zoom-in transition-all hover:ring-2 hover:ring-primary/40 ${className}`}
          title={`Ampliar foto de ${itemName}`}
          aria-label={`Ampliar foto de ${itemName}`}
        >
          {imgEl}
          <span className="absolute inset-0 bg-black/0 group-hover:bg-black/25 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <ZoomIn className="h-3.5 w-3.5 text-white drop-shadow" />
          </span>
        </button>
      ) : (
        <div
          className={`shrink-0 ${dims.box} border border-surface-container bg-white dark:bg-slate-900 overflow-hidden ${className}`}
        >
          {imgEl}
        </div>
      )}

      {lightboxOpen &&
        mounted &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <button
              type="button"
              aria-label="Fechar visualização da imagem"
              onClick={(e) => {
                e.stopPropagation()
                setLightboxOpen(false)
              }}
              className="fixed inset-0 bg-black/75 backdrop-blur-xs cursor-default"
            />
            <dialog
              open
              aria-modal="true"
              aria-label={`Foto de ${itemName}`}
              className="relative z-10 m-0 w-full max-w-lg rounded-2xl border border-surface-container bg-surface p-4 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-bold text-on-surface truncate">
                  {itemName}
                </p>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  aria-label="Fechar imagem"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center justify-center rounded-xl border border-surface-container bg-white dark:bg-slate-950 p-3 max-h-[70vh] overflow-hidden">
                <img
                  src={src}
                  alt={`Foto ampliada de ${itemName}`}
                  className="max-h-[64vh] w-auto max-w-full object-contain rounded-lg"
                />
              </div>
              <p className="text-[11px] text-center text-on-surface-variant">
                Pressione{' '}
                <kbd className="px-1 py-0.5 rounded bg-surface-container font-mono text-[10px]">
                  Esc
                </kbd>{' '}
                ou clique fora para fechar
              </p>
            </dialog>
          </div>,
          document.body
        )}
    </>
  )
}

'use client'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { PodiumItem } from '@/http/get-evaluations'
import {
  AlertTriangle,
  Award,
  Copy,
  Crown,
  Download,
  ImagePlus,
  Loader2,
  Medal,
  RotateCcw,
  Share2,
  Trash2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  type PodiumCardFormat,
  copyCanvasPngToClipboard,
  downloadCanvasPng,
  renderPodiumCard,
  shareCanvasPng,
  slugifyFilename,
} from './download-podium-png'

const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024 // 8 MB in-memory only

interface WinnerCustomization {
  displayName: string
  customPhotoUrl: string | null
  customPhotoName: string | null
  photoZoom: number
  photoOffsetX: number
  photoOffsetY: number
}

interface PodiumCardDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  podium: PodiumItem[]
  initialSellerId: string | null
  unitName: string
  podiumMonth: string // YYYY-MM
}

function suggestShortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  if (parts.length <= 2) return fullName.trim()
  const connectors = new Set(['da', 'de', 'do', 'das', 'dos', 'e'])
  if (connectors.has(parts[1].toLowerCase()) && parts.length >= 3) {
    return `${parts[0]} ${parts[1]} ${parts[2]}`
  }
  return `${parts[0]} ${parts[parts.length - 1]}`
}

export function PodiumCardDialog({
  open,
  onOpenChange,
  podium,
  initialSellerId,
  unitName,
  podiumMonth,
}: PodiumCardDialogProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const customizationsRef = useRef<Record<string, WinnerCustomization>>({})

  const [activeSellerId, setActiveSellerId] = useState<string>('')
  const [format, setFormat] = useState<PodiumCardFormat>('portrait')
  const [showMonthInSeal, setShowMonthInSeal] = useState(true)
  const [showMetricsSubtitle, setShowMetricsSubtitle] = useState(false)
  const [customizations, setCustomizations] = useState<
    Record<string, WinnerCustomization>
  >({})
  const [isExporting, setIsExporting] = useState(false)
  const [canNativeShare, setCanNativeShare] = useState(false)

  useEffect(() => {
    setCanNativeShare(
      typeof navigator !== 'undefined' && typeof navigator.share === 'function'
    )
  }, [])

  useEffect(() => {
    customizationsRef.current = customizations
  }, [customizations])

  // Revoke any in-memory blob URLs when modal closes or unmounts
  useEffect(() => {
    if (!open) {
      for (const entry of Object.values(customizationsRef.current)) {
        if (entry.customPhotoUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(entry.customPhotoUrl)
        }
      }
      setCustomizations({})
      return
    }

    const fallbackId = podium[0]?.sellerId ?? ''
    setActiveSellerId(initialSellerId || fallbackId)
    setFormat('portrait')
    setShowMonthInSeal(true)
    setShowMetricsSubtitle(false)
  }, [open, initialSellerId, podium])

  useEffect(() => {
    return () => {
      for (const entry of Object.values(customizationsRef.current)) {
        if (entry.customPhotoUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(entry.customPhotoUrl)
        }
      }
    }
  }, [])

  const activeWinner =
    podium.find((item) => item.sellerId === activeSellerId) ?? podium[0] ?? null

  const currentCustomization: WinnerCustomization = activeWinner
    ? (customizations[activeWinner.sellerId] ?? {
        displayName: suggestShortName(activeWinner.sellerName),
        customPhotoUrl: null,
        customPhotoName: null,
        photoZoom: 1.0,
        photoOffsetX: 0,
        photoOffsetY: 0,
      })
    : {
        displayName: '',
        customPhotoUrl: null,
        customPhotoName: null,
        photoZoom: 1.0,
        photoOffsetX: 0,
        photoOffsetY: 0,
      }

  function updateCurrentCustomization(patch: Partial<WinnerCustomization>) {
    if (!activeWinner) return
    const sellerId = activeWinner.sellerId
    setCustomizations((prev) => {
      const base = prev[sellerId] ?? {
        displayName: suggestShortName(activeWinner.sellerName),
        customPhotoUrl: null,
        customPhotoName: null,
        photoZoom: 1.0,
        photoOffsetX: 0,
        photoOffsetY: 0,
      }
      return {
        ...prev,
        [sellerId]: { ...base, ...patch },
      }
    })
  }

  const registeredPhotoUrl = activeWinner?.sellerAvatarUrl ?? null
  const effectivePhotoUrl =
    currentCustomization.customPhotoUrl ?? registeredPhotoUrl
  const isBlockedByMissingPhoto = !activeWinner || !effectivePhotoUrl

  // Live Canvas preview
  useEffect(() => {
    if (!open || !activeWinner || !effectivePhotoUrl) return
    const canvas = canvasRef.current
    if (!canvas) return

    let cancelled = false

    async function draw() {
      if (!canvas || !activeWinner || !effectivePhotoUrl) return
      await renderPodiumCard(
        canvas,
        {
          position: activeWinner.position,
          displayName: currentCustomization.displayName,
          unitName: activeWinner.unitName || unitName || null,
          podiumMonth,
          satisfactionRate: activeWinner.satisfactionRate,
          totalEvaluations: activeWinner.totalEvaluations,
          photoSrc: effectivePhotoUrl,
          photoZoom: currentCustomization.photoZoom,
          photoOffsetX: currentCustomization.photoOffsetX,
          photoOffsetY: currentCustomization.photoOffsetY,
          showMonthInSeal,
          showMetricsSubtitle,
          format,
        },
        { isCancelled: () => cancelled }
      )
    }

    draw()
    return () => {
      cancelled = true
    }
  }, [
    open,
    activeWinner,
    effectivePhotoUrl,
    currentCustomization.displayName,
    currentCustomization.photoZoom,
    currentCustomization.photoOffsetX,
    currentCustomization.photoOffsetY,
    unitName,
    podiumMonth,
    showMonthInSeal,
    showMetricsSubtitle,
    format,
  ])

  function handleCustomPhotoSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !activeWinner) return

    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      toast.error('Formato inválido. Envie uma imagem JPG, PNG ou WEBP.')
      return
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error('A imagem excede o limite de 8 MB.')
      return
    }

    if (currentCustomization.customPhotoUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(currentCustomization.customPhotoUrl)
    }

    const objectUrl = URL.createObjectURL(file)
    updateCurrentCustomization({
      customPhotoUrl: objectUrl,
      customPhotoName: file.name,
      photoZoom: 1.0,
      photoOffsetX: 0,
      photoOffsetY: 0,
    })
  }

  function handleRemoveCustomPhoto() {
    if (currentCustomization.customPhotoUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(currentCustomization.customPhotoUrl)
    }
    updateCurrentCustomization({
      customPhotoUrl: null,
      customPhotoName: null,
      photoZoom: 1.0,
      photoOffsetX: 0,
      photoOffsetY: 0,
    })
  }

  function getExportFilename() {
    const dims = format === 'story' ? '1080x1920' : '1080x1350'
    const pos = activeWinner?.position ?? 1
    const nameSlug = slugifyFilename(
      currentCustomization.displayName || activeWinner?.sellerName || 'destaque'
    )
    return `destaque-${pos}o-lugar-${nameSlug}-${podiumMonth}-${dims}.png`
  }

  async function handleDownload() {
    const canvas = canvasRef.current
    if (!canvas || isBlockedByMissingPhoto) return

    setIsExporting(true)
    try {
      await downloadCanvasPng(canvas, getExportFilename())
      toast.success('Card do pódio baixado com sucesso!')
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Erro ao baixar imagem.'
      )
    } finally {
      setIsExporting(false)
    }
  }

  async function handleCopy() {
    const canvas = canvasRef.current
    if (!canvas || isBlockedByMissingPhoto) return

    setIsExporting(true)
    try {
      await copyCanvasPngToClipboard(canvas)
      toast.success(
        'Imagem copiada! Agora basta colar com Ctrl+V no WhatsApp Web.'
      )
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Não foi possível copiar a imagem.'
      )
    } finally {
      setIsExporting(false)
    }
  }

  async function handleShare() {
    const canvas = canvasRef.current
    if (!canvas || isBlockedByMissingPhoto || !activeWinner) return

    setIsExporting(true)
    try {
      const title = `Destaque do Mês (${activeWinner.position}º Lugar) — ${currentCustomization.displayName || activeWinner.sellerName}`
      const shared = await shareCanvasPng(canvas, getExportFilename(), title)
      if (!shared) {
        toast.info(
          'Compartilhamento nativo indisponível neste dispositivo. Use Baixar PNG ou Copiar.'
        )
      }
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') {
        toast.error('Erro ao compartilhar a imagem.')
      }
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl w-[95vw] max-h-[92vh] !flex flex-col gap-0 !p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-5 pb-3 border-b border-surface-container shrink-0">
          <DialogTitle className="flex items-center gap-2 text-primary">
            <Crown className="h-5 w-5 text-amber-500" />
            <span>Card Destaque do Mês — Pódio ({unitName})</span>
          </DialogTitle>
          <DialogDescription>
            Modelo oficial Masterclin. Selecione a posição no pódio, ajuste a
            foto (em memória, sem alterar o cadastro) e exporte em alta
            definição.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4">
          {/* Podium Winner Tabs */}
          {podium.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 mb-4 pb-3 border-b border-surface-container/70">
              {podium.map((item) => {
                const isActive = item.sellerId === activeWinner?.sellerId
                return (
                  <button
                    key={item.sellerId}
                    type="button"
                    onClick={() => setActiveSellerId(item.sellerId)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                      isActive
                        ? 'border-primary bg-primary/10 text-primary shadow-xs'
                        : 'border-surface-container bg-surface text-on-surface-variant hover:bg-surface-container/50'
                    }`}
                  >
                    {item.position === 1 ? (
                      <Crown className="h-3.5 w-3.5 text-amber-500" />
                    ) : item.position === 2 ? (
                      <Medal className="h-3.5 w-3.5 text-slate-500" />
                    ) : (
                      <Award className="h-3.5 w-3.5 text-amber-700" />
                    )}
                    <span>
                      {item.position}º {suggestShortName(item.sellerName)}
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Controls */}
            <div className="lg:col-span-5 space-y-4">
              {/* Format */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-on-surface-variant">
                  Formato da Imagem
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormat('portrait')}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      format === 'portrait'
                        ? 'border-primary bg-primary/10 text-primary font-semibold'
                        : 'border-surface-container bg-surface text-on-surface-variant hover:bg-surface-container/50'
                    }`}
                  >
                    Padrão 4:5 (Feed / WhatsApp)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormat('story')}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      format === 'story'
                        ? 'border-primary bg-primary/10 text-primary font-semibold'
                        : 'border-surface-container bg-surface text-on-surface-variant hover:bg-surface-container/50'
                    }`}
                  >
                    Vertical 9:16 (Stories / Status)
                  </button>
                </div>
              </div>

              {activeWinner && (
                <>
                  {/* Photo Section (In-memory custom upload -> fallback employee 3x4 -> blocked) */}
                  <div
                    className={`rounded-xl border p-3.5 space-y-3 ${
                      isBlockedByMissingPhoto
                        ? 'border-amber-300 bg-amber-50/70'
                        : 'border-surface-container bg-surface-container/25'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold text-on-surface">
                        Foto do Destaque (em memória)
                      </p>
                      <p className="text-[11px] text-on-surface-variant">
                        {currentCustomization.customPhotoUrl
                          ? `Usando foto enviada: ${currentCustomization.customPhotoName}`
                          : registeredPhotoUrl
                            ? 'Usando foto do cadastro como padrão.'
                            : 'Sem foto no cadastro — envie uma foto para liberar o card.'}
                      </p>
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleCustomPhotoSelect}
                      className="hidden"
                    />

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant={
                          isBlockedByMissingPhoto ? 'default' : 'outline'
                        }
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        className="gap-1.5 text-xs"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        <span>
                          {currentCustomization.customPhotoUrl
                            ? 'Trocar Foto'
                            : 'Enviar Foto'}
                        </span>
                      </Button>

                      {currentCustomization.customPhotoUrl && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={handleRemoveCustomPhoto}
                          className="gap-1.5 text-xs text-on-surface-variant"
                        >
                          {registeredPhotoUrl ? (
                            <>
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Usar foto da ficha</span>
                            </>
                          ) : (
                            <>
                              <Trash2 className="h-3.5 w-3.5 text-error" />
                              <span>Remover foto</span>
                            </>
                          )}
                        </Button>
                      )}
                    </div>

                    {effectivePhotoUrl && (
                      <div className="space-y-2.5 pt-2 border-t border-surface-container/60">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
                            <span>Zoom</span>
                            <span>
                              {Math.round(currentCustomization.photoZoom * 100)}
                              %
                            </span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={2}
                            step={0.05}
                            value={currentCustomization.photoZoom}
                            onChange={(e) =>
                              updateCurrentCustomization({
                                photoZoom: Number(e.target.value),
                              })
                            }
                            className="w-full accent-primary cursor-pointer"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
                              <span>Horizontal</span>
                              <span>
                                {currentCustomization.photoOffsetX > 0
                                  ? `+${currentCustomization.photoOffsetX}%`
                                  : `${currentCustomization.photoOffsetX}%`}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-100}
                              max={100}
                              step={5}
                              value={currentCustomization.photoOffsetX}
                              onChange={(e) =>
                                updateCurrentCustomization({
                                  photoOffsetX: Number(e.target.value),
                                })
                              }
                              className="w-full accent-primary cursor-pointer"
                            />
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
                              <span>Vertical</span>
                              <span>
                                {currentCustomization.photoOffsetY > 0
                                  ? `+${currentCustomization.photoOffsetY}%`
                                  : `${currentCustomization.photoOffsetY}%`}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-100}
                              max={100}
                              step={5}
                              value={currentCustomization.photoOffsetY}
                              onChange={(e) =>
                                updateCurrentCustomization({
                                  photoOffsetY: Number(e.target.value),
                                })
                              }
                              className="w-full accent-primary cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Display Name */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label
                        htmlFor="podium-display-name"
                        className="text-xs font-semibold text-on-surface-variant"
                      >
                        Nome na Faixa
                      </Label>
                      {activeWinner.sellerName.trim().split(/\s+/).length >
                        2 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentCustomization({
                              displayName:
                                currentCustomization.displayName ===
                                activeWinner.sellerName
                                  ? suggestShortName(activeWinner.sellerName)
                                  : activeWinner.sellerName,
                            })
                          }
                          className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                        >
                          {currentCustomization.displayName ===
                          activeWinner.sellerName
                            ? 'Abreviar nome'
                            : 'Usar nome completo'}
                        </button>
                      )}
                    </div>
                    <Input
                      id="podium-display-name"
                      value={currentCustomization.displayName}
                      onChange={(e) =>
                        updateCurrentCustomization({
                          displayName: e.target.value,
                        })
                      }
                      placeholder="Nome do atendente"
                    />
                  </div>

                  {/* Optional Toggles */}
                  <div className="space-y-2 pt-1">
                    <label className="flex items-center gap-2 text-xs text-on-surface cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showMonthInSeal}
                        onChange={(e) => setShowMonthInSeal(e.target.checked)}
                        className="rounded border-surface-container accent-primary"
                      />
                      <span>Exibir mês/ano no selo dourado</span>
                    </label>

                    <label className="flex items-center gap-2 text-xs text-on-surface cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showMetricsSubtitle}
                        onChange={(e) =>
                          setShowMetricsSubtitle(e.target.checked)
                        }
                        className="rounded border-surface-container accent-primary"
                      />
                      <span>
                        Exibir unidade e satisfação abaixo do nome (
                        {activeWinner.satisfactionRate}%)
                      </span>
                    </label>
                  </div>
                </>
              )}
            </div>

            {/* Right Column: Live Preview */}
            <div className="lg:col-span-7 flex flex-col items-center justify-center rounded-xl border border-surface-container bg-surface-container/35 p-4 min-h-[420px]">
              {isBlockedByMissingPhoto ? (
                <div className="flex flex-col items-center justify-center text-center max-w-sm py-12 space-y-3">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                    <AlertTriangle className="h-7 w-7" />
                  </div>
                  <h3 className="text-base font-bold text-on-surface">
                    Foto necessária para gerar o card
                  </h3>
                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    <strong>{activeWinner?.sellerName}</strong> não possui foto
                    cadastrada na ficha. Envie uma foto comemorativa para
                    visualizar e exportar a arte — ela fica apenas em memória e
                    não altera o cadastro oficial.
                  </p>
                  <Button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="gap-2 mt-1"
                  >
                    <ImagePlus className="h-4 w-4" />
                    <span>Selecionar Foto Agora</span>
                  </Button>
                </div>
              ) : (
                <div className="w-full flex flex-col items-center gap-2">
                  <canvas
                    ref={canvasRef}
                    className={`rounded-lg shadow-lg border border-surface-container/70 bg-[#013d8c] ${
                      format === 'story'
                        ? 'max-h-[540px] w-auto aspect-[9/16]'
                        : 'max-h-[520px] w-auto aspect-[4/5]'
                    }`}
                  />
                  <span className="text-[11px] text-on-surface-variant">
                    Resolução de exportação:{' '}
                    {format === 'story' ? '1080 × 1920 px' : '1080 × 1350 px'}{' '}
                    (PNG alta definição)
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Pinned Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-container bg-surface px-6 py-3.5 shrink-0">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            Fechar
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {canNativeShare && (
              <Button
                type="button"
                variant="outline"
                onClick={handleShare}
                disabled={isBlockedByMissingPhoto || isExporting}
                className="gap-2"
              >
                <Share2 className="h-4 w-4" />
                <span>Compartilhar</span>
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              onClick={handleCopy}
              disabled={isBlockedByMissingPhoto || isExporting}
              className="gap-2"
            >
              <Copy className="h-4 w-4" />
              <span>Copiar Imagem</span>
            </Button>

            <Button
              type="button"
              onClick={handleDownload}
              disabled={isBlockedByMissingPhoto || isExporting}
              className="gap-2"
            >
              {isExporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Baixar PNG</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

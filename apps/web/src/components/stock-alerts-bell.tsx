'use client'

import type { StockAlertsSummaryResponse } from '@/http/stock-inventory'
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCheck,
  ChevronRight,
  ClipboardList,
  Eye,
  EyeOff,
  Inbox,
  PackageMinus,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react'
import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  markStockAlertsReadAction,
  unmarkStockAlertsReadAction,
} from './stock-alerts-actions'

interface Props {
  summary: StockAlertsSummaryResponse
}

function collectInitialReadKeys(summary: StockAlertsSummaryResponse) {
  const initial = new Set<string>()
  if (
    summary.pendingRequestsAlert?.isRead &&
    summary.pendingRequestsAlert.alertKey
  ) {
    initial.add(summary.pendingRequestsAlert.alertKey)
  }
  if (
    summary.sefazReadyToImportAlert?.isRead &&
    summary.sefazReadyToImportAlert.alertKey
  ) {
    initial.add(summary.sefazReadyToImportAlert.alertKey)
  }
  if (
    summary.expiringCertificatesAlert?.isRead &&
    summary.expiringCertificatesAlert.alertKey
  ) {
    initial.add(summary.expiringCertificatesAlert.alertKey)
  }
  for (const b of summary.urgentBatches) {
    if (b.isRead && b.alertKey) initial.add(b.alertKey)
  }
  for (const it of summary.lowStockItems) {
    if (it.isRead && it.alertKey) initial.add(it.alertKey)
  }
  return initial
}

export function StockAlertsBell({ summary }: Props) {
  const [open, setOpen] = useState(false)
  const [showRead, setShowRead] = useState(false)
  const [busyKeys, setBusyKeys] = useState<Set<string>>(() => new Set())
  const [markedAll, setMarkedAll] = useState(false)
  const [localReadKeys, setLocalReadKeys] = useState<Set<string>>(() =>
    collectInitialReadKeys(summary)
  )
  const [localUnreadKeys, setLocalUnreadKeys] = useState<Set<string>>(
    () => new Set()
  )
  const [isMarkingAll, setIsMarkingAll] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setLocalReadKeys(collectInitialReadKeys(summary))
    setLocalUnreadKeys(new Set())
    setMarkedAll(false)
  }, [summary])

  useEffect(() => {
    if (!open) return

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const isKeyRead = (
    key: string | null | undefined,
    serverIsRead?: boolean
  ) => {
    if (!key) return Boolean(serverIsRead)
    if (localUnreadKeys.has(key)) return false
    if (markedAll || localReadKeys.has(key)) return true
    return Boolean(serverIsRead)
  }

  const pendingReqCount = summary.pendingRequestsCount ?? 0
  const pendingReqKey =
    summary.pendingRequestsAlert?.alertKey ??
    (pendingReqCount > 0 ? `requests:${pendingReqCount}` : null)
  const pendingReqRead = isKeyRead(
    pendingReqKey,
    summary.pendingRequestsAlert?.isRead
  )

  const sefazCount = summary.sefazReadyToImportCount ?? 0
  const sefazKey =
    summary.sefazReadyToImportAlert?.alertKey ??
    (sefazCount > 0 ? `sefaz:${sefazCount}` : null)
  const sefazRead = isKeyRead(sefazKey, summary.sefazReadyToImportAlert?.isRead)

  const certCount = summary.expiringCertificatesCount ?? 0
  const certKey =
    summary.expiringCertificatesAlert?.alertKey ??
    (certCount > 0 ? `cert:${certCount}` : null)
  const certRead = isKeyRead(certKey, summary.expiringCertificatesAlert?.isRead)

  // Compute exact delta for unread count from local optimistic toggles
  const {
    unreadAlertsCount,
    readAlertsCount,
    hasUnreadExpired,
    allActiveKeys,
  } = useMemo(() => {
    if (markedAll && localUnreadKeys.size === 0) {
      return {
        unreadAlertsCount: 0,
        readAlertsCount: summary.totalAlertsCount,
        hasUnreadExpired: false,
        allActiveKeys: summary.allAlertKeys ?? [],
      }
    }

    const baseUnread = summary.unreadAlertsCount ?? summary.totalAlertsCount
    const keyWeights = new Map<
      string,
      { weight: number; serverIsRead: boolean; isExpired?: boolean }
    >()

    if (pendingReqKey && pendingReqCount > 0) {
      keyWeights.set(pendingReqKey, {
        weight: pendingReqCount,
        serverIsRead: Boolean(summary.pendingRequestsAlert?.isRead),
      })
    }
    if (sefazKey && sefazCount > 0) {
      keyWeights.set(sefazKey, {
        weight: sefazCount,
        serverIsRead: Boolean(summary.sefazReadyToImportAlert?.isRead),
      })
    }
    if (certKey && certCount > 0) {
      keyWeights.set(certKey, {
        weight: certCount,
        serverIsRead: Boolean(summary.expiringCertificatesAlert?.isRead),
      })
    }
    for (const b of summary.urgentBatches) {
      const key = b.alertKey ?? `batch:${b.batchId}:${b.expirationStatus}`
      keyWeights.set(key, {
        weight: 1,
        serverIsRead: Boolean(b.isRead),
        isExpired: b.expirationStatus === 'EXPIRED',
      })
    }
    for (const it of summary.lowStockItems) {
      const key = it.alertKey ?? `low:${it.itemId}:${it.currentStock}`
      keyWeights.set(key, {
        weight: 1,
        serverIsRead: Boolean(it.isRead),
      })
    }

    let delta = 0
    let expiredDelta = 0

    for (const [key, info] of keyWeights.entries()) {
      const nowRead = localUnreadKeys.has(key)
        ? false
        : markedAll || localReadKeys.has(key)
          ? true
          : info.serverIsRead

      if (nowRead !== info.serverIsRead) {
        delta += nowRead ? -info.weight : info.weight
        if (info.isExpired) {
          expiredDelta += nowRead ? -1 : 1
        }
      }
    }

    // Also account for unmarked keys beyond preview list when markedAll was used
    let computedUnread = Math.max(
      0,
      Math.min(summary.totalAlertsCount, baseUnread + delta)
    )
    if (markedAll) {
      let unreadAfterAll = 0
      for (const key of localUnreadKeys) {
        unreadAfterAll += keyWeights.get(key)?.weight ?? 1
      }
      computedUnread = Math.min(summary.totalAlertsCount, unreadAfterAll)
    }

    const baseUnreadExpired =
      summary.unreadExpiredBatchesCount ?? summary.expiredBatchesCount
    const unreadExpiredCount = markedAll
      ? Array.from(localUnreadKeys).filter(
          (key) => keyWeights.get(key)?.isExpired
        ).length
      : Math.max(0, baseUnreadExpired + expiredDelta)

    const fallbackKeys = Array.from(keyWeights.keys())
    const activeKeys =
      summary.allAlertKeys && summary.allAlertKeys.length > 0
        ? summary.allAlertKeys
        : fallbackKeys

    return {
      unreadAlertsCount: computedUnread,
      readAlertsCount: Math.max(0, summary.totalAlertsCount - computedUnread),
      hasUnreadExpired: unreadExpiredCount > 0,
      allActiveKeys: activeKeys,
    }
  }, [
    summary,
    markedAll,
    localReadKeys,
    localUnreadKeys,
    pendingReqKey,
    pendingReqCount,
    sefazKey,
    sefazCount,
    certKey,
    certCount,
  ])

  const hasAnyAlert = summary.totalAlertsCount > 0
  const hasUnreadAlert = unreadAlertsCount > 0

  async function handleToggleRead(key: string, currentlyRead: boolean) {
    if (busyKeys.has(key)) return

    setBusyKeys((prev) => new Set(prev).add(key))
    const prevRead = new Set(localReadKeys)
    const prevUnread = new Set(localUnreadKeys)

    if (currentlyRead) {
      setLocalReadKeys((prev) => {
        const next = new Set(prev)
        next.delete(key)
        return next
      })
      setLocalUnreadKeys((prev) => new Set(prev).add(key))
    } else {
      setLocalUnreadKeys((prev) => {
        const next = new Set(prev)
        next.delete(key)
        return next
      })
      setLocalReadKeys((prev) => new Set(prev).add(key))
    }

    const res = currentlyRead
      ? await unmarkStockAlertsReadAction({ keys: [key] })
      : await markStockAlertsReadAction([key])

    setBusyKeys((prev) => {
      const next = new Set(prev)
      next.delete(key)
      return next
    })

    if (!res.success) {
      setLocalReadKeys(prevRead)
      setLocalUnreadKeys(prevUnread)
      toast.error(res.message ?? 'Erro ao atualizar status da notificação.')
    }
  }

  async function handleMarkAllRead() {
    if (isMarkingAll || allActiveKeys.length === 0) return

    setIsMarkingAll(true)
    const prevMarkedAll = markedAll
    const prevRead = new Set(localReadKeys)
    const prevUnread = new Set(localUnreadKeys)

    setMarkedAll(true)
    setLocalUnreadKeys(new Set())
    setLocalReadKeys((prev) => {
      const next = new Set(prev)
      for (const key of allActiveKeys) next.add(key)
      return next
    })

    const res = await markStockAlertsReadAction(allActiveKeys)
    setIsMarkingAll(false)

    if (!res.success) {
      setMarkedAll(prevMarkedAll)
      setLocalReadKeys(prevRead)
      setLocalUnreadKeys(prevUnread)
      toast.error(
        res.message ?? 'Erro ao marcar todas as notificações como lidas.'
      )
    } else {
      toast.success('Notificações do estoque marcadas como lidas.')
    }
  }

  const visibleBatches = summary.urgentBatches
    .filter((b) => {
      const key = b.alertKey ?? `batch:${b.batchId}:${b.expirationStatus}`
      const read = isKeyRead(key, b.isRead)
      return showRead || !read
    })
    .slice(0, 5)

  const visibleLowStock = summary.lowStockItems
    .filter((it) => {
      const key = it.alertKey ?? `low:${it.itemId}:${it.currentStock}`
      const read = isKeyRead(key, it.isRead)
      return showRead || !read
    })
    .slice(0, 5)

  const showPendingReq = pendingReqCount > 0 && (showRead || !pendingReqRead)
  const showSefaz = sefazCount > 0 && (showRead || !sefazRead)
  const showCert = certCount > 0 && (showRead || !certRead)

  const hasVisibleRows =
    showPendingReq ||
    showSefaz ||
    showCert ||
    visibleBatches.length > 0 ||
    visibleLowStock.length > 0

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`relative flex h-9 w-9 items-center justify-center rounded-full border transition-colors cursor-pointer ${
          hasUnreadExpired
            ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'
            : hasUnreadAlert
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20'
              : 'border-surface-container bg-surface-container-low text-on-surface-variant hover:text-primary'
        }`}
        title="Alertas de Validade, Pendências e Estoque Mínimo"
        aria-label="Alertas do Estoque"
        aria-expanded={open}
      >
        <CalendarClock className="h-4 w-4" />
        {hasUnreadAlert && (
          <span
            className={`absolute -top-1 -right-1 flex min-w-[18px] h-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
              hasUnreadExpired ? 'bg-rose-600' : 'bg-amber-600'
            }`}
          >
            {unreadAlertsCount > 99 ? '99+' : unreadAlertsCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-[4.25rem] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[26rem] max-w-[calc(100vw-1.5rem)] rounded-xl border border-surface-container bg-surface shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-surface-container bg-surface-container-lowest">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-on-surface">
                  Alertas do Estoque
                </p>
                <p className="text-[11px] text-on-surface-variant">
                  {hasAnyAlert
                    ? `${unreadAlertsCount} não lida(s)${readAlertsCount > 0 ? ` • ${readAlertsCount} lida(s)` : ''}`
                    : 'Pendências, validades (≤30d) e mínimo'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-bold shrink-0">
                {summary.expiredBatchesCount > 0 && (
                  <span className="rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-400 px-2 py-0.5">
                    {summary.expiredBatchesCount} venc.
                  </span>
                )}
                {summary.expiringSoonCount > 0 && (
                  <span className="rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 px-2 py-0.5">
                    {summary.expiringSoonCount} ≤30d
                  </span>
                )}
              </div>
            </div>

            {hasAnyAlert && (
              <div className="mt-2.5 flex items-center justify-between gap-2 pt-2 border-t border-surface-container/70">
                <button
                  type="button"
                  onClick={() => setShowRead((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
                >
                  {showRead ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      <span>Ocultar lidas</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      <span>
                        Mostrar lidas
                        {readAlertsCount > 0 ? ` (${readAlertsCount})` : ''}
                      </span>
                    </>
                  )}
                </button>

                {hasUnreadAlert && (
                  <button
                    type="button"
                    disabled={isMarkingAll}
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>
                      {isMarkingAll ? 'Marcando...' : 'Marcar todas como lidas'}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-surface-container">
            {!hasAnyAlert ? (
              <div className="p-6 text-center text-xs text-on-surface-variant">
                Nenhum lote vencido, próximo do vencimento ou abaixo do estoque
                mínimo. Tudo em dia!
              </div>
            ) : !hasVisibleRows ? (
              <div className="p-6 text-center space-y-2">
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <CheckCheck className="h-4 w-4" />
                </div>
                <p className="text-xs font-semibold text-on-surface">
                  {hasUnreadAlert
                    ? 'As notificações exibidas aqui foram lidas.'
                    : 'Todas as notificações foram marcadas como lidas.'}
                </p>
                {hasUnreadAlert && (
                  <p className="text-[11px] text-on-surface-variant">
                    Ainda há {unreadAlertsCount} alerta(s) adicional(is) na
                    Conferência de Validades & Estoque.
                  </p>
                )}
                {readAlertsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowRead(true)}
                    className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20 transition-colors cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Ver lidas ({readAlertsCount})</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                {showPendingReq && pendingReqKey && (
                  <div
                    className={`flex items-center gap-2 p-3 transition-colors ${
                      pendingReqRead
                        ? 'opacity-60 bg-surface-container-lowest'
                        : 'bg-primary/5 hover:bg-primary/10'
                    }`}
                  >
                    <Link
                      href="/stock-requests"
                      onClick={() => setOpen(false)}
                      className="flex flex-1 min-w-0 items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 text-xs font-semibold text-primary min-w-0">
                        <ClipboardList className="h-4 w-4 shrink-0" />
                        <span className="truncate">
                          {pendingReqCount} solicitação(ões) de materiais
                          pendente(s)
                        </span>
                      </div>
                      <ChevronRight className="h-4 w-4 text-primary shrink-0" />
                    </Link>
                    <button
                      type="button"
                      disabled={busyKeys.has(pendingReqKey)}
                      onClick={() =>
                        handleToggleRead(pendingReqKey, pendingReqRead)
                      }
                      title={
                        pendingReqRead
                          ? 'Marcar como não lida'
                          : 'Marcar como lida'
                      }
                      aria-label={
                        pendingReqRead
                          ? 'Marcar como não lida'
                          : 'Marcar como lida'
                      }
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/20 bg-surface/60 text-primary hover:bg-primary/15 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {pendingReqRead ? (
                        <RotateCcw className="h-3.5 w-3.5" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                )}

                {showSefaz && sefazKey && (
                  <div
                    className={`flex items-center gap-2 p-3 transition-colors ${
                      sefazRead
                        ? 'opacity-60 bg-surface-container-lowest'
                        : 'bg-emerald-500/5 hover:bg-emerald-500/10'
                    }`}
                  >
                    <Link
                      href="/nfe-inbox"
                      onClick={() => setOpen(false)}
                      className="flex flex-1 min-w-0 items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 min-w-0">
                        <Inbox className="h-4 w-4 shrink-0" />
                        <span className="truncate">
                          {sefazCount} NF-e(s) na Caixa SEFAZ pronta(s) p/
                          importar
                        </span>
                      </div>
                      <ChevronRight className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    </Link>
                    <button
                      type="button"
                      disabled={busyKeys.has(sefazKey)}
                      onClick={() => handleToggleRead(sefazKey, sefazRead)}
                      title={
                        sefazRead ? 'Marcar como não lida' : 'Marcar como lida'
                      }
                      aria-label={
                        sefazRead ? 'Marcar como não lida' : 'Marcar como lida'
                      }
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/20 bg-surface/60 text-primary hover:bg-primary/15 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {sefazRead ? (
                        <RotateCcw className="h-3.5 w-3.5" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                )}

                {showCert && certKey && (
                  <div
                    className={`flex items-center gap-2 p-3 transition-colors ${
                      certRead
                        ? 'opacity-60 bg-surface-container-lowest'
                        : 'bg-rose-500/5 hover:bg-rose-500/10'
                    }`}
                  >
                    <Link
                      href="/settings"
                      onClick={() => setOpen(false)}
                      className="flex flex-1 min-w-0 items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-400 min-w-0">
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                        <span className="truncate">
                          {certCount} Certificado(s) A1 SEFAZ
                          vencendo/vencido(s)
                        </span>
                      </div>
                      <ChevronRight className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    </Link>
                    <button
                      type="button"
                      disabled={busyKeys.has(certKey)}
                      onClick={() => handleToggleRead(certKey, certRead)}
                      title={
                        certRead ? 'Marcar como não lida' : 'Marcar como lida'
                      }
                      aria-label={
                        certRead ? 'Marcar como não lida' : 'Marcar como lida'
                      }
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/20 bg-surface/60 text-primary hover:bg-primary/15 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {certRead ? (
                        <RotateCcw className="h-3.5 w-3.5" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                )}

                {visibleBatches.length > 0 && (
                  <div className="p-3 space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" />
                      Lotes Vencidos ou Vencendo em até 30 dias
                    </p>
                    {visibleBatches.map((b) => {
                      const key =
                        b.alertKey ?? `batch:${b.batchId}:${b.expirationStatus}`
                      const read = isKeyRead(key, b.isRead)
                      return (
                        <div
                          key={b.batchId}
                          className={`flex items-center justify-between gap-2 rounded-md bg-surface-container-lowest p-2 text-xs transition-opacity ${
                            read ? 'opacity-60' : ''
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <p className="font-semibold text-on-surface truncate">
                                {b.itemName}
                              </p>
                              {read && (
                                <span className="shrink-0 rounded bg-surface-container px-1.5 py-0.5 text-[9px] font-semibold text-on-surface-variant">
                                  Lida
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-on-surface-variant truncate">
                              {b.brandName}
                              {b.batchNumber ? ` • Lote ${b.batchNumber}` : ''}{' '}
                              • {b.currentQuantity} {b.unitOfMeasure}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              b.expirationStatus === 'EXPIRED'
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {b.expirationStatus === 'EXPIRED'
                              ? 'Vencido'
                              : `${b.daysUntilExpiration}d`}
                          </span>
                          <button
                            type="button"
                            disabled={busyKeys.has(key)}
                            onClick={() => handleToggleRead(key, read)}
                            title={
                              read ? 'Marcar como não lida' : 'Marcar como lida'
                            }
                            aria-label={
                              read ? 'Marcar como não lida' : 'Marcar como lida'
                            }
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-primary hover:bg-primary/10 disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            {read ? (
                              <RotateCcw className="h-3.5 w-3.5" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}

                {visibleLowStock.length > 0 && (
                  <div className="p-3 space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1">
                      <PackageMinus className="h-3 w-3" />
                      Abaixo do Estoque Mínimo ({summary.lowStockItemsCount})
                    </p>
                    {visibleLowStock.map((it) => {
                      const key =
                        it.alertKey ?? `low:${it.itemId}:${it.currentStock}`
                      const read = isKeyRead(key, it.isRead)
                      return (
                        <div
                          key={it.itemId}
                          className={`flex items-center justify-between gap-2 rounded-md bg-surface-container-lowest p-2 text-xs transition-opacity ${
                            read ? 'opacity-60' : ''
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span className="font-medium text-on-surface truncate">
                              {it.itemName}
                            </span>
                            {read && (
                              <span className="shrink-0 rounded bg-surface-container px-1.5 py-0.5 text-[9px] font-semibold text-on-surface-variant">
                                Lida
                              </span>
                            )}
                          </div>
                          <span className="shrink-0 font-mono text-[11px] font-bold text-rose-600 dark:text-rose-400">
                            {it.currentStock} / mín. {it.minQuantity}
                          </span>
                          <button
                            type="button"
                            disabled={busyKeys.has(key)}
                            onClick={() => handleToggleRead(key, read)}
                            title={
                              read ? 'Marcar como não lida' : 'Marcar como lida'
                            }
                            aria-label={
                              read ? 'Marcar como não lida' : 'Marcar como lida'
                            }
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-primary hover:bg-primary/10 disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            {read ? (
                              <RotateCcw className="h-3.5 w-3.5" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          <Link
            href="/stock-audit"
            onClick={() => setOpen(false)}
            className="flex items-center justify-between px-4 py-2.5 text-xs font-semibold text-primary bg-surface-container-lowest border-t border-surface-container hover:bg-primary/5 transition-colors"
          >
            <span>Abrir Conferência de Validades & Estoque</span>
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      )}
    </div>
  )
}

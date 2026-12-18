'use client'

import type { StockAlertsSummaryResponse } from '@/http/stock-inventory'
import {
  AlertTriangle,
  CalendarClock,
  ChevronRight,
  ClipboardList,
  Inbox,
  PackageMinus,
  ShieldAlert,
} from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

interface Props {
  summary: StockAlertsSummaryResponse
}

export function StockAlertsBell({ summary }: Props) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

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

  const hasExpired = summary.expiredBatchesCount > 0
  const hasAnyAlert = summary.totalAlertsCount > 0

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`relative flex h-9 w-9 items-center justify-center rounded-full border transition-colors cursor-pointer ${
          hasExpired
            ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20'
            : hasAnyAlert
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 hover:bg-amber-500/20'
              : 'border-surface-container bg-surface-container-low text-on-surface-variant hover:text-primary'
        }`}
        title="Alertas de Validade e Estoque Mínimo"
      >
        <CalendarClock className="h-4 w-4" />
        {hasAnyAlert && (
          <span
            className={`absolute -top-1 -right-1 flex min-w-[18px] h-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
              hasExpired ? 'bg-rose-600' : 'bg-amber-600'
            }`}
          >
            {summary.totalAlertsCount > 99 ? '99+' : summary.totalAlertsCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-[4.25rem] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 max-w-[calc(100vw-1.5rem)] rounded-xl border border-surface-container bg-surface shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-surface-container bg-surface-container-lowest flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-on-surface">
                Alertas do Estoque
              </p>
              <p className="text-[11px] text-on-surface-variant">
                Validades (≤30 dias) e itens abaixo do mínimo
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-bold">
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

          <div className="max-h-80 overflow-y-auto divide-y divide-surface-container">
            {!hasAnyAlert ? (
              <div className="p-6 text-center text-xs text-on-surface-variant">
                Nenhum lote vencido, próximo do vencimento ou abaixo do estoque
                mínimo. Tudo em dia!
              </div>
            ) : (
              <>
                {(summary.pendingRequestsCount ?? 0) > 0 && (
                  <Link
                    href="/stock-requests"
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between gap-2 p-3 bg-primary/5 hover:bg-primary/10 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                      <ClipboardList className="h-4 w-4 shrink-0" />
                      <span>
                        {summary.pendingRequestsCount} solicitação(ões) de
                        materiais pendente(s)
                      </span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-primary shrink-0" />
                  </Link>
                )}

                {(summary.sefazReadyToImportCount ?? 0) > 0 && (
                  <Link
                    href="/nfe-inbox"
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between gap-2 p-3 bg-emerald-500/5 hover:bg-emerald-500/10 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <Inbox className="h-4 w-4 shrink-0" />
                      <span>
                        {summary.sefazReadyToImportCount} NF-e(s) na Caixa SEFAZ
                        pronta(s) p/ importar
                      </span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-emerald-600 shrink-0" />
                  </Link>
                )}

                {(summary.expiringCertificatesCount ?? 0) > 0 && (
                  <Link
                    href="/settings"
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between gap-2 p-3 bg-rose-500/5 hover:bg-rose-500/10 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-400">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      <span>
                        {summary.expiringCertificatesCount} Certificado(s) A1
                        SEFAZ vencendo/vencido(s)
                      </span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-rose-600 shrink-0" />
                  </Link>
                )}

                {summary.urgentBatches.length > 0 && (
                  <div className="p-3 space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-rose-600 flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" />
                      Lotes Vencidos ou Vencendo em até 30 dias
                    </p>
                    {summary.urgentBatches.slice(0, 5).map((b) => (
                      <div
                        key={b.batchId}
                        className="flex items-start justify-between gap-2 rounded-md bg-surface-container-lowest p-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-on-surface truncate">
                            {b.itemName}
                          </p>
                          <p className="text-[11px] text-on-surface-variant truncate">
                            {b.brandName}
                            {b.batchNumber ? ` • Lote ${b.batchNumber}` : ''} •{' '}
                            {b.currentQuantity} {b.unitOfMeasure}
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
                      </div>
                    ))}
                  </div>
                )}

                {summary.lowStockItems.length > 0 && (
                  <div className="p-3 space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1">
                      <PackageMinus className="h-3 w-3" />
                      Abaixo do Estoque Mínimo ({summary.lowStockItemsCount})
                    </p>
                    {summary.lowStockItems.slice(0, 5).map((it) => (
                      <div
                        key={it.itemId}
                        className="flex items-center justify-between gap-2 rounded-md bg-surface-container-lowest p-2 text-xs"
                      >
                        <span className="font-medium text-on-surface truncate">
                          {it.itemName}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] font-bold text-rose-600">
                          {it.currentStock} / mín. {it.minQuantity}
                        </span>
                      </div>
                    ))}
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

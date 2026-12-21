'use client'

import { Button } from '@/components/ui/button'
import { ArrowDown, ArrowUp, Columns3, RotateCcw, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export interface ColumnDefinition {
  id: string
  label: string
  defaultVisible?: boolean
  required?: boolean
}

interface StoredColumnState {
  order: string[]
  visible: Record<string, boolean>
}

export function useColumnConfig(
  storageKey: string,
  columns: ColumnDefinition[]
) {
  const defaultState = useMemo<StoredColumnState>(
    () => ({
      order: columns.map((c) => c.id),
      visible: Object.fromEntries(
        columns.map((c) => [
          c.id,
          c.defaultVisible !== false || Boolean(c.required),
        ])
      ),
    }),
    [columns]
  )

  const [state, setState] = useState<StoredColumnState>(defaultState)

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey)
      if (!raw) return
      const parsed = JSON.parse(raw) as Partial<StoredColumnState>
      const knownIds = columns.map((c) => c.id)
      const savedOrder = Array.isArray(parsed.order)
        ? parsed.order.filter((id) => knownIds.includes(id))
        : []
      const missingIds = knownIds.filter((id) => !savedOrder.includes(id))
      const mergedOrder = [...savedOrder, ...missingIds]

      const mergedVisible: Record<string, boolean> = {}
      for (const col of columns) {
        if (col.required) {
          mergedVisible[col.id] = true
        } else if (
          parsed.visible &&
          typeof parsed.visible[col.id] === 'boolean'
        ) {
          mergedVisible[col.id] = parsed.visible[col.id]
        } else {
          mergedVisible[col.id] = col.defaultVisible !== false
        }
      }

      setState({ order: mergedOrder, visible: mergedVisible })
    } catch {
      // ignore corrupted storage
    }
  }, [storageKey, columns])

  const persist = useCallback(
    (next: StoredColumnState) => {
      setState(next)
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next))
      } catch {
        // ignore storage quota errors
      }
    },
    [storageKey]
  )

  const toggleColumn = useCallback(
    (id: string) => {
      const col = columns.find((c) => c.id === id)
      if (!col || col.required) return
      persist({
        ...state,
        visible: {
          ...state.visible,
          [id]: !state.visible[id],
        },
      })
    },
    [columns, persist, state]
  )

  const moveColumn = useCallback(
    (id: string, direction: 'up' | 'down') => {
      const idx = state.order.indexOf(id)
      if (idx === -1) return
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1
      if (targetIdx < 0 || targetIdx >= state.order.length) return
      const nextOrder = [...state.order]
      const [moved] = nextOrder.splice(idx, 1)
      nextOrder.splice(targetIdx, 0, moved)
      persist({ ...state, order: nextOrder })
    },
    [persist, state]
  )

  const resetColumns = useCallback(() => {
    persist(defaultState)
  }, [defaultState, persist])

  const orderedColumns = useMemo(() => {
    const map = new Map(columns.map((c) => [c.id, c]))
    return state.order
      .map((id) => map.get(id))
      .filter((c): c is ColumnDefinition => Boolean(c))
  }, [columns, state.order])

  const visibleColumns = useMemo(
    () =>
      orderedColumns.filter((c) => c.required || state.visible[c.id] !== false),
    [orderedColumns, state.visible]
  )

  return {
    orderedColumns,
    visibleColumns,
    visibleMap: state.visible,
    toggleColumn,
    moveColumn,
    resetColumns,
  }
}

interface PopoverProps {
  orderedColumns: ColumnDefinition[]
  visibleMap: Record<string, boolean>
  onToggle: (id: string) => void
  onMove: (id: string, direction: 'up' | 'down') => void
  onReset: () => void
}

export function ColumnConfigPopover({
  orderedColumns,
  visibleMap,
  onToggle,
  onMove,
  onReset,
}: PopoverProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [open])

  return (
    <div className="relative" ref={containerRef}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen((v) => !v)}
        className="h-8 gap-1.5 text-xs cursor-pointer"
        title="Mostrar, ocultar e reordenar colunas desta tabela"
      >
        <Columns3 className="h-3.5 w-3.5" />
        Colunas
      </Button>

      {open && (
        <div className="absolute right-0 z-40 mt-1.5 w-72 rounded-xl border border-outline/30 bg-surface shadow-xl p-3 space-y-2.5">
          <div className="flex items-center justify-between border-b border-outline/15 pb-2">
            <div>
              <p className="text-xs font-bold text-on-surface">
                Colunas da Tabela
              </p>
              <p className="text-[10px] text-on-surface-variant">
                Salvo automaticamente neste navegador
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="max-h-64 overflow-y-auto space-y-1">
            {orderedColumns.map((col, idx) => {
              const checked = col.required || visibleMap[col.id] !== false
              return (
                <div
                  key={col.id}
                  className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-surface-container"
                >
                  <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={col.required}
                      onChange={() => onToggle(col.id)}
                      className="h-3.5 w-3.5 accent-primary cursor-pointer disabled:opacity-50"
                    />
                    <span className="truncate font-medium text-on-surface">
                      {col.label}
                    </span>
                  </label>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMove(col.id, 'up')}
                      title="Mover para cima / esquerda"
                      className="p-1 rounded hover:bg-surface-container-highest disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === orderedColumns.length - 1}
                      onClick={() => onMove(col.id, 'down')}
                      title="Mover para baixo / direita"
                      className="p-1 rounded hover:bg-surface-container-highest disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="pt-2 border-t border-outline/15 flex justify-between items-center">
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Restaurar padrão
            </button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setOpen(false)}
              className="h-7 text-xs cursor-pointer"
            >
              Fechar
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

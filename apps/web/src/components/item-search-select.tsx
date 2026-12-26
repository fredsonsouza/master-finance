'use client'

import { ItemThumbnail } from '@/components/item-thumbnail'
import type { Item } from '@/http/get-items'
import { ChevronDown, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

interface ItemSearchSelectProps {
  items: Item[]
  value: string
  onChange: (itemId: string) => void
  placeholder?: string
  compact?: boolean
  disabled?: boolean
}

export function ItemSearchSelect({
  items,
  value,
  onChange,
  placeholder = 'Selecione o item pai...',
  compact = false,
  disabled = false,
}: ItemSearchSelectProps) {
  const [open, setOpen] = useState(false)
  const [openUpward, setOpenUpward] = useState(false)
  const [query, setQuery] = useState('')
  const [highlightedIndex, setHighlightedIndex] = useState(0)

  const containerRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const selectedItem = useMemo(
    () => items.find((it) => it.id === value) ?? null,
    [items, value]
  )

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items.slice(0, 80)
    return items
      .filter((it) => {
        if (it.name.toLowerCase().includes(q)) return true
        if (it.description?.toLowerCase().includes(q)) return true
        if (it.category?.name?.toLowerCase().includes(q)) return true
        if (
          it.variants?.some(
            (v) =>
              v.brandName.toLowerCase().includes(q) ||
              v.ean?.toLowerCase().includes(q) ||
              v.sku?.toLowerCase().includes(q)
          )
        ) {
          return true
        }
        return false
      })
      .slice(0, 80)
  }, [items, query])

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

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  useEffect(() => {
    if (open) {
      setHighlightedIndex(0)
      requestAnimationFrame(() => {
        searchInputRef.current?.focus()
      })
    } else {
      setQuery('')
    }
  }, [open])

  useEffect(() => {
    if (!open || !listRef.current) return
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[data-index="${highlightedIndex}"]`
    )
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [highlightedIndex, open])

  function handleToggle() {
    if (disabled) return
    if (!open && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect()
      const spaceBelow = window.innerHeight - rect.bottom
      const spaceAbove = rect.top
      setOpenUpward(spaceBelow < 280 && spaceAbove > spaceBelow)
    }
    setOpen((prev) => !prev)
  }

  function handleSelect(itemId: string) {
    onChange(itemId)
    setOpen(false)
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlightedIndex((prev) =>
        filteredItems.length === 0 ? 0 : (prev + 1) % filteredItems.length
      )
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlightedIndex((prev) =>
        filteredItems.length === 0
          ? 0
          : (prev - 1 + filteredItems.length) % filteredItems.length
      )
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      const target = filteredItems[highlightedIndex]
      if (target) handleSelect(target.id)
    }
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <div
        className={`flex items-center w-full rounded-md border border-outline bg-surface text-on-surface transition-colors ${
          compact ? 'h-8 text-xs' : 'h-9 text-xs'
        } ${
          open ? 'ring-1 ring-primary border-primary' : ''
        } ${disabled ? 'opacity-50 pointer-events-none' : ''}`}
      >
        <button
          type="button"
          onClick={handleToggle}
          disabled={disabled}
          className="flex flex-1 min-w-0 h-full items-center gap-2 px-2.5 text-left cursor-pointer"
        >
          {selectedItem ? (
            <>
              <ItemThumbnail
                itemId={selectedItem.id}
                itemName={selectedItem.name}
                hasImage={selectedItem.hasImage}
                imageUpdatedAt={selectedItem.imageUpdatedAt}
                size="xs"
                className={compact ? '!h-5 !w-5' : '!h-6 !w-6'}
              />
              <span className="truncate font-medium">
                {selectedItem.name} ({selectedItem.unitOfMeasure || 'UN'})
              </span>
            </>
          ) : (
            <span className="truncate text-on-surface-variant">
              {placeholder}
            </span>
          )}
        </button>

        {selectedItem && !disabled && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onChange('')
            }}
            title="Limpar item selecionado"
            aria-label="Limpar item selecionado"
            className="flex h-full items-center px-1.5 text-on-surface-variant hover:text-rose-500 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={handleToggle}
          disabled={disabled}
          aria-label="Abrir lista de itens"
          className="flex h-full items-center pr-2 pl-0.5 text-on-surface-variant cursor-pointer"
        >
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {open && (
        <div
          className={`absolute left-0 right-0 z-50 rounded-lg border border-outline/30 bg-surface shadow-xl overflow-hidden ${
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          <div className="p-2 border-b border-surface-container bg-surface-container-lowest">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setHighlightedIndex(0)
                }}
                onKeyDown={handleKeyDown}
                placeholder="Pesquisar item, marca, categoria ou EAN/SKU..."
                className="h-8 w-full rounded-md border border-outline bg-surface text-on-surface pl-8 pr-7 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('')
                    setHighlightedIndex(0)
                    searchInputRef.current?.focus()
                  }}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div
            ref={listRef}
            className="max-h-60 overflow-y-auto divide-y divide-surface-container/70"
          >
            {filteredItems.length === 0 ? (
              <div className="px-3 py-5 text-center text-xs text-on-surface-variant">
                Nenhum item encontrado para &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filteredItems.map((it, idx) => {
                const isSelected = it.id === value
                const isHighlighted = idx === highlightedIndex
                return (
                  <button
                    key={it.id}
                    type="button"
                    data-index={idx}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelect(it.id)}
                    className={`w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isHighlighted
                        ? 'bg-primary/15'
                        : isSelected
                          ? 'bg-primary/10'
                          : 'hover:bg-primary/10'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ItemThumbnail
                        itemId={it.id}
                        itemName={it.name}
                        hasImage={it.hasImage}
                        imageUpdatedAt={it.imageUpdatedAt}
                        size="xs"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-on-surface truncate">
                          {it.name}
                        </div>
                        <div className="text-[10px] text-on-surface-variant truncate">
                          {it.category?.name || 'Sem categoria'}
                          {it.variants && it.variants.length > 0
                            ? ` • Marcas: ${it.variants.map((v) => v.brandName).join(', ')}`
                            : ''}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded bg-surface-container px-1.5 py-0.5 font-mono text-[10px] text-on-surface-variant">
                      {it.unitOfMeasure || 'UN'}
                    </span>
                  </button>
                )
              })
            )}
          </div>
          {items.length > 80 && !query.trim() && (
            <div className="px-3 py-1.5 border-t border-surface-container bg-surface-container-lowest text-[10px] text-on-surface-variant text-center">
              Exibindo os primeiros 80 de {items.length} itens — digite para
              filtrar.
            </div>
          )}
        </div>
      )}
    </div>
  )
}

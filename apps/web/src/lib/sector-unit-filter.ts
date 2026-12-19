export interface SectorWithUnits {
  id: string
  name: string
  unitIds?: string[]
}

/**
 * Filters stock sectors for a selected physical unit.
 * - If a sector has no linked units (unitIds empty), it is treated as global (legacy fallback).
 * - Otherwise, it appears only when linked to the chosen unitId.
 */
export function filterSectorsByUnit<T extends SectorWithUnits>(
  sectors: T[],
  unitId?: string | null
): T[] {
  if (!unitId) return sectors
  return sectors.filter((s) => {
    const ids = s.unitIds ?? []
    if (ids.length === 0) return true
    return ids.includes(unitId)
  })
}

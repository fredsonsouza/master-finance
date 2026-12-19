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
import type { Sector } from '@/http/get-sectors'
import type { Unit } from '@/http/get-units'
import { useActionState, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { updateSectorAction } from './actions'

interface UpdateSectorDialogProps {
  sector: Sector | null
  units?: Unit[]
  onClose: () => void
}

export function UpdateSectorDialog({
  sector,
  units = [],
  onClose,
}: UpdateSectorDialogProps) {
  const open = sector !== null
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>(
    sector?.unitIds ?? []
  )

  useEffect(() => {
    setSelectedUnitIds(sector?.unitIds ?? [])
  }, [sector])

  function toggleUnit(unitId: string) {
    setSelectedUnitIds((prev) =>
      prev.includes(unitId)
        ? prev.filter((id) => id !== unitId)
        : [...prev, unitId]
    )
  }

  const [, formAction, isPending] = useActionState(
    async (
      prevState: { success: boolean; message: string | null },
      formData: FormData
    ) => {
      if (!sector) return prevState
      formData.set('unitIdsJson', JSON.stringify(selectedUnitIds))
      const result = await updateSectorAction(sector.id, formData)
      if (result.success) {
        toast.success('Setor atualizado com sucesso!')
        onClose()
      } else if (result.message) {
        toast.error(result.message)
      }
      return result
    },
    { success: false, message: null }
  )

  if (!sector) return null

  return (
    <Dialog open={open} onOpenChange={(val) => !val && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar Setor</DialogTitle>
          <DialogDescription>
            Altere o nome e as unidades físicas vinculadas a este setor.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="update-sector-name">Nome do Setor</Label>
            <Input
              id="update-sector-name"
              name="name"
              required
              defaultValue={sector.name}
            />
          </div>

          {units.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold">
                  Unidades Vinculadas
                </Label>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSelectedUnitIds(units.map((u) => u.id))}
                    className="text-primary hover:underline cursor-pointer"
                  >
                    Marcar todas
                  </button>
                  <span className="text-on-surface-variant/50">•</span>
                  <button
                    type="button"
                    onClick={() => setSelectedUnitIds([])}
                    className="text-on-surface-variant hover:text-on-surface hover:underline cursor-pointer"
                  >
                    Todas (global)
                  </button>
                </div>
              </div>
              <div className="rounded-lg border border-surface-container bg-surface-container-low/60 p-2.5 space-y-1.5 max-h-44 overflow-y-auto">
                {units.map((unit) => {
                  const checked = selectedUnitIds.includes(unit.id)
                  return (
                    <label
                      key={unit.id}
                      className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs hover:bg-surface-container cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleUnit(unit.id)}
                        className="h-4 w-4 accent-primary cursor-pointer"
                      />
                      <span className="font-medium text-on-surface">
                        {unit.name}
                      </span>
                    </label>
                  )
                })}
              </div>
              <p className="text-[11px] text-on-surface-variant">
                {selectedUnitIds.length === 0
                  ? 'Nenhuma unidade específica marcada: o setor aparecerá em todas as unidades.'
                  : `Restrito à(s) ${selectedUnitIds.length} unidade(s) selecionada(s).`}
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="bg-transparent text-on-surface hover:bg-surface-container cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isPending}
              className="cursor-pointer"
            >
              {isPending ? 'Salvando...' : 'Salvar'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

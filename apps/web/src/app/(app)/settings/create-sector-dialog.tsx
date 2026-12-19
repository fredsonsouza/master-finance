'use client'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Unit } from '@/http/get-units'
import { Plus } from 'lucide-react'
import { useActionState, useState } from 'react'
import { toast } from 'sonner'
import { createSectorAction } from './actions'

interface CreateSectorDialogProps {
  units?: Unit[]
}

export function CreateSectorDialog({ units = [] }: CreateSectorDialogProps) {
  const [open, setOpen] = useState(false)
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([])

  function toggleUnit(unitId: string) {
    setSelectedUnitIds((prev) =>
      prev.includes(unitId)
        ? prev.filter((id) => id !== unitId)
        : [...prev, unitId]
    )
  }

  const [, formAction, isPending] = useActionState(
    async (prevState: unknown, formData: FormData) => {
      formData.set('unitIdsJson', JSON.stringify(selectedUnitIds))
      const res = await createSectorAction(formData)
      if (res.success) {
        toast.success('Setor criado com sucesso!')
        setSelectedUnitIds([])
        setOpen(false)
      } else if (res.message) {
        toast.error(res.message)
      }
      return res
    },
    { success: false, message: null }
  )

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSelectedUnitIds([])
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1 cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Novo
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Novo Setor (Estoque)</DialogTitle>
          <DialogDescription>
            Cadastre o setor e marque em quais unidades físicas ele existe.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Nome do Setor</Label>
            <Input
              id="name"
              name="name"
              required
              placeholder="Ex: Call Center, Bioquímica, Recepção..."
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
                  : `Este setor aparecerá apenas na(s) ${selectedUnitIds.length} unidade(s) selecionada(s).`}
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 mt-4">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Salvando...' : 'Salvar'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

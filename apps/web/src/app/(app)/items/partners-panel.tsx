'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { PartnerSummary } from '@/http/stock-inventory'
import {
  Check,
  Edit3,
  Handshake,
  Loader2,
  Percent,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  createPartnerAction,
  deletePartnerAction,
  fetchPartnersAction,
  updatePartnerAction,
} from './actions'

interface Props {
  initialPartners: PartnerSummary[]
}

export function PartnersPanel({ initialPartners }: Props) {
  const [partners, setPartners] = useState<PartnerSummary[]>(initialPartners)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)

  // Create form
  const [showCreate, setShowCreate] = useState(false)
  const [name, setName] = useState('')
  const [document, setDocument] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [markup, setMarkup] = useState('15')
  const [isSaving, setIsSaving] = useState(false)

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editDoc, setEditDoc] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editMarkup, setEditMarkup] = useState('0')
  const [isUpdating, setIsUpdating] = useState(false)

  async function reload(term = search) {
    setLoading(true)
    const res = await fetchPartnersAction(term.trim() || undefined)
    if (res.success) {
      setPartners(res.partners)
    } else if (res.message) {
      toast.error(res.message)
    }
    setLoading(false)
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      toast.error('Informe o nome do conveniado.')
      return
    }
    const pct = Number.parseFloat(markup.replace(',', '.')) || 0
    setIsSaving(true)
    const res = await createPartnerAction({
      name: name.trim(),
      document: document.trim() || null,
      phone: phone.trim() || null,
      email: email.trim() || null,
      defaultMarkupPercent: Math.max(0, pct),
    })
    setIsSaving(false)
    if (res.success) {
      toast.success('Conveniado cadastrado com sucesso!')
      setName('')
      setDocument('')
      setPhone('')
      setEmail('')
      setMarkup('15')
      setShowCreate(false)
      await reload()
    } else {
      toast.error(res.message || 'Erro ao cadastrar conveniado.')
    }
  }

  function startEdit(p: PartnerSummary) {
    setEditingId(p.id)
    setEditName(p.name)
    setEditDoc(p.document || '')
    setEditPhone(p.phone || '')
    setEditMarkup(String(p.defaultMarkupPercent))
  }

  async function handleSaveEdit(id: string) {
    if (!editName.trim()) {
      toast.error('Nome do conveniado é obrigatório.')
      return
    }
    const pct = Number.parseFloat(editMarkup.replace(',', '.')) || 0
    setIsUpdating(true)
    const res = await updatePartnerAction(id, {
      name: editName.trim(),
      document: editDoc.trim() || null,
      phone: editPhone.trim() || null,
      defaultMarkupPercent: Math.max(0, pct),
    })
    setIsUpdating(false)
    if (res.success) {
      toast.success('Conveniado atualizado!')
      setEditingId(null)
      await reload()
    } else {
      toast.error(res.message || 'Erro ao atualizar conveniado.')
    }
  }

  async function handleDelete(p: PartnerSummary) {
    if (!window.confirm(`Deseja desativar o conveniado "${p.name}"?`)) {
      return
    }
    const res = await deletePartnerAction(p.id)
    if (res.success) {
      toast.success('Conveniado desativado.')
      await reload()
    } else {
      toast.error(res.message || 'Erro ao remover conveniado.')
    }
  }

  return (
    <div className="space-y-4">
      <Card className="border-surface-container bg-surface shadow-sm">
        <CardContent className="p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              reload(search)
            }}
            className="flex flex-1 items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar conveniado por nome ou documento..."
                className="pl-9 h-9 text-xs bg-surface-container-lowest"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('')
                    reload('')
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <Button
              type="submit"
              size="sm"
              disabled={loading}
              className="h-9 text-xs cursor-pointer"
            >
              Buscar
            </Button>
          </form>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setShowCreate((v) => !v)}
            className="h-9 gap-1.5 text-xs cursor-pointer border-indigo-500/40 text-indigo-700 dark:text-indigo-400"
          >
            <Plus className="h-4 w-4" />
            {showCreate ? 'Fechar Formulário' : 'Novo Conveniado'}
          </Button>
        </CardContent>
      </Card>

      {showCreate && (
        <Card className="border-indigo-500/25 bg-indigo-500/5 shadow-sm">
          <CardContent className="p-4">
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="text-xs font-bold uppercase text-indigo-700 dark:text-indigo-400">
                Novo Conveniado / Parceiro de Repasse
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Nome / Clínica *</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Clínica Parceira Vida"
                    className="h-9 text-xs bg-surface"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">CNPJ / CPF</Label>
                  <Input
                    value={document}
                    onChange={(e) => setDocument(e.target.value)}
                    placeholder="00.000.000/0001-00"
                    className="h-9 text-xs bg-surface"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs flex items-center gap-1">
                    <Percent className="h-3 w-3 text-indigo-600" />
                    Adicional Padrão sobre Custo do Lote (%) *
                  </Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.5"
                    value={markup}
                    onChange={(e) => setMarkup(e.target.value)}
                    className="h-9 text-xs font-semibold bg-surface"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Telefone</Label>
                  <Input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(95) 99999-9999"
                    className="h-9 text-xs bg-surface"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">E-mail</Label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="financeiro@parceiro.com.br"
                    className="h-9 text-xs bg-surface"
                  />
                </div>
                <div className="flex items-end">
                  <Button
                    type="submit"
                    disabled={isSaving}
                    className="h-9 w-full text-xs bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                  >
                    {isSaving ? 'Salvando...' : 'Salvar Conveniado'}
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card className="border-surface-container shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-bold text-primary flex items-center gap-2">
            <Handshake className="h-5 w-5" />
            Conveniados Cadastrados ({partners.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-10 text-xs text-on-surface-variant gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              Carregando conveniados...
            </div>
          ) : partners.length === 0 ? (
            <div className="py-10 text-center text-xs text-on-surface-variant">
              Nenhum conveniado cadastrado ainda. Cadastre acima para habilitar
              o repasse com percentual automático sobre o custo do lote.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-container-highest text-on-surface uppercase">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Conveniado</th>
                    <th className="px-4 py-3 font-semibold">CNPJ / CPF</th>
                    <th className="px-4 py-3 font-semibold">Contato</th>
                    <th className="px-4 py-3 text-right font-semibold">
                      % Adicional Padrão
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Repasses
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Ações
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container">
                  {partners.map((p) => {
                    const isEditing = editingId === p.id
                    return (
                      <tr
                        key={p.id}
                        className="hover:bg-surface-container-lowest"
                      >
                        <td className="px-4 py-3 font-semibold">
                          {isEditing ? (
                            <Input
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="h-8 text-xs"
                            />
                          ) : (
                            p.name
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-on-surface-variant">
                          {isEditing ? (
                            <Input
                              value={editDoc}
                              onChange={(e) => setEditDoc(e.target.value)}
                              className="h-8 text-xs font-mono"
                            />
                          ) : (
                            p.document || '—'
                          )}
                        </td>
                        <td className="px-4 py-3 text-on-surface-variant">
                          {isEditing ? (
                            <Input
                              value={editPhone}
                              onChange={(e) => setEditPhone(e.target.value)}
                              className="h-8 text-xs"
                            />
                          ) : (
                            <>
                              <div>{p.phone || '—'}</div>
                              {p.email && (
                                <div className="text-[11px]">{p.email}</div>
                              )}
                            </>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isEditing ? (
                            <Input
                              type="number"
                              min="0"
                              step="0.5"
                              value={editMarkup}
                              onChange={(e) => setEditMarkup(e.target.value)}
                              className="h-8 w-24 text-xs ml-auto"
                            />
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 px-2.5 py-0.5 font-bold">
                              +{p.defaultMarkupPercent}%
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-on-surface-variant">
                          {p.movementsCount}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                disabled={isUpdating}
                                onClick={() => handleSaveEdit(p.id)}
                                className="h-7 w-7 text-emerald-600 cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => setEditingId(null)}
                                className="h-7 w-7 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => startEdit(p)}
                                className="h-7 w-7 cursor-pointer"
                                title="Editar conveniado"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => handleDelete(p)}
                                className="h-7 w-7 text-rose-600 cursor-pointer"
                                title="Desativar conveniado"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

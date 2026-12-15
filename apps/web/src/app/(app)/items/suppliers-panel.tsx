'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type {
  SupplierItemsResponse,
  SupplierSummary,
} from '@/http/stock-inventory'
import {
  Building,
  History,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  createSupplierAction,
  deleteSupplierAction,
  fetchSupplierItemsAction,
  fetchSuppliersAction,
} from './actions'

interface Props {
  initialSuppliers: SupplierSummary[]
  canManage: boolean
}

function formatCnpj(cnpj: string) {
  const d = cnpj.replace(/\D/g, '')
  if (d.length !== 14) return cnpj
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
}

function formatBRL(val: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(val)
}

function formatDateBr(iso: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

export function SuppliersPanel({ initialSuppliers, canManage }: Props) {
  const [suppliers, setSuppliers] =
    useState<SupplierSummary[]>(initialSuppliers)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)

  // New supplier form
  const [showCreate, setShowCreate] = useState(false)
  const [cnpj, setCnpj] = useState('')
  const [legalName, setLegalName] = useState('')
  const [tradeName, setTradeName] = useState('')
  const [phone, setPhone] = useState('')
  const [city, setCity] = useState('')
  const [stateUf, setStateUf] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  // History modal
  const [historyOpen, setHistoryOpen] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [historyData, setHistoryData] = useState<SupplierItemsResponse | null>(
    null
  )

  async function reload(term = search) {
    setLoading(true)
    const res = await fetchSuppliersAction(term.trim() || undefined)
    if (res.success) {
      setSuppliers(res.suppliers)
    } else if (res.message) {
      toast.error(res.message)
    }
    setLoading(false)
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!cnpj.trim() || !legalName.trim()) {
      toast.error('Informe CNPJ e Razão Social.')
      return
    }
    setIsSaving(true)
    const res = await createSupplierAction({
      cnpj: cnpj.trim(),
      legalName: legalName.trim(),
      tradeName: tradeName.trim() || null,
      phone: phone.trim() || null,
      city: city.trim() || null,
      state: stateUf.trim().toUpperCase() || null,
    })
    setIsSaving(false)
    if (res.success) {
      toast.success('Fornecedor cadastrado com sucesso!')
      setCnpj('')
      setLegalName('')
      setTradeName('')
      setPhone('')
      setCity('')
      setStateUf('')
      setShowCreate(false)
      await reload()
    } else {
      toast.error(res.message || 'Erro ao cadastrar fornecedor.')
    }
  }

  async function handleOpenHistory(supplierId: string) {
    setHistoryOpen(true)
    setLoadingHistory(true)
    setHistoryData(null)
    const res = await fetchSupplierItemsAction(supplierId)
    setLoadingHistory(false)
    if (res.success && res.data) {
      setHistoryData(res.data)
    } else {
      toast.error(res.message || 'Erro ao consultar itens do fornecedor.')
      setHistoryOpen(false)
    }
  }

  async function handleDelete(s: SupplierSummary) {
    if (!window.confirm(`Deseja desativar o fornecedor "${s.legalName}"?`)) {
      return
    }
    const res = await deleteSupplierAction(s.id)
    if (res.success) {
      toast.success('Fornecedor desativado.')
      await reload()
    } else {
      toast.error(res.message || 'Erro ao desativar fornecedor.')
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
                placeholder="Buscar fornecedor por razão social, nome fantasia ou CNPJ..."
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
            className="h-9 gap-1.5 text-xs cursor-pointer border-primary/40 text-primary"
          >
            <Plus className="h-4 w-4" />
            {showCreate ? 'Fechar Formulário' : 'Novo Fornecedor'}
          </Button>
        </CardContent>
      </Card>

      {showCreate && (
        <Card className="border-primary/25 bg-primary/5 shadow-sm">
          <CardContent className="p-4">
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="text-xs font-bold uppercase text-primary">
                Cadastrar Fornecedor Manualmente (ou automático via XML NF-e)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">CNPJ *</Label>
                  <Input
                    value={cnpj}
                    onChange={(e) => setCnpj(e.target.value)}
                    placeholder="00.000.000/0001-00"
                    className="h-9 text-xs font-mono bg-surface"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Razão Social *</Label>
                  <Input
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    placeholder="Ex: Diagnocel Comércio Ltda"
                    className="h-9 text-xs bg-surface"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Nome Fantasia</Label>
                  <Input
                    value={tradeName}
                    onChange={(e) => setTradeName(e.target.value)}
                    placeholder="Ex: Diagnocel"
                    className="h-9 text-xs bg-surface"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Telefone</Label>
                  <Input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(85) 3462-3600"
                    className="h-9 text-xs bg-surface"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Cidade</Label>
                  <Input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Fortaleza"
                    className="h-9 text-xs bg-surface"
                  />
                </div>
                <div className="flex gap-2 items-end">
                  <div className="w-20 space-y-1">
                    <Label className="text-xs">UF</Label>
                    <Input
                      value={stateUf}
                      onChange={(e) => setStateUf(e.target.value.slice(0, 2))}
                      placeholder="CE"
                      className="h-9 text-xs uppercase bg-surface"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={isSaving}
                    className="h-9 flex-1 text-xs cursor-pointer"
                  >
                    {isSaving ? 'Salvando...' : 'Salvar Fornecedor'}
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
            <Building className="h-5 w-5" />
            Fornecedores Cadastrados ({suppliers.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-10 text-xs text-on-surface-variant gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              Carregando fornecedores...
            </div>
          ) : suppliers.length === 0 ? (
            <div className="py-10 text-center text-xs text-on-surface-variant">
              Nenhum fornecedor cadastrado ainda. Importe um XML NF-e em{' '}
              <strong>Movimentações</strong> ou cadastre manualmente acima.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-container-highest text-on-surface uppercase">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Fornecedor</th>
                    <th className="px-4 py-3 font-semibold">CNPJ</th>
                    <th className="px-4 py-3 font-semibold">
                      Cidade / Contato
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      De-Para / Compras
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Ações
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container">
                  {suppliers.map((s) => (
                    <tr
                      key={s.id}
                      className="hover:bg-surface-container-lowest"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-on-surface">
                          {s.tradeName || s.legalName}
                        </div>
                        {s.tradeName && (
                          <div className="text-[11px] text-on-surface-variant">
                            {s.legalName}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-on-surface-variant whitespace-nowrap">
                        {formatCnpj(s.cnpj)}
                      </td>
                      <td className="px-4 py-3 text-on-surface-variant">
                        <div>
                          {s.city
                            ? `${s.city}${s.state ? `/${s.state}` : ''}`
                            : '—'}
                        </div>
                        {s.phone && (
                          <div className="text-[11px]">{s.phone}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <span className="font-semibold text-primary">
                          {s.mappedProductsCount} itens
                        </span>
                        <span className="block text-[11px] text-on-surface-variant">
                          {s.movementsCount} NF(s) • {s.batchesCount} lote(s)
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenHistory(s.id)}
                            className="h-7 px-2.5 gap-1 text-[11px] cursor-pointer"
                          >
                            <History className="h-3.5 w-3.5" />
                            Itens / Histórico
                          </Button>
                          {canManage && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDelete(s)}
                              className="h-7 w-7 text-rose-600 cursor-pointer"
                              title="Desativar fornecedor"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Supplier Items & Purchase History Modal */}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] !flex flex-col gap-0 !p-0 overflow-hidden">
          <DialogHeader className="px-6 pt-5 pb-4 border-b border-outline/15 shrink-0">
            <DialogTitle className="text-lg">
              {historyData?.supplier.tradeName ||
                historyData?.supplier.legalName ||
                'Fornecedor'}
            </DialogTitle>
            <DialogDescription>
              {historyData
                ? `CNPJ ${formatCnpj(historyData.supplier.cnpj)} — De-Para memorizado e histórico de compras/evolução de custo.`
                : 'Carregando dados do fornecedor...'}
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
            {loadingHistory ? (
              <div className="flex items-center justify-center py-12 text-xs text-on-surface-variant gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                Carregando itens e histórico...
              </div>
            ) : historyData ? (
              <>
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase text-primary">
                    Produtos Memorizados — De-Para XML (
                    {historyData.mappedProducts.length})
                  </h4>
                  {historyData.mappedProducts.length === 0 ? (
                    <p className="text-xs text-on-surface-variant">
                      Nenhum de-para memorizado para este fornecedor ainda.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-outline/15">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-surface-container text-on-surface uppercase">
                          <tr>
                            <th className="px-3 py-2">Cód. Fornecedor</th>
                            <th className="px-3 py-2">Descrição na NF</th>
                            <th className="px-3 py-2">Item Pai / Marca</th>
                            <th className="px-3 py-2 text-right">
                              Fator Conversão
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline/10">
                          {historyData.mappedProducts.map((m) => (
                            <tr key={m.id}>
                              <td className="px-3 py-2 font-mono">
                                {m.supplierProductCode}
                              </td>
                              <td className="px-3 py-2 text-on-surface-variant">
                                {m.supplierProductName || '—'}
                              </td>
                              <td className="px-3 py-2 font-semibold">
                                {m.itemName}{' '}
                                <span className="font-normal text-on-surface-variant">
                                  ({m.brandName})
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right font-semibold text-primary">
                                1 {m.supplierUnit || 'UN'} ={' '}
                                {m.conversionFactor} {m.unitOfMeasure}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase text-primary">
                    Histórico de Lotes & Evolução de Custo (
                    {historyData.purchaseHistory.length})
                  </h4>
                  {historyData.purchaseHistory.length === 0 ? (
                    <p className="text-xs text-on-surface-variant">
                      Nenhuma compra registrada para este fornecedor.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-outline/15">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-surface-container text-on-surface uppercase">
                          <tr>
                            <th className="px-3 py-2">Data</th>
                            <th className="px-3 py-2">Produto / Marca</th>
                            <th className="px-3 py-2">Lote / Val.</th>
                            <th className="px-3 py-2 text-right">Qtd Entr.</th>
                            <th className="px-3 py-2 text-right">
                              Custo Unit. Líq.
                            </th>
                            <th className="px-3 py-2 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline/10">
                          {historyData.purchaseHistory.map((h) => (
                            <tr key={h.batchId}>
                              <td className="px-3 py-2 whitespace-nowrap text-on-surface-variant">
                                {formatDateBr(h.createdAt)}
                              </td>
                              <td className="px-3 py-2">
                                <span className="font-semibold">
                                  {h.itemName}
                                </span>
                                <span className="block text-[10px] text-on-surface-variant">
                                  {h.brandName} • {h.unitName}
                                </span>
                              </td>
                              <td className="px-3 py-2 font-mono text-[11px]">
                                {h.batchNumber || '—'}
                                {h.expirationDate && (
                                  <span className="block font-sans text-[10px] text-on-surface-variant">
                                    Val: {formatDateBr(h.expirationDate)}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right font-semibold">
                                {h.initialQuantity} {h.unitOfMeasure}
                              </td>
                              <td className="px-3 py-2 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                                {formatBRL(h.unitCost)}
                              </td>
                              <td className="px-3 py-2 text-right font-bold">
                                {formatBRL(h.totalCost)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>

          <div className="flex justify-end px-6 py-3.5 border-t border-outline/15 bg-surface shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setHistoryOpen(false)}
              className="cursor-pointer"
            >
              Fechar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

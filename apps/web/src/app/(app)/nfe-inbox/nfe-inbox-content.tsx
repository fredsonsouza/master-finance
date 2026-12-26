'use client'

import { ImportNfeDialog } from '@/app/(app)/transactions/import-nfe-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Category } from '@/http/get-categories'
import type { Item } from '@/http/get-items'
import type { Unit } from '@/http/get-units'
import type {
  FiscalCertificateItem,
  PrepareSefazImportResponse,
  SefazInboxDocumentItem,
  SefazInboxResponse,
  SefazInboxStatus,
  SefazTagColor,
  SefazTagItem,
} from '@/http/sefaz'
import {
  AlertTriangle,
  ArchiveX,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileDown,
  Inbox,
  KeyRound,
  Loader2,
  MessageSquareText,
  PackagePlus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Tag,
  Tags,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  createSefazTagAction,
  deleteSefazTagAction,
  discardInboxDocumentAction,
  fetchInvoiceByKeyAction,
  loadSefazInboxAction,
  manifestScienceAction,
  prepareInboxImportAction,
  restoreInboxDocumentAction,
  setInboxDocumentTagAction,
  syncCertificateFromInboxAction,
  updateInboxDocumentNotesAction,
  updateInboxInternmentAction,
  updateSefazTagAction,
} from './actions'

interface Props {
  initialCertificates: FiscalCertificateItem[]
  initialInbox: SefazInboxResponse
  initialTags?: SefazTagItem[]
  items: Item[]
  categories: Category[]
  units: Unit[]
  isAdmin: boolean
}

const TAG_COLOR_OPTIONS: {
  value: SefazTagColor
  label: string
  swatch: string
  pill: string
}[] = [
  {
    value: 'emerald',
    label: 'Verde',
    swatch: 'bg-emerald-500',
    pill: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300',
  },
  {
    value: 'amber',
    label: 'Amarelo',
    swatch: 'bg-amber-500',
    pill: 'bg-amber-500/15 border-amber-500/35 text-amber-800 dark:text-amber-300',
  },
  {
    value: 'slate',
    label: 'Cinza / Escuro',
    swatch: 'bg-slate-600',
    pill: 'bg-slate-500/15 border-slate-500/35 text-slate-700 dark:text-slate-300',
  },
  {
    value: 'rose',
    label: 'Vermelho',
    swatch: 'bg-rose-500',
    pill: 'bg-rose-500/15 border-rose-500/35 text-rose-700 dark:text-rose-300',
  },
  {
    value: 'blue',
    label: 'Azul',
    swatch: 'bg-blue-500',
    pill: 'bg-blue-500/15 border-blue-500/35 text-blue-700 dark:text-blue-300',
  },
  {
    value: 'violet',
    label: 'Roxo',
    swatch: 'bg-violet-500',
    pill: 'bg-violet-500/15 border-violet-500/35 text-violet-700 dark:text-violet-300',
  },
  {
    value: 'sky',
    label: 'Azul Claro',
    swatch: 'bg-sky-500',
    pill: 'bg-sky-500/15 border-sky-500/35 text-sky-700 dark:text-sky-300',
  },
  {
    value: 'teal',
    label: 'Turquesa',
    swatch: 'bg-teal-500',
    pill: 'bg-teal-500/15 border-teal-500/35 text-teal-700 dark:text-teal-300',
  },
  {
    value: 'orange',
    label: 'Laranja',
    swatch: 'bg-orange-500',
    pill: 'bg-orange-500/15 border-orange-500/35 text-orange-700 dark:text-orange-300',
  },
]

function getTagPillClass(color?: string | null) {
  return (
    TAG_COLOR_OPTIONS.find((c) => c.value === color)?.pill ??
    TAG_COLOR_OPTIONS[2].pill
  )
}

const DISCARD_PRESETS = [
  'Despesa Administrativa / Escritório',
  'Serviço / Manutenção de Equipamento',
  'Energia / Água / Telecom / Aluguel',
  'Uso e Consumo (fora do estoque)',
  'Outro',
]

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

function formatDate(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('pt-BR')
}

function formatTime(iso: string | null) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function NfeInboxContent({
  initialCertificates,
  initialInbox,
  initialTags = [],
  items,
  categories,
  units,
  isAdmin,
}: Props) {
  const [certificates, setCertificates] =
    useState<FiscalCertificateItem[]>(initialCertificates)
  const [inbox, setInbox] = useState<SefazInboxResponse>(initialInbox)
  const [tags, setTags] = useState<SefazTagItem[]>(initialTags)

  // Filters
  const [selectedCertId, setSelectedCertId] = useState<string>('')
  const [selectedTagId, setSelectedTagId] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | SefazInboxStatus>(
    'ALL'
  )
  const [search, setSearch] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [page, setPage] = useState(1)
  const [isLoading, setIsLoading] = useState(false)

  // Sync / Fetch by Key state
  const [syncCertId, setSyncCertId] = useState(
    initialCertificates.find((c) => c.active && !c.isExpired)?.id ||
      initialCertificates[0]?.id ||
      ''
  )
  const [isSyncing, setIsSyncing] = useState(false)

  const [isFetchKeyOpen, setIsFetchKeyOpen] = useState(false)
  const [fetchKeyCertId, setFetchKeyCertId] = useState(
    initialCertificates.find((c) => c.active && !c.isExpired)?.id ||
      initialCertificates[0]?.id ||
      ''
  )
  const [accessKeyInput, setAccessKeyInput] = useState('')
  const [sendScienceOnKey, setSendScienceOnKey] = useState(true)
  const [isFetchingKey, setIsFetchingKey] = useState(false)

  // Row actions state
  const [manifestingId, setManifestingId] = useState<string | null>(null)
  const [preparingImportId, setPreparingImportId] = useState<string | null>(
    null
  )
  const [restoringId, setRestoringId] = useState<string | null>(null)

  // Discard modal
  const [discardingDoc, setDiscardingDoc] =
    useState<SefazInboxDocumentItem | null>(null)
  const [discardPreset, setDiscardPreset] = useState(DISCARD_PRESETS[0])
  const [discardCustomReason, setDiscardCustomReason] = useState('')
  const [isDiscarding, setIsDiscarding] = useState(false)

  // Notes modal
  const [notesDoc, setNotesDoc] = useState<SefazInboxDocumentItem | null>(null)
  const [notesInput, setNotesInput] = useState('')
  const [isSavingNotes, setIsSavingNotes] = useState(false)

  // SEFAZ-RR Internment modal (interstate NF-es: UF != 14)
  const [internmentDoc, setInternmentDoc] =
    useState<SefazInboxDocumentItem | null>(null)
  const [isSavingInternment, setIsSavingInternment] = useState(false)

  // Custom Tags state & manager modal
  const [isTagsModalOpen, setIsTagsModalOpen] = useState(false)
  const [newTagName, setNewTagName] = useState('')
  const [newTagColor, setNewTagColor] = useState<SefazTagColor>('blue')
  const [isSavingTag, setIsSavingTag] = useState(false)
  const [editingTagId, setEditingTagId] = useState<string | null>(null)
  const [editingTagName, setEditingTagName] = useState('')
  const [editingTagColor, setEditingTagColor] = useState<SefazTagColor>('slate')
  const [updatingDocTagId, setUpdatingDocTagId] = useState<string | null>(null)

  async function handleAssignDocTag(docId: string, nextTagId: string) {
    setUpdatingDocTagId(docId)
    const normalized = nextTagId || null
    const res = await setInboxDocumentTagAction(docId, normalized)
    setUpdatingDocTagId(null)
    if (res.success && res.data) {
      setInbox((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === docId ? { ...d, tag: res.data!.tag } : d
        ),
      }))
      toast.success(
        res.data.tag
          ? `Tag "${res.data.tag.name}" aplicada à NF-e.`
          : 'Tag removida da NF-e.'
      )
      if (selectedTagId) {
        refreshInbox()
      }
    } else {
      toast.error(res.message || 'Erro ao aplicar tag.')
    }
  }

  async function handleCreateTag(e: React.FormEvent) {
    e.preventDefault()
    const clean = newTagName.trim()
    if (!clean) {
      toast.error('Informe o nome da tag.')
      return
    }
    setIsSavingTag(true)
    const res = await createSefazTagAction({ name: clean, color: newTagColor })
    setIsSavingTag(false)
    if (res.success && res.tag) {
      setTags((prev) => [...prev, res.tag!])
      setNewTagName('')
      toast.success(`Tag "${res.tag.name}" criada!`)
    } else {
      toast.error(res.message || 'Erro ao criar tag.')
    }
  }

  async function handleSaveTagEdit(id: string) {
    const clean = editingTagName.trim()
    if (!clean) {
      toast.error('Informe o nome da tag.')
      return
    }
    setIsSavingTag(true)
    const res = await updateSefazTagAction(id, {
      name: clean,
      color: editingTagColor,
    })
    setIsSavingTag(false)
    if (res.success && res.tag) {
      const updated = res.tag
      setTags((prev) => prev.map((t) => (t.id === id ? updated : t)))
      setInbox((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.tag?.id === id
            ? {
                ...d,
                tag: {
                  id: updated.id,
                  name: updated.name,
                  color: updated.color,
                },
              }
            : d
        ),
      }))
      setEditingTagId(null)
      toast.success(`Tag "${updated.name}" atualizada!`)
    } else {
      toast.error(res.message || 'Erro ao atualizar tag.')
    }
  }

  async function handleDeleteTag(tag: SefazTagItem) {
    setIsSavingTag(true)
    const res = await deleteSefazTagAction(tag.id)
    setIsSavingTag(false)
    if (res.success) {
      setTags((prev) => prev.filter((t) => t.id !== tag.id))
      setInbox((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.tag?.id === tag.id ? { ...d, tag: null } : d
        ),
      }))
      if (selectedTagId === tag.id) {
        setSelectedTagId('')
        refreshInbox({ tagId: '', page: 1 })
      }
      toast.success(`Tag "${tag.name}" excluída.`)
    } else {
      toast.error(res.message || 'Erro ao excluir tag.')
    }
  }

  async function handleSaveInternment(
    status: 'PENDING' | 'CONFIRMED' | 'NOT_FOUND'
  ) {
    if (!internmentDoc) return
    setIsSavingInternment(true)
    const res = await updateInboxInternmentAction(internmentDoc.id, status)
    setIsSavingInternment(false)
    if (res.success && res.data) {
      toast.success(
        status === 'CONFIRMED'
          ? 'Internamento confirmado em RR!'
          : status === 'NOT_FOUND'
            ? 'Marcada como não apresentada à SEFAZ-RR.'
            : 'Status retornado para Aguardando internamento.'
      )
      setInbox((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === internmentDoc.id
            ? {
                ...d,
                internmentStatus: res.data!.internmentStatus,
                internmentCheckedAt: res.data!.internmentCheckedAt,
              }
            : d
        ),
      }))
      setInternmentDoc(null)
    } else {
      toast.error(res.message || 'Erro ao atualizar internamento.')
    }
  }

  async function handleSaveNotes() {
    if (!notesDoc) return
    setIsSavingNotes(true)
    const res = await updateInboxDocumentNotesAction(
      notesDoc.id,
      notesInput.trim() || null
    )
    setIsSavingNotes(false)
    if (res.success && res.data) {
      toast.success(
        res.data.hasNotes
          ? 'Observação salva na NF-e!'
          : 'Observação removida da NF-e.'
      )
      setInbox((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === notesDoc.id
            ? { ...d, notes: res.data!.notes, hasNotes: res.data!.hasNotes }
            : d
        ),
      }))
      setNotesDoc(null)
    } else {
      toast.error(res.message || 'Erro ao salvar observação.')
    }
  }

  // Preloaded ImportNfeDialog
  const [importDialogOpen, setImportDialogOpen] = useState(false)
  const [preparedImport, setPreparedImport] =
    useState<PrepareSefazImportResponse | null>(null)

  async function refreshInbox(overrides?: {
    certificateId?: string
    tagId?: string
    status?: 'ALL' | SefazInboxStatus
    search?: string
    startDate?: string
    endDate?: string
    page?: number
  }) {
    const nextCert =
      overrides?.certificateId !== undefined
        ? overrides.certificateId
        : selectedCertId
    const nextTag =
      overrides?.tagId !== undefined ? overrides.tagId : selectedTagId
    const nextStatus =
      overrides?.status !== undefined ? overrides.status : statusFilter
    const nextSearch =
      overrides?.search !== undefined ? overrides.search : search
    const nextStart =
      overrides?.startDate !== undefined ? overrides.startDate : startDate
    const nextEnd =
      overrides?.endDate !== undefined ? overrides.endDate : endDate
    const nextPage = overrides?.page !== undefined ? overrides.page : page

    setIsLoading(true)
    const res = await loadSefazInboxAction({
      certificateId: nextCert || undefined,
      tagId: nextTag || undefined,
      status: nextStatus,
      search: nextSearch.trim() || undefined,
      startDate: nextStart || undefined,
      endDate: nextEnd || undefined,
      page: nextPage,
      perPage: 25,
    })
    setIsLoading(false)

    if (res.success && res.inbox) {
      setInbox(res.inbox)
      if (res.certificates) setCertificates(res.certificates)
      if (res.tags) setTags(res.tags)
    } else if (res.message) {
      toast.error(res.message)
    }
  }

  async function handleSyncSelectedCert() {
    if (!syncCertId) {
      toast.error('Selecione o CNPJ para sincronizar.')
      return
    }
    setIsSyncing(true)
    const res = await syncCertificateFromInboxAction(syncCertId)
    setIsSyncing(false)

    if (res.success && res.data) {
      if (res.data.throttledBy656) {
        toast.warning(res.data.xMotivo)
      } else {
        toast.success(
          `SEFAZ (${formatCnpj(res.data.cnpj)}): ${res.data.newInvoicesCount} nova(s) NF-e(s), ${res.data.documentsProcessed} doc(s) processado(s) (cStat ${res.data.cStat}).`
        )
      }
      await refreshInbox({ page: 1 })
      setPage(1)
    } else {
      toast.error(res.message || 'Falha ao sincronizar com a SEFAZ.')
    }
  }

  async function handleFetchByKeySubmit(e: React.FormEvent) {
    e.preventDefault()
    const clean = accessKeyInput.replace(/\D/g, '')
    if (!fetchKeyCertId) {
      toast.error('Selecione o CNPJ destinatário da NF-e.')
      return
    }
    if (clean.length !== 44) {
      toast.error('A chave de acesso deve ter exatamente 44 dígitos numéricos.')
      return
    }

    setIsFetchingKey(true)
    const res = await fetchInvoiceByKeyAction(
      fetchKeyCertId,
      clean,
      sendScienceOnKey
    )
    setIsFetchingKey(false)

    if (res.success && res.data) {
      if (res.data.xmlAvailable) {
        toast.success(res.data.message)
      } else {
        toast.info(res.data.message)
      }
      setIsFetchKeyOpen(false)
      setAccessKeyInput('')
      await refreshInbox({ page: 1 })
      setPage(1)
    } else {
      toast.error(res.message || 'Não foi possível consultar esta chave.')
    }
  }

  async function handleManifestScience(doc: SefazInboxDocumentItem) {
    setManifestingId(doc.id)
    const res = await manifestScienceAction(doc.id)
    setManifestingId(null)

    if (res.success && res.data) {
      if (res.data.xmlAvailable) {
        toast.success(res.data.message)
      } else {
        toast.info(res.data.message)
      }
      await refreshInbox()
    } else {
      toast.error(res.message || 'Erro ao enviar Ciência da Operação.')
    }
  }

  async function handleOpenImportDialog(doc: SefazInboxDocumentItem) {
    setPreparingImportId(doc.id)
    const res = await prepareInboxImportAction(doc.id)
    setPreparingImportId(null)

    if (res.success && res.data) {
      setPreparedImport(res.data)
      setImportDialogOpen(true)
    } else {
      toast.error(res.message || 'Erro ao carregar dados do XML.')
    }
  }

  async function handleConfirmDiscard() {
    if (!discardingDoc) return
    const finalReason =
      discardPreset === 'Outro'
        ? discardCustomReason.trim() || 'Outro (fora do estoque)'
        : discardPreset

    setIsDiscarding(true)
    const res = await discardInboxDocumentAction(discardingDoc.id, finalReason)
    setIsDiscarding(false)

    if (res.success) {
      toast.success('NF-e marcada como descartada (não é estoque).')
      setDiscardingDoc(null)
      setDiscardCustomReason('')
      await refreshInbox()
    } else {
      toast.error(res.message || 'Erro ao descartar NF-e.')
    }
  }

  async function handleRestore(doc: SefazInboxDocumentItem) {
    setRestoringId(doc.id)
    const res = await restoreInboxDocumentAction(doc.id)
    setRestoringId(null)

    if (res.success) {
      toast.success('NF-e restaurada para a Caixa de Entrada.')
      await refreshInbox()
    } else {
      toast.error(res.message || 'Erro ao restaurar NF-e.')
    }
  }

  const activeSyncCert = certificates.find((c) => c.id === syncCertId)
  const isSelectedCertLocked =
    Boolean(activeSyncCert?.nextAllowedSyncAt) &&
    new Date(activeSyncCert?.nextAllowedSyncAt as string).getTime() > Date.now()

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-primary flex items-center gap-2.5">
            <Inbox className="h-6 w-6 sm:h-7 sm:w-7 shrink-0" />
            Caixa de Entrada de NF-es (SEFAZ)
          </h1>
          <p className="text-sm text-on-surface-variant">
            Receba notas fiscais diretamente da SEFAZ via Certificado Digital
            A1, manifeste Ciência sob demanda, importe no estoque ou baixe o XML
            para o Financeiro/Contabilidade.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {certificates.length > 0 && (
            <>
              <select
                value={syncCertId}
                onChange={(e) => setSyncCertId(e.target.value)}
                className="h-9 w-full sm:w-auto sm:max-w-[240px] rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                title="Escolha o CNPJ para sincronizar com a SEFAZ"
              >
                {certificates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label || c.companyName} ({formatCnpj(c.cnpj)})
                  </option>
                ))}
              </select>

              <Button
                type="button"
                onClick={handleSyncSelectedCert}
                disabled={
                  isSyncing ||
                  !activeSyncCert ||
                  !activeSyncCert.active ||
                  activeSyncCert.isExpired ||
                  isSelectedCertLocked
                }
                className="gap-2 cursor-pointer"
                title={
                  isSelectedCertLocked && activeSyncCert?.nextAllowedSyncAt
                    ? `Aguarde até ${formatTime(activeSyncCert.nextAllowedSyncAt)} (proteção anti-656)`
                    : 'Consultar novos documentos na SEFAZ (ultNSU)'
                }
              >
                {isSyncing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                {isSelectedCertLocked && activeSyncCert?.nextAllowedSyncAt
                  ? `Liberado às ${formatTime(activeSyncCert.nextAllowedSyncAt)}`
                  : 'Sincronizar SEFAZ'}
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setFetchKeyCertId(syncCertId || certificates[0]?.id || '')
                  setIsFetchKeyOpen(true)
                }}
                className="gap-2 cursor-pointer border-primary/40 text-primary hover:bg-primary/10"
              >
                <KeyRound className="h-4 w-4" />
                Buscar por Chave
              </Button>
            </>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsTagsModalOpen(true)}
            className="gap-1.5 cursor-pointer"
          >
            <Tags className="h-4 w-4 text-primary" />
            Gerenciar Tags
          </Button>

          {isAdmin && (
            <Button asChild variant="ghost" size="sm" className="gap-1.5">
              <Link href="/settings">
                <Settings className="h-4 w-4" />
                Certificados A1
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Empty Setup State if no A1 Certificates registered yet */}
      {certificates.length === 0 && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-on-surface">
                  Nenhum Certificado Digital A1 configurado ainda
                </p>
                <p className="text-xs text-on-surface-variant">
                  Um administrador precisa cadastrar os arquivos{' '}
                  <code>.pfx</code> dos 4 CNPJs em{' '}
                  <strong>Configurações → Integração SEFAZ (A1)</strong> para
                  habilitar a sincronização direta. Enquanto isso, a importação
                  manual de XML via FSist continua funcionando normalmente em{' '}
                  <Link
                    href="/transactions"
                    className="text-primary underline font-medium"
                  >
                    Transações
                  </Link>
                  .
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsTagsModalOpen(true)}
              className="gap-1.5 cursor-pointer"
            >
              <Tags className="h-4 w-4 text-primary" />
              Gerenciar Tags
            </Button>

            {isAdmin && (
              <Button asChild className="shrink-0 gap-2">
                <Link href="/settings">
                  <ShieldCheck className="h-4 w-4" />
                  Configurar Certificados A1
                </Link>
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Clickable KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => {
            const next =
              statusFilter === 'READY_TO_IMPORT' ? 'ALL' : 'READY_TO_IMPORT'
            setStatusFilter(next)
            setPage(1)
            refreshInbox({ status: next, page: 1 })
          }}
          className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
            statusFilter === 'READY_TO_IMPORT'
              ? 'border-emerald-500 bg-emerald-500/10 shadow-xs'
              : 'border-surface-container bg-surface hover:border-emerald-500/40'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Prontas p/ Importar
          </p>
          <p className="text-2xl font-bold text-on-surface mt-1">
            {inbox.summary.readyCount}
          </p>
          <p className="text-[11px] text-on-surface-variant">
            XML completo disponível
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = statusFilter === 'PENDING_XML' ? 'ALL' : 'PENDING_XML'
            setStatusFilter(next)
            setPage(1)
            refreshInbox({ status: next, page: 1 })
          }}
          className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
            statusFilter === 'PENDING_XML'
              ? 'border-amber-500 bg-amber-500/10 shadow-xs'
              : 'border-surface-container bg-surface hover:border-amber-500/40'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            Aguardando XML
          </p>
          <p className="text-2xl font-bold text-on-surface mt-1">
            {inbox.summary.pendingXmlCount}
          </p>
          <p className="text-[11px] text-on-surface-variant">
            Resumo (Ciência manual)
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = statusFilter === 'IMPORTED' ? 'ALL' : 'IMPORTED'
            setStatusFilter(next)
            setPage(1)
            refreshInbox({ status: next, page: 1 })
          }}
          className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
            statusFilter === 'IMPORTED'
              ? 'border-primary bg-primary/10 shadow-xs'
              : 'border-surface-container bg-surface hover:border-primary/40'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
            Importadas
          </p>
          <p className="text-2xl font-bold text-on-surface mt-1">
            {inbox.summary.importedCount}
          </p>
          <p className="text-[11px] text-on-surface-variant">
            Lançadas no estoque
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = statusFilter === 'DISCARDED' ? 'ALL' : 'DISCARDED'
            setStatusFilter(next)
            setPage(1)
            refreshInbox({ status: next, page: 1 })
          }}
          className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
            statusFilter === 'DISCARDED'
              ? 'border-slate-500 bg-slate-500/10 shadow-xs'
              : 'border-surface-container bg-surface hover:border-slate-500/40'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Descartadas
          </p>
          <p className="text-2xl font-bold text-on-surface mt-1">
            {inbox.summary.discardedCount}
          </p>
          <p className="text-[11px] text-on-surface-variant">Não são estoque</p>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = statusFilter === 'CANCELLED' ? 'ALL' : 'CANCELLED'
            setStatusFilter(next)
            setPage(1)
            refreshInbox({ status: next, page: 1 })
          }}
          className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
            statusFilter === 'CANCELLED'
              ? 'border-rose-500 bg-rose-500/10 shadow-xs'
              : 'border-surface-container bg-surface hover:border-rose-500/40'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">
            Canceladas
          </p>
          <p className="text-2xl font-bold text-on-surface mt-1">
            {inbox.summary.cancelledCount}
          </p>
          <p className="text-[11px] text-on-surface-variant">
            Canceladas na SEFAZ
          </p>
        </button>
      </div>

      {/* Filters Bar */}
      <Card className="border-surface-container shadow-sm">
        <CardContent className="p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              setPage(1)
              refreshInbox({ page: 1 })
            }}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-3 space-y-1">
              <Label className="text-xs">Empresa / CNPJ Destinatário</Label>
              <select
                value={selectedCertId}
                onChange={(e) => {
                  const val = e.target.value
                  setSelectedCertId(val)
                  setPage(1)
                  refreshInbox({ certificateId: val, page: 1 })
                }}
                className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
              >
                <option value="">Todos os CNPJs ({certificates.length})</option>
                {certificates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label || c.companyName} — {formatCnpj(c.cnpj)}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2 space-y-1">
              <Label className="text-xs">Tag / Destino</Label>
              <select
                value={selectedTagId}
                onChange={(e) => {
                  const val = e.target.value
                  setSelectedTagId(val)
                  setPage(1)
                  refreshInbox({ tagId: val, page: 1 })
                }}
                className="h-9 w-full rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
              >
                <option value="">Todas as Tags</option>
                <option value="NONE">Sem tag</option>
                {tags
                  .filter((t) => t.active)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="md:col-span-3 space-y-1">
              <Label className="text-xs">
                Buscar Fornecedor, CNPJ, Nº NF ou Chave
              </Label>
              <div className="relative">
                <Search className="h-4 w-4 text-on-surface-variant absolute left-2.5 top-2.5" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Ex: Diagnocel, 168362, chave..."
                  className="h-9 pl-8 text-xs"
                />
              </div>
            </div>

            <div className="md:col-span-2 space-y-1">
              <Label className="text-xs">Emissão De</Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="md:col-span-1 space-y-1">
              <Label className="text-xs">Emissão Até</Label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="md:col-span-1 flex gap-1.5">
              <Button
                type="submit"
                size="sm"
                disabled={isLoading}
                className="h-9 w-full cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  'Filtrar'
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Documents List */}
      <Card className="border-surface-container shadow-sm overflow-hidden">
        <CardContent className="p-0">
          {inbox.documents.length === 0 ? (
            <div className="py-16 px-6 text-center space-y-2">
              <FileCode2 className="h-10 w-10 text-on-surface-variant/40 mx-auto" />
              <p className="text-sm font-semibold text-on-surface">
                Nenhuma NF-e encontrada com os filtros atuais
              </p>
              <p className="text-xs text-on-surface-variant">
                Clique em <strong>Sincronizar SEFAZ</strong> para buscar novos
                documentos ou use <strong>Buscar por Chave</strong> para baixar
                uma nota específica.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-surface-container">
              {inbox.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-surface-container-lowest/60 transition-colors"
                >
                  {/* Left: Invoice info */}
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-on-surface">
                        {doc.supplierName}
                      </span>

                      <span className="rounded-full bg-primary/10 text-primary px-2 py-0.5 text-[10px] font-semibold">
                        {doc.certificate.label || doc.certificate.companyName}
                      </span>

                      {doc.inboxStatus === 'READY_TO_IMPORT' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-bold">
                          <CheckCircle2 className="h-3 w-3" />
                          Pronta p/ Importar
                        </span>
                      )}

                      {doc.inboxStatus === 'PENDING_XML' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 px-2 py-0.5 text-[10px] font-bold">
                          <Clock className="h-3 w-3" />
                          Resumo (XML Pendente)
                        </span>
                      )}

                      {doc.inboxStatus === 'IMPORTED' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-400 px-2 py-0.5 text-[10px] font-bold font-mono">
                          <CheckCircle2 className="h-3 w-3" />
                          Importada{' '}
                          {doc.importedMovement?.code
                            ? `(${doc.importedMovement.code})`
                            : ''}
                        </span>
                      )}

                      {doc.inboxStatus === 'DISCARDED' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/15 text-slate-600 dark:text-slate-300 px-2 py-0.5 text-[10px] font-semibold">
                          <ArchiveX className="h-3 w-3" />
                          Descartada
                        </span>
                      )}

                      {doc.inboxStatus === 'CANCELLED' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-400 px-2 py-0.5 text-[10px] font-bold">
                          <XCircle className="h-3 w-3" />
                          Cancelada na SEFAZ
                        </span>
                      )}

                      {doc.manifestationStatus !== 'NONE' && (
                        <span className="rounded bg-surface-container px-1.5 py-0.5 text-[10px] font-medium text-on-surface-variant">
                          {doc.manifestationStatus === 'CONFIRMED'
                            ? 'Confirmada'
                            : 'Ciência OK'}
                        </span>
                      )}

                      {doc.hasNotes && (
                        <button
                          type="button"
                          onClick={() => {
                            setNotesDoc(doc)
                            setNotesInput(doc.notes || '')
                          }}
                          title="Esta NF-e possui uma observação registrada — clique para visualizar"
                          className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[10px] font-bold hover:bg-amber-500/30 transition-colors cursor-pointer"
                        >
                          <MessageSquareText className="h-3 w-3" />
                          Obs.
                        </button>
                      )}

                      {doc.isInterstate &&
                        (doc.inboxStatus === 'READY_TO_IMPORT' ||
                          doc.inboxStatus === 'PENDING_XML') && (
                          <button
                            type="button"
                            onClick={() => setInternmentDoc(doc)}
                            title="Nota interestadual (UF ≠ RR) — clique para consultar/atualizar internamento na SEFAZ-RR"
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
                              doc.internmentStatus === 'CONFIRMED'
                                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                                : doc.internmentStatus === 'NOT_FOUND'
                                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300'
                                  : 'bg-sky-500/10 border-sky-500/30 text-sky-700 dark:text-sky-300'
                            }`}
                          >
                            <Truck className="h-3 w-3" />
                            {doc.internmentStatus === 'CONFIRMED'
                              ? 'Internada RR'
                              : doc.internmentStatus === 'NOT_FOUND'
                                ? 'Não apr. RR'
                                : 'Aguard. RR'}
                          </button>
                        )}

                      <div className="inline-flex items-center gap-1">
                        <Tag
                          className={`h-3 w-3 shrink-0 ${
                            doc.tag ? 'opacity-90' : 'text-on-surface-variant'
                          }`}
                        />
                        <select
                          aria-label={`Tag da NF-e ${doc.invoiceNumber || doc.accessKey}`}
                          value={doc.tag?.id ?? ''}
                          disabled={updatingDocTagId === doc.id}
                          onChange={(e) =>
                            handleAssignDocTag(doc.id, e.target.value)
                          }
                          className={`h-6 rounded-full border px-2 text-[10px] font-bold cursor-pointer transition-colors disabled:opacity-50 ${
                            doc.tag
                              ? getTagPillClass(doc.tag.color)
                              : 'border-outline/30 bg-surface-container-low text-on-surface-variant hover:border-primary/40'
                          }`}
                        >
                          <option
                            value=""
                            className="bg-surface text-on-surface"
                          >
                            + Tag destino
                          </option>
                          {tags
                            .filter((t) => t.active || t.id === doc.tag?.id)
                            .map((t) => (
                              <option
                                key={t.id}
                                value={t.id}
                                className="bg-surface text-on-surface"
                              >
                                {t.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-on-surface-variant">
                      <span className="font-mono">
                        Emitente: {formatCnpj(doc.supplierCnpj)}
                      </span>
                      <span>
                        NF-e:{' '}
                        <strong className="text-on-surface">
                          {doc.invoiceNumber || '—'}
                        </strong>
                        {doc.series ? ` (Série ${doc.series})` : ''}
                      </span>
                      <span>Emissão: {formatDate(doc.issuedAt)}</span>
                      <span className="font-bold text-primary">
                        {formatBRL(doc.totalValue)}
                      </span>
                    </div>

                    <p className="font-mono text-[10px] text-on-surface-variant/80 break-all">
                      Chave: {doc.accessKey}
                    </p>

                    {doc.discardReason && doc.inboxStatus === 'DISCARDED' && (
                      <p className="text-[11px] text-on-surface-variant italic">
                        Motivo do descarte: {doc.discardReason}
                      </p>
                    )}
                  </div>

                  {/* Right: Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {doc.inboxStatus === 'READY_TO_IMPORT' && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={preparingImportId === doc.id}
                        onClick={() => handleOpenImportDialog(doc)}
                        className="h-8 text-xs gap-1.5 cursor-pointer"
                      >
                        {preparingImportId === doc.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <PackagePlus className="h-3.5 w-3.5" />
                        )}
                        Importar no Estoque
                      </Button>
                    )}

                    {doc.inboxStatus === 'PENDING_XML' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={manifestingId === doc.id}
                        onClick={() => handleManifestScience(doc)}
                        className="h-8 text-xs gap-1.5 border-amber-500/50 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 cursor-pointer"
                      >
                        {manifestingId === doc.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FileDown className="h-3.5 w-3.5" />
                        )}
                        {doc.manifestationStatus === 'NONE'
                          ? 'Dar Ciência e Baixar XML'
                          : 'Baixar XML'}
                      </Button>
                    )}

                    {doc.hasXml && (
                      <Button
                        asChild
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs gap-1.5 cursor-pointer"
                      >
                        <a href={`/api/sefaz/inbox/${doc.id}/xml`} download>
                          <Download className="h-3.5 w-3.5" />
                          Baixar .xml
                        </a>
                      </Button>
                    )}

                    {doc.isInterstate &&
                      (doc.inboxStatus === 'READY_TO_IMPORT' ||
                        doc.inboxStatus === 'PENDING_XML') && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setInternmentDoc(doc)}
                          className="h-8 text-xs gap-1 text-sky-700 dark:text-sky-400 hover:bg-sky-500/10 cursor-pointer"
                          title="Consultar e atualizar internamento na SEFAZ-RR"
                        >
                          <Truck className="h-3.5 w-3.5" />
                          Internamento
                        </Button>
                      )}

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setNotesDoc(doc)
                        setNotesInput(doc.notes || '')
                      }}
                      title={
                        doc.hasNotes
                          ? 'Ver ou editar observação desta NF-e'
                          : 'Adicionar observação a esta NF-e'
                      }
                      className={`h-8 text-xs gap-1 cursor-pointer ${
                        doc.hasNotes
                          ? 'text-amber-700 dark:text-amber-400 hover:bg-amber-500/10'
                          : 'text-on-surface-variant hover:text-primary'
                      }`}
                    >
                      <MessageSquareText className="h-3.5 w-3.5" />
                      {doc.hasNotes ? 'Obs.' : '+ Obs.'}
                    </Button>

                    {(doc.inboxStatus === 'READY_TO_IMPORT' ||
                      doc.inboxStatus === 'PENDING_XML') && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setDiscardingDoc(doc)
                          setDiscardPreset(DISCARD_PRESETS[0])
                          setDiscardCustomReason('')
                        }}
                        className="h-8 text-xs text-on-surface-variant hover:text-rose-600 cursor-pointer"
                      >
                        Descartar
                      </Button>
                    )}

                    {doc.inboxStatus === 'DISCARDED' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={restoringId === doc.id}
                        onClick={() => handleRestore(doc)}
                        className="h-8 text-xs gap-1 text-primary cursor-pointer"
                      >
                        {restoringId === doc.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                        Restaurar
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pagination */}
          {inbox.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-surface-container bg-surface-container-lowest text-xs">
              <span className="text-on-surface-variant">
                Página <strong>{inbox.pagination.page}</strong> de{' '}
                <strong>{inbox.pagination.totalPages}</strong> (
                {inbox.pagination.totalCount} notas)
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={inbox.pagination.page <= 1 || isLoading}
                  onClick={() => {
                    const prev = Math.max(1, inbox.pagination.page - 1)
                    setPage(prev)
                    refreshInbox({ page: prev })
                  }}
                  className="h-7 px-2 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={
                    inbox.pagination.page >= inbox.pagination.totalPages ||
                    isLoading
                  }
                  onClick={() => {
                    const next = inbox.pagination.page + 1
                    setPage(next)
                    refreshInbox({ page: next })
                  }}
                  className="h-7 px-2 cursor-pointer"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Reused Phase 2 ImportNfeDialog preloaded with SEFAZ XML */}
      <ImportNfeDialog
        items={items}
        categories={categories}
        units={units}
        externalOpen={importDialogOpen}
        onExternalOpenChange={(next) => {
          setImportDialogOpen(next)
          if (!next) setPreparedImport(null)
        }}
        preloadedParseResult={preparedImport}
        defaultUnitId={preparedImport?.defaultUnitId}
        hideTrigger
        onImported={() => {
          setPreparedImport(null)
          refreshInbox()
        }}
      />

      {/* Fetch By 44-digit Access Key Dialog (consChNFe) */}
      <Dialog open={isFetchKeyOpen} onOpenChange={setIsFetchKeyOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-primary" />
              Buscar NF-e por Chave de Acesso (44 dígitos)
            </DialogTitle>
            <DialogDescription>
              Consulta direta na SEFAZ via <code>consChNFe</code> sem depender
              da fila de <code>ultNSU</code> — ideal quando outro sistema já
              sincronizou recentemente ou quando você tem o DANFE em mãos.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleFetchByKeySubmit} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                CNPJ Destinatário da NF-e *
              </Label>
              <select
                value={fetchKeyCertId}
                onChange={(e) => setFetchKeyCertId(e.target.value)}
                className="h-9 w-full rounded-md border border-outline bg-surface px-2.5 text-xs cursor-pointer"
              >
                {certificates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label || c.companyName} — {formatCnpj(c.cnpj)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                Chave de Acesso (44 dígitos) *
              </Label>
              <Input
                value={accessKeyInput}
                onChange={(e) => setAccessKeyInput(e.target.value)}
                placeholder="Cole ou bipe os 44 dígitos do código de barras do DANFE"
                className="h-9 font-mono text-xs"
                required
              />
              <p className="text-[11px] text-on-surface-variant">
                Dígitos informados: {accessKeyInput.replace(/\D/g, '').length} /
                44
              </p>
            </div>

            <label className="flex items-center gap-2 text-xs text-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={sendScienceOnKey}
                onChange={(e) => setSendScienceOnKey(e.target.checked)}
                className="h-3.5 w-3.5 accent-primary cursor-pointer"
              />
              Enviar Ciência da Operação (210210) automaticamente para liberar o
              XML completo
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsFetchKeyOpen(false)}
                disabled={isFetchingKey}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isFetchingKey}
                className="gap-2 cursor-pointer"
              >
                {isFetchingKey && <Loader2 className="h-4 w-4 animate-spin" />}
                Buscar NF-e na SEFAZ
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* SEFAZ-RR Internment Dialog */}
      <Dialog
        open={Boolean(internmentDoc)}
        onOpenChange={(open) => !open && setInternmentDoc(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              Internamento na SEFAZ-RR
            </DialogTitle>
            <DialogDescription>
              NF-e <strong>{internmentDoc?.invoiceNumber || '—'}</strong> •{' '}
              <strong>{internmentDoc?.supplierName}</strong>
              <br />
              Copie a chave de acesso, consulte no portal oficial da SEFAZ-RR e
              atualize o status aqui.
            </DialogDescription>
          </DialogHeader>

          {internmentDoc && (
            <div className="space-y-4 pt-2">
              <div className="rounded-lg border border-outline/20 bg-surface-container-lowest p-3 space-y-2">
                <span className="text-[10px] font-semibold uppercase text-on-surface-variant">
                  Chave de Acesso (44 dígitos)
                </span>
                <p className="font-mono text-[11px] break-all text-on-surface">
                  {internmentDoc.accessKey}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard?.writeText(internmentDoc.accessKey)
                      toast.success('Chave de 44 dígitos copiada!')
                    }}
                    className="h-8 gap-1.5 text-xs cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copiar chave
                  </Button>
                  <Button
                    asChild
                    type="button"
                    size="sm"
                    className="h-8 gap-1.5 text-xs cursor-pointer"
                  >
                    <a
                      href="https://www.sefaz.rr.gov.br/empresa/consulta-internamento-notas"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        navigator.clipboard?.writeText(internmentDoc.accessKey)
                      }}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Abrir SEFAZ-RR (copia chave)
                    </a>
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-on-surface">
                  Atualizar status da mercadoria em RR:
                </span>
                <div className="grid grid-cols-1 gap-2">
                  <Button
                    type="button"
                    disabled={isSavingInternment}
                    onClick={() => handleSaveInternment('CONFIRMED')}
                    className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 text-xs cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Confirmada em RR (Data da Passagem encontrada)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSavingInternment}
                    onClick={() => handleSaveInternment('NOT_FOUND')}
                    className="h-9 border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 gap-1.5 text-xs cursor-pointer"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    Não apresentada à SEFAZ-RR
                  </Button>
                  {internmentDoc.internmentStatus !== 'PENDING' && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSavingInternment}
                      onClick={() => handleSaveInternment('PENDING')}
                      className="h-8 text-xs text-on-surface-variant cursor-pointer"
                    >
                      Voltar para Aguardando internamento
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* NF-e Notes Dialog */}
      <Dialog
        open={Boolean(notesDoc)}
        onOpenChange={(open) => !open && setNotesDoc(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquareText className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              Observação da NF-e
            </DialogTitle>
            <DialogDescription>
              NF-e <strong>{notesDoc?.invoiceNumber || '—'}</strong> •{' '}
              <strong>{notesDoc?.supplierName}</strong>
              <br />
              Use para sinalizar ocorrências ao Estoque ou Financeiro. Na lista,
              apenas um ícone de destaque será exibido.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 pt-2">
            <textarea
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              rows={4}
              maxLength={1000}
              placeholder="Ex.: Falta 1 caixa no recebimento, divergência de valor com o pedido, aguardando carta de correção..."
              className="w-full rounded-md border border-outline bg-surface px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-on-surface-variant">
                {notesInput.length}/1000 caracteres
              </span>
              <div className="flex items-center gap-2">
                {notesDoc?.hasNotes && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isSavingNotes}
                    onClick={async () => {
                      if (!notesDoc) return
                      setIsSavingNotes(true)
                      const res = await updateInboxDocumentNotesAction(
                        notesDoc.id,
                        null
                      )
                      setIsSavingNotes(false)
                      if (res.success) {
                        toast.success('Observação removida.')
                        setInbox((prev) => ({
                          ...prev,
                          documents: prev.documents.map((d) =>
                            d.id === notesDoc.id
                              ? { ...d, notes: null, hasNotes: false }
                              : d
                          ),
                        }))
                        setNotesDoc(null)
                      } else {
                        toast.error(
                          res.message || 'Erro ao remover observação.'
                        )
                      }
                    }}
                    className="text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                  >
                    Limpar
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSavingNotes}
                  onClick={() => setNotesDoc(null)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={isSavingNotes}
                  onClick={handleSaveNotes}
                  className="gap-1.5 cursor-pointer"
                >
                  {isSavingNotes && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Salvar Observação
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Discard Non-Inventory NF-e Dialog */}
      <Dialog
        open={Boolean(discardingDoc)}
        onOpenChange={(open) => !open && setDiscardingDoc(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Descartar NF-e (Não é Estoque)</DialogTitle>
            <DialogDescription>
              A nota <strong>{discardingDoc?.invoiceNumber || '—'}</strong> de{' '}
              <strong>{discardingDoc?.supplierName}</strong> será movida para a
              aba <em>Descartadas</em> (você poderá restaurá-la ou baixar o XML
              a qualquer momento).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Motivo</Label>
              <select
                value={discardPreset}
                onChange={(e) => setDiscardPreset(e.target.value)}
                className="h-9 w-full rounded-md border border-outline bg-surface px-2.5 text-xs cursor-pointer"
              >
                {DISCARD_PRESETS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            {discardPreset === 'Outro' && (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Descreva o motivo
                </Label>
                <Input
                  value={discardCustomReason}
                  onChange={(e) => setDiscardCustomReason(e.target.value)}
                  placeholder="Ex: Nota de imobilizado..."
                  className="h-9 text-xs"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDiscardingDoc(null)}
                disabled={isDiscarding}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleConfirmDiscard}
                disabled={isDiscarding}
                className="bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                {isDiscarding ? 'Descartando...' : 'Confirmar Descarte'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Custom Tags Manager Modal */}
      <Dialog open={isTagsModalOpen} onOpenChange={setIsTagsModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Tags className="h-5 w-5 text-primary" />
              Gerenciar Tags de Destino (NF-e)
            </DialogTitle>
            <DialogDescription>
              Classifique cada NF-e com uma tag personalizada para filtrar por
              destino (Estoque, Terceiros, Equipamentos, etc.).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <form
              onSubmit={handleCreateTag}
              className="rounded-lg border border-surface-container bg-surface-container-lowest p-3 space-y-2.5"
            >
              <Label className="text-xs font-semibold">Nova Tag</Label>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder="Ex: 7 - GASTROSERVICE"
                  maxLength={40}
                  className="h-9 text-xs flex-1"
                />
                <select
                  value={newTagColor}
                  onChange={(e) =>
                    setNewTagColor(e.target.value as SefazTagColor)
                  }
                  className="h-9 rounded-md border border-outline bg-surface text-on-surface px-2.5 text-xs cursor-pointer"
                >
                  {TAG_COLOR_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSavingTag}
                  className="h-9 text-xs cursor-pointer"
                >
                  Criar
                </Button>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {TAG_COLOR_OPTIONS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    title={c.label}
                    onClick={() => setNewTagColor(c.value)}
                    className={`h-5 w-5 rounded-full ${c.swatch} cursor-pointer transition-transform ${
                      newTagColor === c.value
                        ? 'ring-2 ring-offset-2 ring-primary scale-110'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </form>

            <div className="max-h-72 overflow-y-auto divide-y divide-surface-container rounded-lg border border-surface-container">
              {tags.length === 0 ? (
                <p className="p-6 text-center text-xs text-on-surface-variant">
                  Nenhuma tag cadastrada.
                </p>
              ) : (
                tags.map((tag) => {
                  const isEditing = editingTagId === tag.id
                  return (
                    <div
                      key={tag.id}
                      className="flex items-center justify-between gap-2 p-2.5 bg-surface"
                    >
                      {isEditing ? (
                        <div className="flex flex-1 flex-wrap items-center gap-2">
                          <Input
                            value={editingTagName}
                            onChange={(e) => setEditingTagName(e.target.value)}
                            maxLength={40}
                            className="h-8 text-xs flex-1 min-w-[140px]"
                          />
                          <select
                            value={editingTagColor}
                            onChange={(e) =>
                              setEditingTagColor(
                                e.target.value as SefazTagColor
                              )
                            }
                            className="h-8 rounded-md border border-outline bg-surface text-on-surface px-2 text-xs cursor-pointer"
                          >
                            {TAG_COLOR_OPTIONS.map((c) => (
                              <option key={c.value} value={c.value}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <Button
                            type="button"
                            size="sm"
                            disabled={isSavingTag}
                            onClick={() => handleSaveTagEdit(tag.id)}
                            className="h-8 text-xs cursor-pointer"
                          >
                            Salvar
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditingTagId(null)}
                            className="h-8 text-xs cursor-pointer"
                          >
                            Cancelar
                          </Button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold truncate ${getTagPillClass(tag.color)}`}
                            >
                              <Tag className="h-3 w-3 shrink-0" />
                              {tag.name}
                            </span>
                            <span className="text-[11px] text-on-surface-variant shrink-0">
                              {tag.documentsCount} NF(s)
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditingTagId(tag.id)
                                setEditingTagName(tag.name)
                                setEditingTagColor(
                                  (tag.color as SefazTagColor) || 'slate'
                                )
                              }}
                              className="h-7 px-2 text-[11px] text-primary hover:bg-primary/10 cursor-pointer"
                            >
                              Editar
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={isSavingTag}
                              onClick={() => handleDeleteTag(tag)}
                              title="Excluir tag (as NF-es ficam apenas sem tag)"
                              className="h-7 w-7 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

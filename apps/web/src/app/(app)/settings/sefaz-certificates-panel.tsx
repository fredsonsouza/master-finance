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
import type { Unit } from '@/http/get-units'
import type {
  FiscalCertificateItem,
  SefazCertificatesResponse,
  SefazEnvironment,
} from '@/http/sefaz'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  createOrRenewSefazCertificateAction,
  deleteSefazCertificateAction,
  refreshSefazCertificatesAction,
  syncSefazCertificateAction,
  updateSefazCertificateAction,
} from './sefaz-actions'

const BRAZIL_UFS = [
  { code: '14', label: '14 — RR (Roraima)' },
  { code: '13', label: '13 — AM (Amazonas)' },
  { code: '15', label: '15 — PA (Pará)' },
  { code: '11', label: '11 — RO (Rondônia)' },
  { code: '12', label: '12 — AC (Acre)' },
  { code: '16', label: '16 — AP (Amapá)' },
  { code: '17', label: '17 — TO (Tocantins)' },
  { code: '21', label: '21 — MA (Maranhão)' },
  { code: '22', label: '22 — PI (Piauí)' },
  { code: '23', label: '23 — CE (Ceará)' },
  { code: '24', label: '24 — RN (Rio Grande do Norte)' },
  { code: '25', label: '25 — PB (Paraíba)' },
  { code: '26', label: '26 — PE (Pernambuco)' },
  { code: '27', label: '27 — AL (Alagoas)' },
  { code: '28', label: '28 — SE (Sergipe)' },
  { code: '29', label: '29 — BA (Bahia)' },
  { code: '31', label: '31 — MG (Minas Gerais)' },
  { code: '32', label: '32 — ES (Espírito Santo)' },
  { code: '33', label: '33 — RJ (Rio de Janeiro)' },
  { code: '35', label: '35 — SP (São Paulo)' },
  { code: '41', label: '41 — PR (Paraná)' },
  { code: '42', label: '42 — SC (Santa Catarina)' },
  { code: '43', label: '43 — RS (Rio Grande do Sul)' },
  { code: '50', label: '50 — MS (Mato Grosso do Sul)' },
  { code: '51', label: '51 — MT (Mato Grosso)' },
  { code: '52', label: '52 — GO (Goiás)' },
  { code: '53', label: '53 — DF (Distrito Federal)' },
]

function formatCnpj(cnpj: string) {
  const d = cnpj.replace(/\D/g, '')
  if (d.length !== 14) return cnpj
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
}

function formatDateTime(iso: string | null) {
  if (!iso) return 'Nunca'
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR')
}

interface Props {
  initialData: SefazCertificatesResponse
  units: Unit[]
}

export function SefazCertificatesPanel({ initialData, units }: Props) {
  const [encryptionKeyConfigured, setEncryptionKeyConfigured] = useState(
    initialData.encryptionKeyConfigured
  )
  const [certificates, setCertificates] = useState<FiscalCertificateItem[]>(
    initialData.certificates
  )

  const [isUploadOpen, setIsUploadOpen] = useState(false)
  const [isRenewMode, setIsRenewMode] = useState(false)
  const [renewTarget, setRenewTarget] = useState<FiscalCertificateItem | null>(
    null
  )

  const [pfxFileName, setPfxFileName] = useState('')
  const [pfxBase64, setPfxBase64] = useState('')
  const [password, setPassword] = useState('')
  const [label, setLabel] = useState('')
  const [ufCode, setUfCode] = useState('14')
  const [environment, setEnvironment] = useState<SefazEnvironment>('PRODUCTION')
  const [defaultUnitId, setDefaultUnitId] = useState('')
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false)
  const [syncIntervalMinutes, setSyncIntervalMinutes] = useState('180')
  const [isSaving, setIsSaving] = useState(false)

  const [syncingId, setSyncingId] = useState<string | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [deletingCert, setDeletingCert] =
    useState<FiscalCertificateItem | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({})

  const fileInputRef = useRef<HTMLInputElement>(null)

  async function reloadList() {
    const res = await refreshSefazCertificatesAction()
    if (res.success && res.data) {
      setEncryptionKeyConfigured(res.data.encryptionKeyConfigured)
      setCertificates(res.data.certificates)
    }
  }

  function openNewDialog() {
    setIsRenewMode(false)
    setRenewTarget(null)
    setPfxFileName('')
    setPfxBase64('')
    setPassword('')
    setLabel('')
    setUfCode('14')
    setEnvironment('PRODUCTION')
    setDefaultUnitId(units[0]?.id || '')
    setAutoSyncEnabled(false)
    setSyncIntervalMinutes('180')
    setIsUploadOpen(true)
  }

  function openRenewDialog(cert: FiscalCertificateItem) {
    setIsRenewMode(true)
    setRenewTarget(cert)
    setPfxFileName('')
    setPfxBase64('')
    setPassword('')
    setLabel(cert.label || '')
    setUfCode(cert.ufCode || '14')
    setEnvironment(cert.environment)
    setDefaultUnitId(cert.defaultUnitId || '')
    setAutoSyncEnabled(cert.autoSyncEnabled)
    setSyncIntervalMinutes(String(cert.syncIntervalMinutes || 180))
    setIsUploadOpen(true)
  }

  function handleFileChange(file: File | undefined) {
    if (!file) return
    const lower = file.name.toLowerCase()
    if (!lower.endsWith('.pfx') && !lower.endsWith('.p12')) {
      toast.error(
        'Selecione um arquivo de Certificado Digital A1 (.pfx ou .p12).'
      )
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const base64 = result.includes(',') ? result.split(',')[1] : result
      setPfxBase64(base64)
      setPfxFileName(file.name)
    }
    reader.readAsDataURL(file)
  }

  async function handleSubmitCertificate(e: React.FormEvent) {
    e.preventDefault()
    if (!pfxBase64) {
      toast.error('Selecione o arquivo .pfx do Certificado Digital A1.')
      return
    }
    if (!password.trim()) {
      toast.error('Informe a senha do Certificado Digital A1.')
      return
    }

    setIsSaving(true)
    const intervalNum = Math.max(
      70,
      Math.min(1440, Number.parseInt(syncIntervalMinutes, 10) || 180)
    )
    const res = await createOrRenewSefazCertificateAction({
      pfxBase64,
      password,
      label: label.trim() || null,
      ufCode,
      environment,
      defaultUnitId: defaultUnitId || null,
      autoSyncEnabled,
      syncIntervalMinutes: intervalNum,
      renewIfExists: isRenewMode,
    })
    setIsSaving(false)

    if (res.success && res.data) {
      toast.success(
        res.data.renewed
          ? `Certificado A1 do CNPJ ${formatCnpj(res.data.cnpj)} renovado com sucesso (NSU preservado)!`
          : `Certificado A1 do CNPJ ${formatCnpj(res.data.cnpj)} cadastrado e criptografado com sucesso!`
      )
      setIsUploadOpen(false)
      await reloadList()
    } else {
      toast.error(res.message || 'Não foi possível salvar o certificado.')
    }
  }

  async function handleManualSync(cert: FiscalCertificateItem) {
    setSyncingId(cert.id)
    const res = await syncSefazCertificateAction(cert.id)
    setSyncingId(null)

    if (res.success && res.data) {
      if (res.data.throttledBy656) {
        toast.warning(res.data.xMotivo)
      } else {
        toast.success(
          `CNPJ ${formatCnpj(cert.cnpj)}: ${res.data.newInvoicesCount} nova(s) NF-e(s) capturada(s) (cStat ${res.data.cStat}).`
        )
      }
      await reloadList()
    } else {
      toast.error(res.message || 'Falha ao sincronizar com a SEFAZ.')
    }
  }

  async function handleToggleAutoSync(cert: FiscalCertificateItem) {
    setUpdatingId(cert.id)
    const res = await updateSefazCertificateAction(cert.id, {
      autoSyncEnabled: !cert.autoSyncEnabled,
    })
    setUpdatingId(null)
    if (res.success) {
      toast.success(
        !cert.autoSyncEnabled
          ? `Sincronização automática ativada (a cada ${cert.syncIntervalMinutes} min).`
          : 'Sincronização automática desativada (modo manual).'
      )
      await reloadList()
    } else {
      toast.error(res.message || 'Erro ao atualizar sincronização automática.')
    }
  }

  async function handleUpdateInterval(
    cert: FiscalCertificateItem,
    nextInterval: number
  ) {
    setUpdatingId(cert.id)
    const res = await updateSefazCertificateAction(cert.id, {
      syncIntervalMinutes: nextInterval,
    })
    setUpdatingId(null)
    if (res.success) {
      toast.success(`Intervalo atualizado para ${nextInterval} min.`)
      await reloadList()
    } else {
      toast.error(res.message || 'Erro ao atualizar intervalo.')
    }
  }

  async function handleToggleActive(cert: FiscalCertificateItem) {
    setUpdatingId(cert.id)
    const res = await updateSefazCertificateAction(cert.id, {
      active: !cert.active,
    })
    setUpdatingId(null)
    if (res.success) {
      toast.success(
        !cert.active ? 'Certificado reativado.' : 'Certificado desativado.'
      )
      await reloadList()
    } else {
      toast.error(res.message || 'Erro ao alterar status.')
    }
  }

  async function confirmDelete() {
    if (!deletingCert) return
    setIsDeleting(true)
    const res = await deleteSefazCertificateAction(deletingCert.id)
    setIsDeleting(false)
    if (res.success) {
      toast.success('Certificado removido com sucesso.')
      setDeletingCert(null)
      await reloadList()
    } else {
      toast.error(res.message || 'Erro ao remover certificado.')
    }
  }

  return (
    <div className="space-y-4">
      {!encryptionKeyConfigured && (
        <div className="rounded-xl border-2 border-rose-500/40 bg-rose-500/10 p-4 flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="font-bold text-sm text-rose-700 dark:text-rose-400">
              Variável FISCAL_ENCRYPTION_KEY não configurada no servidor (.env)
            </p>
            <p className="text-on-surface-variant">
              Para armazenar Certificados Digitais A1 com criptografia
              AES-256-GCM, adicione uma chave de 64 caracteres hexadecimais no{' '}
              <code className="rounded bg-surface px-1 py-0.5 font-mono text-[11px]">
                .env
              </code>{' '}
              da VPS (ex.: gere com{' '}
              <code className="rounded bg-surface px-1 py-0.5 font-mono text-[11px]">
                openssl rand -hex 32
              </code>
              ) e reinicie a API.
            </p>
          </div>
        </div>
      )}

      <Card className="border-surface-container shadow-sm">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4">
          <div className="space-y-1">
            <CardTitle className="text-xl font-bold text-primary flex items-center gap-2">
              <ShieldCheck className="h-5 w-5" />
              Integração Direta SEFAZ DF-e (Certificados A1)
            </CardTitle>
            <p className="text-xs text-on-surface-variant">
              Cadastre os Certificados Digitais A1 (`.pfx`) dos CNPJs da clínica
              para consultar NF-es direto na SEFAZ, manifestar Ciência manual e
              baixar XMLs sem depender do FSist.
            </p>
          </div>

          <Button
            type="button"
            onClick={openNewDialog}
            disabled={!encryptionKeyConfigured}
            className="gap-2 cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4" />
            Adicionar Certificado A1
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Anti-656 Concurrency Info Banner */}
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-on-surface-variant flex items-start gap-2.5">
            <Clock className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="text-on-surface">
                Proteção contra concorrência de NSU (Erro 656):
              </strong>{' '}
              como outros sistemas (contabilidade / ERP / NEX) também consultam
              os mesmos CNPJs, a sincronização automática nasce{' '}
              <strong>desligada por padrão</strong>. Você pode sincronizar
              manualmente sob demanda na Caixa de Entrada, usar a{' '}
              <strong>Busca por Chave (44 dígitos)</strong> sem disputar NSU, ou
              ativar o agendamento com intervalo espaçado (ex.: 180–240 min).
            </div>
          </div>

          {certificates.length === 0 ? (
            <div className="rounded-xl border border-dashed border-outline/40 py-12 px-6 text-center space-y-3">
              <KeyRound className="h-9 w-9 text-on-surface-variant/50 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-on-surface">
                  Nenhum Certificado Digital A1 cadastrado
                </p>
                <p className="text-xs text-on-surface-variant max-w-md mx-auto">
                  Envie os arquivos <code>.pfx</code> dos seus CNPJs (ex.: os 4
                  CNPJs da rede) para habilitar a Caixa de Entrada de NF-es.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={openNewDialog}
                disabled={!encryptionKeyConfigured}
                className="gap-2 cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                Cadastrar Primeiro Certificado A1
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {certificates.map((cert) => {
                const isLocked =
                  Boolean(cert.nextAllowedSyncAt) &&
                  new Date(cert.nextAllowedSyncAt as string).getTime() >
                    Date.now()
                const logsOpen = Boolean(expandedLogs[cert.id])

                return (
                  <div
                    key={cert.id}
                    className={`rounded-xl border p-4 space-y-3 bg-surface ${
                      !cert.active
                        ? 'opacity-65 border-outline/20'
                        : cert.isExpired
                          ? 'border-rose-500/50 bg-rose-500/5'
                          : cert.expiringSoon
                            ? 'border-amber-500/50 bg-amber-500/5'
                            : 'border-surface-container'
                    }`}
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-sm font-bold text-on-surface truncate">
                            {cert.label || cert.companyName}
                          </h3>
                          <span className="rounded-full bg-primary/10 text-primary px-2 py-0.5 text-[10px] font-semibold">
                            {cert.environment === 'PRODUCTION'
                              ? 'Produção'
                              : 'Homologação'}
                          </span>
                          {!cert.active && (
                            <span className="rounded-full bg-slate-500/15 text-slate-600 px-2 py-0.5 text-[10px] font-semibold">
                              Inativo
                            </span>
                          )}
                        </div>
                        {cert.label && (
                          <p className="text-[11px] text-on-surface-variant truncate">
                            {cert.companyName}
                          </p>
                        )}
                        <p className="font-mono text-xs text-on-surface-variant mt-0.5">
                          CNPJ: {formatCnpj(cert.cnpj)} • UF {cert.ufCode}
                          {cert.defaultUnitName
                            ? ` • Unidade: ${cert.defaultUnitName}`
                            : ''}
                        </p>
                      </div>

                      {/* Validity Badge */}
                      {cert.isExpired ? (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-400 px-2.5 py-0.5 text-[11px] font-bold">
                          <AlertTriangle className="h-3 w-3" />
                          Vencido
                        </span>
                      ) : cert.expiringSoon ? (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 px-2.5 py-0.5 text-[11px] font-bold">
                          <AlertTriangle className="h-3 w-3" />
                          Vence em {cert.daysUntilExpiry}d
                        </span>
                      ) : (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 px-2.5 py-0.5 text-[11px] font-semibold">
                          <CheckCircle2 className="h-3 w-3" />
                          Válido até {formatDate(cert.validUntil)}
                        </span>
                      )}
                    </div>

                    {/* Metrics Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg bg-surface-container-lowest p-2.5 text-[11px]">
                      <div>
                        <p className="text-on-surface-variant">Último NSU</p>
                        <p className="font-mono font-bold text-on-surface">
                          {Number(cert.lastNsu)}
                          {cert.maxNsu ? ` / ${Number(cert.maxNsu)}` : ''}
                        </p>
                      </div>
                      <div>
                        <p className="text-on-surface-variant">Último Sync</p>
                        <p className="font-semibold text-on-surface truncate">
                          {formatDateTime(cert.lastSyncAt)}
                        </p>
                      </div>
                      <div>
                        <p className="text-on-surface-variant">Caixa NF-e</p>
                        <p className="font-semibold text-primary">
                          {cert.readyCount} prontas • {cert.pendingXmlCount}{' '}
                          resumos
                        </p>
                      </div>
                    </div>

                    {cert.lastSyncMessage && (
                      <p className="text-[11px] text-on-surface-variant bg-surface-container-lowest/60 rounded px-2.5 py-1.5 border border-outline/10">
                        <span className="font-semibold text-on-surface">
                          Último retorno ({cert.lastSyncStatus || '-'}):
                        </span>{' '}
                        {cert.lastSyncMessage}
                      </p>
                    )}

                    {isLocked && cert.nextAllowedSyncAt && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-400 flex items-center gap-1.5 font-medium">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        Trava anti-656 ativa: próxima consulta NSU liberada em{' '}
                        {formatDateTime(cert.nextAllowedSyncAt)}
                      </p>
                    )}

                    {/* Auto-sync Configuration Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline/10 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cert.autoSyncEnabled}
                          disabled={updatingId === cert.id}
                          onChange={() => handleToggleAutoSync(cert)}
                          className="h-3.5 w-3.5 accent-primary cursor-pointer"
                        />
                        <span className="text-on-surface font-medium">
                          Sync automático
                        </span>
                      </label>

                      {cert.autoSyncEnabled && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-on-surface-variant">
                            A cada:
                          </span>
                          <select
                            value={cert.syncIntervalMinutes}
                            disabled={updatingId === cert.id}
                            onChange={(e) =>
                              handleUpdateInterval(cert, Number(e.target.value))
                            }
                            className="h-7 rounded border border-outline bg-surface px-2 text-[11px] cursor-pointer"
                          >
                            <option value={90}>90 min (1h30)</option>
                            <option value={120}>120 min (2h)</option>
                            <option value={180}>180 min (3h)</option>
                            <option value={240}>240 min (4h)</option>
                            <option value={360}>360 min (6h)</option>
                            <option value={720}>720 min (12h)</option>
                          </select>
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline/10">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={
                            !cert.active ||
                            cert.isExpired ||
                            isLocked ||
                            syncingId === cert.id
                          }
                          onClick={() => handleManualSync(cert)}
                          className="h-8 text-xs gap-1.5 cursor-pointer"
                        >
                          {syncingId === cert.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          Sincronizar Agora
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => openRenewDialog(cert)}
                          className="h-8 text-xs gap-1 text-primary cursor-pointer"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Renovar .pfx
                        </Button>
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={updatingId === cert.id}
                          onClick={() => handleToggleActive(cert)}
                          className="h-8 text-xs text-on-surface-variant cursor-pointer"
                        >
                          {cert.active ? 'Desativar' : 'Ativar'}
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => setDeletingCert(cert)}
                          className="h-8 w-8 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                          title="Remover Certificado"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    {/* Expandable Recent Sync Logs */}
                    {cert.recentLogs.length > 0 && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedLogs((prev) => ({
                              ...prev,
                              [cert.id]: !prev[cert.id],
                            }))
                          }
                          className="flex items-center gap-1 text-[11px] font-medium text-primary hover:underline cursor-pointer"
                        >
                          {logsOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                          Histórico das últimas sincronizações (
                          {cert.recentLogs.length})
                        </button>

                        {logsOpen && (
                          <div className="mt-2 space-y-1.5 text-[11px]">
                            {cert.recentLogs.map((log) => (
                              <div
                                key={log.id}
                                className="flex items-center justify-between gap-2 rounded bg-surface-container-lowest px-2.5 py-1.5 border border-outline/10"
                              >
                                <div className="min-w-0">
                                  <span className="font-mono font-bold text-on-surface">
                                    cStat {log.cStat}
                                  </span>{' '}
                                  <span className="text-on-surface-variant">
                                    ({log.triggeredBy}) — {log.xMotivo}
                                  </span>
                                </div>
                                <div className="shrink-0 text-right font-mono text-[10px] text-on-surface-variant">
                                  <div>
                                    +{log.newInvoicesCount} NFs /{' '}
                                    {log.documentsProcessed} docs
                                  </div>
                                  <div>{formatDateTime(log.createdAt)}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Upload / Renew A1 Certificate Dialog */}
      <Dialog open={isUploadOpen} onOpenChange={setIsUploadOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-primary" />
              {isRenewMode
                ? `Renovar Certificado A1 — ${formatCnpj(renewTarget?.cnpj || '')}`
                : 'Cadastrar Certificado Digital A1 (.pfx)'}
            </DialogTitle>
            <DialogDescription>
              {isRenewMode
                ? 'O novo arquivo .pfx será criptografado com AES-256-GCM preservando todo o histórico da Caixa de Entrada e o ponteiro NSU atual.'
                : 'O arquivo .pfx e a senha são validados em memória e salvos criptografados em repouso (AES-256-GCM). O CNPJ e a Razão Social são extraídos automaticamente.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitCertificate} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                Arquivo do Certificado A1 (.pfx / .p12) *
              </Label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pfx,.p12,application/x-pkcs12"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
                className="hidden"
              />
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  className="gap-2 cursor-pointer text-xs"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Selecionar .pfx
                </Button>
                <span className="text-xs text-on-surface-variant truncate">
                  {pfxFileName || 'Nenhum arquivo selecionado'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Senha do Certificado *
                </Label>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Senha do arquivo .pfx"
                  className="h-9 text-xs"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Apelido / Identificação
                </Label>
                <Input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Ex: Matriz, Filial MHM..."
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">UF do CNPJ</Label>
                <select
                  value={ufCode}
                  onChange={(e) => setUfCode(e.target.value)}
                  className="h-9 w-full rounded-md border border-outline bg-surface px-2.5 text-xs cursor-pointer"
                >
                  {BRAZIL_UFS.map((u) => (
                    <option key={u.code} value={u.code}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Ambiente SEFAZ</Label>
                <select
                  value={environment}
                  onChange={(e) =>
                    setEnvironment(e.target.value as SefazEnvironment)
                  }
                  className="h-9 w-full rounded-md border border-outline bg-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="PRODUCTION">Produção (Real)</option>
                  <option value="HOMOLOGATION">Homologação (Testes)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Unidade Padrão</Label>
                <select
                  value={defaultUnitId}
                  onChange={(e) => setDefaultUnitId(e.target.value)}
                  className="h-9 w-full rounded-md border border-outline bg-surface px-2.5 text-xs cursor-pointer"
                >
                  <option value="">Selecionar ao importar</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!isRenewMode && (
              <div className="rounded-lg border border-outline/15 bg-surface-container-lowest p-3 space-y-2">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSyncEnabled}
                    onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                    className="h-3.5 w-3.5 accent-primary cursor-pointer"
                  />
                  Habilitar sincronização automática periódica (desligado por
                  padrão por conta de outros ERPs no mesmo CNPJ)
                </label>

                {autoSyncEnabled && (
                  <div className="flex items-center gap-2 pl-5">
                    <Label className="text-[11px] text-on-surface-variant">
                      Intervalo (minutos, mín. 70):
                    </Label>
                    <Input
                      type="number"
                      min={70}
                      max={1440}
                      value={syncIntervalMinutes}
                      onChange={(e) => setSyncIntervalMinutes(e.target.value)}
                      className="h-7 w-24 text-xs"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsUploadOpen(false)}
                disabled={isSaving}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isSaving}
                className="gap-2 cursor-pointer"
              >
                {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                {isRenewMode ? 'Salvar Renovação' : 'Validar e Criptografar A1'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deletingCert)}
        onOpenChange={(open) => !open && setDeletingCert(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remover Certificado Digital A1</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja remover o certificado do CNPJ{' '}
              <strong className="font-mono">
                {formatCnpj(deletingCert?.cnpj || '')}
              </strong>{' '}
              ({deletingCert?.companyName})? As movimentações de estoque já
              importadas serão mantidas, mas os documentos pendentes na Caixa de
              Entrada deste CNPJ serão removidos.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-4">
            <Button
              variant="outline"
              onClick={() => setDeletingCert(null)}
              disabled={isDeleting}
            >
              Cancelar
            </Button>
            <Button
              onClick={confirmDelete}
              disabled={isDeleting}
              className="bg-red-600 hover:bg-red-700 text-white font-semibold"
            >
              {isDeleting ? 'Removendo...' : 'Confirmar Remoção'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

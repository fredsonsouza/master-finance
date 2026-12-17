import { prisma } from '@/lib/prisma'
import { syncCertificateByNsu } from '@/services/sefaz-sync'

const TICK_INTERVAL_MS = 10 * 60 * 1000 // Check every 10 minutes
const INTER_CNPJ_PAUSE_MS = 5 * 1000

let schedulerTimer: NodeJS.Timeout | null = null
let isTickRunning = false

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function runScheduledSefazCheck() {
  if (isTickRunning) return
  if (!process.env.FISCAL_ENCRYPTION_KEY) return

  isTickRunning = true
  try {
    const now = new Date()
    const candidates = await prisma.fiscalCertificate.findMany({
      where: {
        active: true,
        autoSyncEnabled: true,
        validUntil: { gt: now },
        OR: [{ nextAllowedSyncAt: null }, { nextAllowedSyncAt: { lte: now } }],
      },
      orderBy: [{ lastSyncAt: 'asc' }],
    })

    for (const cert of candidates) {
      const intervalMs = Math.max(70, cert.syncIntervalMinutes) * 60 * 1000
      if (
        cert.lastSyncAt &&
        now.getTime() - cert.lastSyncAt.getTime() < intervalMs
      ) {
        continue
      }

      try {
        await syncCertificateByNsu({
          certificateId: cert.id,
          triggeredBy: 'AUTO',
        })
      } catch (err) {
        console.warn(
          `[SEFAZ Scheduler] Falha ao sincronizar CNPJ ${cert.cnpj}:`,
          err instanceof Error ? err.message : err
        )
      }

      // Stagger requests across the 4 CNPJs
      await sleep(INTER_CNPJ_PAUSE_MS)
    }
  } catch (err) {
    console.warn(
      '[SEFAZ Scheduler] Erro no ciclo de verificação:',
      err instanceof Error ? err.message : err
    )
  } finally {
    isTickRunning = false
  }
}

export function startSefazScheduler() {
  if (schedulerTimer || process.env.NODE_ENV === 'test') return

  schedulerTimer = setInterval(() => {
    void runScheduledSefazCheck()
  }, TICK_INTERVAL_MS)

  // Don't keep Node event loop alive on graceful shutdown
  schedulerTimer.unref?.()
}

// La importación con Gemini guarda aquí lo mínimo para reengancharse tras recargar o reabrir la app (mejora 63 B): el
// trabajo ya vive en la base de datos y sus trozos se siguen resolviendo solos; falta el texto del documento (los prompts
// se rehacen a partir de él) y de qué casa y archivo era. Se borra cuando el trabajo termina, se cancela o se descarta.
const KEY = 'diet-import-job'
// Más que lo que el servidor conserva un trabajo colgado (1 h): pasado esto no hay nada a lo que reengancharse.
const MAX_AGE_MS = 60 * 60_000

export type StoredJob = { householdId: string; jobId: string; text: string; fileName: string; startedAt: number }

export function readStoredJob(now = Date.now()): StoredJob | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const job = parsed as Record<string, unknown>
    if (
      typeof job.householdId !== 'string' ||
      typeof job.jobId !== 'string' ||
      typeof job.text !== 'string' ||
      typeof job.fileName !== 'string' ||
      typeof job.startedAt !== 'number'
    ) {
      return null
    }
    if (now - job.startedAt > MAX_AGE_MS) return null
    return { householdId: job.householdId, jobId: job.jobId, text: job.text, fileName: job.fileName, startedAt: job.startedAt }
  } catch {
    return null
  }
}

export function storeJob(job: StoredJob) {
  try {
    localStorage.setItem(KEY, JSON.stringify(job))
  } catch {
    // Sin almacenamiento o sin sitio: la importación sigue, solo que recargar la abandona como antes.
  }
}

export function forgetJob() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nada que borrar.
  }
}

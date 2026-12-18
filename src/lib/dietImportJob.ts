import { FunctionsHttpError } from '@supabase/supabase-js'
import type { ChunkKind, ChunkSpec } from '@/lib/dietChunks'
import type { RotationWeek } from '@/lib/dietLabels'
import { failure, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'
import type { Database } from '@/types/database'

type ChunkDbRow = Database['public']['Tables']['diet_import_chunks']['Row']

export type ChunkStatus = 'queued' | 'running' | 'done' | 'failed'
export type ChunkRow = {
  id: string
  kind: ChunkKind
  week: RotationWeek | null
  position: number
  status: ChunkStatus
  attempts: number
  answer: string | null
  error: string | null
  retryAfter: string | null
  updatedAt: string
}
export type RunOutcome =
  | { kind: 'started' }
  | { kind: 'wait'; seconds: number }
  | { kind: 'busy' }
  | { kind: 'error'; message: string; reason: string }

const FUNCTION_NAME = 'diet-import-chunk'
const CHUNK_COLUMNS = 'id, kind, week, position, status, attempts, answer, error, retry_after, updated_at'

const CREATE_FAILED = 'No hemos podido preparar la importación. Vuelve a intentarlo en un momento.'

// Claves cortas de la función y del conductor → frase en español con qué pasa y qué hacer.
const GEMINI_DOWN = 'Gemini no responde ahora mismo. Vuelve a probar en unos minutos o usa copiar y pegar.'
const QUOTA_USED = 'Hoy ya se ha usado todo el cupo gratuito de Gemini. Prueba mañana o usa copiar y pegar.'
const KNOWN_FAILURES: Record<string, string> = {
  not_configured: 'La importación con Gemini no está activada en este servidor. Usa copiar y pegar.',
  household_daily: QUOTA_USED,
  daily: QUOTA_USED,
  household_model_daily: QUOTA_USED,
  job_budget: 'Esta importación ha necesitado demasiados intentos. Vuelve a probar más tarde o usa copiar y pegar.',
  blocked: 'Gemini no ha podido leer esta dieta. Usa copiar y pegar.',
  bad_request: 'Gemini no ha podido leer esta dieta. Usa copiar y pegar.',
  empty: 'Gemini no ha podido leer esta dieta. Usa copiar y pegar.',
  too_long: 'Este trozo de la dieta es demasiado largo para Gemini. Usa copiar y pegar.',
  document_too_long: 'El documento es demasiado largo para importarlo de una vez. Usa copiar y pegar.',
  invalid: 'La respuesta de Gemini no encaja con la plantilla ni tras corregirla. Usa copiar y pegar.',
}

export function importFailureMessage(reason: string): string {
  return KNOWN_FAILURES[reason] ?? GEMINI_DOWN
}

function toRow(row: Pick<ChunkDbRow, 'id' | 'kind' | 'week' | 'position' | 'status' | 'attempts' | 'answer' | 'error' | 'retry_after' | 'updated_at'>): ChunkRow {
  return {
    id: row.id,
    kind: row.kind as ChunkKind,
    week: row.week as RotationWeek | null,
    position: row.position,
    status: row.status as ChunkStatus,
    attempts: row.attempts,
    answer: row.answer,
    error: row.error,
    retryAfter: row.retry_after,
    updatedAt: row.updated_at,
  }
}

// Crea el trabajo. Los de la casa que se quedaron colgados (app cerrada a mitad) los borra el servidor: un trigger al
// insertar y la reserva de cada llamada (más de 1 h).
export async function startImportJob(householdId: string): Promise<Result<string>> {
  const { data, error } = await supabase.from('diet_import_jobs').insert({ household_id: householdId }).select('id').single()
  if (error || !data) return failure(CREATE_FAILED)
  return { data: data.id, error: null }
}

export async function addChunks(householdId: string, jobId: string, specs: ChunkSpec[]): Promise<Result<ChunkRow[]>> {
  const rows = specs.map((spec) => ({
    household_id: householdId,
    job_id: jobId,
    kind: spec.kind,
    week: spec.week,
    position: spec.position,
  }))
  const { data, error } = await supabase.from('diet_import_chunks').insert(rows).select(CHUNK_COLUMNS)
  if (error || !data) return failure(CREATE_FAILED)
  return { data: data.map(toRow), error: null }
}

export async function fetchChunks(jobId: string): Promise<Result<ChunkRow[]>> {
  const { data, error } = await supabase
    .from('diet_import_chunks')
    .select(CHUNK_COLUMNS)
    .eq('job_id', jobId)
    .order('position', { ascending: true })
  if (error || !data) return failure(GEMINI_DOWN)
  return { data: data.map(toRow), error: null }
}

async function errorBody(error: FunctionsHttpError): Promise<{ error?: string; retryAfter?: number }> {
  try {
    return await (error.context as Response).json()
  } catch {
    return {}
  }
}

// La función responde enseguida (202) y trabaja en segundo plano: aquí solo se sabe si arrancó.
export async function runChunk(chunkId: string, prompt: string): Promise<RunOutcome> {
  const { error } = await supabase.functions.invoke(FUNCTION_NAME, { body: { chunkId, prompt } })
  if (!error) return { kind: 'started' }
  if (!(error instanceof FunctionsHttpError)) return { kind: 'error', message: GEMINI_DOWN, reason: 'busy' }

  const body = await errorBody(error)
  if (body.error === 'rate') return { kind: 'wait', seconds: body.retryAfter ?? 60 }
  if (body.error === 'already_running') return { kind: 'busy' }
  const reason = body.error ?? 'busy'
  return { kind: 'error', message: importFailureMessage(reason), reason }
}

// Limpieza: sin error visible.
export async function deleteImportJob(jobId: string): Promise<void> {
  await supabase.from('diet_import_jobs').delete().eq('id', jobId)
}

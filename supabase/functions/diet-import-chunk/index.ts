// Edge Function de la fase 14: lanza un trozo de la importación contra Gemini en segundo plano y guarda
// la respuesta en diet_import_chunks. La clave, el prompt y la respuesta nunca se registran.
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import {
  answerForFake,
  buildGeminiBody,
  canRun,
  classifyGemini,
  DEFAULTS,
  FAKE_MODEL,
  GEMINI_TIMEOUT_MS,
  householdModelCap,
  isLocalSupabaseUrl,
  JSON_SCHEMAS,
  isChunkKind,
  limitsFor,
  MAX_ATTEMPTS,
  outcomeOf,
  parseChunkRequest,
  pickModels,
  readEnv,
  saveWithFallback,
  type CallOutcome,
  type ChunkEnv,
  type ChunkKind,
  type GeminiOutcome,
} from '../_shared/gemini.ts'

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void }

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (status: number, body: Record<string, unknown> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const FAKE_DELAY_MS = 1000
const BUSY_RETRY_S = 20

type Chunk = {
  id: string
  household_id: string
  job_id: string
  kind: string
  week: number | null
  status: string
  attempts: number
  error: string | null
  updated_at: string
}
type Admin = SupabaseClient

const nowIso = () => new Date().toISOString()
const inSeconds = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString()

// Escritura del trozo con guarda: solo si sigue en `running` con el intento que marcó esta ejecución. Así una ejecución
// que se coló o que llega tarde (otra tomó el relevo) no pisa el estado de la vigente. Devuelve false si falla la escritura.
type Write = (patch: Record<string, unknown>) => Promise<boolean>
function guardedWriter(admin: Admin, chunkId: string, attempts: number): Write {
  return async (patch) => {
    const { error } = await admin
      .from('diet_import_chunks')
      .update({ ...patch, updated_at: nowIso() })
      .eq('id', chunkId)
      .eq('status', 'running')
      .eq('attempts', attempts)
    if (error) console.error('diet-import-chunk', { chunkId, step: 'save', reason: error.code })
    return !error
  }
}

// Reserva la llamada en el primer modelo con hueco. Devuelve el modelo o la razón de no poder.
async function claimModel(
  admin: Admin,
  chunk: Chunk,
  models: string[],
  env: ChunkEnv,
): Promise<{ model: string; callId: number | null } | { reason: string; waitS?: number }> {
  let last: { reason: string; waitS?: number } = { reason: 'daily' }
  for (const model of models) {
    const limits = limitsFor(model, env)
    const { data, error } = await admin.rpc('claim_gemini_call', {
      p_chunk: chunk.id,
      p_model: model,
      p_rpm: limits.rpm,
      p_rpd: limits.rpd,
      p_job_max: DEFAULTS.jobMax,
      p_household_daily: DEFAULTS.householdDaily,
      p_household_model_daily: householdModelCap(model, env),
    })
    if (error) return { reason: 'internal' }
    if (data?.ok) return { model, callId: typeof data.call_id === 'number' ? data.call_id : null }
    last = { reason: String(data?.reason), waitS: data?.wait_s }
    // Solo se prueba el siguiente modelo cuando este agotó su cupo diario (el del modelo o el de la casa en él).
    if (last.reason !== 'daily' && last.reason !== 'household_model_daily') return last
  }
  return last
}

type CallResult = { outcome: GeminiOutcome; httpStatus: number | null; durationMs: number }

async function callGemini(model: string, key: string, kind: ChunkKind, prompt: string, thinking: boolean, previousError: string | null): Promise<CallResult> {
  const started = Date.now()
  const done = (outcome: GeminiOutcome, httpStatus: number | null): CallResult => ({ outcome, httpStatus, durationMs: Date.now() - started })
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify(buildGeminiBody(prompt, JSON_SCHEMAS[kind], { thinking })),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    })
    return done(classifyGemini(response.status, await response.json().catch(() => null), previousError), response.status)
  } catch (error) {
    const name = (error as { name?: string }).name
    if (name === 'AbortError' || name === 'TimeoutError') return done({ kind: 'retry', error: 'timeout', retryAfterS: 0 }, null)
    return done({ kind: 'retry', error: 'busy', retryAfterS: BUSY_RETRY_S }, null)
  }
}

// Guarda el resultado del intento (sin contenido) para poder auditar tiempos y fallos.
async function recordCall(admin: Admin, callId: number | null, outcome: CallOutcome, durationMs: number, httpStatus: number | null) {
  if (callId === null) return
  const { error } = await admin
    .from('gemini_calls')
    .update({ outcome, duration_ms: durationMs, http_status: httpStatus })
    .eq('id', callId)
  if (error) console.error('diet-import-chunk', { step: 'record', reason: error.code })
}

async function runChunk(admin: Admin, chunk: Chunk, claim: { model: string; callId: number | null }, prompt: string, env: ChunkEnv, key: string) {
  const { model, callId } = claim
  const started = Date.now()
  const kind = chunk.kind as ChunkKind
  const attempts = chunk.attempts + 1
  const write = guardedWriter(admin, chunk.id, attempts)
  const save = (patch: Record<string, unknown>) => saveWithFallback(write, { model, ...patch })
  try {
    if (model === FAKE_MODEL) {
      await new Promise((resolve) => setTimeout(resolve, FAKE_DELAY_MS))
      await recordCall(admin, callId, 'ok', Date.now() - started, null)
      await save({ status: 'done', answer: answerForFake(kind), error: null })
      return
    }
    const { outcome, httpStatus, durationMs } = await callGemini(model, key, kind, prompt, model === env.model, chunk.error)
    await recordCall(admin, callId, outcomeOf(outcome), durationMs, httpStatus)
    if (outcome.kind === 'ok') {
      await save({ status: 'done', answer: outcome.text, error: null })
    } else if (outcome.kind === 'retry') {
      await save({
        status: attempts >= MAX_ATTEMPTS ? 'failed' : 'queued',
        error: outcome.error,
        retry_after: inSeconds(outcome.retryAfterS),
      })
    } else {
      await save({ status: 'failed', error: outcome.error })
    }
  } catch {
    console.error('diet-import-chunk', { chunkId: chunk.id, step: 'run', reason: 'internal' })
    await recordCall(admin, callId, 'internal', Date.now() - started, null)
    await write({ status: 'failed', error: 'internal' })
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  // GEMINI_FAKE solo vale contra el Supabase local: si el secreto llegara a la nube, se ignora.
  const fakeRequested = Deno.env.get('GEMINI_FAKE') === '1'
  const fake = fakeRequested && isLocalSupabaseUrl(url)
  if (fakeRequested && !fake) console.error('diet-import-chunk', { step: 'config', reason: 'fake_ignored' })
  const key = Deno.env.get('GEMINI_API_KEY') ?? ''
  if (!fake && key === '') return reply(503, { error: 'not_configured' })

  const parsed = parseChunkRequest(await req.json().catch(() => null))
  if (!parsed.ok) return reply(400, { error: parsed.error })

  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  // RLS decide: un trozo de otra casa no se ve.
  const { data: chunk } = await user
    .from('diet_import_chunks')
    .select('id, household_id, job_id, kind, week, status, attempts, error, updated_at')
    .eq('id', parsed.chunkId)
    .maybeSingle<Chunk>()
  if (!chunk || !isChunkKind(chunk.kind)) return reply(404, { error: 'not_found' })

  const verdict = canRun(chunk, new Date())
  if (verdict !== 'ok') return reply(409, { error: verdict })

  const env: ChunkEnv = readEnv((name) => Deno.env.get(name))
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')

  // Primero se marca `running` (update condicional: solo una ejecución lo consigue) y después se reserva el cupo,
  // para que dos peticiones al mismo trozo no gasten dos llamadas.
  const attempts = chunk.attempts + 1
  const { data: marked } = await admin
    .from('diet_import_chunks')
    .update({ status: 'running', attempts, error: null, retry_after: null, updated_at: nowIso() })
    .eq('id', chunk.id)
    .eq('status', chunk.status)
    .eq('attempts', chunk.attempts)
    .select('id')
  if (!marked || marked.length === 0) return reply(409, { error: 'already_running' })

  const write = guardedWriter(admin, chunk.id, attempts)
  const claim = await claimModel(admin, chunk, fake ? [FAKE_MODEL] : pickModels(chunk, env), env)

  if (!('model' in claim)) {
    // No se llegó a llamar a Gemini: el intento no cuenta y el trozo vuelve a su estado, con la guarda de estado.
    const back = { attempts: chunk.attempts }
    if (claim.reason === 'internal') {
      await write({ ...back, status: chunk.status, error: chunk.error })
      return reply(500, { error: 'internal' })
    }
    if (claim.reason === 'rate') {
      const wait = claim.waitS ?? 60
      await write({ ...back, status: 'queued', error: 'rate', retry_after: inSeconds(wait) })
      return reply(429, { error: 'rate', retryAfter: wait })
    }
    await write({ ...back, status: 'failed', error: claim.reason })
    return reply(429, { error: claim.reason })
  }

  EdgeRuntime.waitUntil(runChunk(admin, chunk, claim, parsed.prompt, env, key))
  return reply(202, { status: 'running' })
})

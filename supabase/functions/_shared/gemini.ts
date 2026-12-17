// Lógica pura de la Edge Function diet-import-chunk (sin Deno, jsr: ni npm: para poder testearla con Vitest).
import { CHUNK_KINDS, type ChunkKind } from './dietJsonSchemas.ts'
import { MAX_PROMPT_CHARS, STALE_RUNNING_MS } from './limits.ts'

export { answerForFake } from './fakeAnswers.ts'
export { CHUNK_KINDS, JSON_SCHEMAS, type ChunkKind } from './dietJsonSchemas.ts'

export { MAX_PROMPT_CHARS, STALE_RUNNING_MS }
export const GEMINI_TIMEOUT_MS = 135_000
export const MAX_ATTEMPTS = 4
export const BUSY_RETRY_S = 20
export const RATE_RETRY_S = 60
export const FAKE_MODEL = 'fake'
// Modelo falso: límites altos para que el E2E nunca los toque.
export const FAKE_LIMITS = { rpm: 1000, rpd: 100_000 }

export const DEFAULTS = {
  model: 'gemini-3.8-flash',
  rpm: 5,
  rpd: 20,
  // Reserva de fijas y semanas, y modelo de recetas: 3.6 Flash, con límites sin confirmar (conservadores).
  fallback: 'gemini-3.6-flash',
  fallbackRpm: 5,
  fallbackRpd: 20,
  recipesModel: 'gemini-3.6-flash',
  recipesRpm: 5,
  recipesRpd: 20,
  outlineModel: 'gemini-3.5-flash-lite',
  outlineRpm: 15,
  outlineRpd: 500,
  jobMax: 24,
  householdDaily: 30,
  // Una casa no puede gastar más de esta parte del cupo diario de un modelo (si no se fija GEMINI_HOUSEHOLD_MODEL_DAILY).
  householdModelShare: 0.5,
}

export type Limits = { rpm: number; rpd: number }
// Modelo por tipo de trozo. `limits` tiene un solo par RPM/RPD por nombre de modelo, lo use un tipo de trozo o varios.
export type ChunkEnv = {
  model: string // fijas y semanas; reserva del índice y de las recetas
  fallback: string // reserva de fijas y semanas
  outlineModel: string // índice
  recipesModel: string // recetas
  limits: Record<string, Limits>
  householdModelDaily: number | null // tope fijo por casa y modelo; null = la mitad del RPD del modelo
}

const positiveInt = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

// Lee la configuración de los secretos de la función; `get` es Deno.env.get en la función y un objeto en los tests.
// Si un mismo modelo aparece en varias variables, manda el par RPM/RPD de la primera (principal, reserva, recetas, índice).
export function readEnv(get: (name: string) => string | undefined): ChunkEnv {
  const role = (prefix: string, modelDefault: string, rpm: number, rpd: number) => ({
    name: get(`${prefix}_MODEL`) || modelDefault,
    limits: { rpm: positiveInt(get(`${prefix}_RPM`), rpm), rpd: positiveInt(get(`${prefix}_RPD`), rpd) },
  })
  const primary = role('GEMINI', DEFAULTS.model, DEFAULTS.rpm, DEFAULTS.rpd)
  const fallback = role('GEMINI_FALLBACK', DEFAULTS.fallback, DEFAULTS.fallbackRpm, DEFAULTS.fallbackRpd)
  const recipes = role('GEMINI_RECIPES', DEFAULTS.recipesModel, DEFAULTS.recipesRpm, DEFAULTS.recipesRpd)
  const outline = role('GEMINI_OUTLINE', DEFAULTS.outlineModel, DEFAULTS.outlineRpm, DEFAULTS.outlineRpd)
  const limits: Record<string, Limits> = {}
  for (const item of [primary, fallback, recipes, outline]) limits[item.name] ??= item.limits
  const fixedCap = positiveInt(get('GEMINI_HOUSEHOLD_MODEL_DAILY'), 0)
  return {
    model: primary.name,
    fallback: fallback.name,
    outlineModel: outline.name,
    recipesModel: recipes.name,
    limits,
    householdModelDaily: fixedCap > 0 ? fixedCap : null,
  }
}

// Llamadas por día que puede gastar una casa en un modelo: así una casa sola no agota el cupo de todas.
export function householdModelCap(model: string, env: ChunkEnv): number {
  if (env.householdModelDaily !== null) return env.householdModelDaily
  return Math.max(1, Math.floor(limitsFor(model, env).rpd * DEFAULTS.householdModelShare))
}

// El modo falso solo vale contra el Supabase local; si el secreto GEMINI_FAKE llega a la nube, se ignora.
const LOCAL_HOSTS = ['kong', 'localhost', '127.0.0.1']
export function isLocalSupabaseUrl(url: string): boolean {
  try {
    return LOCAL_HOSTS.includes(new URL(url).hostname)
  } catch {
    return false
  }
}

// Guarda el resultado de un trozo; si la escritura con la respuesta falla (p. ej. por tamaño), intenta dejarlo en
// `failed/internal` para que el cliente no espere para siempre a un trozo `running`.
export async function saveWithFallback(
  write: (patch: Record<string, unknown>) => Promise<boolean>,
  patch: Record<string, unknown>,
): Promise<boolean> {
  if (await write(patch)) return true
  return write({ status: 'failed', error: 'internal', answer: null })
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function parseChunkRequest(
  body: unknown,
): { ok: true; chunkId: string; prompt: string } | { ok: false; error: 'bad_request' } {
  if (body === null || typeof body !== 'object') return { ok: false, error: 'bad_request' }
  const { chunkId, prompt } = body as Record<string, unknown>
  if (typeof chunkId !== 'string' || !UUID.test(chunkId)) return { ok: false, error: 'bad_request' }
  if (typeof prompt !== 'string' || prompt.length === 0 || prompt.length > MAX_PROMPT_CHARS) {
    return { ok: false, error: 'bad_request' }
  }
  return { ok: true, chunkId, prompt }
}

export type ChunkState = { status: string; attempts: number; updated_at: string }

// `done` y `failed` también se pueden lanzar: el reintento de corrección vuelve a pedir un trozo ya hecho.
export function canRun(chunk: ChunkState, now: Date): 'ok' | 'already_running' | 'too_many_attempts' {
  if (chunk.status === 'running' && now.getTime() - new Date(chunk.updated_at).getTime() <= STALE_RUNNING_MS) {
    return 'already_running'
  }
  if (chunk.attempts >= MAX_ATTEMPTS) return 'too_many_attempts'
  return 'ok'
}

// Modelos por tipo de trozo, en orden: índice → índice, principal, reserva; fijas y semanas → principal, reserva;
// recetas → modelo de recetas, principal; alimentos → modelo del índice, reserva.
function chainFor(kind: string, env: ChunkEnv): string[] {
  if (kind === 'outline') return [env.outlineModel, env.model, env.fallback]
  if (kind === 'dishes') return [env.recipesModel, env.model]
  if (kind === 'foods') return [env.outlineModel, env.fallback]
  return [env.model, env.fallback]
}

export function pickModels(chunk: { kind: string; attempts: number; error: string | null }, env: ChunkEnv): string[] {
  const unique = (models: string[]) => models.filter((model, index) => models.indexOf(model) === index)
  const [first, ...rest] = chainFor(chunk.kind, env)
  // El índice repite en su modelo si la respuesta no validó (error null: la llamada fue bien); un fallo de la API
  // sigue la cadena como el resto.
  if (chunk.kind === 'outline' && (chunk.attempts === 0 || (chunk.error === null && chunk.attempts < 3))) {
    return unique([first, rest[0]])
  }
  const chain = chunk.kind === 'outline' ? rest : [first, ...rest]
  // Desde el 3.er intento o tras timeout/cuota diaria/modelo inexistente/respuesta cortada, se salta el primero de la cadena.
  const skipFirst = chunk.attempts >= 2 || ['timeout', 'daily', 'not_found', 'too_long'].includes(chunk.error ?? '')
  const picks = unique(skipFirst ? chain.slice(1) : chain)
  return picks.length > 0 ? picks : unique(chain)
}

// Prudente con un modelo sin configurar: el par del plan gratuito más bajo.
const UNKNOWN_LIMITS: Limits = { rpm: 5, rpd: 20 }

export function limitsFor(model: string, env: ChunkEnv): Limits {
  if (model === FAKE_MODEL) return FAKE_LIMITS
  return env.limits[model] ?? UNKNOWN_LIMITS
}

export function buildGeminiBody(prompt: string, schema: object, options: { thinking: boolean }) {
  return {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: schema,
      temperature: 0.2,
      ...(options.thinking ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
    },
  }
}

export type GeminiOutcome =
  | { kind: 'ok'; text: string }
  | { kind: 'retry'; error: 'busy' | 'rate' | 'daily' | 'timeout' | 'not_found' | 'too_long'; retryAfterS: number }
  | { kind: 'fail'; error: 'bad_request' | 'empty' | 'blocked' | 'too_long' | 'not_configured' }

type Json = Record<string, unknown>
const asRecord = (value: unknown): Json => (value !== null && typeof value === 'object' ? (value as Json) : {})

function candidateText(json: Json): { text: string; finish: string } {
  const candidate = asRecord((Array.isArray(json.candidates) ? json.candidates : [])[0])
  const parts = asRecord(candidate.content).parts
  const text = (Array.isArray(parts) ? parts : [])
    .map((part) => asRecord(part).text)
    .filter((piece): piece is string => typeof piece === 'string')
    .join('')
  return { text, finish: typeof candidate.finishReason === 'string' ? candidate.finishReason : '' }
}

function rateDetails(json: Json): { daily: boolean; retryS: number } {
  const details = asRecord(json.error).details
  let daily = false
  let retryS = RATE_RETRY_S
  for (const detail of Array.isArray(details) ? details : []) {
    const entry = asRecord(detail)
    const violations = Array.isArray(entry.violations) ? entry.violations : []
    for (const violation of violations) {
      if (String(asRecord(violation).quotaId ?? '').includes('PerDay')) daily = true
    }
    const match = /^(\d+(?:\.\d+)?)s$/.exec(String(entry.retryDelay ?? ''))
    if (match) retryS = Math.ceil(Number(match[1]))
  }
  return { daily, retryS }
}

// `previousError` es el error del intento anterior del trozo: un segundo corte por longitud ya no se reintenta.
export function classifyGemini(status: number, body: unknown, previousError: string | null = null): GeminiOutcome {
  const json = asRecord(body)
  if (status === 200) {
    const { text, finish } = candidateText(json)
    if (finish === 'SAFETY') return { kind: 'fail', error: 'blocked' }
    if (finish === 'MAX_TOKENS') {
      return previousError === 'too_long' ? { kind: 'fail', error: 'too_long' } : { kind: 'retry', error: 'too_long', retryAfterS: 0 }
    }
    return text.trim() === '' ? { kind: 'fail', error: 'empty' } : { kind: 'ok', text }
  }
  if (status === 429) {
    const { daily, retryS } = rateDetails(json)
    return daily
      ? { kind: 'retry', error: 'daily', retryAfterS: 0 }
      : { kind: 'retry', error: 'rate', retryAfterS: retryS }
  }
  if (status === 404) return { kind: 'retry', error: 'not_found', retryAfterS: 0 }
  if (status === 401 || status === 403) return { kind: 'fail', error: 'not_configured' }
  if (status === 500 || status === 503 || status === 504) return { kind: 'retry', error: 'busy', retryAfterS: BUSY_RETRY_S }
  return { kind: 'fail', error: 'bad_request' }
}

// Qué se guarda en gemini_calls.outcome para cada resultado de la llamada.
export type CallOutcome = 'ok' | 'busy' | 'rate' | 'daily' | 'timeout' | 'bad_request' | 'empty' | 'blocked' | 'internal' | 'not_found' | 'not_configured' | 'too_long'
export const outcomeOf = (outcome: GeminiOutcome): CallOutcome => (outcome.kind === 'ok' ? 'ok' : outcome.error)

export const isChunkKind = (value: unknown): value is ChunkKind =>
  typeof value === 'string' && (CHUNK_KINDS as readonly string[]).includes(value)

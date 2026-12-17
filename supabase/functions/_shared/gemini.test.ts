import { MAIN_KIND_FROM_JSON } from '../../../src/lib/mainKinds'
import { describe, expect, it, vi } from 'vitest'
import { JSON_SCHEMAS } from './dietJsonSchemas.ts'
import { answerForFake } from './fakeAnswers.ts'
import {
  buildGeminiBody,
  canRun,
  classifyGemini,
  DEFAULTS,
  GEMINI_TIMEOUT_MS,
  householdModelCap,
  isLocalSupabaseUrl,
  outcomeOf,
  readEnv,
  STALE_RUNNING_MS,
  FAKE_LIMITS,
  FAKE_MODEL,
  isChunkKind,
  limitsFor,
  MAX_ATTEMPTS,
  MAX_PROMPT_CHARS,
  parseChunkRequest,
  pickModels,
  saveWithFallback,
} from './gemini.ts'

const ID = '0b9c5e2e-6f3a-4a8e-9d57-0a1f2b3c4d5e'
const ENV = {
  model: 'principal',
  fallback: 'reserva',
  outlineModel: 'indice',
  recipesModel: 'recetas',
  limits: {
    principal: { rpm: 5, rpd: 20 },
    reserva: { rpm: 7, rpd: 70 },
    indice: { rpm: 15, rpd: 500 },
    recetas: { rpm: 6, rpd: 30 },
  },
  householdModelDaily: null,
}
const NOW = new Date('2026-11-11T12:00:00Z')

describe('parseChunkRequest', () => {
  it('acepta un id y un prompt válidos', () => {
    expect(parseChunkRequest({ chunkId: ID, prompt: 'hola' })).toEqual({ ok: true, chunkId: ID, prompt: 'hola' })
  })

  it.each([
    ['null', null],
    ['id que no es uuid', { chunkId: 'x', prompt: 'hola' }],
    ['sin prompt', { chunkId: ID }],
    ['prompt vacío', { chunkId: ID, prompt: '' }],
    ['prompt enorme', { chunkId: ID, prompt: 'a'.repeat(MAX_PROMPT_CHARS + 1) }],
  ])('rechaza %s', (_name, body) => {
    expect(parseChunkRequest(body)).toEqual({ ok: false, error: 'bad_request' })
  })
})

describe('canRun', () => {
  const at = (secondsAgo: number) => new Date(NOW.getTime() - secondsAgo * 1000).toISOString()

  it('un trozo en marcha hace poco no se relanza', () => {
    expect(canRun({ status: 'running', attempts: 1, updated_at: at(10) }, NOW)).toBe('already_running')
  })
  it('un trozo en marcha hace más de 145 s se puede relanzar', () => {
    expect(canRun({ status: 'running', attempts: 1, updated_at: at(200) }, NOW)).toBe('ok')
  })
  it('un trozo hecho se puede relanzar (corrección)', () => {
    expect(canRun({ status: 'done', attempts: 1, updated_at: at(10) }, NOW)).toBe('ok')
  })
  it('no pasa del máximo de intentos', () => {
    expect(canRun({ status: 'queued', attempts: MAX_ATTEMPTS, updated_at: at(10) }, NOW)).toBe('too_many_attempts')
  })
})

describe('pickModels y limitsFor', () => {
  const chunk = (kind: string, attempts: number, error: string | null = null) => ({ kind, attempts, error })

  it('fijas y semanas: principal y reserva', () => {
    expect(pickModels(chunk('fixed', 0), ENV)).toEqual(['principal', 'reserva'])
    expect(pickModels(chunk('week', 1, 'busy'), ENV)).toEqual(['principal', 'reserva'])
  })
  it.each([
    ['fixed', ['reserva']],
    ['dishes', ['principal']],
    ['outline', ['reserva']],
  ])('%s: tras timeout, cuota diaria o 2 intentos se salta el primero', (kind, expected) => {
    expect(pickModels(chunk(kind, 1, 'timeout'), ENV)).toEqual(expected)
    expect(pickModels(chunk(kind, 1, 'daily'), ENV)).toEqual(expected)
    expect(pickModels(chunk(kind, 2, 'busy'), ENV)).toEqual(expected)
  })
  it('recetas: su modelo y luego el principal', () => {
    expect(pickModels(chunk('dishes', 0), ENV)).toEqual(['recetas', 'principal'])
    expect(pickModels(chunk('dishes', 1, 'busy'), ENV)).toEqual(['recetas', 'principal'])
  })
  it('alimentos (foods): el modelo del índice y la reserva, sin gastar el principal', () => {
    expect(pickModels(chunk('foods', 0), ENV)).toEqual(['indice', 'reserva'])
    expect(pickModels(chunk('foods', 1, 'timeout'), ENV)).toEqual(['reserva'])
  })
  it('el índice empieza en su modelo, repite si la respuesta no validó y si falla la API sigue la cadena', () => {
    expect(pickModels(chunk('outline', 0), ENV)).toEqual(['indice', 'principal'])
    expect(pickModels(chunk('outline', 1), ENV)).toEqual(['indice', 'principal'])
    expect(pickModels(chunk('outline', 3), ENV)).toEqual(['reserva'])
    expect(pickModels(chunk('outline', 1, 'busy'), ENV)).toEqual(['principal', 'reserva'])
  })
  it('sin repetir modelos si coinciden', () => {
    expect(pickModels(chunk('outline', 0), { ...ENV, outlineModel: 'principal' })).toEqual(['principal'])
    expect(pickModels(chunk('dishes', 2, 'busy'), { ...ENV, model: 'recetas' })).toEqual(['recetas'])
  })
  it('cada modelo tiene sus límites y el desconocido va con los más bajos', () => {
    expect(limitsFor('principal', ENV)).toEqual({ rpm: 5, rpd: 20 })
    expect(limitsFor('reserva', ENV)).toEqual({ rpm: 7, rpd: 70 })
    expect(limitsFor('indice', ENV)).toEqual({ rpm: 15, rpd: 500 })
    expect(limitsFor('recetas', ENV)).toEqual({ rpm: 6, rpd: 30 })
    expect(limitsFor('otro', ENV)).toEqual({ rpm: 5, rpd: 20 })
    expect(limitsFor(FAKE_MODEL, ENV)).toEqual(FAKE_LIMITS)
  })
})

describe('readEnv', () => {
  it('sin secretos usa los valores por defecto', () => {
    const env = readEnv(() => undefined)
    expect(env).toMatchObject({
      model: DEFAULTS.model,
      fallback: 'gemini-3.6-flash',
      recipesModel: 'gemini-3.6-flash',
      outlineModel: DEFAULTS.outlineModel,
    })
    expect(env.limits[DEFAULTS.model]).toEqual({ rpm: DEFAULTS.rpm, rpd: DEFAULTS.rpd })
    expect(env.limits['gemini-3.6-flash']).toEqual({ rpm: 5, rpd: 20 })
    expect(env.limits[DEFAULTS.outlineModel]).toEqual({ rpm: DEFAULTS.outlineRpm, rpd: DEFAULTS.outlineRpd })
    expect(Object.keys(env.limits)).toHaveLength(3)
  })
  it('lee los modelos y límites configurados e ignora los inválidos', () => {
    const values: Record<string, string> = {
      GEMINI_RECIPES_MODEL: 'recetas-x',
      GEMINI_RECIPES_RPM: '9',
      GEMINI_RECIPES_RPD: '90',
      GEMINI_RPM: 'abc',
      GEMINI_OUTLINE_MODEL: 'otro',
    }
    const env = readEnv((name) => values[name])
    expect(env.recipesModel).toBe('recetas-x')
    expect(env.limits['recetas-x']).toEqual({ rpm: 9, rpd: 90 })
    expect(env.limits[DEFAULTS.model].rpm).toBe(DEFAULTS.rpm)
    expect(env.outlineModel).toBe('otro')
  })
  it('un modelo en dos variables cuenta con un solo par de límites (el de la primera)', () => {
    const values: Record<string, string> = { GEMINI_FALLBACK_RPM: '3', GEMINI_RECIPES_RPM: '8' }
    const env = readEnv((name) => values[name])
    expect(env.limits['gemini-3.6-flash'].rpm).toBe(3)
  })
  it('el tope por trabajo es 24 y los plazos son 135 s y 145 s', () => {
    expect(DEFAULTS.jobMax).toBe(24)
    expect(GEMINI_TIMEOUT_MS).toBe(135_000)
    expect(STALE_RUNNING_MS).toBe(145_000)
  })
})

describe('outcomeOf', () => {
  it('traduce cada resultado a lo que se guarda en gemini_calls', () => {
    expect(outcomeOf({ kind: 'ok', text: 'x' })).toBe('ok')
    expect(outcomeOf({ kind: 'retry', error: 'timeout', retryAfterS: 0 })).toBe('timeout')
    expect(outcomeOf({ kind: 'fail', error: 'blocked' })).toBe('blocked')
  })
})

describe('buildGeminiBody', () => {
  it('pide JSON con el esquema y razonamiento bajo', () => {
    const body = buildGeminiBody('p', { type: 'object' }, { thinking: true })
    expect(body.contents[0].parts[0].text).toBe('p')
    expect(body.generationConfig).toMatchObject({
      responseMimeType: 'application/json',
      responseJsonSchema: { type: 'object' },
      thinkingConfig: { thinkingLevel: 'low' },
    })
  })
  it('sin razonamiento no manda thinkingConfig', () => {
    expect(buildGeminiBody('p', {}, { thinking: false }).generationConfig).not.toHaveProperty('thinkingConfig')
  })
})

describe('classifyGemini', () => {
  const okBody = (text: string, finishReason = 'STOP') => ({
    candidates: [{ content: { parts: [{ text }] }, finishReason }],
  })

  it('200 con texto → ok', () => {
    expect(classifyGemini(200, okBody('{"a":1}'))).toEqual({ kind: 'ok', text: '{"a":1}' })
  })
  it('200 vacío → empty', () => {
    expect(classifyGemini(200, okBody('  '))).toEqual({ kind: 'fail', error: 'empty' })
    expect(classifyGemini(200, {})).toEqual({ kind: 'fail', error: 'empty' })
  })
  it('MAX_TOKENS → un reintento en otro modelo y, si vuelve a cortarse, too_long', () => {
    expect(classifyGemini(200, okBody('{', 'MAX_TOKENS'))).toEqual({ kind: 'retry', error: 'too_long', retryAfterS: 0 })
    expect(classifyGemini(200, okBody('{', 'MAX_TOKENS'), 'too_long')).toEqual({ kind: 'fail', error: 'too_long' })
    expect(classifyGemini(200, okBody('{', 'MAX_TOKENS'), 'busy')).toEqual({ kind: 'retry', error: 'too_long', retryAfterS: 0 })
  })
  it('SAFETY → bloqueado', () => {
    expect(classifyGemini(200, okBody('x', 'SAFETY'))).toEqual({ kind: 'fail', error: 'blocked' })
  })
  it('429 con RetryInfo → espera lo que dice', () => {
    const body = { error: { details: [{ retryDelay: '23s' }] } }
    expect(classifyGemini(429, body)).toEqual({ kind: 'retry', error: 'rate', retryAfterS: 23 })
  })
  it('429 sin detalles → 60 s', () => {
    expect(classifyGemini(429, null)).toEqual({ kind: 'retry', error: 'rate', retryAfterS: 60 })
  })
  it('429 de cuota diaria', () => {
    const body = { error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } }
    expect(classifyGemini(429, body)).toEqual({ kind: 'retry', error: 'daily', retryAfterS: 0 })
  })
  it.each([500, 503, 504])('%i → saturado, reintentar en 20 s', (status) => {
    expect(classifyGemini(status, {})).toEqual({ kind: 'retry', error: 'busy', retryAfterS: 20 })
  })
  it('404 (modelo inexistente) → reintento en el siguiente modelo', () => {
    expect(classifyGemini(404, {})).toEqual({ kind: 'retry', error: 'not_found', retryAfterS: 0 })
  })
  it.each([401, 403])('%i (clave mala) → no configurado', (status) => {
    expect(classifyGemini(status, {})).toEqual({ kind: 'fail', error: 'not_configured' })
  })
  it('400 → petición mala', () => {
    expect(classifyGemini(400, {})).toEqual({ kind: 'fail', error: 'bad_request' })
  })
})

describe('esquemas y respuestas falsas', () => {
  it('hay un esquema y una respuesta por tipo de trozo', () => {
    for (const kind of ['outline', 'fixed', 'week', 'dishes', 'foods'] as const) {
      expect(JSON_SCHEMAS[kind]).toMatchObject({ type: 'object' })
      expect(() => JSON.parse(answerForFake(kind))).not.toThrow()
      expect(isChunkKind(kind)).toBe(true)
    }
    expect(isChunkKind('otro')).toBe(false)
  })
})

describe('pickModels tras un fallo de modelo', () => {
  it.each(['not_found', 'too_long'])('tras %s se salta el primer modelo de la cadena', (error) => {
    expect(pickModels({ kind: 'fixed', attempts: 1, error }, ENV)).toEqual(['reserva'])
  })
})

describe('householdModelCap', () => {
  it('por defecto es la mitad del RPD del modelo (mínimo 1)', () => {
    expect(householdModelCap('principal', ENV)).toBe(10)
    expect(householdModelCap('reserva', ENV)).toBe(35)
    expect(householdModelCap('otro', ENV)).toBe(10)
    expect(householdModelCap('x', { ...ENV, limits: { x: { rpm: 1, rpd: 1 } } })).toBe(1)
  })
  it('GEMINI_HOUSEHOLD_MODEL_DAILY lo fija', () => {
    const env = readEnv((name) => ({ GEMINI_HOUSEHOLD_MODEL_DAILY: '3' })[name])
    expect(env.householdModelDaily).toBe(3)
    expect(householdModelCap('principal', env)).toBe(3)
    expect(readEnv(() => undefined).householdModelDaily).toBeNull()
  })
})

describe('isLocalSupabaseUrl', () => {
  it.each(['http://kong:8000', 'http://localhost:56321', 'http://127.0.0.1:56321'])('%s es local', (url) => {
    expect(isLocalSupabaseUrl(url)).toBe(true)
  })
  it.each(['https://abc.supabase.co', 'https://localhost.evil.com', 'http://kong.example.com', '', 'no es una url'])('%s no es local', (url) => {
    expect(isLocalSupabaseUrl(url)).toBe(false)
  })
})

describe('saveWithFallback', () => {
  it('si la escritura va bien, no hay segundo intento', async () => {
    const write = vi.fn().mockResolvedValue(true)
    expect(await saveWithFallback(write, { status: 'done', answer: 'x' })).toBe(true)
    expect(write).toHaveBeenCalledTimes(1)
  })
  it('si falla la escritura con la respuesta, deja el trozo en failed/internal', async () => {
    const write = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    expect(await saveWithFallback(write, { status: 'done', answer: 'x'.repeat(10) })).toBe(true)
    expect(write).toHaveBeenLastCalledWith({ status: 'failed', error: 'internal', answer: null })
  })
  it('si tampoco se puede dejar en failed, devuelve false', async () => {
    expect(await saveWithFallback(async () => false, { status: 'done' })).toBe(false)
  })
})

describe('JSON_SCHEMAS: alternativas y conservación', () => {
  type Node = { properties: Record<string, Node>; items: Node; required?: string[]; enum?: string[] }
  const week = JSON_SCHEMAS.week as unknown as Node
  const foods = JSON_SCHEMAS.foods as unknown as Node

  it('cada elemento admite alternativas con su plato o alimento, cantidad y unidad (sin anidar)', () => {
    const element = week.properties.comidas.items.properties.opciones.items.properties.elementos.items
    expect(Object.keys(element.properties.alternativas.items.properties)).toEqual(['plato', 'alimento', 'cantidad', 'unidad'])
  })

  it('cada alimento nuevo puede proponer su conservación', () => {
    const food = foods.properties.alimentos_nuevos.items
    expect(food.properties.conservacion.enum).toEqual(['se_congela', 'aguanta', 'semanal'])
    expect(food.required).not.toContain('conservacion')
  })

  it('cada alimento nuevo puede proponer su tipo de ración, sin que sea obligatorio', () => {
    const food = foods.properties.alimentos_nuevos.items
    expect(food.properties.tipo_principal.enum).toEqual(Object.keys(MAIN_KIND_FROM_JSON))
    expect(food.required).not.toContain('tipo_principal')
  })
})

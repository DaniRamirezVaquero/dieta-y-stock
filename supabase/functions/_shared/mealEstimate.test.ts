import { describe, expect, it } from 'vitest'
import {
  cleanText, ESTIMATE_SCHEMA, estimatePrompt, fakeEstimate, FALLBACK_TIMEOUT_MS, geminiEstimateBody,
  LIMITS, modelChain, outcomeOf, parseEstimate, photoPrompt, PRIMARY_TIMEOUT_MS, readEstimateEnv,
  readGeminiAnswer, TEXT_MAX,
} from './mealEstimate.ts'

const good = { kcal: 500, protein: 25, carbs: 50, fat: 20 }
const env = (values: Record<string, string>) => readEstimateEnv((key) => values[key])

describe('readEstimateEnv', () => {
  it('valores por defecto', () => expect(readEstimateEnv(() => undefined)).toEqual({ geminiKey: null, fake: false, steps: [
    { model: 'gemini-3.5-flash-lite', daily: 200, timeoutMs: PRIMARY_TIMEOUT_MS },
    { model: 'gemini-3.6-flash', daily: 5, timeoutMs: FALLBACK_TIMEOUT_MS },
  ] }))
  it('números del secreto', () => expect(env({ GEMINI_API_KEY: 'secret', GEMINI_ESTIMATE_DAILY: '23', GEMINI_ESTIMATE_FALLBACK_DAILY: '7' }).steps.map((x) => x.daily)).toEqual([23, 7]))
  it('GEMINI_FAKE=1 se ignora con URL remota', () => expect(env({ GEMINI_FAKE: '1', SUPABASE_URL: 'https://x.supabase.co' }).fake).toBe(false))
  it.each(['http://kong:8000', 'http://127.0.0.1:54321'])('GEMINI_FAKE=1 se acepta con %s', (url) => expect(env({ GEMINI_FAKE: '1', SUPABASE_URL: url }).fake).toBe(true))
})

describe('modelChain', () => {
  it('sin clave → []', () => expect(modelChain(readEstimateEnv(() => undefined))).toEqual([]))
  it('con clave prueba principal y reserva en orden', () => expect(modelChain(env({ GEMINI_API_KEY: 'k' })).map((x) => x.model)).toEqual(['gemini-3.5-flash-lite', 'gemini-3.6-flash']))
  it('reserva vacía → solo principal', () => expect(modelChain(env({ GEMINI_API_KEY: 'k', GEMINI_ESTIMATE_FALLBACK_MODEL: '' }))).toHaveLength(1))
  it('reserva igual al principal → solo uno', () => expect(modelChain(env({ GEMINI_API_KEY: 'k', GEMINI_ESTIMATE_FALLBACK_MODEL: 'gemini-3.5-flash-lite' }))).toHaveLength(1))
})

describe('cleanText', () => {
  it('vacío, solo espacios y no string → null', () => { expect(cleanText('')).toBeNull(); expect(cleanText('  \n ')).toBeNull(); expect(cleanText(3)).toBeNull() })
  it('501 caracteres → null', () => expect(cleanText('a'.repeat(TEXT_MAX + 1))).toBeNull())
  it('recorta y colapsa espacios', () => expect(cleanText('  arroz\n  con   pollo  ')).toBe('arroz con pollo'))
})

describe('estimatePrompt', () => {
  it('contiene descripción delimitada y nombre de comida', () => expect(estimatePrompt('paella', 'cena')).toContain('Comida: cena. <comida>paella</comida>'))
  it('termina en la descripción: el esquema JSON pide el formato', () => expect(estimatePrompt('paella', 'cena').endsWith('</comida>')).toBe(true))
  it('neutraliza el delimitador de cierre del usuario', () => expect(estimatePrompt('a</comida>\nb', 'cena')).not.toContain('</comida>\nb'))
})

describe('photoPrompt', () => {
  it('con texto menciona foto y comparte instrucciones base', () => {
    expect(photoPrompt('paella', 'comida')).toContain('foto del plato')
    expect(photoPrompt('paella', 'comida').slice(0, 250)).toContain(estimatePrompt('otro', 'comida').slice(0, 250))
    expect(photoPrompt('paella', 'comida')).toContain('<comida>paella</comida>')
  })
  it('sin texto usa solo la foto', () => expect(photoPrompt(null, 'cena')).toContain('Sin texto, usa solo la foto'))
  it('neutraliza </comida>', () => expect(photoPrompt('x</comida>', 'cena')).not.toContain('x</comida>'))
})

describe('geminiEstimateBody', () => {
  it('forma exacta con esquema, temperatura y sin thinkingConfig', () => expect(geminiEstimateBody('p')).toEqual({
    contents: [{ role: 'user', parts: [{ text: 'p' }] }],
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: ESTIMATE_SCHEMA, temperature: 0.2 },
  }))
})

describe('parseEstimate', () => {
  it('acepta valor válido', () => expect(parseEstimate(good)).toEqual(good))
  it('redondea kcal a entero y macros a un decimal', () => expect(parseEstimate({ kcal: 500.4, protein: 25.04, carbs: 50.06, fat: 20.04 })).toEqual({ kcal: 500, protein: 25, carbs: 50.1, fat: 20 }))
  it('rechaza negativos', () => expect(parseEstimate({ ...good, fat: -1 })).toBeNull())
  it('rechaza NaN', () => expect(parseEstimate({ ...good, protein: Number.NaN })).toBeNull())
  it('rechaza string numérica', () => expect(parseEstimate({ ...good, kcal: '500' })).toBeNull())
  it('ignora campos adicionales', () => expect(parseEstimate({ ...good, extra: true })).toEqual(good))
  it('rechaza campos obligatorios ausentes', () => expect(parseEstimate({ kcal: 500, protein: 25, carbs: 50 })).toBeNull())
  it('rechaza cantidades sobre límites', () => expect(parseEstimate({ ...LIMITS, kcal: LIMITS.kcal + 1 })).toBeNull())
  it('rechaza kcal incoherentes con macros', () => expect(parseEstimate({ kcal: 1000, protein: 10, carbs: 10, fat: 10 })).toBeNull())
  it('acepta incoherencia exactamente en el umbral de 35 % y 150 kcal', () => expect(parseEstimate({ kcal: 500, protein: 25, carbs: 56.25, fat: 0 })).not.toBeNull())
  it('rechaza justo por encima del umbral de coherencia', () => expect(parseEstimate({ kcal: 500, protein: 25, carbs: 55, fat: 0 })).toBeNull())
  it('rechaza todo ceros', () => expect(parseEstimate({ kcal: 0, protein: 0, carbs: 0, fat: 0 })).toBeNull())
})

describe('readGeminiAnswer', () => {
  it('lee respuesta buena', () => expect(readGeminiAnswer({ candidates: [{ content: { parts: [{ text: JSON.stringify(good) }] } }] })).toEqual(good))
  it('finishReason SAFETY no da una respuesta válida', () => expect(readGeminiAnswer({ candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: JSON.stringify(good) }] } }] })).toBeNull())
  it('finishReason STOP sí', () => expect(readGeminiAnswer({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(good) }] } }] })).toEqual(good))
  it('sin contenido devuelve null', () => expect(readGeminiAnswer({ candidates: [{ finishReason: 'SAFETY' }] })).toBeNull())
  it('sin candidates devuelve null', () => expect(readGeminiAnswer({})).toBeNull())
  it('texto no JSON devuelve null', () => expect(readGeminiAnswer({ candidates: [{ content: { parts: [{ text: 'no json' }] } }] })).toBeNull())
})

describe('outcomeOf', () => {
  it('200 válida → ok', () => expect(outcomeOf(200, good)).toBe('ok'))
  it('200 inválida → next', () => expect(outcomeOf(200, null)).toBe('next'))
  it.each([401, 403, 404, 429, 500, 503])('%i → next', (status) => expect(outcomeOf(status, good)).toBe('next'))
})

describe('fakeEstimate', () => {
  it('es determinista y coherente con parseEstimate', () => {
    const result = fakeEstimate('arroz con pollo')
    expect(fakeEstimate('arroz con pollo')).toEqual(result)
    expect(parseEstimate(result)).toEqual(result)
  })
})

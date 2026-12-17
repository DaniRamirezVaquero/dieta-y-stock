import { describe, expect, it } from 'vitest'
import type { MealLog } from './mealLogs'
import {
  applyEstimate,
  clearEstimate,
  draftFromLog,
  draftMacros,
  draftSource,
  editField,
  EMPTY_DRAFT,
  isEmptyDraft,
  logEstimate,
  setText,
  startWriting,
  type EstimateDraft,
} from './mealEstimateDraft'

const planned = { kcal: 800, protein: 40, carbs: 90, fat: 25 }
const draft = (extra: Partial<EstimateDraft>): EstimateDraft => ({ ...EMPTY_DRAFT, ...extra })

describe('draftMacros', () => {
  it('sin kcal válidas no hay estimación', () => {
    expect(draftMacros(EMPTY_DRAFT, planned)).toBeNull()
    expect(draftMacros(draft({ kcal: 'abc' }), planned)).toBeNull()
    expect(draftMacros(draft({ kcal: '0' }), planned)).toBeNull()
  })
  it('con todo escrito, manda lo escrito (coma decimal incluida)', () => {
    expect(draftMacros(draft({ kcal: '650', protein: '41,5', carbs: '72', fat: '21' }), planned)).toEqual({
      kcal: 650,
      protein: 41.5,
      carbs: 72,
      fat: 21,
    })
  })
  it('con solo las kcal, los macros salen de escalar lo planificado', () => {
    expect(draftMacros(draft({ kcal: '400' }), planned)).toEqual({ kcal: 400, protein: 20, carbs: 45, fat: 12.5 })
  })
  it('lo escrito manda sobre lo escalado, campo a campo', () => {
    expect(draftMacros(draft({ kcal: '400', protein: '30' }), planned)).toEqual({ kcal: 400, protein: 30, carbs: 45, fat: 12.5 })
  })
  it('sin plan, los macros vacíos son 0', () => {
    expect(draftMacros(draft({ kcal: '400' }), null)).toEqual({ kcal: 400, protein: 0, carbs: 0, fat: 0 })
    expect(draftMacros(draft({ kcal: '400' }), { ...planned, kcal: 0 })).toEqual({ kcal: 400, protein: 0, carbs: 0, fat: 0 })
  })
  it('recorta a los límites', () => {
    expect(draftMacros(draft({ kcal: '99999', protein: '999', carbs: '9999', fat: '999' }), null)).toEqual({
      kcal: 5000,
      protein: 400,
      carbs: 700,
      fat: 400,
    })
  })
  it('un macro negativo o ilegible se trata como vacío', () => {
    expect(draftMacros(draft({ kcal: '800', protein: '-5', carbs: 'x' }), planned)).toMatchObject({ protein: 40, carbs: 90 })
  })
})

describe('origen', () => {
  const macros = { kcal: 1640, protein: 68, carbs: 142.5, fat: 86 }
  it('la IA sin tocar conserva su origen', () => {
    expect(draftSource(applyEstimate(EMPTY_DRAFT, macros, 'google'))).toBe('google')
    expect(draftSource(applyEstimate(EMPTY_DRAFT, macros, 'gemini_app'))).toBe('gemini_app')
  })
  it('editar cualquier número lo vuelve «a mano»', () => {
    const edited = editField(applyEstimate(EMPTY_DRAFT, macros, 'google'), 'protein', '70')
    expect(edited.source).toBe('manual')
    expect(draftSource(edited)).toBe('manual')
  })
  it('escribir sin IA es «a mano»', () => {
    expect(startWriting(EMPTY_DRAFT).source).toBe('manual')
    expect(draftSource(EMPTY_DRAFT)).toBe('manual')
    expect(startWriting(applyEstimate(EMPTY_DRAFT, macros, 'google')).source).toBe('google')
  })
  it('applyEstimate escribe los números como en el input (coma decimal, sin miles)', () => {
    expect(applyEstimate(EMPTY_DRAFT, macros, 'google')).toMatchObject({ kcal: '1640', protein: '68', carbs: '142,5', fat: '86' })
  })
  it('rellena el texto vacío con la descripción, sin pisar lo escrito y recortada', () => {
    expect(applyEstimate(EMPTY_DRAFT, macros, 'gemini_app', 'Arroz').text).toBe('Arroz')
    expect(applyEstimate(draft({ text: 'Mi texto' }), macros, 'gemini_app', 'Arroz').text).toBe('Mi texto')
    expect(applyEstimate(EMPTY_DRAFT, macros, 'gemini_app', 'a'.repeat(600)).text).toHaveLength(500)
  })
  it('quitar la estimación vacía los números y conserva el texto', () => {
    expect(clearEstimate(applyEstimate(draft({ text: 'Pizza' }), macros, 'google'))).toEqual(draft({ text: 'Pizza' }))
  })
})

describe('logEstimate', () => {
  it('con cifras guarda texto y origen', () => {
    expect(logEstimate(draft({ text: ' Pizza ', source: 'google', kcal: '900' }), true)).toEqual({ text: 'Pizza', source: 'google' })
  })
  it('con cifras sin texto, el texto es null', () => {
    expect(logEstimate(draft({ source: 'manual', kcal: '900' }), true)).toEqual({ text: null, source: 'manual' })
  })
  it('sin cifras pero con texto, tamaños con texto', () => {
    expect(logEstimate(draft({ text: 'Pizza', source: 'manual' }), false)).toEqual({ text: 'Pizza', source: 'sizes' })
  })
  it('sin nada, nada', () => {
    expect(logEstimate(EMPTY_DRAFT, false)).toBeUndefined()
    expect(logEstimate(draft({ text: '   ' }), false)).toBeUndefined()
  })
  it('el texto va a 500 como mucho', () => {
    expect(logEstimate(draft({ text: 'a'.repeat(700), source: 'manual' }), true)?.text).toHaveLength(500)
    expect(setText(EMPTY_DRAFT, 'a'.repeat(700)).text).toHaveLength(500)
  })
})

describe('draftFromLog', () => {
  const macros = { kcal: 650, protein: 41, carbs: 72, fat: 21 }
  const log = (estimate: MealLog['estimate'], withMacros = true): MealLog => ({
    userId: 'u1',
    status: 'away',
    awaySize: 'normal',
    macros: withMacros ? macros : null,
    estimate,
  })
  it('sin estimación, vacío', () => {
    expect(draftFromLog({ userId: 'u1', status: 'away', awaySize: 'light', macros })).toEqual(EMPTY_DRAFT)
  })
  it('con cifras recupera texto, números y origen', () => {
    expect(draftFromLog(log({ text: 'Poke', source: 'manual' }))).toEqual(
      draft({ text: 'Poke', kcal: '650', protein: '41', carbs: '72', fat: '21', source: 'manual' }),
    )
  })
  it('tamaños con texto: solo el texto', () => {
    expect(draftFromLog(log({ text: 'Poke', source: 'sizes' }))).toEqual(draft({ text: 'Poke' }))
  })
  it('sin macros guardadas, solo el texto', () => {
    expect(draftFromLog(log({ text: null, source: 'google' }, false))).toEqual(EMPTY_DRAFT)
  })
})

describe('isEmptyDraft', () => {
  it('vacío solo sin texto, números ni panel', () => {
    expect(isEmptyDraft(EMPTY_DRAFT)).toBe(true)
    expect(isEmptyDraft(draft({ text: '  ' }))).toBe(true)
    expect(isEmptyDraft(draft({ text: 'a' }))).toBe(false)
    expect(isEmptyDraft(draft({ panel: true }))).toBe(false)
    expect(isEmptyDraft(draft({ kcal: '1' }))).toBe(false)
  })
})

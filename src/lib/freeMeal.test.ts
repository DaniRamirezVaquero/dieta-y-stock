import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { MealConfirmation, MealLog } from '@/lib/mealLogs'
import { DAY, dayData } from '@/test/dayData'
import { makeDiet, slot } from '@/test/dayFixtures'
import { freeEstimateChange, freeMarkOf, freeMealMacros, freeMealTitle, freeSizeChange, hasEstimate, shownSize, SIZE_OPTIONS } from './freeMeal'
import { plannedMealMacros } from './mealIntake'

const log = (status: MealLog['status'], awaySize: MealLog['awaySize'] = null, extra = {}): MealLog => ({
  userId: 'u1', status, awaySize, macros: null, ...extra,
})
const confirmation = (logs: MealLog[]): MealConfirmation => ({ date: DAY, meal: 'dinner', missing: [], logs })
const heavy = { kind: 'marked', size: 'heavy' } as const
const macros = { kcal: 900, protein: 40, carbs: 90, fat: 35 }

describe('freeMarkOf', () => {
  it('sin confirmación o sin registro de la persona es derived', () => {
    expect(freeMarkOf(undefined, 'u1')).toEqual({ kind: 'derived' })
    expect(freeMarkOf(confirmation([log('eaten')]), 'u2')).toEqual({ kind: 'derived' })
  })
  it('reconoce free y completa su tamaño por defecto', () => {
    expect(freeMarkOf(confirmation([log('free', 'heavy')]), 'u1')).toEqual({ kind: 'marked', size: 'heavy' })
    expect(freeMarkOf(confirmation([log('free')]), 'u1')).toEqual({ kind: 'marked', size: 'normal' })
  })
  it('conserva otro registro y omite los derivados', () => {
    expect(freeMarkOf(confirmation([log('eaten')]), 'u1')).toEqual({ kind: 'other', log: log('eaten') })
    expect(freeMarkOf(confirmation([log('eaten', null, { auto: true })]), 'u1')).toEqual({ kind: 'derived' })
  })
})

describe('shownSize', () => {
  it('muestra normal, el tamaño marcado o null para otro registro', () => {
    expect(shownSize({ kind: 'derived' })).toBe('normal')
    expect(shownSize(heavy)).toBe('heavy')
    expect(shownSize({ kind: 'other', log: log('eaten') })).toBeNull()
  })
})

describe('freeMealMacros', () => {
  const diet = makeDiet('d1', '2026-10-26', [slot('dinner', [], { isFree: true })])
  const view = buildDayView(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) }), DAY)
  const person = view.people[0]
  it('escala copiosa desde las macros planificadas', () => {
    const planned = plannedMealMacros(person, 'dinner', view.menu)!
    const result = freeMealMacros(person, 'dinner', view.menu, 'heavy')!
    expect(result.kcal).toBeCloseTo(planned.kcal * 1.5)
    expect(result.protein).toBeCloseTo(planned.protein * 1.5)
  })
  it('sin objetivo devuelve null', () => {
    const noTarget = buildDayView(dayData({ profiles: [] }), DAY)
    expect(freeMealMacros(noTarget.people[0], 'dinner', view.menu, 'heavy')).toBeNull()
  })
  it('exporta las tres opciones de tamaño', () => {
    expect(SIZE_OPTIONS.map((item) => [item.value, item.label])).toEqual([
      ['light', 'Ligera'], ['normal', 'Normal'], ['heavy', 'Copiosa'],
    ])
  })
})

describe('freeSizeChange', () => {
  it('no guarda normal derivada y confirma otro tamaño', () => {
    expect(freeSizeChange({ kind: 'derived' }, 'normal', 'u1', macros)).toEqual({ kind: 'none' })
    expect(freeSizeChange({ kind: 'derived' }, 'heavy', 'u1', macros)).toEqual({
      kind: 'confirm', log: { userId: 'u1', status: 'free', awaySize: 'heavy', macros, fromPot: false },
    })
  })
  it('reemplaza, no hace nada si no cambia y deshace al volver a normal', () => {
    expect(freeSizeChange(heavy, 'light', 'u1', macros)).toEqual({ kind: 'replace', log: { userId: 'u1', status: 'free', awaySize: 'light', macros, fromPot: false } })
    expect(freeSizeChange(heavy, 'heavy', 'u1', macros)).toEqual({ kind: 'none' })
    expect(freeSizeChange(heavy, 'normal', 'u1', macros)).toEqual({ kind: 'undo' })
    expect(freeSizeChange({ kind: 'other', log: log('eaten') }, 'heavy', 'u1', macros)).toEqual({ kind: 'none' })
  })
})

describe('freeMealTitle', () => {
  it('solo añade el tamaño si todos los tamaños visibles coinciden y no son normales', () => {
    expect(freeMealTitle([])).toBe('Comida libre')
    expect(freeMealTitle([{ kind: 'derived' }])).toBe('Comida libre')
    expect(freeMealTitle([{ kind: 'marked', size: 'normal' }])).toBe('Comida libre')
    expect(freeMealTitle([heavy])).toBe('Comida libre · copiosa')
    expect(freeMealTitle([heavy, heavy])).toBe('Comida libre · copiosa')
    expect(freeMealTitle([heavy, { kind: 'derived' }])).toBe('Comida libre')
    expect(freeMealTitle([{ kind: 'marked', size: 'light' }, heavy])).toBe('Comida libre')
  })
})

describe('libre con estimación', () => {
  const estimate = { text: 'Pizza', source: 'google' as const }
  const saved = log('free', 'normal', { macros, estimate })
  const estimated = freeMarkOf(confirmation([saved]), 'u1')

  it('el marcado guarda el registro solo cuando lleva estimación', () => {
    expect(estimated).toEqual({ kind: 'marked', size: 'normal', log: saved })
    expect(hasEstimate(estimated)).toBe(true)
    expect(hasEstimate(freeMarkOf(confirmation([log('free', 'heavy')]), 'u1'))).toBe(false)
    expect(hasEstimate(freeMarkOf(confirmation([log('free', 'normal', { estimate: { text: 'x', source: 'sizes' } })]), 'u1'))).toBe(false)
    expect(hasEstimate({ kind: 'derived' })).toBe(false)
  })

  it('tocar un tamaño quita la estimación y conserva el texto', () => {
    expect(freeSizeChange(estimated, 'heavy', 'u1', macros, 'Pizza')).toEqual({
      kind: 'replace',
      log: { userId: 'u1', status: 'free', awaySize: 'heavy', macros, fromPot: false, estimate: { text: 'Pizza', source: 'sizes' } },
    })
  })

  it('«Normal» con una estimación guardada deshace', () => {
    expect(freeSizeChange(estimated, 'normal', 'u1', macros)).toEqual({ kind: 'undo' })
  })

  it('un tamaño con texto sobre una libre sin marcar guarda el texto', () => {
    const change = freeSizeChange({ kind: 'derived' }, 'light', 'u1', macros, 'Pizza')
    expect(change).toMatchObject({ kind: 'confirm', log: { estimate: { text: 'Pizza', source: 'sizes' } } })
  })

  it('guardar la estimación confirma o reemplaza, con tamaño normal', () => {
    const log1 = { userId: 'u1', status: 'free', awaySize: 'normal', macros, fromPot: false, estimate }
    expect(freeEstimateChange({ kind: 'derived' }, 'u1', macros, estimate)).toEqual({ kind: 'confirm', log: log1 })
    expect(freeEstimateChange(heavy, 'u1', macros, estimate)).toEqual({ kind: 'replace', log: log1 })
    expect(freeEstimateChange({ kind: 'other', log: log('eaten') }, 'u1', macros, estimate)).toEqual({ kind: 'none' })
  })
})

import { describe, expect, it } from 'vitest'
import type { DayPerson, DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { Food } from '@/lib/foods'
import { buildDayView } from '@/lib/dayView'
import { proteinSuggestions } from '@/lib/proteinSuggestions'
import { DAY, dayData } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'

const date = '2026-12-05'
const food = (id: string, name: string, protein: number, unit?: { id: string; name: string; grams: number }, staple = false) => ({
  id, name, protein, kcal: 0, carbs: 0, fat: 0, isStaple: staple, portionUnitId: unit?.id ?? null,
  units: unit ? [unit] : [],
}) as Food
const meals: MealType[] = ['breakfast', 'mid_morning', 'snack']
const entry = (meal: MealType, foods: string[] = [], optionsFoods: string[][] = [], main = false) => {
  const option = { id: `${meal}-selected`, items: foods.map((foodId) => ({ foodId, dishId: null, amount: 1, unitGrams: 1 })) }
  const options = [option, ...optionsFoods.map((ids, index) => ({ id: `${meal}-other-${index}`, items: ids.map((foodId) => ({ foodId, dishId: null, amount: 1, unitGrams: 1 })) }))]
  return { meal, option, isFree: false, slot: { options }, _main: main }
}
function fixture(foods: Food[], opts: { stocked?: string[]; presence?: string[]; own?: Partial<Record<MealType, string[]>>; alternatives?: Partial<Record<MealType, string[][]>>; mains?: MealType[]; away?: MealType[]; logged?: MealType[]; shake?: string } = {}) {
  const menu = meals.map((meal) => entry(meal, opts.own?.[meal], opts.alternatives?.[meal]))
  const person = {
    member: { userId: 'u' }, status: { status: 'unavailable' }, profile: opts.shake ? { shakeFoodId: opts.shake } : null, awayMeals: opts.away ?? [], menu,
    portions: { meals: Object.fromEntries((opts.mains ?? []).map((meal) => [meal, { mains: [{ foodId: 'main' }] }])) }, additions: [], addedMacros: {},
  } as unknown as DayPerson
  const confirmations = (opts.logged ?? []).map((meal) => ({ date, meal, missing: [], logs: [{ userId: 'u', status: 'eaten' as const, awaySize: null, macros: null }] }))
  const stock = (opts.stocked ?? []).map((foodId) => ({ foodId, quantity: 1 }))
  const presence = new Map((opts.presence ?? []).map((foodId) => [foodId, { foodId, inStock: true, listWeek: null }]))
  const view = { catalog: { foods: new Map(foods.map((item) => [item.id, item])), dishes: new Map() }, stock, presence } as unknown as DayView
  return { view, person, confirmations }
}
const suggest = (foods: Food[], missing: number, opts: Parameters<typeof fixture>[1] = {}) => {
  const { view, person, confirmations } = fixture(foods, opts)
  return proteinSuggestions(view, person, confirmations, date, missing)
}

describe('proteinSuggestions', () => {
  it('sugiere un huevo como una unidad al umbral de proteína', () => {
    const result = suggest([food('egg', 'Huevo', 21, { id: 'egg-unit', name: 'huevo', grams: 60 })], 6, { stocked: ['egg'] })
    expect(result).toMatchObject({ kind: 'ok', suggestions: [{ foodId: 'egg', units: 1, proteinG: 12.6 }] })
  })
  it('limita a dos unidades y redondea gramos prácticos hacia arriba', () => {
    const slice = suggest([food('turkey-slice', 'Pavo lonchas', 20, { id: 'slice', name: 'loncha', grams: 10 })], 8, { stocked: ['turkey-slice'] })
    expect(slice).toMatchObject({ kind: 'ok', suggestions: [{ meal: 'breakfast', units: 2, grams: 20 }] })
    const breast = suggest([food('breast', 'Pechuga de pavo', 22)], 8, { stocked: ['breast'] })
    expect(breast).toMatchObject({ kind: 'ok', suggestions: [{ grams: 40, proteinG: 8.8 }] })
  })
  it('prioriza lo de la comida actual y luego otras opciones del bloque', () => {
    const result = suggest([food('cottage', 'Queso cottage', 13), food('tuna', 'Atún', 25), food('chicken', 'Pollo', 30)], 30, {
      stocked: ['tuna', 'chicken'], own: { snack: ['cottage'] }, alternatives: { breakfast: [['tuna']] },
    })
    expect(result).toMatchObject({ kind: 'ok', suggestions: [{ foodId: 'cottage', meal: 'snack' }, { foodId: 'tuna', meal: 'breakfast' }] })
    expect((result.kind === 'ok' ? result.suggestions : []).every((item) => item.grams <= 50)).toBe(true)
  })
  it('devuelve no_food sin alimentos de casa, y excluye whey y básicos', () => {
    expect(suggest([food('turkey', 'Pavo', 22)], 10)).toEqual({ kind: 'no_food' })
    expect(suggest([food('whey', 'Whey', 80), food('oil', 'Aceite', 12, undefined, true)], 10, { stocked: ['whey', 'oil'], shake: 'whey' })).toEqual({ kind: 'no_food' })
  })
  it('devuelve no_meal si no quedan comidas fijas candidatas y comprueba esto antes del déficit', () => {
    expect(suggest([food('turkey', 'Pavo', 22)], 0, { logged: meals })).toEqual({ kind: 'no_meal' })
    expect(suggest([], 1, { away: meals })).toEqual({ kind: 'no_meal' })
    expect(suggest([], 1, { mains: meals })).toEqual({ kind: 'no_meal' })
  })
  it('permite hay en casa, y devuelve vacío si no falta proteína', () => {
    expect(suggest([food('egg', 'Huevo', 21)], 8, { presence: ['egg'] })).toMatchObject({ kind: 'ok', suggestions: [{ grams: 40 }] })
    expect(suggest([food('egg', 'Huevo', 21)], 0, { stocked: ['egg'] })).toEqual({ kind: 'ok', suggestions: [] })
  })
})

describe('proteinSuggestions con el menú tipo', () => {
  const stockOf = (foodId: string) => ({ id: 's', foodId, dishId: null, location: 'fridge' as const, openedOn: null, listWeek: null, createdAt: '', quantity: 500 })

  it('lo que ya lleva el desayuno va al desayuno aunque no haya stock, y lo de casa a la comida con menos proteína', () => {
    const view = buildDayView(dayData({ stock: [stockOf(FOODS.huevo.id)] }), DAY)
    const result = proteinSuggestions(view, view.people[0], [], DAY, 25)
    expect(result).toMatchObject({ kind: 'ok' })
    const [first, second] = result.kind === 'ok' ? result.suggestions : []
    // El pavo del desayuno de la dieta, sin stock; el huevo, que está en casa, a la comida fija con menos proteína.
    expect(first).toMatchObject({ foodId: FOODS.pavo.id, meal: 'breakfast' })
    expect(second).toMatchObject({ foodId: FOODS.huevo.id, unitName: 'ud' })
  })

  it('la comida con principales escalables (almuerzo y cena) nunca es candidata', () => {
    const view = buildDayView(dayData({ stock: [stockOf(FOODS.huevo.id)] }), DAY)
    const result = proteinSuggestions(view, view.people[0], [], DAY, 60)
    const meals = result.kind === 'ok' ? result.suggestions.map((item) => item.meal) : []
    expect(meals.every((meal) => meal === 'breakfast' || meal === 'snack')).toBe(true)
  })
})

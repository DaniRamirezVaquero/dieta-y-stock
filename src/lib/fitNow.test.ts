import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

import { buildDayView } from '@/lib/dayView'
import { fitNow, pendingText, shortfallOf, type Shortfall } from '@/lib/fitNow'
import type { Food } from '@/lib/foods'
import type { FoodSurplus } from '@/lib/surplus'
import { DAY, dayData, PROTEIN_SHORT_PROFILES } from '@/test/dayData'
import { makeFood } from '@/test/dayFixtures'

const tuna = makeFood('f-atun', 'Atún claro', 104, 23, 0, 1, { units: [{ id: 'u-lata', name: 'lata', grams: 56 }], portionUnitId: 'u-lata' })
const quark = makeFood('f-queso', 'Queso fresco batido', 46, 8, 4, 0, { openDays: 4 })
const banana = makeFood('f-platano', 'Plátano', 89, 1, 23, 0.3, { units: [{ id: 'u-p', name: 'ud', grams: 120 }], portionUnitId: 'u-p' })
const chicken = makeFood('f-pollo', 'Pechuga de pollo', 110, 23, 0, 1.5)
const ham = makeFood('f-jamon', 'Jamón cocido', 110, 19, 0, 3)
const foods = new Map<string, Food>([tuna, quark, banana, chicken, ham].map((food) => [food.id, food]))

const left = (food: Food, usableG: number, extra: Partial<FoodSurplus> = {}): [string, FoodSurplus] => [
  food.id,
  { foodId: food.id, surplusG: usableG, usableG, deadline: null, frozenG: 0, expiredOn: null, ...extra },
]
const short: Shortfall = { proteinG: 40, kcal: 400, proteinLow: true, kcalLow: true, kcalRoom: 500, pending: ['snack', 'dinner'] }
const run = (surplus: Array<[string, FoodSurplus]>, shortfall = short, shakeFoodId: string | null = null) =>
  fitNow({ shortfall, surplus: new Map(surplus), candidates: new Set(foods.keys()), foods, shakeFoodId, today: DAY })

describe('fitNow', () => {
  it('dosifica en unidades (máx. 2) o gramos de 10 en 10, la de más proteína primero', () => {
    const { proposals } = run([left(banana, 360), left(tuna, 168), left(quark, 900)])
    expect(proposals.map((item) => [item.foodName, item.amount, item.unit, item.reason])).toEqual([
      ['Atún claro', '2', 'latas', 'Sobran 3 latas'],
      ['Queso fresco batido', '250', 'g', 'Sobran 900 g'],
    ])
  })

  it('si falta proteína solo propone fuentes de proteína; si solo faltan kcal, vale cualquiera', () => {
    const bread = makeFood('f-pan', 'Pan integral', 240, 9, 41, 3)
    const peanut = makeFood('f-cacahuete', 'Crema de cacahuete', 600, 25, 12, 50)
    const all = [bread, peanut, banana]
    const input = { surplus: new Map(all.map((food) => left(food, 300))), candidates: new Set(all.map((food) => food.id)), foods: new Map(all.map((food) => [food.id, food])), shakeFoodId: null, today: DAY }
    expect(fitNow({ ...input, shortfall: short }).proposals).toEqual([])
    expect(fitNow({ ...input, shortfall: { ...short, proteinLow: false } }).proposals).toHaveLength(3)
  })

  it('no pasa de lo que sobra ni de las kcal que caben', () => {
    const tight = run([left(tuna, 100), left(quark, 75)], { ...short, kcalRoom: 40 })
    expect(tight.proposals.map((item) => [item.foodName, item.grams])).toEqual([['Queso fresco batido', 70]])
  })

  it('respeta el tope de ración y la fecha de lo abierto', () => {
    const limited = makeFood('f-queso', 'Queso', 46, 8, 4, 0, { maxServingG: 120 })
    const { proposals } = fitNow({ shortfall: short, surplus: new Map([left(limited, 500, { deadline: '2026-11-07' })]), candidates: new Set([limited.id]), foods: new Map([[limited.id, limited]]), shakeFoodId: null, today: DAY })
    expect(proposals[0]).toMatchObject({ grams: 120, reason: 'Caduca el sábado' })
    const tomorrow = run([left(tuna, 112, { deadline: '2026-11-04' })])
    expect(tomorrow.proposals[0].reason).toBe('Sobran 2 latas · caduca mañana')
  })

  it('si solo falta proteína no ofrece lo que casi no la tiene, y nunca el alimento del batido', () => {
    const { proposals } = run([left(banana, 360), left(tuna, 168), left(quark, 900)], { ...short, kcalLow: false }, tuna.id)
    expect(proposals.map((item) => item.foodName)).toEqual(['Queso fresco batido'])
  })

  it('lo que sobra pero no está listo se dice sin botón', () => {
    const { proposals, notReady } = run([
      left(chicken, 0, { surplusG: 500, frozenG: 500 }),
      left(ham, 0, { expiredOn: '2026-10-31' }),
      left(tuna, 0),
    ])
    expect(proposals).toEqual([])
    expect(notReady.map((item) => [item.foodName, item.reason])).toEqual([
      ['Pechuga de pollo', 'sigue congelada'],
      ['Jamón cocido', 'caducó el sábado'],
    ])
  })
})

describe('shortfallOf', () => {
  const view = buildDayView(dayData({ profiles: PROTEIN_SHORT_PROFILES }), DAY)

  it('dice lo que falta y lo que cabe', () => {
    const result = shortfallOf(view, view.people[0], [], DAY)!
    expect(result.proteinLow).toBe(true)
    expect(result.proteinG).toBeGreaterThan(0)
    expect(result.pending).toContain('dinner')
  })

  it('nada si la previsión de kcal se pasa o si no le falta', () => {
    const extra = { id: 'e', date: DAY, time: '17:00', name: null, away: false, createdBy: null, people: [{ userId: 'u1', source: 'estimate' as const, items: [], macros: { kcal: 3000, protein: 0, carbs: 0, fat: 0 }, estimate: null, missing: [], confirmedAt: null }] }
    expect(shortfallOf({ ...view, extraMeals: [extra] }, view.people[0], [], DAY)).toBeNull()
    const enough = { ...extra, people: [{ ...extra.people[0], macros: { kcal: 0, protein: 500, carbs: 0, fat: 0 } }] }
    const rich = shortfallOf({ ...view, extraMeals: [enough] }, view.people[0], [], DAY)
    expect(rich?.proteinLow ?? false).toBe(false)
  })

  it('escribe las comidas que ya cuenta', () => {
    expect(pendingText(['snack', 'dinner'])).toBe('Contando ya con la merienda y la cena del plan.')
    expect(pendingText([])).toBe('Contando con lo que ya está apuntado.')
  })
})

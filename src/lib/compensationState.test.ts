import { describe, expect, it } from 'vitest'
import { proposeCompensation, type Compensation } from '@/lib/compensation'
import { DROPPED_OPTION_ID } from '@/lib/compensationApply'
import type { CompensationRecord } from '@/lib/compensationRecord'
import { compensationState, mergeCompensation, undoMeals } from '@/lib/compensationState'
import { projectedDay } from '@/lib/dayProjection'
import { buildDayView, eatingAtHome, homePortions, type DayView } from '@/lib/dayView'
import { mealDefaults } from '@/lib/mealDefaults'
import type { MealConfirmation } from '@/lib/mealLogs'
import { withoutDroppedMeals } from '@/lib/mealNeedsSync'
import { proteinSuggestions } from '@/lib/proteinSuggestions'
import { computeNeeds } from '@/lib/shoppingNeeds'
import type { DayData } from '@/lib/today'
import { DAY, dayData } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'

const NOW = new Date(`${DAY}T08:00:00`)

const breakfast = (kcal: number, protein: number): MealConfirmation => ({
  date: DAY,
  meal: 'breakfast',
  missing: [],
  logs: [{ userId: 'u1', status: 'free', awaySize: null, macros: { kcal, protein, carbs: 0, fat: 0 } }],
})

// Un desayuno enorme: el día se pasa tanto que la merienda desaparece.
const excess = (extra: Partial<DayData> = {}) => dayData({ confirmations: [breakfast(1600, 90)], ...extra })
const accepted = (): Compensation => proposeCompensation(buildDayView(excess(), DAY), 'u1', DAY, NOW)!
const record = (patch: Partial<CompensationRecord> = {}): CompensationRecord => ({
  userId: 'u1',
  date: DAY,
  shownAt: `${DAY}T08:00:00Z`,
  choice: 'accepted',
  compensation: accepted(),
  ...patch,
})
const lightened = (extra: Partial<DayData> = {}) =>
  excess({ records: [record()], lightenings: [accepted()], ...extra })

const gramsIn = (view: DayView, person: number, meal: 'lunch' | 'dinner', foodId: string) =>
  view.people[person].portions!.meals[meal]!.mains.find((main) => main.foodId === foodId)!.grams

describe('buildDayView con lo aceptado', () => {
  const plain = buildDayView(excess(), DAY)
  const view = buildDayView(lightened(), DAY)

  it('aligera solo a quien aceptó y conserva el día sin aligerar', () => {
    expect(view.people[0].lightened).toEqual(['lunch', 'snack', 'dinner'])
    expect(view.people[1]).toEqual(plain.people[1])
    expect(view.uncompensated!.people[0].portions).toEqual(plain.people[0].portions)
    expect(gramsIn(view, 0, 'dinner', FOODS.patata.id)).toBeLessThan(gramsIn(plain, 0, 'dinner', FOODS.patata.id))
    expect(buildDayView(excess(), DAY).uncompensated).toBeUndefined()
  })

  it('las cantidades se mantienen al recalcular el día', () => {
    const person = view.people[0]
    expect(homePortions(view, person, 'dinner')!.meals.dinner).toEqual(person.portions!.meals.dinner)
    expect(eatingAtHome(view, person, 'dinner')).toBe(person)
    const away = buildDayView(
      lightened({ plan: { choices: [], personChoices: [], away: [{ date: DAY, meal: 'breakfast', userId: 'u1' }], batches: [] } }),
      DAY,
    )
    const home = eatingAtHome(away, away.people[0], 'breakfast')
    expect(home.menu.find((entry) => entry.meal === 'snack')!.option!.id).toBe(DROPPED_OPTION_ID)
    expect(home.portions!.meals.snack!.macros.kcal).toBe(0)
  })

  it('las comidas se apuntan solas con las cantidades aligeradas, nunca con las originales', () => {
    const defaults = (day: DayView) => mealDefaults({ view: day, date: DAY, batches: new Map() })
    const dinner = (day: DayView) => defaults(day).find((item) => item.meal === 'dinner')!
    const mine = (day: DayView) => dinner(day).logs.find((log) => log.userId === 'u1')!.macros!.kcal
    expect(mine(view)).toBeCloseTo(view.people[0].portions!.meals.dinner!.macros.kcal, 5)
    expect(mine(view)).toBeLessThan(mine(plain))
    const patata = (day: DayView) =>
      dinner(day).lines.reduce((sum, line) => sum + ('foodId' in line && line.foodId === FOODS.patata.id ? line.quantity : 0), 0)
    expect(patata(view)).toBeLessThan(patata(plain))
  })

  it('la lista de la compra nunca pide más que sin aligerar', () => {
    const needs = (day: DayView) =>
      computeNeeds({ days: [{ date: DAY, view: day }], batches: [], prepared: new Map(), today: DAY }).needs
    for (const [foodId, need] of needs(view)) expect(need.grams).toBeLessThanOrEqual(needs(plain).get(foodId)!.grams)
  })

  it('una comida quitada a todos sus comensales no pide sacar nada', () => {
    const need = { date: DAY, meal: 'snack' as const, foodIds: ['f'], dishIds: [], dinerIds: ['u1'], foodGrams: { f: 1 } }
    expect(withoutDroppedMeals([need], [accepted()])[0]).toMatchObject({ foodIds: [], foodGrams: {} })
    expect(withoutDroppedMeals([{ ...need, dinerIds: ['u1', 'u2'] }], [accepted()])[0].foodIds).toEqual(['f'])
  })

  it('sin merienda, las sugerencias de proteína pueden caer en la cena', () => {
    const stock = lightened({ presence: new Map([[FOODS.gambas.id, { inStock: true } as never]]) })
    const day = buildDayView(stock, DAY)
    const help = proteinSuggestions(day, day.people[0], day.confirmations, DAY, 30)
    expect(help.kind === 'ok' && help.suggestions.map((item) => item.meal)).toContain('dinner')
  })
})

describe('compensationState', () => {
  const state = (data: DayData, now = NOW) => compensationState(buildDayView(data, DAY), 'u1', DAY, now)

  it('ofrece mientras no se haya contestado; rechazar calla el resto del día', () => {
    expect(state(excess()).offer?.meals.length).toBeGreaterThan(0)
    expect(state(excess({ records: [record({ choice: 'rejected', compensation: null })] })).offer).toBeNull()
  })

  it('solo el día de hoy', () => {
    expect(state(excess(), new Date('2026-11-04T08:00:00')).offer).toBeNull()
  })

  it('aceptado: no repite la oferta, avisa de lo que no se ha podido compensar y deja deshacer', () => {
    const after = state(lightened())
    expect(after.offer).toBeNull()
    expect(after.uncompensatedKcal).toBeGreaterThan(0)
    expect(after.undoable).toEqual(['lunch', 'snack', 'dinner'])
    expect(after.noLongerNeeded).toBe(false)
  })

  it('si el exceso desaparece al corregir lo apuntado, se puede deshacer', () => {
    const after = state(lightened({ confirmations: [breakfast(200, 20)] }))
    expect(after.noLongerNeeded).toBe(true)
  })

  it('una comida ya confirmada o cocinada no se deshace', () => {
    const lunch: MealConfirmation = {
      ...breakfast(400, 30),
      meal: 'lunch',
      logs: [{ userId: 'u2', status: 'eaten', awaySize: null, macros: null, fromPot: true }],
    }
    expect(state(lightened({ confirmations: [breakfast(1600, 90), lunch] })).undoable).toEqual(['snack', 'dinner'])
  })

  it('deshace por comida o entero, y aceptar otra vez conserva las cantidades de partida', () => {
    const first = accepted()
    expect(undoMeals(first, ['dinner'])!.meals.map((meal) => meal.meal)).toEqual(['lunch', 'snack'])
    expect(undoMeals(first, ['lunch', 'snack', 'dinner'])).toBeNull()
    const dinner = first.meals.find((meal) => meal.meal === 'dinner')!
    const further = { ...dinner, lines: dinner.lines.map((line) => ({ ...line, fromGrams: line.grams, grams: line.grams - 5 })) }
    const merged = mergeCompensation(first, { ...first, meals: [further] })
    expect(merged.meals).toHaveLength(3)
    const line = merged.meals.find((meal) => meal.meal === 'dinner')!.lines[0]
    expect(line).toMatchObject({ fromGrams: dinner.lines[0].fromGrams, grams: dinner.lines[0].grams - 5 })
    expect(mergeCompensation(null, first)).toBe(first)
  })

  it('la previsión aligerada es la que queda', () => {
    const view = buildDayView(lightened(), DAY)
    expect(projectedDay(view, view.people[0], view.confirmations, DAY).kcal).toBeCloseTo(accepted().afterKcal, 0)
  })
})

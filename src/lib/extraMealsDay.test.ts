import { describe, expect, it } from 'vitest'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import { projectedDay } from './dayProjection'
import { buildDayView } from './dayView'
import type { ExtraMeal, ExtraMealPerson } from './extraMeals'
import { eatenOn } from './freeMealIntake'
import { dayIntake } from './mealIntake'
import type { MealConfirmation } from './mealLogs'
import { computeNeeds } from './shoppingNeeds'

const NOW = new Date(`${DAY}T20:00:00`)
const TODAY = DAY
const FUTURE = '2026-11-04'

const estimate = (userId: string, confirmedAt: string | null, kcal = 500): ExtraMealPerson => ({
  userId,
  source: 'estimate',
  items: [],
  macros: { kcal, protein: 20, carbs: 60, fat: 15 },
  estimate: { text: 'Pizza', source: 'manual' },
  missing: [],
  confirmedAt,
})
const foods = (userId: string, grams: number, confirmedAt: string | null = null): ExtraMealPerson => ({
  userId,
  source: 'foods',
  items: [{ foodId: FOODS.pollo.id, grams }],
  macros: { kcal: 165, protein: 31, carbs: 0, fat: 3.6 },
  estimate: null,
  missing: [],
  confirmedAt,
})
const extra = (id: string, people: ExtraMealPerson[], more: Partial<ExtraMeal> = {}): ExtraMeal => ({
  id, date: DAY, time: '17:00', name: null, away: false, createdBy: 'u1', people, ...more,
})

const view = (extraMeals: ExtraMeal[], date = DAY) =>
  buildDayView(dayData({ profiles: [DANIEL_PROFILE, LAURA_PROFILE], extraMeals }), date)

describe('buildDayView', () => {
  it('lleva las puntuales de ese día, ordenadas por hora', () => {
    const list = [extra('b', [], { time: '19:00' }), extra('a', [], { time: '10:00' }), extra('c', [], { date: FUTURE })]
    expect(view(list).extraMeals?.map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('sin puntuales, la lista va vacía', () => {
    expect(buildDayView(dayData(), DAY).extraMeals).toEqual([])
  })
})

describe('eatenOn con puntuales', () => {
  it('suma las confirmadas a lo comido y no las pendientes', () => {
    const day = view([extra('e1', [estimate('u1', '2026-11-03T17:05:00Z', 500), estimate('u2', null)]), extra('e2', [estimate('u1', null)])])
    const without = eatenOn(view([]), [], DAY, NOW, 'u1')
    const eaten = eatenOn(day, [], DAY, NOW, 'u1')
    expect((eaten?.kcal ?? 0) - (without?.kcal ?? 0)).toBe(500)
    expect(eatenOn(day, [], DAY, NOW, 'u2')?.kcal ?? 0).toBe(without === null ? 0 : eatenOn(view([]), [], DAY, NOW, 'u2')?.kcal ?? 0)
  })

  it('con solo una puntual confirmada y nada más, es lo único comido', () => {
    const day = view([extra('e1', [estimate('u1', 'x', 321)])])
    expect(eatenOn(day, [], DAY, NOW, 'u1')).toEqual({ kcal: 321, protein: 20, carbs: 60, fat: 15 })
  })

  it('suma encima de lo confirmado de las comidas del plan', () => {
    const lunch: MealConfirmation = {
      date: DAY, meal: 'lunch', missing: [],
      logs: [{ userId: 'u1', status: 'eaten', awaySize: null, macros: { kcal: 700, protein: 50, carbs: 70, fat: 20 } }],
    }
    const day = view([extra('e1', [estimate('u1', 'x', 300)])])
    expect(eatenOn(day, [lunch], DAY, NOW, 'u1')?.kcal).toBe((dayIntake([lunch], 'u1')?.kcal ?? 0) + 300)
  })

  it('una vista sin puntuales (armada a mano) cuenta como antes', () => {
    const plain = view([])
    const { extraMeals: _ignored, ...bare } = plain
    expect(eatenOn(bare, [], DAY, NOW, 'u1')).toEqual(eatenOn(plain, [], DAY, NOW, 'u1'))
  })
})

describe('projectedDay con puntuales', () => {
  it('las pendientes suben la previsión con su macro; las confirmadas, con el real', () => {
    const base = view([])
    const person = base.people[0]
    const before = projectedDay(base, person, [], DAY)
    const withPending = view([extra('e1', [estimate('u1', null, 400)])])
    expect(projectedDay(withPending, withPending.people[0], [], DAY).kcal - before.kcal).toBeCloseTo(400, 5)
    const withConfirmed = view([extra('e1', [estimate('u1', 'x', 650)])])
    expect(projectedDay(withConfirmed, withConfirmed.people[0], [], DAY).kcal - before.kcal).toBeCloseTo(650, 5)
  })

  it('solo suma lo de la persona y lo de ese día', () => {
    const base = view([])
    const before = projectedDay(base, base.people[0], [], DAY)
    const day = view([
      extra('e1', [estimate('u2', null, 900)]),
      extra('e2', [estimate('u1', null, 900)], { date: FUTURE }),
    ])
    expect(projectedDay(day, day.people[0], [], DAY).kcal).toBeCloseTo(before.kcal, 5)
  })

  it('una puntual sin macros calculables no cambia nada', () => {
    const base = view([])
    const before = projectedDay(base, base.people[0], [], DAY)
    const day = view([extra('e1', [{ ...estimate('u1', null), macros: null }])])
    expect(projectedDay(day, day.people[0], [], DAY)).toEqual(before)
  })
})

describe('computeNeeds con puntuales', () => {
  const needs = (extraMeals: ExtraMeal[], date = FUTURE, today = TODAY) =>
    computeNeeds({
      days: [{ date, view: view(extraMeals, date) }],
      batches: [],
      prepared: new Map(),
      today,
    })
  const pollo = (extraMeals: ExtraMeal[], date = FUTURE, today = TODAY) => needs(extraMeals, date, today).needs.get(FOODS.pollo.id)
  const baseline = pollo([])?.grams ?? 0

  it('las futuras con alimentos de casa suman sus gramos por persona', () => {
    const list = [extra('e1', [foods('u1', 200), foods('u2', 150)], { date: FUTURE })]
    expect((pollo(list)?.grams ?? 0) - baseline).toBe(350)
  })

  it('sin margen (no escalan), sin uso de comida y respetando la primera fecha', () => {
    const result = needs([extra('e1', [foods('u1', 200)], { date: FUTURE })])
    const need = result.needs.get(FOODS.pollo.id)
    expect(need?.scalableGrams).toBe(pollo([])?.scalableGrams ?? 0)
    expect(need?.uses).toEqual(pollo([])?.uses)
    expect(result.byWeek.get('2026-11-02')?.get(FOODS.pollo.id)?.grams).toBe(need?.grams)
  })

  it('un alimento que no estaba en el plan entra con su primer día', () => {
    const result = needs([extra('e1', [{ ...foods('u1', 80), items: [{ foodId: FOODS.gambas.id, grams: 80 }] }], { date: FUTURE })])
    expect(result.needs.get(FOODS.gambas.id)).toMatchObject({ grams: 80, firstDate: FUTURE, scalableGrams: 0, uses: [] })
  })

  it('la estimada, la de fuera de casa y la ya confirmada no entran', () => {
    expect(pollo([extra('e1', [estimate('u1', null)], { date: FUTURE })])?.grams ?? 0).toBe(baseline)
    expect(pollo([extra('e2', [foods('u1', 200)], { date: FUTURE, away: true })])?.grams ?? 0).toBe(baseline)
    expect(pollo([extra('e3', [foods('u1', 200, 'x')], { date: FUTURE })])?.grams ?? 0).toBe(baseline)
  })

  it('una pendiente de hoy entra; una de un día anterior a hoy, no', () => {
    expect((pollo([extra('e1', [foods('u1', 100)], { date: DAY })], DAY, DAY)?.grams ?? 0) - (pollo([], DAY, DAY)?.grams ?? 0)).toBe(100)
    expect(pollo([extra('e1', [foods('u1', 100)], { date: DAY })], DAY, FUTURE)?.grams ?? 0).toBe(pollo([], DAY, FUTURE)?.grams ?? 0)
  })

  it('las puntuales de otro día de la lista no se mezclan', () => {
    const other = extra('e1', [foods('u1', 500)], { date: '2026-11-10' })
    expect(pollo([other])?.grams ?? 0).toBe(baseline)
  })
})

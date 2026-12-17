import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { plannedMealMacros } from '@/lib/mealIntake'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import { DAY, dayData } from '@/test/dayData'
import { RANGE_MAX_DAYS, hasResolvableMeal, rangeDates, rangeMeals } from './mealRange'

const NEXT = '2026-11-04'
const data = dayData()
const views = [DAY, NEXT].map((date) => ({ date, view: buildDayView(data, date) }))
const MEALS_PER_DAY = 4 // la dieta tipo: desayuno, comida, merienda y cena

const BOTH = ['u1', 'u2']
const done = (date: string, meal: MealConfirmation['meal'], userIds: string[] = BOTH): MealConfirmation => ({
  date,
  meal,
  missing: [],
  logs: userIds.map((userId) => ({ userId, status: 'eaten', awaySize: null, macros: null })),
})

describe('rangeDates', () => {
  it('un día: solo ese día', () => {
    expect(rangeDates(DAY, DAY)).toEqual({ dates: [DAY] })
  })

  it('varios días, ambos extremos incluidos', () => {
    expect(rangeDates('2026-11-01', '2026-11-04')).toEqual({
      dates: ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'],
    })
  })

  it('del revés no vale', () => {
    expect(rangeDates(NEXT, DAY)).toEqual({ error: 'reversed' })
  })

  it('el máximo vale y uno más no', () => {
    expect(rangeDates('2026-10-01', '2026-10-31')).toMatchObject({ dates: expect.any(Array) })
    expect((rangeDates('2026-10-01', '2026-10-31') as { dates: string[] }).dates).toHaveLength(RANGE_MAX_DAYS)
    expect(rangeDates('2026-10-01', '2026-11-01')).toEqual({ error: 'too-long' })
  })

  it('respeta el máximo y el mínimo', () => {
    expect(rangeDates(DAY, NEXT, { max: DAY })).toEqual({ error: 'future' })
    expect(rangeDates(DAY, NEXT, { max: NEXT })).toEqual({ dates: [DAY, NEXT] })
    expect(rangeDates(DAY, NEXT, { min: NEXT })).toEqual({ error: 'past' })
    expect(rangeDates(DAY, NEXT, { min: DAY })).toEqual({ dates: [DAY, NEXT] })
  })

  it('una fecha vacía o inexistente da «missing», no una lista vacía', () => {
    expect(rangeDates('', DAY)).toEqual({ error: 'missing' })
    expect(rangeDates(DAY, '')).toEqual({ error: 'missing' })
    expect(rangeDates('2026-02-30', DAY)).toEqual({ error: 'missing' })
  })
})

describe('rangeMeals', () => {
  it('2 días × las comidas del menú × 2 personas', () => {
    const summary = rangeMeals(views, [], 'skipped', ['u1', 'u2'])
    expect(summary.meals).toHaveLength(2 * MEALS_PER_DAY)
    expect(summary.days).toBe(2)
    expect(summary.already).toBe(0)
    expect(summary.meals.every((meal) => meal.logs.length === 2)).toBe(true)
  })

  it('una comida ya confirmada no entra y cuenta como ya confirmada', () => {
    const summary = rangeMeals(views, [done(DAY, 'lunch')], 'skipped', ['u1', 'u2'])
    expect(summary.meals).toHaveLength(2 * MEALS_PER_DAY - 1)
    expect(summary.already).toBe(1)
    expect(summary.meals.some((meal) => meal.date === DAY && meal.meal === 'lunch')).toBe(false)
  })

  it('un día entero confirmado no cuenta como día', () => {
    const all = (['breakfast', 'lunch', 'snack', 'dinner'] as const).map((meal) => done(DAY, meal))
    const summary = rangeMeals(views, all, 'skipped', ['u1'])
    expect(summary.days).toBe(1)
    expect(summary.already).toBe(MEALS_PER_DAY)
  })

  it('una comida libre o sin opción no entra', () => {
    const view = buildDayView(data, DAY)
    const menu = view.menu.map((entry) => (entry.meal === 'lunch' ? { ...entry, isFree: true } : entry.meal === 'dinner' ? { ...entry, option: null } : entry))
    const summary = rangeMeals([{ date: DAY, view: { ...view, menu } }], [], 'skipped', ['u1'])
    expect(summary.meals.map((meal) => meal.meal)).toEqual(['breakfast', 'snack'])
    expect(summary.already).toBe(0)
  })

  it('«Saltada»: macros a cero y sin tamaño', () => {
    const [first] = rangeMeals(views, [], 'skipped', ['u1']).meals
    expect(first.logs[0]).toEqual({ userId: 'u1', status: 'skipped', awaySize: null, macros: { kcal: 0, protein: 0, carbs: 0, fat: 0 } })
  })

  it('«Sin registrar»: sin macros', () => {
    const [first] = rangeMeals(views, [], 'unrecorded', ['u1', 'u2']).meals
    expect(first.logs.map((log) => [log.status, log.awaySize, log.macros])).toEqual([
      ['unrecorded', null, null],
      ['unrecorded', null, null],
    ])
  })

  it('«Fuera»: lo planificado de esa persona con tamaño normal', () => {
    const view = views[0].view
    const lunch = rangeMeals(views, [], 'away', ['u1']).meals.find((meal) => meal.date === DAY && meal.meal === 'lunch')
    expect(lunch?.logs[0].awaySize).toBe('normal')
    expect(lunch?.logs[0].macros).toEqual(plannedMealMacros(view.people[0], 'lunch', view.menu))
    expect(lunch?.logs[0].macros).not.toBeNull()
  })

  it('una sola persona: un registro por comida', () => {
    const summary = rangeMeals(views, [], 'skipped', ['u2'])
    expect(summary.meals.every((meal) => meal.logs.length === 1 && meal.logs[0].userId === 'u2')).toBe(true)
  })

  it('una persona que no es de la casa se ignora; sin nadie no entra ninguna comida', () => {
    expect(rangeMeals(views, [], 'skipped', ['u1', 'u9']).meals[0].logs).toHaveLength(1)
    const none = rangeMeals(views, [], 'skipped', ['u9'])
    expect(none.meals).toEqual([])
    expect(none.days).toBe(0)
  })

  it('sin objetivo, «Fuera» guarda macros null sin fallar', () => {
    const noTarget = dayData({ profiles: [], measurements: [] })
    const noTargetViews = [{ date: DAY, view: buildDayView(noTarget, DAY) }]
    const summary = rangeMeals(noTargetViews, [], 'away', ['u1'])
    expect(summary.meals.length).toBeGreaterThan(0)
    expect(summary.meals.every((meal) => meal.logs[0].macros === null)).toBe(true)
  })

  it('un día sin dieta no tiene comidas', () => {
    const before = [{ date: '2026-10-01', view: buildDayView(data, '2026-10-01') }]
    expect(rangeMeals(before, [], 'skipped', ['u1', 'u2']).meals).toEqual([])
  })
})

describe('por persona', () => {
  it('«Marcar» completa a quien falta en una comida que otra persona ya confirmó', () => {
    const summary = rangeMeals(views, [done(DAY, 'lunch', ['u1'])], 'skipped', ['u1', 'u2'])
    const lunch = summary.meals.find((meal) => meal.date === DAY && meal.meal === 'lunch')

    expect(lunch?.logs.map((log) => log.userId)).toEqual(['u2'])
    expect(summary.already).toBe(0)
  })

  it('con solo quien ya la tiene, cuenta como «ya estaba» y no entra', () => {
    const summary = rangeMeals(views, [done(DAY, 'lunch', ['u1'])], 'skipped', ['u1'])

    expect(summary.meals.some((meal) => meal.date === DAY && meal.meal === 'lunch')).toBe(false)
    expect(summary.already).toBe(1)
  })

  it('«Marcar el día entero»: solo si a alguien de la vista le falta alguna comida', () => {
    const confirmations = (['breakfast', 'lunch', 'snack', 'dinner'] as const).map((meal) => done(DAY, meal, ['u1']))
    const view = { ...buildDayView(data, DAY), confirmations }
    const later = new Date(2026, 10, 20, 9, 0)

    expect(hasResolvableMeal(view, DAY, later, ['u1'], DEFAULT_MEAL_TIMES)).toBe(false)
    expect(hasResolvableMeal(view, DAY, later, ['u2'], DEFAULT_MEAL_TIMES)).toBe(true)
    expect(hasResolvableMeal(view, DAY, later, BOTH, DEFAULT_MEAL_TIMES)).toBe(true)
  })
})

describe('hasResolvableMeal', () => {
  const view = buildDayView(data, DAY)
  const at = (hour: number) => new Date(2026, 10, 3, hour, 0)

  it('un día pasado con comidas sin confirmar, sí', () => {
    expect(hasResolvableMeal(view, DAY, new Date(2026, 10, 20, 9, 0), BOTH, DEFAULT_MEAL_TIMES)).toBe(true)
  })

  it('un día pasado con todo confirmado, no', () => {
    const confirmations = (['breakfast', 'lunch', 'snack', 'dinner'] as const).map((meal) => done(DAY, meal))
    expect(hasResolvableMeal({ ...view, confirmations }, DAY, new Date(2026, 10, 20, 9, 0), BOTH, DEFAULT_MEAL_TIMES)).toBe(false)
  })

  it('hoy, solo cuando ya se puede confirmar alguna comida', () => {
    expect(hasResolvableMeal(view, DAY, at(6), BOTH, DEFAULT_MEAL_TIMES)).toBe(false)
    expect(hasResolvableMeal(view, DAY, at(9), BOTH, DEFAULT_MEAL_TIMES)).toBe(true)
  })

  it('mañana, no', () => {
    expect(hasResolvableMeal(view, NEXT, at(20), BOTH, DEFAULT_MEAL_TIMES)).toBe(false)
  })

  it('usa la hora de quien mira, no la de por defecto (regresión)', () => {
    const early = { ...DEFAULT_MEAL_TIMES, workday: { ...DEFAULT_MEAL_TIMES.workday, breakfast: '06:00' } }
    expect(hasResolvableMeal(view, DAY, at(6), BOTH, early)).toBe(true)
  })
})

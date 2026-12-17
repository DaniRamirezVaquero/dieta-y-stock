import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { DAY, dayData } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import { AWAY_FACTOR, actualMealMacros, ateAtHome, dayIntake, intakeFor, plannedMealMacros } from './mealIntake'

const macros = { kcal: 800, protein: 60, carbs: 80, fat: 20 }

describe('intakeFor', () => {
  it('comió o ajustó: lo planificado', () => {
    expect(intakeFor('eaten', null, macros)).toEqual(macros)
    expect(intakeFor('adjusted', null, macros)).toEqual(macros)
  })

  it('fuera: lo planificado por el factor del tamaño', () => {
    expect(intakeFor('away', 'heavy', macros)?.kcal).toBe(1200)
    expect(intakeFor('away', 'light', macros)?.kcal).toBe(600)
    expect(intakeFor('away', 'normal', macros)).toEqual(macros)
    expect(AWAY_FACTOR.heavy).toBe(1.5)
  })

  it('libre: escala como fuera y por defecto es normal', () => {
    expect(intakeFor('free', 'heavy', macros)?.kcal).toBe(1200)
    expect(intakeFor('free', 'light', macros)?.kcal).toBe(600)
    expect(intakeFor('free', null, macros)).toEqual(macros)
    expect(intakeFor('free', 'heavy', null)).toBeNull()
  })

  it('saltada: cero, aunque no haya objetivo', () => {
    expect(intakeFor('skipped', null, null)).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0 })
  })

  it('sin registrar: no cuenta nada, ni cero ni lo planificado', () => {
    expect(intakeFor('unrecorded', null, macros)).toBeNull()
    expect(intakeFor('unrecorded', null, null)).toBeNull()
  })

  it('sin objetivo no se sabe lo comido', () => {
    expect(intakeFor('eaten', null, null)).toBeNull()
    expect(intakeFor('away', 'normal', null)).toBeNull()
  })
})

describe('plannedMealMacros', () => {
  it('usa las macros de la porción, con el batido', () => {
    const view = buildDayView(dayData(), DAY)
    const daniel = view.people[0]
    const lunch = plannedMealMacros(daniel, 'lunch', view.menu)
    expect(lunch).toEqual(daniel.portions?.meals.lunch?.macros)
    expect(lunch?.kcal).toBeGreaterThan(0)
  })

  it('suma lo añadido a mano a esa comida (fase 36 C)', () => {
    const added = [{ id: 'a1', date: DAY, meal: 'lunch' as const, userId: 'u1', foodId: FOODS.huevo.id, grams: 120, kind: 'protein' as const }]
    const view = buildDayView(dayData({ additions: added }), DAY)
    const base = buildDayView(dayData(), DAY).people[0].portions!.meals.lunch!.macros
    const lunch = plannedMealMacros(view.people[0], 'lunch', view.menu)!
    expect(lunch.protein).toBeCloseTo(base.protein + 15, 5)
    expect(lunch.kcal).toBeCloseTo(base.kcal + 168, 5)
    // La otra persona y las otras comidas no cambian.
    expect(plannedMealMacros(view.people[1], 'lunch', view.menu)).toEqual(plannedMealMacros(buildDayView(dayData(), DAY).people[1], 'lunch', view.menu))
  })

  it('fuera en el plan, sin porción: su parte del objetivo', () => {
    const view = buildDayView(
      dayData({ plan: { personChoices: [], choices: [], away: [{ date: DAY, meal: 'lunch', userId: 'u1' }], batches: [] } }),
      DAY,
    )
    const daniel = view.people[0]
    const planned = plannedMealMacros(daniel, 'lunch', view.menu)
    expect(planned).not.toBeNull()
    expect(planned?.kcal).toBeGreaterThan(0)
    expect(planned?.kcal).toBeLessThan((daniel.status.status === 'ready' ? daniel.status.target.kcal : 0))
  })

  it('sin objetivo es null', () => {
    const view = buildDayView(dayData({ profiles: [], measurements: [] }), DAY)
    expect(plannedMealMacros(view.people[0], 'lunch', view.menu)).toBeNull()
  })

  it('una comida que no está en el menú es null', () => {
    const view = buildDayView(
      dayData({ plan: { personChoices: [], choices: [], away: [{ date: DAY, meal: 'lunch', userId: 'u1' }], batches: [] } }),
      DAY,
    )
    expect(plannedMealMacros(view.people[0], 'lunch', [])).toBeNull()
  })
})

describe('dayIntake', () => {
  const log = (userId: string, m: typeof macros | null) => ({ userId, status: 'eaten' as const, awaySize: null, macros: m })
  it('suma las macros de la persona e ignora lo sin objetivo', () => {
    const total = dayIntake(
      [
        { date: DAY, meal: 'breakfast', missing: [], logs: [log('u1', macros), log('u2', macros)] },
        { date: DAY, meal: 'lunch', missing: [], logs: [log('u1', macros)] },
        { date: DAY, meal: 'dinner', missing: [], logs: [log('u1', null)] },
      ],
      'u1',
    )
    expect(total).toEqual({ kcal: 1600, protein: 120, carbs: 160, fat: 40 })
  })

  it('cuenta lo que se comió en «otra cosa»', () => {
    const other = { userId: 'u1', status: 'other' as const, awaySize: null, macros: { kcal: 420, protein: 30, carbs: 40, fat: 12 } }
    expect(dayIntake([{ date: DAY, meal: 'lunch', missing: [], logs: [other] }], 'u1')?.kcal).toBe(420)
  })

  it('null si no tiene nada apuntado', () => {
    expect(dayIntake([], 'u1')).toBeNull()
  })
})

describe('actualMealMacros', () => {
  const view = buildDayView(dayData(), DAY)
  const portion = view.people[0].portions!.meals.lunch!
  const [main] = portion.mains
  const food = view.catalog.foods.get(main.foodId)!

  it('sin cambios es lo planificado', () => {
    expect(actualMealMacros(portion, new Map(), view.catalog)).toEqual(portion.macros)
  })

  it('20 g más de una principal suman sus macros, sin tocar los fijos', () => {
    const actual = actualMealMacros(portion, new Map([[main.ingredientId, main.grams + 20]]), view.catalog)!
    expect(actual.kcal).toBeCloseTo(portion.macros.kcal + food.kcal * 0.2)
    expect(actual.protein).toBeCloseTo(portion.macros.protein + food.protein * 0.2)
  })

  it('a 0 g quita esa principal', () => {
    const actual = actualMealMacros(portion, new Map([[main.ingredientId, 0]]), view.catalog)!
    expect(actual.kcal).toBeCloseTo(portion.macros.kcal - (food.kcal * main.grams) / 100)
  })

  it('un extra quitado resta sus macros y uno añadido los suma', () => {
    const removed = actualMealMacros(portion, new Map(), view.catalog, [{ foodId: main.foodId, planned: 100, eaten: 0 }])!
    expect(removed.kcal).toBeCloseTo(portion.macros.kcal - food.kcal)
    const added = actualMealMacros(portion, new Map(), view.catalog, [{ foodId: main.foodId, planned: 0, eaten: 50 }])!
    expect(added.protein).toBeCloseTo(portion.macros.protein + food.protein * 0.5)
  })

  it('un extra de un alimento desconocido no cuenta', () => {
    expect(actualMealMacros(portion, new Map(), view.catalog, [{ foodId: 'nada', planned: 0, eaten: 50 }])).toEqual(portion.macros)
  })

  it('nunca baja de cero', () => {
    const empty = { ...portion, macros: { kcal: 0, protein: 0, carbs: 0, fat: 0 } }
    const actual = actualMealMacros(empty, new Map([[main.ingredientId, 0]]), view.catalog)
    expect(actual).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0 })
  })

  it('no pasa de lo que admite el registro', () => {
    const actual = actualMealMacros(portion, new Map([[main.ingredientId, 100000]]), view.catalog)!
    expect(actual.kcal).toBe(20000)
  })

  it('sin objetivo es null', () => {
    expect(actualMealMacros(undefined, new Map(), view.catalog)).toBeNull()
  })
})

describe('ateAtHome', () => {
  it('solo comer, ajustar u «otra cosa» gastan stock; fuera, libre, saltada y sin registrar no', () => {
    expect(['eaten', 'adjusted', 'other'].every((status) => ateAtHome(status as never))).toBe(true)
    expect(['away', 'free', 'skipped', 'unrecorded'].some((status) => ateAtHome(status as never))).toBe(false)
  })
})

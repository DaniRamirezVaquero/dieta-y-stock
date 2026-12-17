import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { MealAddition } from '@/lib/mealAdditions'
import type { MealConfirmation } from '@/lib/mealLogs'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import {
  addedMacrosByMeal,
  additionsOf,
  hasShakeOn,
  replacesShake,
  shakeAdditionOf,
  shakeGramsIn,
  shakeLogged,
  shakeTakenElsewhere,
  unmarkedShake,
} from './mealAdditionsView'

// Con tanta proteína por cubrir, el día pide batido en la merienda de Daniel.
const withShake = { ...DANIEL_PROFILE, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id }
const addition = (extra: Partial<MealAddition>): MealAddition => ({
  id: 'a1',
  date: DAY,
  meal: 'snack',
  userId: 'u1',
  foodId: FOODS.huevo.id,
  grams: 120,
  kind: 'protein',
  ...extra,
})
const viewWith = (additions: MealAddition[], profile = withShake) =>
  buildDayView(dayData({ profiles: [profile, LAURA_PROFILE], additions }), DAY)
const daniel = (additions: MealAddition[], profile = withShake) => viewWith(additions, profile).people[0]

const logOf = (detail: Record<string, unknown>): MealConfirmation => ({
  date: DAY,
  meal: 'snack',
  missing: [],
  logs: [{ userId: 'u1', status: 'eaten', awaySize: null, macros: null, detail: { v: 1, mains: {}, lines: {}, other: [], added: [], finished: [], byEye: [], ...detail } }],
})

describe('la vista del día con lo añadido', () => {
  it('cada persona recibe lo suyo de ese día, y el motor no cambia', () => {
    const base = daniel([])
    const view = viewWith([addition({}), addition({ id: 'a2', userId: 'u2' }), addition({ id: 'a3', date: '2026-11-04' })])
    expect(view.people[0].additions.map((item) => item.id)).toEqual(['a1'])
    expect(view.people[1].additions.map((item) => item.id)).toEqual(['a2'])
    // Lo añadido no entra en computeDayPortions: las principales quedan igual.
    expect(view.people[0].portions?.meals).toEqual(base.portions?.meals)
    expect(additionsOf(view.people[0], 'snack')).toHaveLength(1)
    expect(additionsOf(view.people[0], 'lunch')).toEqual([])
  })

  it('los macros de un alimento añadido salen de sus gramos', () => {
    const person = daniel([addition({})])
    expect(person.addedMacros.snack?.protein).toBeCloseTo(15, 5)
    expect(person.addedMacros.lunch).toBeUndefined()
  })
})

describe('el batido', () => {
  const comodin = daniel([]).portions!.shake!
  it('el fixture pide el comodín en la merienda', () => {
    expect(comodin.meal).toBe('snack')
  })

  it('uno añadido en la comida del comodín sustituye su dosis y solo suma la diferencia', () => {
    const grams = comodin.grams + 15
    const person = daniel([addition({ kind: 'shake', foodId: FOODS.whey.id, grams })])
    expect(shakeGramsIn(person, 'snack')).toEqual({ foodId: FOODS.whey.id, grams })
    expect(person.addedMacros.snack?.protein).toBeCloseTo(15 * 0.8, 5)
    expect(replacesShake(person.additions[0], comodin)).toBe(true)
  })

  it('sin comodín, el añadido es el batido de esa comida y de ninguna otra', () => {
    const person = daniel([addition({ kind: 'shake', foodId: FOODS.whey.id, grams: 30 })], { ...withShake, proteinGPerKg: 1.2 })
    expect(person.portions?.shake).toBeNull()
    expect(shakeGramsIn(person, 'snack')).toEqual({ foodId: FOODS.whey.id, grams: 30 })
    expect(shakeGramsIn(person, 'lunch')).toBeNull()
    expect(person.addedMacros.snack?.protein).toBeCloseTo(24, 5)
    expect(shakeAdditionOf(person)?.id).toBe('a1')
  })

  it('shakeGramsIn devuelve el comodín donde no hay añadido', () => {
    expect(shakeGramsIn(daniel([]), 'snack')).toEqual({ foodId: comodin.foodId, grams: comodin.grams })
  })

  it('un batido movido a la merienda deja la media mañana sin batido (fase 46)', () => {
    const moved = addition({ kind: 'shake', foodId: FOODS.whey.id, grams: comodin.grams })
    const person = daniel([moved], { ...withShake, shakeMeal: 'mid_morning' })
    expect(shakeGramsIn(person, 'snack')).toEqual({ foodId: FOODS.whey.id, grams: comodin.grams })
    expect(shakeGramsIn(person, 'mid_morning')).toBeNull()
  })

  it('unmarkedShake: solo si su comida se apuntó sin él y no consta tomado', () => {
    const person = daniel([])
    const pending = { meal: 'snack', foodId: comodin.foodId, grams: comodin.grams }
    const auto = (confirmation: MealConfirmation): MealConfirmation => ({
      ...confirmation,
      logs: confirmation.logs.map((log) => ({ ...log, autoConfirmed: true })),
    })
    expect(unmarkedShake(person, [], DAY)).toBeNull()
    expect(unmarkedShake(person, [auto(logOf({}))], DAY)).toEqual(pending)
    // Confirmada a mano quitando el batido.
    expect(unmarkedShake(person, [logOf({ lines: { [`shake:${FOODS.whey.id}:u1`]: 0 } })], DAY)).toEqual(pending)
    expect(unmarkedShake(person, [logOf({ lines: { [`shake:${FOODS.whey.id}:u1`]: 30 } })], DAY)).toBeNull()
    // Un registro a mano de antes, sin la línea: entonces el batido iba con la comida.
    expect(unmarkedShake(person, [logOf({})], DAY)).toBeNull()
    expect(unmarkedShake(person, [{ ...auto(logOf({})), date: '2026-11-02' }], DAY)).toBeNull()
    const skipped = auto(logOf({}))
    expect(unmarkedShake(person, [{ ...skipped, logs: [{ ...skipped.logs[0], status: 'skipped' }] }], DAY)).toBeNull()
    expect(unmarkedShake(daniel([], { ...withShake, proteinGPerKg: 1.2 }), [auto(logOf({}))], DAY)).toBeNull()
  })

  it('hasShakeOn: comodín, añadido o ya confirmado', () => {
    const low = { ...withShake, proteinGPerKg: 1.2 }
    expect(hasShakeOn(daniel([]), [])).toBe(true)
    expect(hasShakeOn(daniel([], low), [])).toBe(false)
    expect(hasShakeOn(daniel([addition({ kind: 'shake', foodId: FOODS.whey.id, grams: 30 })], low), [])).toBe(true)
    const byLine = logOf({ lines: { [`shake:${FOODS.whey.id}:u1`]: 30 } })
    const byAdded = logOf({ added: [{ key: 'k', userId: 'u1', foodId: FOODS.whey.id, grams: 30 }] })
    for (const confirmation of [byLine, byAdded]) {
      expect(shakeLogged(daniel([], low), [confirmation])).toBe(true)
      expect(hasShakeOn(daniel([], low), [confirmation])).toBe(true)
    }
    // El de otra persona o con cero gramos no cuenta.
    expect(hasShakeOn(daniel([], low), [logOf({ lines: { [`shake:${FOODS.whey.id}:u1`]: 0 } })])).toBe(false)
    expect(hasShakeOn(daniel([], low), [logOf({ lines: { [`shake:${FOODS.whey.id}:u2`]: 30 } })])).toBe(false)
  })
})

describe('shakeTakenElsewhere', () => {
  const person = buildDayView(
    dayData({ profiles: [{ ...DANIEL_PROFILE, shakeEnabled: true, shakeFoodId: FOODS.whey.id }, LAURA_PROFILE] }),
    DAY,
  ).people[0]
  const taken = (meal: 'lunch' | 'snack', date = DAY): MealConfirmation => ({
    date,
    meal,
    missing: [],
    logs: [
      {
        userId: 'u1',
        status: 'adjusted',
        awaySize: null,
        macros: null,
        detail: { v: 1, mains: {}, lines: { [`shake:${FOODS.whey.id}:u1`]: 30 }, other: [], added: [], finished: [], byEye: [] },
      },
    ],
  })

  it('tomado en otra comida de la fecha', () => {
    expect(shakeTakenElsewhere(person, [taken('lunch')], DAY, 'snack')).toBe(true)
  })

  it('el de la propia comida no cuenta (se está editando)', () => {
    expect(shakeTakenElsewhere(person, [taken('snack')], DAY, 'snack')).toBe(false)
  })

  it('ni el de otro día', () => {
    expect(shakeTakenElsewhere(person, [taken('lunch', '2026-11-01')], DAY, 'snack')).toBe(false)
  })
})

describe('addedMacrosByMeal', () => {
  it('ignora un alimento que ya no está en el catálogo', () => {
    const view = viewWith([])
    expect(addedMacrosByMeal([addition({ foodId: 'borrado' })], null, view.catalog)).toEqual({})
  })
})

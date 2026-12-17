import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { FOODS, LENTEJAS_CON_POLLO } from '@/test/dayFixtures'
import { mealDefaults } from './mealDefaults'
import type { BatchContext } from './mealBatch'

const batch: BatchContext = {
  id: 'b1',
  dishId: LENTEJAS_CON_POLLO.id,
  cookOn: DAY,
  meals: [
    { date: DAY, meal: 'lunch' },
    { date: '2026-11-04', meal: 'lunch' },
  ],
  away: [],
}

function defaults(extra: Parameters<typeof dayData>[0] = {}, batches = new Map()) {
  const view = buildDayView(dayData(extra), DAY)
  return mealDefaults({ view, date: DAY, batches })
}

const realLog = (userId: string, fromPot = false) => ({
  userId,
  status: 'eaten' as const,
  awaySize: null,
  macros: null,
  ...(fromPot ? { fromPot: true } : {}),
})

describe('mealDefaults con lo añadido (fase 36 C)', () => {
  it('lo añadido sale en las líneas y en los macros de lo que se apunta solo', () => {
    const added = [{ id: 'a1', date: DAY, meal: 'lunch' as const, userId: 'u1', foodId: FOODS.huevo.id, grams: 120, kind: 'protein' as const }]
    const base = defaults().find((item) => item.meal === 'lunch')!
    const lunch = defaults({ additions: added }).find((item) => item.meal === 'lunch')!
    expect(lunch.lines).toContainEqual({ foodId: FOODS.huevo.id, quantity: 120, userId: 'u1' })
    const protein = (item: typeof lunch) => item.logs.find((log) => log.userId === 'u1')!.macros!.protein
    expect(protein(lunch)).toBeCloseTo(protein(base) + 15, 5)
  })
})

describe('mealDefaults', () => {
  it('propone a quienes comen y asigna las líneas a cada persona', () => {
    const lunch = defaults().find((item) => item.meal === 'lunch')!
    expect(lunch.logs.map((log) => log.userId)).toEqual(['u1', 'u2'])
    expect(lunch.lines.some((line) => line.userId === 'u1')).toBe(true)
    expect(lunch.lines.some((line) => line.userId === 'u2')).toBe(true)
    expect(lunch.logs.every((log) => log.status === 'eaten')).toBe(true)
  })

  it('deja fuera a quien tiene la comida marcada como fuera en el plan', () => {
    const away = { date: DAY, meal: 'lunch' as const, userId: 'u1' }
    const lunch = defaults({ plan: { choices: [], personChoices: [], away: [away], batches: [] } }).find(
      (item) => item.meal === 'lunch',
    )!
    expect(lunch.logs.map((log) => log.userId)).toEqual(['u2'])
    expect(lunch.lines.every((line) => line.userId !== 'u1')).toBe(true)
  })

  it('con una confirmación desde la olla empieza ya empezada y guarda el origen', () => {
    const confirmation: MealConfirmation = {
      date: DAY,
      meal: 'lunch',
      missing: [],
      logs: [realLog('u1', true)],
    }
    const lunch = defaults({ confirmations: [confirmation] }, new Map([['lunch', batch]])).find(
      (item) => item.meal === 'lunch',
    )!
    expect(lunch.basis).toEqual(['u1'])
    expect(lunch.logs.map((log) => log.userId)).toEqual(['u2'])
    expect(lunch.logs[0].fromPot).toBe(true)
    expect(lunch.lines.filter((line) => line.userId == null)).toEqual([])
    expect(lunch.cooked).toBeNull()
  })

  it('no propone comidas libres', () => {
    const view = buildDayView(dayData(), DAY)
    const free = { ...view, menu: view.menu.map((entry) => ({ ...entry, isFree: true })) }
    expect(mealDefaults({ view: free, date: DAY, batches: new Map() })).toEqual([])
  })

  it('incluye la tanda cocinada y sus raciones', () => {
    const lunch = defaults({}, new Map([['lunch', batch]])).find((item) => item.meal === 'lunch')!
    expect(lunch.cooked).toMatchObject({ dishId: batch.dishId, location: 'fridge' })
    expect(lunch.lines.some((line) => 'dishId' in line && line.dishId === batch.dishId)).toBe(true)
  })

  it('no devuelve una comida si todos ya tienen confirmación real', () => {
    const confirmation: MealConfirmation = {
      date: DAY,
      meal: 'lunch',
      missing: [],
      logs: [realLog('u1'), realLog('u2')],
    }
    expect(defaults({ confirmations: [confirmation] }).some((item) => item.meal === 'lunch')).toBe(false)
  })
})

describe('mealDefaults no apunta el batido (fase 46)', () => {
  // Con tanta proteína por cubrir, el día pide batido en la merienda de Daniel.
  const profile = { ...DANIEL_PROFILE, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id }
  const extra = { profiles: [profile, LAURA_PROFILE] }
  const snackOf = (items: ReturnType<typeof defaults>) => items.find((item) => item.meal === 'snack')!
  const logOfUser = (item: ReturnType<typeof snackOf>, userId: string) => item.logs.find((log) => log.userId === userId)!
  const person = buildDayView(dayData(extra), DAY).people[0]
  const shake = person.portions!.shake!

  it('ni gasta la proteína en polvo ni cuenta sus macros', () => {
    const snack = snackOf(defaults(extra))
    expect(snack.lines.some((line) => 'foodId' in line && line.foodId === FOODS.whey.id)).toBe(false)
    const planned = person.portions!.meals.snack!.macros
    expect(logOfUser(snack, 'u1').macros!.protein).toBeCloseTo(planned.protein - shake.grams * 0.8, 0)
  })

  it('tampoco uno añadido a mano', () => {
    const added = [{ id: 'a1', date: DAY, meal: 'snack' as const, userId: 'u1', foodId: FOODS.whey.id, grams: 60, kind: 'shake' as const }]
    const snack = snackOf(defaults({ ...extra, additions: added }))
    expect(snack.lines.some((line) => 'foodId' in line && line.foodId === FOODS.whey.id)).toBe(false)
    expect(logOfUser(snack, 'u1').macros!.protein).toBeCloseTo(logOfUser(snackOf(defaults(extra)), 'u1').macros!.protein, 0)
  })

  it('si el batido sustituye a la comida, esa persona la deja pendiente y la otra no se ve afectada', () => {
    const replaces = { profiles: [{ ...profile, shakeReplacesMeal: true }, LAURA_PROFILE] }
    const snack = snackOf(defaults(replaces))
    expect(snack.logs.map((log) => log.userId)).toEqual(['u2'])
    expect(snack.lines.every((line) => line.userId !== 'u1')).toBe(true)
  })

  it('si es la única que come, la comida sustituida no sale', () => {
    const replaces = { profiles: [{ ...profile, shakeReplacesMeal: true }, LAURA_PROFILE] }
    const away = { date: DAY, meal: 'snack' as const, userId: 'u2' }
    const plan = { choices: [], personChoices: [], away: [away], batches: [] }
    expect(defaults({ ...replaces, plan }).some((item) => item.meal === 'snack')).toBe(false)
  })

  it('con el batido ya tomado ese día, la comida sustituida sí se apunta', () => {
    const replaces = { profiles: [{ ...profile, shakeReplacesMeal: true }, LAURA_PROFILE] }
    const taken: MealConfirmation = {
      date: DAY,
      meal: 'breakfast',
      missing: [],
      logs: [
        {
          ...realLog('u1'),
          detail: { v: 1, mains: {}, lines: { [`shake:${FOODS.whey.id}:u1`]: 30 }, other: [], added: [], finished: [], byEye: [] },
        },
      ],
    }
    expect(snackOf(defaults({ ...replaces, confirmations: [taken] })).logs.map((log) => log.userId)).toEqual(['u1', 'u2'])
  })

  it('la otra persona y las demás comidas quedan como sin batido', () => {
    const lunch = defaults(extra).find((item) => item.meal === 'lunch')!
    expect(logOfUser(snackOf(defaults(extra)), 'u2')).toEqual(logOfUser(snackOf(defaults()), 'u2'))
    expect(lunch.logs.map((log) => log.userId)).toEqual(['u1', 'u2'])
  })
})


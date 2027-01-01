import { describe, expect, it } from 'vitest'
import { buildDayView, type DayPerson } from '@/lib/dayView'
import type { MealAddition } from '@/lib/mealAdditions'
import type { MealConfirmation } from '@/lib/mealLogs'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { FOODS, foodItem, makeDiet, option, slot, standardDiet } from '@/test/dayFixtures'
import { moveText, pendingShake, shakeMove } from './shakeMove'

const base = standardDiet()
const diet = makeDiet('dm', '2026-10-26', [...base.slots, slot('mid_morning', [option('Fruta', [foodItem(FOODS.yogur, 125)])])])
// Con tanta proteína por cubrir, el día pide batido en la media mañana de Daniel.
const profile = { ...DANIEL_PROFILE, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id, shakeMeal: 'mid_morning' as const }

const viewOf = (additions: MealAddition[] = [], shakeProfile = profile) =>
  buildDayView(
    dayData({ profiles: [shakeProfile, LAURA_PROFILE], diets: [diet], dietsById: new Map([[diet.id, diet]]), additions }),
    DAY,
  )
const daniel = (additions: MealAddition[] = [], extra: Partial<DayPerson> = {}): DayPerson => ({
  ...viewOf(additions).people[0],
  ...extra,
})
const added = (meal: MealAddition['meal']): MealAddition => ({
  id: 'a1',
  date: DAY,
  meal,
  userId: 'u1',
  foodId: FOODS.whey.id,
  grams: 35,
  kind: 'shake',
})
const logged = (meal: MealConfirmation['meal'], lines: Record<string, number> = {}): MealConfirmation => ({
  date: DAY,
  meal,
  missing: [],
  logs: [
    {
      userId: 'u1',
      status: 'eaten',
      awaySize: null,
      macros: null,
      detail: { v: 1, mains: {}, lines, other: [], added: [], finished: [], byEye: [] },
    },
  ],
})
const move = (person: DayPerson, confirmations: MealConfirmation[] = [], today = DAY, view = viewOf()) =>
  shakeMove(view, person, confirmations, DAY, today)

describe('shakeMove', () => {
  it('el batido del plan pasa a la merienda sin fila que cambiar', () => {
    const person = daniel()
    const { grams } = person.portions!.shake!
    expect(move(person)).toEqual({ from: 'mid_morning', to: 'snack', grams, foodId: FOODS.whey.id, replacesMeal: false, addition: null })
  })

  it('un batido añadido se mueve en los dos sentidos', () => {
    expect(move(daniel([added('snack')]))).toMatchObject({ from: 'snack', to: 'mid_morning', grams: 35, addition: added('snack') })
    expect(move(daniel([added('mid_morning')]))).toMatchObject({ from: 'mid_morning', to: 'snack', grams: 35 })
  })

  it('se puede mover aunque la comida de origen ya se haya apuntado sin el batido', () => {
    expect(move(daniel(), [logged('mid_morning')])).toMatchObject({ to: 'snack' })
  })

  it('en un día futuro también', () => {
    expect(move(daniel(), [], '2026-11-01')).not.toBeNull()
  })

  it('no en un día pasado', () => {
    expect(move(daniel(), [], '2026-11-04')).toBeNull()
  })

  it('no con el batido desactivado o sin perfil', () => {
    const person = daniel()
    expect(move({ ...person, profile: { ...person.profile!, shakeEnabled: false } })).toBeNull()
    expect(move({ ...person, profile: null })).toBeNull()
  })

  it('no sin batido ese día', () => {
    const person = daniel()
    expect(move({ ...person, portions: { ...person.portions!, shake: null } })).toBeNull()
  })

  it('no con el batido en una comida que no es media mañana ni merienda', () => {
    expect(move(daniel([added('dinner')]))).toBeNull()
  })

  it('no con el batido ya tomado', () => {
    expect(move(daniel(), [logged('mid_morning', { [`shake:${FOODS.whey.id}:u1`]: 35 })])).toBeNull()
  })

  it('no si la comida de destino ya está apuntada', () => {
    expect(move(daniel(), [logged('snack')])).toBeNull()
  })

  it('no si la persona come fuera en el destino', () => {
    expect(move(daniel([], { awayMeals: ['snack'] }))).toBeNull()
  })

  it('no si el destino no existe, es libre o no tiene opción', () => {
    const person = daniel()
    const withSnack = (change: object | null) => ({
      ...person,
      menu: person.menu.flatMap((entry) => (entry.meal !== 'snack' ? [entry] : change ? [{ ...entry, ...change }] : [])),
    })
    expect(move(withSnack(null))).toBeNull()
    expect(move(withSnack({ isFree: true }))).toBeNull()
    expect(move(withSnack({ option: null }))).toBeNull()
  })
})

describe('shakeMove: dosis en el destino (el batido sustituye a la comida)', () => {
  // La merienda es mucho más rica en proteína que la media mañana: sustituirla quita más.
  const rich = makeDiet('dr', '2026-10-26', [
    ...base.slots.filter((item) => item.meal !== 'snack'),
    slot('mid_morning', [option('Fruta', [foodItem(FOODS.yogur, 125)])]),
    slot('snack', [option('Yogur', [foodItem(FOODS.yogur, 500)])]),
  ])
  const replacing = { ...profile, proteinGPerKg: 2.4, shakeReplacesMeal: true }
  const viewOf = (additions: MealAddition[] = []) =>
    buildDayView(
      dayData({ profiles: [replacing, LAURA_PROFILE], diets: [rich], dietsById: new Map([[rich.id, rich]]), additions }),
      DAY,
    )
  const dose = (meal: MealAddition['meal'], grams: number): MealAddition => ({ ...added(meal), grams })
  const moveWith = (additions: MealAddition[]) => {
    const view = viewOf(additions)
    return move(view.people[0], [], DAY, view)
  }

  it('al pasar a la merienda la dosis cubre la proteína que quita esa merienda', () => {
    const atMorning = viewOf().people[0].portions!.shake!
    const result = moveWith([])
    expect(result).toMatchObject({ from: 'mid_morning', to: 'snack' })
    expect(result!.grams).toBeGreaterThan(atMorning.grams)
  })

  it('un batido añadido también se recalcula, en los dos sentidos', () => {
    const toSnack = moveWith([dose('mid_morning', 20)])
    expect(toSnack!.grams).toBeGreaterThan(20)
    // Hacia la media mañana, con menos que reponer, la dosis baja.
    const toMorning = moveWith([dose('snack', 50)])
    expect(toMorning!.grams).toBeLessThan(50)
  })

  it('sin el ajuste conserva los gramos de origen', () => {
    expect(move(daniel([added('mid_morning')]))!.grams).toBe(35)
  })
})

describe('pendingShake', () => {
  // Apuntada sola: nunca apunta el batido, así que queda sin marcar.
  const base = logged('mid_morning')
  const automatic = { ...base, logs: base.logs.map((log) => ({ ...log, autoConfirmed: true as const })) }
  const asked = (person: DayPerson, time: string) =>
    pendingShake(person, { meal: 'mid_morning', confirmations: [automatic], date: DAY, now: new Date(`${DAY}T${time}:00`) })

  it('pregunta por el batido sin marcar desde su hora personal, no desde la de por defecto (regresión)', () => {
    const late = { ...DEFAULT_MEAL_TIMES, workday: { ...DEFAULT_MEAL_TIMES.workday, mid_morning: '12:00' } }
    expect(asked(daniel(), '10:30')).not.toBeNull()
    expect(asked(daniel([], { mealTimes: late }), '10:30')).toBeNull()
    expect(asked(daniel([], { mealTimes: late }), '11:30')).not.toBeNull()
  })
})

describe('moveText', () => {
  it('nombra la comida de destino', () => {
    expect(moveText('snack')).toBe('Mover a la merienda')
    expect(moveText('mid_morning')).toBe('Mover a media mañana')
  })
})

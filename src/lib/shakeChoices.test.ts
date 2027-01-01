import { describe, expect, it } from 'vitest'
import { shakeReplaces } from '@/lib/dayPortions'
import { projectedDay } from '@/lib/dayProjection'
import { buildDayView, withShake, withoutShakeSwap } from '@/lib/dayView'
import type { MealAddition } from '@/lib/mealAdditions'
import { shakeDosesFor } from '@/lib/mealNeedsShake'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { FOODS, makeDiet, slot, standardDiet } from '@/test/dayFixtures'
import { shakeChoices, shakeSwitch } from './shakeChoices'
import { addShakeDose, SHAKE_COVERED_G } from './shakeDose'

// La whey de las pruebas da 80 g de proteína por 100 g.
const shaky = { ...DANIEL_PROFILE, shakeEnabled: true, shakeFoodId: FOODS.whey.id, shakeMeal: 'snack' as const }
const build = (additions: MealAddition[] = [], profile = shaky) => buildDayView(dayData({ profiles: [profile, LAURA_PROFILE], additions }), DAY)
const shake = (grams: number, replacesMeal: boolean | null): MealAddition => ({
  id: 'a1',
  date: DAY,
  meal: 'snack',
  userId: 'u1',
  foodId: FOODS.whey.id,
  grams,
  kind: 'shake',
  replacesMeal,
})
// El objetivo de proteína que deja el día `short` g por debajo.
const withShortfall = (short: number) => {
  const view = build()
  const person = view.people[0]
  const projected = projectedDay(view, person, [], DAY).protein
  if (person.status.status !== 'ready') throw new Error('sin objetivo')
  return { view, person: { ...person, status: { ...person.status, target: { ...person.status.target, proteinG: projected + short } } } }
}

describe('addShakeDose', () => {
  it('se ajusta a lo que falta, de 5 en 5 g de polvo, entre 10 g y 40 g de proteína', () => {
    const whey75 = { ...FOODS.whey, protein: 75 }
    expect(addShakeDose(shaky, whey75, 12)?.grams).toBe(15)
    expect(addShakeDose(shaky, whey75, 1)?.grams).toBe(10)
    expect(addShakeDose(shaky, whey75, 200)?.grams).toBe(50)
    expect(addShakeDose({ ...shaky, shakeEnabled: false }, whey75, 12)).toBeNull()
  })
})

describe('shakeReplaces', () => {
  it('manda la elección de la fila; sin ella, el perfil; y nunca en almuerzo o cena', () => {
    const yes = { shakeReplacesMeal: true }
    const no = { shakeReplacesMeal: false }
    expect(shakeReplaces(yes, 'snack', { meal: 'snack', replacesMeal: null })).toBe(true)
    expect(shakeReplaces(yes, 'snack', { meal: 'snack', replacesMeal: false })).toBe(false)
    expect(shakeReplaces(no, 'snack', { meal: 'snack', replacesMeal: true })).toBe(true)
    expect(shakeReplaces(no, 'snack', { meal: 'mid_morning', replacesMeal: true })).toBe(false)
    expect(shakeReplaces(yes, 'lunch', { meal: 'lunch', replacesMeal: true })).toBe(false)
  })
})

describe('shakeChoices', () => {
  it('sustituir se evalúa con el día sin la comida y lo deja cubierto', () => {
    const { view, person } = withShortfall(8)
    const { add, swap } = shakeChoices(view, person, 'snack', [], DAY)!
    expect(add.grams).toBe(10)
    expect(swap).not.toBeNull()
    expect(swap!.grams).toBeGreaterThan(add.grams)
    const swapped = withShake(view, person, { meal: 'snack', foodId: swap!.foodId, grams: swap!.grams, replacesMeal: true })
    expect(swapped.portions!.meals.snack!.replacedByShake).toBe(true)
    if (person.status.status !== 'ready') throw new Error('sin objetivo')
    expect(person.status.target.proteinG - projectedDay(view, swapped, [], DAY).protein).toBeLessThan(SHAKE_COVERED_G)
  })

  it('si sustituir pide más del máximo por toma, solo queda añadir', () => {
    const { view, person } = withShortfall(60)
    expect(shakeChoices(view, person, 'snack', [], DAY)!.swap).toBeNull()
  })

  it('en el almuerzo no se sustituye', () => {
    const { view, person } = withShortfall(12)
    expect(shakeChoices(view, person, 'lunch', [], DAY)!.swap).toBeNull()
  })
})

describe('el batido añadido decide por sí mismo', () => {
  const replacer = { ...shaky, shakeReplacesMeal: true }

  it('sin elección sigue al perfil, y la elección contraria manda en los dos sentidos', () => {
    const replaced = (additions: MealAddition[], profile: typeof shaky) => build(additions, profile).people[0].portions!.meals.snack!.replacedByShake
    expect(replaced([shake(30, null)], replacer)).toBe(true)
    expect(replaced([shake(30, false)], replacer)).toBeUndefined()
    expect(replaced([shake(30, true)], shaky)).toBe(true)
    expect(replaced([shake(30, null)], shaky)).toBeUndefined()
  })

  it('solo afecta a quien lo toma', () => {
    const [, plain] = build().people
    const [, other] = build([shake(30, true)]).people
    expect(other.portions!.meals.snack).toEqual(plain.portions!.meals.snack)
  })

  it('para los avisos, la comida sustituida es solo el batido', () => {
    const data = dayData({ profiles: [shaky, LAURA_PROFILE], additions: [shake(30, true)] })
    expect(shakeDosesFor(data, [DAY]).find((item) => item.user_id === 'u1')!.only).toBe(true)
  })

  it('para la ración de otro plato se anula también la elección de la fila', () => {
    const person = withoutShakeSwap(build([shake(30, true)]).people[0])
    expect(person.additions[0].replacesMeal).toBe(false)
  })

  it('«⋯» ofrece el otro modo', () => {
    const view = build([shake(30, true)])
    expect(shakeSwitch(view, view.people[0], 'snack', [], DAY, DAY)).toMatchObject({ meal: 'snack', replacesMeal: false })
  })
})

describe('si la comida del batido del perfil es libre ese día', () => {
  it('el comodín que cae a la otra comida se puede cambiar desde «⋯»', () => {
    const base = standardDiet()
    const diet = makeDiet('dl', '2026-10-26', [...base.slots, slot('mid_morning', [], { isFree: true })])
    const profile = { ...shaky, proteinGPerKg: 4, shakeMeal: 'mid_morning' as const, shakeReplacesMeal: true }
    const view = buildDayView(dayData({ profiles: [profile, LAURA_PROFILE], diets: [diet], dietsById: new Map([[diet.id, diet]]) }), DAY)
    const person = view.people[0]
    expect(person.portions!.shake!.meal).toBe('snack')
    expect(shakeSwitch(view, person, 'snack', [], DAY, DAY)).toMatchObject({ meal: 'snack', replacesMeal: false })
  })
})

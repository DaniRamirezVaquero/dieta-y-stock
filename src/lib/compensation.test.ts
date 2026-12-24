import { describe, expect, it } from 'vitest'
import { detectExcess, proposeCompensation, remainingKcal, type Compensation } from '@/lib/compensation'
import { applyCompensation, undoMealCompensation } from '@/lib/compensationApply'
import { projectedDay } from '@/lib/dayProjection'
import { buildDayView, type DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { ExtraMeal } from '@/lib/extraMeals'
import type { MealConfirmation, MealStatus } from '@/lib/mealLogs'
import type { DayData } from '@/lib/today'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import {
  dishItem,
  foodItem,
  FOODS,
  ingredient,
  main,
  makeDiet,
  makeDish,
  option,
  SALMON_CON_PATATA,
  slot,
} from '@/test/dayFixtures'

const NOW = new Date(`${DAY}T08:00:00`)

const build = (extra: Partial<DayData> = {}) => buildDayView(dayData(extra), DAY)
const me = (view: DayView) => view.people[0]
const targetOf = (view: DayView) => {
  const { status } = me(view)
  if (status.status !== 'ready') throw new Error('sin objetivo')
  return status.target
}

const log = (meal: MealType, kcal: number, protein = 0, status: MealStatus = 'adjusted'): MealConfirmation => ({
  date: DAY,
  meal,
  missing: [],
  logs: [{ userId: 'u1', status, awaySize: null, macros: { kcal, protein, carbs: 0, fat: 0 } }],
})

// El desayuno apuntado con lo justo para que la previsión del día quede en `pct` % sobre el objetivo.
type ExcessOptions = { status?: MealStatus; protein?: number; extra?: Partial<DayData> }

function withExcess(pct: number, { status = 'adjusted', protein, extra = {} }: ExcessOptions = {}) {
  const view = build(extra)
  const breakfast = me(view).portions!.meals.breakfast!.macros
  const kcal = Math.round(breakfast.kcal + targetOf(view).kcal * (1 + pct / 100) - me(view).portions!.planned.kcal)
  return { ...view, confirmations: [log('breakfast', kcal, protein ?? breakfast.protein, status)] }
}

const propose = (view: DayView) => proposeCompensation(view, 'u1', DAY, NOW)
const forecastOf = (view: DayView) => projectedDay(view, me(view), view.confirmations, DAY)
const gramsIn = (view: DayView, meal: MealType, person = 0) =>
  Object.fromEntries(view.people[person].portions!.meals[meal]!.mains.map((main) => [main.foodId, main.grams]))

describe('umbral', () => {
  it('con estimación: al 14 % no dispara y al 16 % sí', () => {
    expect(propose(withExcess(14, { status: 'free' }))).toBeNull()
    expect(propose(withExcess(16, { status: 'free' }))?.thresholdPct).toBe(15)
  })

  it('con todo exacto: al 9 % no dispara y al 11 % sí', () => {
    expect(propose(withExcess(9))).toBeNull()
    expect(propose(withExcess(11))?.thresholdPct).toBe(10)
  })

  it('justo en el umbral no dispara (estrictamente mayor)', () => {
    const view = withExcess(10)
    const { kcal } = targetOf(view)
    const over = forecastOf(view).kcal - Math.floor(kcal * 1.1)
    view.confirmations[0].logs[0].macros!.kcal -= over
    expect(propose(view)).toBeNull()
  })

  it('mezcla de exacto y estimado usa el 15 %', () => {
    const view = withExcess(13)
    const lunch = me(view).portions!.meals.lunch!.macros
    const mixed = { ...view, confirmations: [...view.confirmations, log('lunch', lunch.kcal, lunch.protein, 'away')] }
    expect(propose(mixed)).toBeNull()
  })

  it('una puntual estimada sube el umbral; la de alimentos no', () => {
    const extraMeal = (source: 'estimate' | 'foods'): ExtraMeal => ({
      id: 'x1',
      date: DAY,
      time: '18:00',
      name: null,
      away: source === 'estimate',
      createdBy: 'u1',
      people: [
        { userId: 'u1', source, items: [], macros: { kcal: 1, protein: 0, carbs: 0, fat: 0 }, estimate: null, missing: [], confirmedAt: null },
      ],
    })
    expect(propose({ ...withExcess(12), extraMeals: [extraMeal('estimate')] })).toBeNull()
    expect(propose({ ...withExcess(12), extraMeals: [extraMeal('foods')] })?.thresholdPct).toBe(10)
  })

  it('la comida fuera derivada del plan cuenta como estimada', () => {
    const away = [{ date: DAY, meal: 'breakfast' as const, userId: 'u1' }]
    const view = build({ plan: { choices: [], personChoices: [], away, batches: [] } })
    const lunch = me(view).portions!.meals.lunch!.macros
    const eaten = Math.round(lunch.kcal + targetOf(view).kcal * 1.3 - forecastOf(view).kcal)
    const logged = { ...view, confirmations: [log('lunch', eaten, lunch.protein)] }
    expect(detectExcess(logged, 'u1', DAY, new Date(`${DAY}T13:00:00`))?.thresholdPct).toBe(15)
  })

  it('saltar dos comidas y pasarse en el almuerzo sin superar el umbral neto no dispara', () => {
    const view = build()
    const { meals, planned } = me(view).portions!
    const freed = meals.breakfast!.macros.kcal + meals.snack!.macros.kcal
    const lunch = meals.lunch!.macros.kcal + freed + targetOf(view).kcal * 1.05 - planned.kcal
    const confirmations = [log('breakfast', 0, 0, 'skipped'), log('snack', 0, 0, 'skipped'), log('lunch', lunch)]
    expect(lunch).toBeGreaterThan(meals.lunch!.macros.kcal * 1.2)
    expect(propose({ ...view, confirmations })).toBeNull()
  })

  it('pasarse solo de proteína con las kcal cuadradas no dispara', () => {
    expect(propose(withExcess(0, { protein: 200 }))).toBeNull()
  })

  it('sin comidas pendientes en casa o en un día sin plan no hay nada', () => {
    const done = { ...build(), confirmations: (['breakfast', 'lunch', 'snack', 'dinner'] as const).map((meal) => log(meal, 1500)) }
    expect(propose(done)).toBeNull()
    const away = (['breakfast', 'lunch', 'snack', 'dinner'] as const).map((meal) => ({ date: DAY, meal, userId: 'u1' }))
    const noPlan = build({ plan: { choices: [], personChoices: [], away, batches: [] } })
    expect(propose({ ...noPlan, confirmations: [log('breakfast', 9000)] })).toBeNull()
    expect(proposeCompensation(build(), 'nadie', DAY, NOW)).toBeNull()
  })
})

describe('reparto', () => {
  it('tras el desayuno recorta almuerzo, merienda y cena sin bajar de los suelos', () => {
    const view = withExcess(90, { protein: 250 })
    const result = propose(view)!
    expect(result.meals.map((meal) => meal.meal)).toEqual(['lunch', 'snack', 'dinner'])
    const after = applyCompensation(view, DAY, result)
    expect(gramsIn(after, 'lunch')[FOODS.lentejas.id]).toBeGreaterThanOrEqual(30)
    expect(gramsIn(after, 'lunch')[FOODS.pollo.id]).toBeGreaterThanOrEqual(60)
    expect(gramsIn(after, 'dinner')[FOODS.patata.id]).toBeGreaterThanOrEqual(30)
    expect(gramsIn(after, 'dinner')[FOODS.salmon.id]).toBeGreaterThanOrEqual(60)
    expect(forecastOf(after).kcal).toBeCloseTo(result.afterKcal, 5)
    expect(remainingKcal(result)).toBeGreaterThan(0)
  })

  it('un exceso que cabe en los hidratos recorta un poco de cada comida y nada de proteína', () => {
    const rice = makeDish('d-arroz', 'Arroz con pollo', [main(FOODS.pollo, 'main_protein'), main(FOODS.arroz, 'main_carb')])
    const diet = makeDiet('d2', '2026-10-26', [
      slot('breakfast', [option('Pan', [foodItem(FOODS.pan, 60)])]),
      slot('lunch', [option(rice.name, [dishItem(rice)])]),
      slot('dinner', [option(SALMON_CON_PATATA.name, [dishItem(SALMON_CON_PATATA)])]),
    ])
    const view = withExcess(11, { extra: { diets: [diet], dietsById: new Map([[diet.id, diet]]), dishes: [rice, SALMON_CON_PATATA] } })
    // Exceso justo por encima del umbral: la parte que no cabe en los hidratos se queda sin compensar.
    const result = propose(view)!
    expect(result.meals.map((meal) => meal.meal)).toEqual(['lunch', 'dinner'])
    expect(result.meals.flatMap((meal) => meal.lines.map((line) => line.foodId))).toEqual([FOODS.arroz.id, FOODS.patata.id])
    expect(result.afterKcal).toBeLessThan(result.forecastKcal)
  })

  it('la merienda desaparece cuando ni con todo a mínimos cuadra, y deja de tener fijos', () => {
    const view = withExcess(60)
    const result = propose(view)!
    expect(result.meals.find((meal) => meal.meal === 'snack')).toMatchObject({ dropped: true, lines: [] })
    const after = applyCompensation(view, DAY, result)
    expect(me(after).portions!.meals.snack!.macros.kcal).toBe(0)
    expect(me(after).menu.find((entry) => entry.meal === 'snack')!.option!.items).toEqual([])
    // Las líneas fijas de los platos siguen igual.
    expect(me(after).menu.find((entry) => entry.meal === 'lunch')).toBe(me(view).menu.find((entry) => entry.meal === 'lunch'))
  })

  it('el batido no se reduce aunque desaparezca la merienda', () => {
    const profile = { ...DANIEL_PROFILE, proteinGPerKg: 3.5, shakeEnabled: true, shakeFoodId: FOODS.whey.id }
    const view = withExcess(60, { protein: 250, extra: { profiles: [profile, LAURA_PROFILE] } })
    const { shake } = me(view).portions!
    expect(shake?.meal).toBe('snack')
    const after = applyCompensation(view, DAY, propose(view))
    expect(me(after).portions!.shake).toEqual(shake)
    expect(me(after).portions!.meals.snack!.macros.kcal).toBeCloseTo((400 * shake!.grams) / 100, 5)
  })

  it('la parte de la otra persona no cambia y la olla suma las dos', () => {
    const view = withExcess(60)
    const after = applyCompensation(view, DAY, propose(view))
    expect(after.people[1]).toBe(view.people[1])
    const pot = (day: DayView) => gramsIn(day, 'lunch')[FOODS.pollo.id] + gramsIn(day, 'lunch', 1)[FOODS.pollo.id]
    const mine = gramsIn(view, 'lunch')[FOODS.pollo.id] - gramsIn(after, 'lunch')[FOODS.pollo.id]
    expect(pot(view) - pot(after)).toBe(mine)
  })

  it('sin nada que recortar, devuelve el exceso entero sin compensar', () => {
    const view = withExcess(30)
    const done = [...view.confirmations, log('lunch', me(view).portions!.meals.lunch!.macros.kcal), log('dinner', me(view).portions!.meals.dinner!.macros.kcal)]
    const result = proposeCompensation({ ...view, confirmations: [...done] }, 'u1', DAY, NOW)!
    // Solo queda la merienda: desaparece entera y el resto se queda sin compensar.
    expect(result.meals).toHaveLength(1)
    expect(remainingKcal(result)).toBeGreaterThan(0)
  })
})

describe('proteína', () => {
  it('si aún falta, se protegen las principales de proteína y el hidrato del plato sí se recorta', () => {
    const view = withExcess(60, { protein: 0 })
    expect(forecastOf(view).protein).toBeLessThan(targetOf(view).proteinG)
    const after = applyCompensation(view, DAY, propose(view))
    expect(gramsIn(after, 'lunch')[FOODS.pollo.id]).toBe(gramsIn(view, 'lunch')[FOODS.pollo.id])
    expect(gramsIn(after, 'dinner')[FOODS.salmon.id]).toBe(gramsIn(view, 'dinner')[FOODS.salmon.id])
    // Las lentejas tienen mucha proteína, pero en el plato hacen de hidrato.
    expect(gramsIn(after, 'lunch')[FOODS.lentejas.id]).toBeLessThan(gramsIn(view, 'lunch')[FOODS.lentejas.id])
    expect(gramsIn(after, 'dinner')[FOODS.patata.id]).toBeLessThan(gramsIn(view, 'dinner')[FOODS.patata.id])
  })

  it('con proteína de sobra, el recorte no la deja por debajo del objetivo', () => {
    const target = targetOf(build()).proteinG
    for (const protein of [60, 80, 120]) {
      const view = withExcess(60, { protein })
      if (forecastOf(view).protein < target) continue
      const after = applyCompensation(view, DAY, propose(view))
      expect(forecastOf(after).protein).toBeGreaterThanOrEqual(target - 5)
    }
    const view = withExcess(60, { protein: 250 })
    const after = applyCompensation(view, DAY, propose(view))
    expect(gramsIn(after, 'dinner')[FOODS.salmon.id]).toBeLessThan(gramsIn(view, 'dinner')[FOODS.salmon.id])
  })
})

describe('guardar y deshacer', () => {
  const view = withExcess(60)
  const result = propose(view)!

  it('sobrevive a JSON', () => {
    const stored = JSON.parse(JSON.stringify(result)) as Compensation
    expect(applyCompensation(view, DAY, stored)).toEqual(applyCompensation(view, DAY, result))
  })

  it('se deshace por comida', () => {
    const undone = undoMealCompensation(result, 'dinner')!
    const after = applyCompensation(view, DAY, undone)
    expect(gramsIn(after, 'dinner')).toEqual(gramsIn(view, 'dinner'))
    expect(forecastOf(after).kcal).toBeCloseTo(undone.afterKcal, 5)
    expect(undoMealCompensation(undone, 'dinner')).toBe(undone)
    expect(undoMealCompensation(undoMealCompensation(undone, 'lunch')!, 'snack')).toBeNull()
  })

  it('no se aplica a otra fecha ni a otra opción, y nunca agranda', () => {
    expect(applyCompensation(view, '2026-11-04', result)).toBe(view)
    const other = { ...result, meals: result.meals.map((meal) => ({ ...meal, optionId: 'otra' })) }
    expect(me(applyCompensation(view, DAY, other)).portions).toEqual(me(view).portions)
    const once = applyCompensation(view, DAY, result)
    const lunchOnly = { ...result, meals: result.meals.filter((meal) => meal.meal !== 'snack') }
    expect(me(applyCompensation(once, DAY, lunchOnly)).portions).toEqual(me(once).portions)
  })
})

describe('raciones especiales', () => {
  it('un plato de proporción fija baja entero y los huevos, por unidades enteras', () => {
    const bizcocho = {
      ...makeDish('d-bizcocho', 'Bizcocho', [
        main(FOODS.arroz, 'main_carb'),
        ingredient(FOODS.zanahoria, { amount: 50, basis: 'serving', countsKcal: true }),
      ]),
      proportion: { referenceG: 100, minTotalG: null, maxTotalG: null },
    }
    const tortilla = makeDish('d-tortilla', 'Tortilla', [main(FOODS.huevo, 'main_protein')])
    const diet = makeDiet('d3', '2026-10-26', [
      slot('breakfast', [option('Pan', [foodItem(FOODS.pan, 60)])]),
      slot('lunch', [option(bizcocho.name, [dishItem(bizcocho)])]),
      slot('dinner', [option(tortilla.name, [dishItem(tortilla)])]),
    ])
    const extra = { diets: [diet], dietsById: new Map([[diet.id, diet]]), dishes: [bizcocho, tortilla] }
    const view = withExcess(60, { protein: 250, extra })
    const result = propose(view)!
    const after = applyCompensation(view, DAY, result)
    const lunch = gramsIn(after, 'lunch')
    expect(lunch[FOODS.arroz.id]).toBeLessThan(gramsIn(view, 'lunch')[FOODS.arroz.id])
    expect(lunch[FOODS.zanahoria.id]).toBe(Math.round(lunch[FOODS.arroz.id] / 2))
    expect(gramsIn(after, 'dinner')[FOODS.huevo.id] % 60).toBe(0)
    expect(forecastOf(after).kcal).toBeCloseTo(result.afterKcal, 0)
  })
})

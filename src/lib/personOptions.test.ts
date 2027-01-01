// Opción por persona (fase 25A) de punta a punta en la lógica pura: u1 come la de la casa (lentejas con pollo) y u2
// elige para sí el salmón con patata en el almuerzo.
import { describe, expect, it } from 'vitest'
import {
  DISHES,
  FOODS,
  LENTEJAS_CON_POLLO,
  SALMON_CON_PATATA,
  ZANAHORIA_SERVING,
  dishItem,
  foodItem,
  ingredient,
  main,
  makeDish,
  makeProfile,
  makeTarget,
  option,
  slot,
  standardDiet,
} from '@/test/dayFixtures'
import { DAY, dayData } from '@/test/dayData'
import { buildDayMenu, personMenu } from './dayMenu'
import { computeDayPortions } from './dayPortions'
import { buildDayView, homePortions, mealGroups } from './dayView'
import type { Diet } from './diets'
import type { BatchContext } from './mealBatch'
import { consumptionProposal, mealUsage } from './mealConsumption'
import { plannedMealMacros } from './mealIntake'
import { mealNeedsFor } from './mealNeeds'
import { dishServing } from './mealOther'
import { batchSummary, mealServings, proposeBatches } from './planBatches'
import { batchOptOuts, resolveWeek, type PersonChoice, type PlanRecords } from './planResolve'
import { computeNeeds } from './shoppingNeeds'
import { stockNotices } from './stockView'
import type { DayData } from './today'

const MONDAY = '2026-11-02'
const LENTEJAS = option(LENTEJAS_CON_POLLO.name, [dishItem(LENTEJAS_CON_POLLO)])
const SALMON = option(SALMON_CON_PATATA.name, [dishItem(SALMON_CON_PATATA), foodItem(FOODS.yogur, 100)])

function twoOptionDiet(): Diet {
  const base = standardDiet()
  return { ...base, slots: base.slots.map((item) => (item.meal === 'lunch' ? slot('lunch', [LENTEJAS, SALMON]) : item)) }
}

const OWN: PersonChoice = { date: DAY, meal: 'lunch', userId: 'u2', optionId: SALMON.id }
const records = (extra: Partial<PlanRecords> = {}): PlanRecords => ({
  choices: [],
  personChoices: [OWN],
  away: [],
  batches: [],
  ...extra,
})

function data(plan: PlanRecords = records(), extra: Partial<DayData> = {}): DayData {
  const diet = twoOptionDiet()
  return dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), plan, ...extra })
}
const viewOf = (plan?: PlanRecords, extra?: Partial<DayData>) => buildDayView(data(plan, extra), DAY)
const person = (view: ReturnType<typeof viewOf>, userId: string) =>
  view.people.find((item) => item.member.userId === userId)!
const mainFoods = (view: ReturnType<typeof viewOf>, userId: string) =>
  person(view, userId).portions!.meals.lunch!.mains.map((item) => item.foodId).sort()

describe('resolución del plan', () => {
  const week = (personChoices: PersonChoice[]) => resolveWeek(MONDAY, [twoOptionDiet()], records({ personChoices }))
  const lunch = (personChoices: PersonChoice[]) =>
    week(personChoices)[1].meals.find((meal) => meal.meal === 'lunch')!

  it('apunta la opción propia de cada persona en su comida', () => {
    expect(lunch([OWN]).personOptions).toEqual({ u2: SALMON })
    expect(lunch([OWN]).option).toEqual(LENTEJAS)
  })
  it('ignora la que es la de la casa o ya no es del bloque', () => {
    expect(lunch([{ ...OWN, optionId: LENTEJAS.id }]).personOptions).toEqual({})
    expect(lunch([{ ...OWN, optionId: 'o-borrada' }]).personOptions).toEqual({})
  })
  it('sale de la tanda quien elige una opción sin su plato', () => {
    expect(batchOptOuts(lunch([OWN]), LENTEJAS_CON_POLLO.id)).toEqual(['u2'])
    expect(batchOptOuts(lunch([OWN]), SALMON_CON_PATATA.id)).toEqual([])
  })
  it('el menú de una persona cambia solo su comida', () => {
    const diet = twoOptionDiet()
    const menu = buildDayMenu(new Map([[diet.id, diet]]), [diet], DAY)
    const own = personMenu(menu, [OWN], DAY, 'u2')
    expect(own.find((entry) => entry.meal === 'lunch')?.option).toEqual(SALMON)
    expect(own.filter((entry) => entry.meal !== 'lunch')).toEqual(menu.filter((entry) => entry.meal !== 'lunch'))
    expect(personMenu(menu, [OWN], DAY, 'u1')).toEqual(menu)
    expect(personMenu(menu, [OWN], MONDAY, 'u2')).toEqual(menu)
  })
})

describe('el día de cada persona', () => {
  it('cada una tiene las cantidades de su opción', () => {
    const view = viewOf()
    expect(mainFoods(view, 'u1')).toEqual([FOODS.lentejas.id, FOODS.pollo.id].sort())
    expect(mainFoods(view, 'u2')).toEqual([FOODS.patata.id, FOODS.salmon.id].sort())
  })

  it('agrupa por opción, la de la casa primero, solo con quienes comen', () => {
    const view = viewOf()
    const groups = mealGroups(view, 'lunch')
    expect(groups.map((group) => [group.entry.option?.name, group.people.map((item) => item.member.userId)])).toEqual([
      [LENTEJAS.name, ['u1']],
      [SALMON.name, ['u2']],
    ])
    expect(mealGroups(view, 'lunch', ['u2']).map((group) => group.entry.option?.name)).toEqual([SALMON.name])
    expect(mealGroups(view, 'lunch', [])).toEqual([])
    expect(mealGroups(view, 'mid_morning')).toEqual([])
  })

  it('quien el plan tenía fuera y come ahora sale con las cantidades de su opción', () => {
    const view = viewOf(records({ away: [{ date: DAY, meal: 'lunch', userId: 'u2' }] }))
    expect(mealGroups(view, 'lunch').map((group) => group.entry.option?.name)).toEqual([LENTEJAS.name])
    const [, salmon] = mealGroups(view, 'lunch', ['u1', 'u2'])
    expect(salmon.people[0].portions?.meals.lunch?.mains.map((item) => item.foodId)).toContain(FOODS.salmon.id)
    expect(homePortions(view, person(view, 'u2'), 'lunch')?.meals.lunch?.mains.length).toBeGreaterThan(0)
  })

  it('lo planificado de cada persona sale de su menú, también si come fuera', () => {
    const view = viewOf()
    const dani = person(view, 'u1')
    expect(plannedMealMacros(dani, 'lunch', dani.menu)).toEqual(dani.portions!.meals.lunch!.macros)
  })

  it('lo de la tanda de la receta se reparte entre quienes comen esa opción', () => {
    // 200 g de zanahoria para toda la olla: con las dos en la opción, 100 por persona; sola, los 200.
    const pot = makeDish('d-olla', 'Olla', [
      main(FOODS.pollo, 'main_protein'),
      ingredient(FOODS.zanahoria, { ...ZANAHORIA_SERVING, amount: 200, unitName: null, unitGrams: null, basis: 'batch' }),
    ])
    const menu = [
      { ...buildDayMenu(new Map([['d1', standardDiet()]]), [standardDiet()], DAY)[1], option: option('Olla', [dishItem(pot)]) },
    ]
    const catalog = { foods: viewOf().catalog.foods, dishes: new Map([[pot.id, pot]]) }
    const input = { userId: 'u1', target: makeTarget(2400, 150, 70, 250), profile: makeProfile('u1') }
    const kcal = (diners: Parameters<typeof computeDayPortions>[3]) => computeDayPortions(menu, input, catalog, diners)
    expect(kcal(() => 2)).toEqual(kcal(2))
    expect(kcal(() => 1)).toEqual(kcal(1))
    expect(kcal(() => 1)).not.toEqual(kcal(2))
  })

  it('un plato cocinado ahora («Otra cosa») sustituye solo la comida de esa persona', () => {
    const view = viewOf()
    const entry = view.menu.find((item) => item.meal === 'lunch')!
    const serving = dishServing(view, person(view, 'u2'), entry, SALMON_CON_PATATA.id)!
    const own = person(view, 'u2').portions!.meals.lunch!.mains
    expect(serving.lines.find((line) => line.foodId === FOODS.salmon.id)?.grams).toBeGreaterThan(0)
    expect(own.length).toBeGreaterThan(0)
  })
})

// Plato con una olla para varios días: dos filas iguales de zanahoria (200 g cada una).
const POT_LINE = ingredient(FOODS.zanahoria, { ...ZANAHORIA_SERVING, amount: 200, unitName: null, unitGrams: null, basis: 'batch' })
const OLLA = makeDish('d-olla', 'Olla', [
  main(FOODS.pollo, 'main_protein'),
  main(FOODS.lentejas, 'main_carb'),
  POT_LINE,
  { ...POT_LINE, id: 'i-zanahoria-2' },
])

function potView(personChoices: PersonChoice[]) {
  const base = twoOptionDiet()
  const lunch = [option('Olla', [dishItem(OLLA)]), SALMON]
  const diet = { ...base, slots: base.slots.map((item) => (item.meal === 'lunch' ? slot('lunch', lunch) : item)) }
  return buildDayView(
    dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), dishes: [OLLA, SALMON_CON_PATATA], plan: records({ personChoices }) }),
    DAY,
  )
}

describe('la olla', () => {
  it('dos filas iguales del mismo plato se piden y se gastan las dos', () => {
    const view = potView([])
    const { needs } = computeNeeds({ days: [{ date: DAY, view }], batches: [], prepared: new Map(), today: MONDAY })
    expect(needs.get(FOODS.zanahoria.id)?.grams).toBe(400)
    const input = { meal: 'lunch' as const, view, eaters: ['u1', 'u2'], stock: [], batch: null, date: DAY, started: false }
    const { lines } = consumptionProposal(input)
    expect(lines.find((line) => line.key === `fixed:${FOODS.zanahoria.id}:meal`)?.quantity).toBe(400)
  })

  it('quien hoy come otra cosa cuenta como comensal al calcular su ración guardada', () => {
    const own = potView([{ ...OWN, optionId: SALMON.id }])
    const together = potView([])
    const saved = homePortions(own, person(own, 'u2'), 'lunch', person(own, 'u1').menu)
    expect(saved?.meals.lunch).toEqual(person(together, 'u2').portions?.meals.lunch)
  })
})

describe('compra y avisos', () => {
  const grams = (view: ReturnType<typeof viewOf>, userId: string, foodId: string) =>
    person(view, userId).portions?.meals.lunch?.mains.find((item) => item.foodId === foodId)?.grams

  it('la lista pide lo de las dos opciones, cada una con sus gramos y sus fijos por una', () => {
    const view = viewOf()
    const { needs } = computeNeeds({ days: [{ date: DAY, view }], batches: [], prepared: new Map(), today: MONDAY })
    expect(needs.get(FOODS.pollo.id)?.grams).toBe(grams(view, 'u1', FOODS.pollo.id))
    expect(needs.get(FOODS.salmon.id)?.grams).toBeGreaterThanOrEqual(grams(view, 'u2', FOODS.salmon.id)!)
    // La zanahoria de las lentejas (80 g por ración) solo para u1.
    expect(needs.get(FOODS.zanahoria.id)?.grams).toBe(80)
  })

  it('los platos preparados cubren por opción', () => {
    const view = viewOf()
    const { coveredMeals } = computeNeeds({
      days: [{ date: DAY, view }],
      batches: [],
      prepared: new Map([[LENTEJAS_CON_POLLO.id, 1]]),
      today: MONDAY,
    })
    expect(coveredMeals).toEqual([{ date: DAY, meal: 'lunch', dishId: LENTEJAS_CON_POLLO.id, servings: 1 }])
  })

  const lunchNeed = (plan: PlanRecords) => {
    const diet = twoOptionDiet()
    return mealNeedsFor({
      dates: [DAY],
      dietsById: new Map([[diet.id, diet]]),
      diets: [diet],
      plan,
      catalog: { foods: viewOf().catalog.foods, dishes: DISHES },
      memberIds: ['u1', 'u2'],
    }).find((need) => need.meal === 'lunch')!
  }

  it('el aviso lleva los alimentos y platos de todas las opciones que se comen', () => {
    const need = lunchNeed(records())
    expect(need.dishIds).toEqual([LENTEJAS_CON_POLLO.id, SALMON_CON_PATATA.id].sort())
    expect(need.foodIds).toEqual(expect.arrayContaining([FOODS.pollo.id, FOODS.salmon.id, FOODS.yogur.id]))
  })

  it('la opción propia de quien come fuera no cuenta', () => {
    const need = lunchNeed(records({ away: [{ date: DAY, meal: 'lunch', userId: 'u2' }] }))
    expect(need.dishIds).toEqual([LENTEJAS_CON_POLLO.id])
  })

  it('con la tanda ya cocinada, quien come otra cosa sí necesita sus ingredientes', () => {
    const batch = { id: 'b1', dishId: LENTEJAS_CON_POLLO.id, cookOn: MONDAY, meals: [{ date: DAY, meal: 'lunch' as const }] }
    const need = lunchNeed(records({ batches: [batch] }))
    expect(need.foodIds).toContain(FOODS.salmon.id)
    expect(need.foodIds).not.toContain(FOODS.pollo.id)
  })

  it('«Hoy» avisa del envase abierto de la opción de cualquiera', () => {
    const open = {
      id: 's1',
      foodId: FOODS.salmon.id,
      dishId: null,
      location: 'fridge' as const,
      openedOn: MONDAY,
      listWeek: null,
      createdAt: '2026-11-01T10:00:00Z',
      quantity: 100,
    }
    const view = viewOf(records(), { stock: [open] })
    const entry = view.menu.find((item) => item.meal === 'lunch')!
    expect(stockNotices(entry, view, view.stock, DAY)).toHaveLength(1)
    expect(mealUsage(entry, view, DAY).has(FOODS.salmon.id)).toBe(true)
  })
})

describe('propuesta de salida y tanda', () => {
  const propose = (view: ReturnType<typeof viewOf>, batch: BatchContext | null = null, eaters = ['u1', 'u2']) =>
    consumptionProposal({ meal: 'lunch', view, eaters, stock: view.stock, batch, date: DAY, started: false })
  // Lo que sale de un alimento sumando sus líneas (de cada persona y de la olla).
  const line = (proposal: ReturnType<typeof propose>, foodId: string) => {
    const mine = proposal.lines.filter((item) => 'foodId' in item.target && item.target.foodId === foodId)
    return mine[0] && { ...mine[0], quantity: mine.reduce((sum, item) => sum + item.quantity, 0) }
  }

  it('propone lo de cada una, con quién entra en cada línea', () => {
    const view = viewOf()
    const proposal = propose(view)
    expect(line(proposal, FOODS.pollo.id)?.quantity).toBeCloseTo(
      person(view, 'u1').portions!.meals.lunch!.mains.find((item) => item.foodId === FOODS.pollo.id)!.grams,
      0,
    )
    expect(line(proposal, FOODS.salmon.id)?.diners).toBe(1)
    expect(line(proposal, FOODS.zanahoria.id)?.quantity).toBe(80)
  })

  // Tanda de lentejas: hoy y mañana en el almuerzo; hoy u2 come salmón, así que sale de la tanda ese día.
  const tomorrow = '2026-11-04'
  const batch: BatchContext = {
    id: 'b1',
    dishId: LENTEJAS_CON_POLLO.id,
    cookOn: DAY,
    meals: [
      { date: DAY, meal: 'lunch' },
      { date: tomorrow, meal: 'lunch' },
    ],
    away: [{ date: DAY, meal: 'lunch', userId: 'u2' }],
  }

  it('quien sale de la tanda ese día no cuenta esa ración', () => {
    const view = viewOf()
    const proposal = propose(view, batch)
    expect(proposal.batch).toMatchObject({ servings: 3, eatenNow: 1, leftovers: 2 })
    // u1: dos raciones de zanahoria; u2: la de mañana. El salmón de u2 es el de hoy, una vez.
    expect(line(proposal, FOODS.zanahoria.id)?.quantity).toBe(240)
    expect(line(proposal, FOODS.salmon.id)?.diners).toBe(1)
    const pollo = (userId: string) =>
      homePortions(view, person(view, userId), 'lunch', person(view, 'u1').menu)!.meals.lunch!.mains.find(
        (item) => item.foodId === FOODS.pollo.id,
      )!.grams
    expect(line(proposal, FOODS.pollo.id)?.quantity).toBeCloseTo(pollo('u1') * 2 + pollo('u2'), 0)
  })

  it('si solo come quien sale de la tanda, no se cocina', () => {
    const proposal = propose(viewOf(), batch, ['u2'])
    expect(proposal.batch).toBeNull()
    expect(line(proposal, FOODS.pollo.id)).toBeUndefined()
    expect(line(proposal, FOODS.salmon.id)).toBeDefined()
  })

  it('el plan cuenta una ración menos esa comida', () => {
    const cooking = { id: 'b1', dishId: LENTEJAS_CON_POLLO.id, cookOn: DAY, meals: batch.meals }
    const diet = twoOptionDiet()
    const days = resolveWeek(MONDAY, [diet], records({ batches: [cooking] }))
    const lunch = days[1].meals.find((meal) => meal.meal === 'lunch')!
    expect(mealServings(lunch, 2)).toBe(2)
    expect(mealServings(lunch, 2, LENTEJAS_CON_POLLO.id)).toBe(1)
    const dish = { id: LENTEJAS_CON_POLLO.id, name: 'Lentejas', batchFriendly: true, fridgeDays: 3 }
    expect(batchSummary(cooking, days, dish, 2).servings).toBe(3)
    const proposals = proposeBatches(
      resolveWeek(MONDAY, [diet], records()),
      new Map([[dish.id, dish]]),
      1, '2026-01-01')
    // Con una sola persona y fuera de la tanda ese día, esa comida no entra en la propuesta.
    expect(proposals[0].meals.map((meal) => meal.date)).not.toContain(DAY)
  })
})

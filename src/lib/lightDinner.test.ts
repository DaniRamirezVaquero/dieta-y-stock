import { describe, expect, it } from 'vitest'
import { proposeCompensation } from '@/lib/compensation'
import { applyCompensation } from '@/lib/compensationApply'
import { asDropped, withLightDinners, withoutReplaced } from '@/lib/compensationNeeds'
import { mergeCompensation, undoMeals } from '@/lib/compensationState'
import { lighteningsOf, parseCompensation } from '@/lib/compensationRecord'
import { projectedDay } from '@/lib/dayProjection'
import { buildDayView, type DayView } from '@/lib/dayView'
import { lightMacros } from '@/lib/lightDinner'
import { planBatch } from '@/lib/mealBatch'
import { consumptionProposal } from '@/lib/mealConsumption'
import { confirmationConsumption } from '@/lib/mealConfirm'
import { mealDefaults } from '@/lib/mealDefaults'
import { plannedMealMacros } from '@/lib/mealIntake'
import type { StockItem } from '@/lib/stock'
import type { DayData } from '@/lib/today'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, makeFood } from '@/test/dayFixtures'
import { substitutedDinner } from '@/pages/today/substitutedDinner'

const NOW = new Date(`${DAY}T08:00:00`)

const YOGUR = makeFood('f-yp', 'Yogur proteico natural', 60, 10, 4, 0, {
  category: 'other',
  units: [{ id: 'u-yp', name: 'ud', grams: 125 }],
  portionUnitId: 'u-yp',
})
const BATIDO = makeFood('f-qb', 'Queso fresco batido 0 %', 46, 8, 3.5, 0, { category: 'other' })
const MANZANA = makeFood('f-manzana', 'Manzana', 52, 0.3, 14, 0.2, { category: 'other' })

const stockOf = (foodId: string, quantity: number, location: StockItem['location'] = 'fridge'): StockItem => ({
  id: `s-${foodId}`,
  foodId,
  dishId: null,
  location,
  openedOn: null,
  listWeek: null,
  createdAt: `${DAY}T00:00:00Z`,
  quantity,
})

const HOME = [stockOf(YOGUR.id, 1000), stockOf(BATIDO.id, 500), stockOf(MANZANA.id, 600)]

// Un desayuno libre enorme: ni aligerando todo cuadra el día.
function dataWith(extra: Partial<DayData> = {}, kcal = 1800, protein = 40): DayData {
  return dayData({
    foods: [...Object.values(FOODS), YOGUR, BATIDO, MANZANA],
    stock: HOME,
    confirmations: [
      { date: DAY, meal: 'breakfast', missing: [], logs: [{ userId: 'u1', status: 'free', awaySize: null, macros: { kcal, protein, carbs: 0, fat: 0 } }] },
    ],
    ...extra,
  })
}

const propose = (view: DayView) => proposeCompensation(view, 'u1', DAY, NOW)!
const lightOf = (view: DayView) => propose(view).meals.find((meal) => meal.light)
// Sin nada reservado; las reservas se prueban en lightDinnerStock.test.ts.
const build = (data: DayData): DayView => ({ ...buildDayView(data, DAY), reserved: { date: DAY, grams: new Map(), blocked: new Set() } })
const dinnerFoods = (view: DayView) => view.people[0].portions!.meals.dinner!.mains.map((main) => main.foodId)

describe('cena ligera', () => {
  it('solo sale si ni aligerando todo cuadra el día', () => {
    expect(lightOf(build(dataWith({}, 800)))).toBeUndefined()
    expect(lightOf(build(dataWith()))).toBeDefined()
  })

  it('con proteína pendiente propone algo magro, con lo que hay y sin pasar de 250 kcal', () => {
    const view = build(dataWith())
    const meal = lightOf(view)!
    expect(meal.light!.items.map((item) => item.foodId)).toContain(YOGUR.id)
    expect(meal.light!.items.find((item) => item.foodId === YOGUR.id)!.units).toBe(1)
    expect(lightMacros(view, meal.light!.items).kcal).toBeLessThanOrEqual(250)
    expect(meal.after.kcal).toBeLessThan(meal.before.kcal)
    expect(meal.light!.name).toBe('Queso fresco batido 0 % con yogur proteico natural')
  })

  it('con la proteína cubierta propone fruta', () => {
    const view = build(dataWith({}, 2200, 250))
    expect(lightOf(view)!.light!.items).toEqual([{ foodId: MANZANA.id, grams: 150, units: null }])
  })

  it('nunca propone más de lo que hay ni lo que está congelado', () => {
    const little = build(dataWith({ stock: [stockOf(YOGUR.id, 130), stockOf(BATIDO.id, 500, 'freezer')] }))
    expect(lightOf(little)!.light!.items).toEqual([{ foodId: YOGUR.id, grams: 125, units: 1 }])
    expect(lightOf(build(dataWith({ stock: [] })))).toBeUndefined()
  })

  it('las opciones propias de cena marcadas salen primero si hay sus ingredientes', () => {
    const data = dataWith()
    const diet = [...data.dietsById.values()][0]
    const slot = diet.slots.find((item) => item.meal === 'dinner')!
    const own = {
      id: 'o-own',
      name: 'Cena ligera: yogur',
      description: null,
      selected: false,
      own: true,
      ownOptionId: 'own-1',
      itemGroups: [],
      items: [{ id: 'oi', dishId: null, foodId: BATIDO.id, name: BATIDO.name, amount: 300, unitName: null, unitGrams: null }],
    }
    slot.allOptions = [...slot.allOptions, own]
    expect(lightOf(build({ ...data, lightDinnerIds: ['own-1'] }))!.light).toEqual({
      name: 'Cena ligera: yogur',
      items: [{ foodId: BATIDO.id, grams: 300, units: null }],
    })
    // Sin la marca o sin ingredientes en casa, se propone desde el stock.
    expect(lightOf(build(data))!.light!.name).not.toBe('Cena ligera: yogur')
    expect(lightOf(build({ ...data, lightDinnerIds: ['own-1'], stock: [stockOf(YOGUR.id, 500)] }))!.light!.name).not.toBe('Cena ligera: yogur')
    // Un básico tampoco se da por hecho: sin stock libre, la opción no sale.
    const staple = data.foods.map((food) => (food.id === BATIDO.id ? { ...food, isStaple: true } : food))
    const noStaple = { ...data, foods: staple, lightDinnerIds: ['own-1'], stock: [stockOf(YOGUR.id, 500)] }
    expect(lightOf(build(noStaple))!.light!.name).not.toBe('Cena ligera: yogur')
  })

  it('aplicada: la cena es la ligera, se descuenta del stock y la otra persona no cambia', () => {
    const data = dataWith()
    const plain = build(data)
    const compensation = propose(plain)
    const view = applyCompensation(plain, DAY, compensation)
    const [me, other] = view.people
    expect(me.substituted).toEqual(['dinner'])
    expect(dinnerFoods(view)).toEqual(lightOf(plain)!.light!.items.map((item) => item.foodId))
    expect(other).toBe(plain.people[1])
    expect(projectedDay(view, me, view.confirmations, DAY).kcal).toBeCloseTo(compensation.afterKcal, 0)

    const proposal = consumptionProposal({ meal: 'dinner', view, eaters: ['u1', 'u2'], stock: view.stock, batch: null, date: DAY, started: false })
    const mine = confirmationConsumption({
      proposal,
      plan: proposal.lines.map((line) => ({ line, value: line.quantity })),
      others: [],
      catalog: view.catalog,
      place: 'fridge',
      started: false,
    }).lines.filter((line) => line.userId === 'u1')
    expect(mine.map((line) => ('foodId' in line ? line.foodId : '')).sort()).toEqual([...dinnerFoods(view)].sort())

    const auto = mealDefaults({ view, date: DAY, batches: new Map() }).find((meal) => meal.meal === 'dinner')!
    expect(auto.logs.find((log) => log.userId === 'u1')!.macros).toEqual(plannedMealMacros(me, 'dinner', me.menu))

    // Ya sustituida, no se vuelve a proponer ni a recortar.
    expect(proposeCompensation(view, 'u1', DAY, NOW)!.meals.some((meal) => meal.meal === 'dinner')).toBe(false)
  })

  it('se guarda, se lee de vuelta, llega a la otra persona sin cifras y se puede deshacer', () => {
    const plain = build(dataWith())
    const compensation = propose(plain)
    const stored = parseCompensation(JSON.parse(JSON.stringify(compensation)), 'u1', DAY)!
    expect(stored.meals).toEqual(compensation.meals)
    const dinner = compensation.meals.find((meal) => meal.light)!
    const [theirs] = lighteningsOf([
      { user_id: 'u1', plan_date: DAY, meal: 'dinner', option_id: dinner.optionId, dropped: false, lines: [], light: dinner.light },
    ])
    expect(dinnerFoods(applyCompensation(plain, DAY, theirs))).toEqual(dinnerFoods(applyCompensation(plain, DAY, compensation)))
    expect(undoMeals(compensation, ['dinner'])?.meals.some((meal) => meal.light) ?? false).toBe(false)
    expect(mergeCompensation(compensation, { ...compensation, meals: [] }).meals).toEqual(compensation.meals)
  })

  it('no pide nada de la cena del plan ni compra de más', () => {
    const data = dataWith()
    const compensation = propose(build(data))
    const light = compensation.meals.find((meal) => meal.light)!.light!
    expect(asDropped([compensation])[0].meals.find((meal) => meal.meal === 'dinner')).toMatchObject({ dropped: true, light: null })
    expect(withoutReplaced(data.plan, [compensation]).away).toEqual([{ userId: 'u1', date: DAY, meal: 'dinner' }])
    const needs = withLightDinners([{ date: DAY, meal: 'dinner', foodIds: ['x'], dishIds: ['d'], dinerIds: ['u2'], foodGrams: {} }], [compensation])
    expect(needs[0].dinerIds).toEqual(['u1', 'u2'])
    expect(needs[0].foodIds).toEqual(['x', ...light.items.map((item) => item.foodId)].sort())
    // La cena ligera nombra su comida para el paquete del alimento suelto (issue 286).
    expect(needs[0].optionName).toBe(light.name)
  })

  it('en una tanda, quien cena ligero no gasta su ración', () => {
    const plain = build(dataWith())
    const dishId = [...plain.catalog.dishes.keys()][0]
    const batch = { id: 'b', dishId, cookOn: DAY, meals: [{ date: DAY, meal: 'lunch' as const }, { date: DAY, meal: 'dinner' as const }], away: [] }
    const view = applyCompensation(plain, DAY, propose(plain))
    const servings = (of: DayView) => planBatch({ batch, view: of, eating: [], meal: 'lunch', date: DAY })!.servingsOf
    expect(servings(view).get('u1')).toBe(servings(plain).get('u1')! - 1)
    expect(servings(view).get('u2')).toBe(servings(plain).get('u2'))
  })

  it('dice qué había fuera del congelador para la cena que tocaba', () => {
    const plain = dataWith()
    const original = build(plain).people[0].portions!.meals.dinner!.mains[0]
    const data = { ...plain, stock: [...HOME, stockOf(original.foodId, 300)] }
    const compensation = propose(build(data))
    const view = build({ ...data, lightenings: [compensation] })
    expect(substitutedDinner(view, 'u1')!.outside).toEqual([{ itemId: `s-${original.foodId}`, name: original.foodName }])
    expect(substitutedDinner(view, 'u2')).toBeNull()
  })
})

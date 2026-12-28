import { describe, expect, it } from 'vitest'
import { DISHES, FOOD_MAP, FOODS, dishItem, foodItem, LENTEJAS_CON_POLLO, makeDiet, option, SALMON_CON_PATATA, slot, standardDiet } from '@/test/dayFixtures'
import type { Diet } from '@/lib/diets'
import type { PlanRecords } from '@/lib/planResolve'
import { buildDayMenu, plannedOption } from '@/lib/dayMenu'
import { horizonDates, mealFoodIds, mealNeedsFor, NEEDS_HORIZON_DAYS, withFoodGrams } from './mealNeeds'

const DAY = '2026-11-03' // martes
const CATALOG = { foods: FOOD_MAP, dishes: DISHES }
const NO_PLAN: PlanRecords = { personChoices: [], choices: [], away: [], batches: [] }

function needs(overrides: { diet?: Diet; plan?: PlanRecords; dates?: string[]; members?: string[]; extra?: Diet[] } = {}) {
  const diets = [overrides.diet ?? standardDiet(), ...(overrides.extra ?? [])]
  return mealNeedsFor({
    dates: overrides.dates ?? [DAY],
    dietsById: new Map(diets.map((diet) => [diet.id, diet])),
    diets,
    plan: overrides.plan ?? NO_PLAN,
    catalog: CATALOG,
    memberIds: overrides.members ?? ['u1', 'u2'],
  })
}

const of = (list: ReturnType<typeof needs>, meal: string) => list.find((need) => need.meal === meal)

describe('horizonDates', () => {
  it('va de hoy a hoy + 7', () => {
    const dates = horizonDates('2026-11-12')
    expect(dates).toHaveLength(NEEDS_HORIZON_DAYS + 1)
    expect(dates[0]).toBe('2026-11-12')
    expect(dates.at(-1)).toBe('2026-11-19')
  })
})

describe('mealNeedsFor', () => {
  it('lista alimentos, platos y comensales de cada comida con ids ordenados', () => {
    const list = needs()
    expect(list.map((need) => need.meal)).toEqual(['breakfast', 'lunch', 'snack', 'dinner'])
    expect(of(list, 'lunch')).toEqual({
      date: DAY,
      meal: 'lunch',
      // Principales del plato y lo fijo que no es un básico (la zanahoria); el AOVE es básico y no entra.
      foodIds: [FOODS.lentejas.id, FOODS.pollo.id, FOODS.zanahoria.id].sort(),
      dishIds: [LENTEJAS_CON_POLLO.id],
      dinerIds: ['u1', 'u2'],
      foodGrams: {},
      optionName: 'Lentejas con pollo',
    })
  })

  it('incluye el alimento suelto de la opción', () => {
    expect(of(needs(), 'breakfast')?.foodIds).toEqual([FOODS.pan.id, FOODS.pavo.id].sort())
    expect(of(needs(), 'breakfast')?.dishIds).toEqual([])
    // Sin plato, la necesidad lleva el nombre de la opción para identificar el paquete (issue 286).
    expect(of(needs(), 'breakfast')?.optionName).toBe('Tostadas')
  })

  it('pide también lo de «hay / no hay» y lo que va por envase, pero no los básicos', () => {
    const foods = new Map(FOOD_MAP)
    foods.set(FOODS.zanahoria.id, { ...FOODS.zanahoria, stockMode: 'presence' })
    foods.set(FOODS.pollo.id, { ...FOODS.pollo, stockMode: 'by_pack' })
    const diet = standardDiet()
    const list = mealNeedsFor({
      dates: [DAY],
      dietsById: new Map([[diet.id, diet]]),
      diets: [diet],
      plan: NO_PLAN,
      catalog: { foods, dishes: DISHES },
      memberIds: ['u1'],
    })
    expect(of(list, 'lunch')?.foodIds).toEqual([FOODS.lentejas.id, FOODS.pollo.id, FOODS.zanahoria.id].sort())
  })

  it('lo que se cruza con envases (abiertos, congelar) sigue sin lo de «hay / no hay»', () => {
    const foods = new Map(FOOD_MAP)
    foods.set(FOODS.zanahoria.id, { ...FOODS.zanahoria, stockMode: 'presence' })
    const diet = standardDiet()
    const menu = buildDayMenu(new Map([[diet.id, diet]]), [diet], DAY, plannedOption([], DAY))
    const lunch = menu.find((entry) => entry.meal === 'lunch')!
    expect([...mealFoodIds(lunch, { foods, dishes: DISHES })].sort()).toEqual([FOODS.lentejas.id, FOODS.pollo.id].sort())
  })

  it('omite las comidas libres', () => {
    const diet = makeDiet('d1', '2026-10-26', [slot('lunch', [], { isFree: true }), slot('snack', [option('Yogur', [foodItem(FOODS.yogur, 125)])])])
    expect(needs({ diet }).map((need) => need.meal)).toEqual(['snack'])
  })

  it('excluye de los comensales a quien come fuera', () => {
    const plan: PlanRecords = { ...NO_PLAN, away: [{ date: DAY, meal: 'lunch', userId: 'u2' }] }
    const list = needs({ plan })
    expect(of(list, 'lunch')?.dinerIds).toEqual(['u1'])
    expect(of(list, 'dinner')?.dinerIds).toEqual(['u1', 'u2'])
  })

  it('omite la comida si todos comen fuera', () => {
    const plan: PlanRecords = {
      ...NO_PLAN,
      away: [
        { date: DAY, meal: 'lunch', userId: 'u1' },
        { date: DAY, meal: 'lunch', userId: 'u2' },
      ],
    }
    expect(of(needs({ plan }), 'lunch')).toBeUndefined()
  })

  it('sin miembros no hay necesidades', () => {
    expect(needs({ members: [] })).toEqual([])
  })

  it('en una tanda cocinada antes solo se suben los platos, no los ingredientes', () => {
    const plan: PlanRecords = {
      ...NO_PLAN,
      batches: [{ id: 'b1', dishId: LENTEJAS_CON_POLLO.id, cookOn: '2026-11-01', meals: [{ date: DAY, meal: 'lunch' }] }],
    }
    const lunch = of(needs({ plan }), 'lunch')
    expect(lunch?.foodIds).toEqual([])
    expect(lunch?.dishIds).toEqual([LENTEJAS_CON_POLLO.id])
  })

  it('si la tanda se cocina ese mismo día, se necesitan los ingredientes', () => {
    const plan: PlanRecords = {
      ...NO_PLAN,
      batches: [{ id: 'b1', dishId: LENTEJAS_CON_POLLO.id, cookOn: DAY, meals: [{ date: DAY, meal: 'lunch' }] }],
    }
    expect(of(needs({ plan }), 'lunch')?.foodIds).toContain(FOODS.pollo.id)
  })

  it('usa la opción elegida y, sin elección, la primera', () => {
    const diet = makeDiet('d1', '2026-10-26', [
      slot('lunch', [
        option('Lentejas', [dishItem(LENTEJAS_CON_POLLO)]),
        option('Salmón', [dishItem(SALMON_CON_PATATA)]),
      ]),
    ])
    expect(of(needs({ diet }), 'lunch')?.dishIds).toEqual([LENTEJAS_CON_POLLO.id])
    const plan: PlanRecords = { ...NO_PLAN, personChoices: [], choices: [{ date: DAY, meal: 'lunch', optionId: 'o-Salmón' }] }
    expect(of(needs({ diet, plan }), 'lunch')?.dishIds).toEqual([SALMON_CON_PATATA.id])
  })

  it('el lunes de una dieta nueva que empieza en la cena, el almuerzo es de la anterior', () => {
    const next = makeDiet('d2', '2026-11-09', [slot('lunch', [option('Yogur', [foodItem(FOODS.yogur, 125)])]), slot('dinner', [option('Pavo', [foodItem(FOODS.pavo, 150)])])], {
      firstMeal: 'dinner',
    })
    const list = needs({ dates: ['2026-11-09'], extra: [next] })
    expect(of(list, 'lunch')?.dishIds).toEqual([LENTEJAS_CON_POLLO.id])
    expect(of(list, 'dinner')?.foodIds).toEqual([FOODS.pavo.id])
  })

  it('cubre varias fechas en orden y omite las que ninguna dieta cubre', () => {
    const list = needs({ dates: ['2026-10-20', DAY, '2026-11-04'] })
    expect(new Set(list.map((need) => need.date))).toEqual(new Set([DAY, '2026-11-04']))
    expect(list[0].date).toBe(DAY)
  })
})

describe('withFoodGrams', () => {
  const base = (date: string, foodIds: string[]) => ({ date, meal: 'lunch' as const, foodIds, dishIds: [], dinerIds: ['u1'], foodGrams: {} })
  const use = (date: string, grams: number) => ({ date, meal: 'lunch' as const, dishName: null, grams })
  it('directo: suma usos', () => {
    expect(withFoodGrams([base(DAY, ['pollo'])], new Map([['pollo', { uses: [use(DAY, 150), use(DAY, 140)] }]]), [])[0].foodGrams).toEqual({ pollo: 290 })
  })
  it('descarta alimentos que no están en la comida', () => {
    expect(withFoodGrams([base(DAY, [])], new Map([['arroz', { uses: [use(DAY, 150)] }]]), [])[0].foodGrams).toEqual({})
  })
  it('tanda: acumula los usos en la comida de cocinado', () => {
    const next = '2026-11-04'
    const batch = { id: 'b', dishId: 'd', cookOn: DAY, meals: [{ date: DAY, meal: 'lunch' as const }, { date: next, meal: 'lunch' as const }] }
    expect(withFoodGrams([base(DAY, ['lentejas'])], new Map([['lentejas', { uses: [use(DAY, 80), use(next, 80)] }]]), [batch])[0].foodGrams).toEqual({ lentejas: 160 })
  })
  it('tanda: la comida de cocinado puede ser de otro tipo que la que se come', () => {
    const next = '2026-11-04'
    const dinner = { ...base(DAY, ['lentejas']), meal: 'dinner' as const }
    const batch = { id: 'b', dishId: 'd', cookOn: DAY, meals: [{ date: DAY, meal: 'dinner' as const }, { date: next, meal: 'lunch' as const }] }
    const uses = [{ date: DAY, meal: 'dinner' as const, dishName: null, grams: 80 }, use(next, 80)]
    expect(withFoodGrams([dinner], new Map([['lentejas', { uses }]]), [batch])[0].foodGrams).toEqual({ lentejas: 160 })
  })
  it('descarta la tanda si no existe comida de cocinado', () => {
    const batch = { id: 'b', dishId: 'd', cookOn: '2026-11-02', meals: [{ date: DAY, meal: 'lunch' as const }] }
    expect(withFoodGrams([base(DAY, ['lentejas'])], new Map([['lentejas', { uses: [use(DAY, 80)] }]]), [batch])[0].foodGrams).toEqual({})
  })
  it('redondea hacia arriba', () => {
    expect(withFoodGrams([base(DAY, ['pollo'])], new Map([['pollo', { uses: [use(DAY, 100.2)] }]]), [])[0].foodGrams).toEqual({ pollo: 101 })
  })
})

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

import { buildDayView } from '@/lib/dayView'
import type { StockItem } from '@/lib/stock'
import { candidateFoodIds, computeSurplus } from '@/lib/surplus'
import { DAY, dayData } from '@/test/dayData'
import { DISHES, FOODS, FOOD_MAP, makeFood, standardDiet } from '@/test/dayFixtures'

const item = (foodId: string, quantity: number, extra: Partial<StockItem> = {}): StockItem => ({
  id: `s-${foodId}-${quantity}-${extra.location ?? ''}-${extra.openedOn ?? ''}`,
  foodId,
  dishId: null,
  location: 'pantry',
  openedOn: null,
  listWeek: null,
  createdAt: '2026-11-01T10:00:00Z',
  quantity,
  ...extra,
})

// Un día del plan: el menú tipo pide 125 g de yogur por persona (dos personas).
function surplusOf(stock: StockItem[], extra: Partial<Parameters<typeof computeSurplus>[0]> = {}) {
  const data = dayData({ stock })
  const view = buildDayView(data, DAY)
  return computeSurplus({
    days: [{ date: DAY, view }],
    batches: [],
    stock,
    additions: [],
    confirmations: [],
    foods: view.catalog.foods,
    today: DAY,
    ...extra,
  })
}

describe('computeSurplus', () => {
  it('resta lo que el plan de toda la casa reserva', () => {
    const left = surplusOf([item(FOODS.yogur.id, 1000)]).get(FOODS.yogur.id)!
    expect(left.surplusG).toBe(750)
    expect(left.usableG).toBe(750)
  })

  it('cuenta los días de la lista y nunca queda negativo', () => {
    const data = dayData()
    const view = buildDayView(data, DAY)
    const days = [DAY, '2026-11-04', '2026-11-05'].map((date) => ({ date, view: buildDayView(data, date) }))
    const stock = [item(FOODS.yogur.id, 500)]
    const result = computeSurplus({ days, batches: [], stock, additions: [], confirmations: [], foods: view.catalog.foods, today: DAY })
    expect(result.get(FOODS.yogur.id)!.surplusG).toBe(0)
  })

  it('sin objetivo, lo principal de los platos que come queda entero reservado', () => {
    const view = buildDayView(dayData(), DAY)
    const mains = view.people[0].menu
      .flatMap((entry) => entry.option?.items ?? [])
      .flatMap((entry) => (entry.dishId ? (view.catalog.dishes.get(entry.dishId)?.ingredients ?? []) : []))
      .filter((ingredient) => ingredient.role === 'main_protein' || ingredient.role === 'main_carb')
    expect(mains.length).toBeGreaterThan(0)
    const without = { ...view, people: view.people.map((person) => ({ ...person, portions: null })) }
    const foodId = mains[0].foodId
    const result = computeSurplus({ days: [{ date: DAY, view: without }], batches: [], stock: [item(foodId, 5000)], additions: [], confirmations: [], foods: view.catalog.foods, today: DAY })
    expect(result.get(foodId)!.surplusG).toBe(0)
  })

  it('reserva lo añadido sin confirmar, no lo ya confirmado', () => {
    const stock = [item(FOODS.yogur.id, 1000)]
    const additions = [{ id: 'a1', date: DAY, meal: 'snack' as const, userId: 'u1', foodId: FOODS.yogur.id, grams: 100, kind: 'protein' as const }]
    expect(surplusOf(stock, { additions }).get(FOODS.yogur.id)!.surplusG).toBe(650)
    const log = { userId: 'u1', status: 'eaten' as const, fromPot: false, macros: null }
    const confirmations = [{ date: DAY, meal: 'snack' as const, missing: [], logs: [log] }] as never
    expect(surplusOf(stock, { additions, confirmations }).get(FOODS.yogur.id)!.surplusG).toBe(750)
  })

  it('lo que el plan pide «a gusto» queda entero reservado', () => {
    const data = dayData()
    const view = buildDayView(data, DAY)
    const diet = data.dietsById.get('d1')!
    const taste = { ...diet, slots: diet.slots.map((slot) => (slot.meal === 'snack' ? { ...slot, options: [{ ...slot.options[0], items: slot.options[0].items.map((entry) => ({ ...entry, amount: null })) }] } : slot)) }
    const loose = buildDayView(dayData({ dietsById: new Map([['d1', taste]]) }), DAY)
    const stock = [item(FOODS.yogur.id, 1000)]
    const result = computeSurplus({ days: [{ date: DAY, view: loose }], batches: [], stock, additions: [], confirmations: [], foods: view.catalog.foods, today: DAY })
    expect(result.get(FOODS.yogur.id)!.surplusG).toBe(0)
  })

  it('el congelado cubre lo reservado pero no se ofrece, salvo que no haya que descongelarlo', () => {
    const frozen = surplusOf([item(FOODS.yogur.id, 1000, { location: 'freezer' })]).get(FOODS.yogur.id)!
    expect(frozen).toMatchObject({ surplusG: 750, usableG: 0, frozenG: 1000 })
    const mixed = surplusOf([item(FOODS.yogur.id, 100), item(FOODS.yogur.id, 400, { location: 'freezer' })]).get(FOODS.yogur.id)!
    expect(mixed).toMatchObject({ surplusG: 250, usableG: 100 })
    const bread = makeFood('f-pan-congelado', 'Pan', 240, 9, 44, 2, { thawNeeded: false })
    const data = dayData({ foods: [...Object.values(FOODS), bread] })
    const view = buildDayView(data, DAY)
    const result = computeSurplus({ days: [{ date: DAY, view }], batches: [], stock: [item(bread.id, 100, { location: 'freezer' })], additions: [], confirmations: [], foods: view.catalog.foods, today: DAY })
    expect(result.get(bread.id)!.usableG).toBe(100)
  })

  it('lo abierto caducado no cuenta y la fecha límite es la primera de lo que se puede comer', () => {
    const yogur = { ...FOODS.yogur, openDays: 3 }
    const foods = new Map(FOOD_MAP).set(yogur.id, yogur)
    const stock = [item(yogur.id, 500, { openedOn: '2026-10-25' }), item(yogur.id, 400, { openedOn: DAY }), item(yogur.id, 100)]
    const left = surplusOf(stock, { foods }).get(yogur.id)!
    expect(left).toMatchObject({ surplusG: 250, expiredOn: '2026-10-28', deadline: '2026-11-06' })
  })

  it('no propone básicos, «hay / no hay» ni productos de casa', () => {
    const salt = makeFood('f-sal', 'Sal', 0, 0, 0, 0, { stockMode: 'presence' })
    const paper = makeFood('f-papel', 'Papel', 0, 0, 0, 0, { household: true })
    const foods = new Map([...FOOD_MAP, [salt.id, salt], [paper.id, paper]])
    const result = surplusOf([item(salt.id, 5), item(paper.id, 5), item(FOODS.aove.id, 100)], { foods })
    expect(result.size).toBe(0)
  })

  it('reserva del equivalente aceptado lo que el pedido no cubre', () => {
    const swaps = new Map([[FOODS.yogur.id, FOODS.gambas.id]])
    const result = surplusOf([item(FOODS.yogur.id, 100), item(FOODS.gambas.id, 500)], { swaps })
    expect(result.get(FOODS.gambas.id)!.surplusG).toBe(350)
  })
})

describe('candidateFoodIds', () => {
  it('solo lo de desayuno, media mañana y merienda, directo o en plato, y lo ya comido suelto', () => {
    const ids = candidateFoodIds(
      [standardDiet()],
      DISHES,
      [{ id: 'a1', date: DAY, meal: 'lunch', userId: 'u1', foodId: FOODS.gambas.id, grams: 50, kind: 'protein' }],
      [{ id: 'e1', date: DAY, time: '17:00', name: null, away: false, createdBy: null, people: [{ userId: 'u1', source: 'foods', items: [{ foodId: FOODS.huevo.id, grams: 60 }], macros: null, estimate: null, missing: [], confirmedAt: null }] }],
    )
    expect([...ids].sort()).toEqual([FOODS.gambas.id, FOODS.huevo.id, FOODS.pan.id, FOODS.pavo.id, FOODS.yogur.id].sort())
    // Ni el pollo ni el arroz del almuerzo y la cena.
    expect(ids.has(FOODS.pollo.id)).toBe(false)
  })
})

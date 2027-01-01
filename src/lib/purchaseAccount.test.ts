import { describe, expect, it } from 'vitest'
import { FOODS, makeFood } from '@/test/dayFixtures'
import { purchaseAccount, type PurchaseAccount } from './purchaseAccount'
import type { Food } from './foods'
import { buildShoppingList, type ShoppingRow } from './shoppingList'
import { emptyNeed, type FoodNeed, type NeedsResult, type NeedUse } from './shoppingNeeds'
import type { StockItem, WeekPurchase } from './stock'

const MONDAY = '2026-11-02'
const use = (date: string, meal: NeedUse['meal'], grams: number, dishName: string | null = 'Plato'): NeedUse => ({ date, meal, dishName, grams })
const need = (food: Food, uses: NeedUse[], extra: Partial<FoodNeed> = {}): FoodNeed => {
  const grams = uses.reduce((sum, item) => sum + item.grams, 0) + (extra.extraG ?? 0) + (extra.manualG ?? 0)
  return { ...emptyNeed(food.id), grams, scalableGrams: uses.reduce((sum, item) => sum + item.grams, 0), uses, ...extra }
}
const stockOf = (food: Food, quantity: number, extra: Partial<StockItem> = {}): StockItem => ({
  id: `s-${food.id}-${quantity}`, foodId: food.id, dishId: null, location: 'pantry', openedOn: null, listWeek: null, createdAt: '2026-11-01T10:00:00Z', quantity, ...extra,
})

function listOf(needs: FoodNeed[], foods: Food[], stock: StockItem[] = [], purchases: WeekPurchase[] = []) {
  const map = new Map(needs.map((item) => [item.foodId, item]))
  const result: NeedsResult = { needs: map, byWeek: new Map([[MONDAY, map]]), coveredMeals: [], peopleWithoutTarget: [] }
  return buildShoppingList({ needs: result, foods: new Map(foods.map((food) => [food.id, food])), stock, purchases, mondays: [MONDAY], marginPct: 5 })
}
const rowFrom = (needs: FoodNeed, food: Food, stock: StockItem[] = [], purchases: WeekPurchase[] = []) =>
  listOf([needs], [food], stock, purchases).stores[0].rows[0]

// Las filas de la cuenta suman la cifra de la fila.
function sumOf(account: PurchaseAccount): number {
  const parts = [...account.meals.map((meal) => meal.grams), account.light?.grams ?? 0, ...account.loose.map((step) => step.grams), ...account.steps.map((step) => step.grams)]
  return parts.reduce((sum, grams) => sum + grams, 0)
}
function accountOf(row: ShoppingRow, food: Food): PurchaseAccount {
  const account = purchaseAccount(row, food, 5)!
  if (!account.restock) expect(sumOf(account)).toBe(Math.round(row.toBuy!.grams))
  return account
}
const steps = (account: PurchaseAccount) => account.steps.map((step) => `${step.label}: ${step.grams}`)

const boniato: Food = { ...FOODS.arroz, id: 'boniato', name: 'Boniato', store: 'greengrocer', purchaseStepG: 500 }
const salmon: Food = { ...FOODS.pollo, id: 'salmon', name: 'Salmón' }
const avena: Food = { ...FOODS.arroz, id: 'avena', name: 'Harina de avena' }

describe('purchaseAccount', () => {
  it('boniato: 250 + 13 de margen + 237 del paso = 500', () => {
    const row = rowFrom(need(boniato, [use('2026-11-07', 'lunch', 250)]), boniato)
    const account = accountOf(row, boniato)
    expect(account.meals.map((meal) => meal.grams)).toEqual([250])
    expect(account.needTotal).toBeNull()
    expect(steps(account)).toEqual(['Un poco más, margen del 5 %: 13', 'Se vende de 500 en 500 g: 237'])
    expect(row.toBuy?.grams).toBe(500)
  })

  it('salmón: 1000 + 50 − 700 + 50 = 400', () => {
    const uses = [use('2026-11-07', 'dinner', 330), use('2026-11-10', 'dinner', 340), use('2026-11-13', 'lunch', 330)]
    const row = rowFrom(need(salmon, uses), salmon, [stockOf(salmon, 700)])
    const account = accountOf(row, salmon)
    expect(account.needTotal).toBe(1000)
    expect(steps(account)).toEqual(['Un poco más, margen del 5 %: 50', 'Ya hay en casa: -700', 'Se pide de 100 en 100 g: 50'])
    expect(row.toBuy?.grams).toBe(400)
  })

  it('con lo que hace falta en casa, no se pide nada solo por el margen', () => {
    const list = listOf([need(salmon, [use('2026-11-07', 'dinner', 1000)])], [salmon], [stockOf(salmon, 1000)])
    expect(list.stores).toEqual([])
    expect(list.covered).toHaveLength(1)
  })

  it('harina de avena: sin formato pide 100 g y con paquete, un paquete', () => {
    const uses = [use('2026-11-07', 'breakfast', 30), use('2026-11-08', 'snack', 30)]
    const loose = rowFrom(need(avena, uses, { scalableGrams: 0 }), avena)
    const account = accountOf(loose, avena)
    expect(account.light).toEqual({ count: 2, grams: 60 })
    expect(steps(account)).toEqual(['Se pide de 100 en 100 g: 40'])
    const packed = { ...avena, units: [{ id: 'u-p', name: 'paquete', grams: 500 }], purchaseUnitId: 'u-p' }
    const row = rowFrom(need(packed, uses, { scalableGrams: 0 }), packed)
    expect(row.toBuy).toMatchObject({ units: 1, unitName: 'paquete' })
    expect(steps(accountOf(row, packed))).toEqual(['El paquete trae 500 g: 440'])
  })

  it('formatos enteros: sin margen y con lo que traen', () => {
    const huevos = makeFood('huevos', 'Huevos', 140, 12, 1, 10, { units: [{ id: 'u-d', name: 'docena', grams: 720 }], purchaseUnitId: 'u-d' })
    const row = rowFrom(need(huevos, [use('2026-11-07', 'dinner', 480), use('2026-11-08', 'breakfast', 600)]), huevos, [stockOf(huevos, 180)])
    expect(steps(accountOf(row, huevos))).toEqual(['Ya hay en casa: -180', '2 docenas traen 1440 g: 540'])
  })

  it('suma puntuales y lo añadido a mano, cada uno en su línea', () => {
    const row = rowFrom(need(salmon, [use('2026-11-07', 'dinner', 420)], { extraG: 150, manualG: 200 }), salmon)
    const account = accountOf(row, salmon)
    expect(account.loose.map((step) => `${step.label}: ${step.grams}`)).toEqual(['Comidas puntuales: 150', 'Añadido a mano: 200'])
    expect(account.needTotal).toBe(770)
  })

  it('las comidas con decimales siguen sumando lo enseñado', () => {
    const uses = [use('2026-11-07', 'dinner', 250.5), use('2026-11-08', 'dinner', 249.5), use('2026-11-09', 'dinner', 0.4)]
    const account = accountOf(rowFrom(need(salmon, uses), salmon), salmon)
    expect(account.meals.reduce((sum, meal) => sum + meal.grams, 0)).toBe(500)
  })

  it('ya comprado en parte: se resta', () => {
    const bought: WeekPurchase = { itemId: 'b', foodId: salmon.id, listWeek: MONDAY, location: 'fridge', createdAt: '2026-11-02T10:00:00Z', grams: 200, openedOn: null, touched: false, moved: false }
    const row = rowFrom(need(salmon, [use('2026-11-07', 'dinner', 1000)]), salmon, [stockOf(salmon, 200, { id: 'b', listWeek: MONDAY })], [bought])
    expect(steps(accountOf(row, salmon))).toContain('Ya comprado: -200')
  })

  it('con el equivalente aceptado, lo dice', () => {
    const plain = { ...salmon, equivalenceGroup: 'g' }
    const frozen = { ...salmon, id: 'salmon-c', name: 'Salmón congelado', equivalenceGroup: 'g' }
    const result = need(plain, [use('2026-11-07', 'dinner', 300), use('2026-11-08', 'dinner', 300)])
    const needs: NeedsResult = { needs: new Map([[plain.id, result]]), byWeek: new Map(), coveredMeals: [], peopleWithoutTarget: [] }
    const row = buildShoppingList({
      needs,
      foods: new Map([plain, frozen].map((food) => [food.id, food])),
      stock: [stockOf(frozen, 300)],
      purchases: [],
      mondays: [MONDAY],
      swaps: [{ foodId: plain.id, useFoodId: frozen.id, accepted: true, rejectedGrams: 0 }],
    }).stores[0].rows[0]
    expect(steps(accountOf(row, plain))).toContain('Con Salmón congelado de casa: -300')
  })

  it('mínimo en casa: una frase en lugar de la cuenta', () => {
    const leche: Food = { ...FOODS.arroz, id: 'leche', name: 'Leche', stockMode: 'by_pack', restockAt: 1, restockQty: 6, units: [{ id: 'u-b', name: 'brick', grams: 1000 }], purchaseUnitId: 'u-b' }
    const row = listOf([], [leche], [stockOf(leche, 1000)]).stores[0].rows[0]
    const account = accountOf(row, leche)
    expect(account.restock).toBe('Queda 1 brick. Cuando queda 1 o menos, la lista pide 6.')
    expect(account.steps).toEqual([])
  })
})

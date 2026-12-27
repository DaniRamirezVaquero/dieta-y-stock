import { describe, expect, it } from 'vitest'
import { makeFood } from '@/test/dayFixtures'
import { quickFoodDraft, validateFoodDraft, type FoodDraft } from './foods'
import { buildShoppingList } from './shoppingList'
import type { FoodNeed, NeedsResult } from './shoppingNeeds'
import type { StockItem, WeekPurchase } from './stock'

const MONDAY = '2026-11-09'
const leche = makeFood('f-leche', 'Leche', 47, 3, 5, 2, {
  stockMode: 'by_pack',
  units: [{ id: 'brik', name: 'Brik', grams: 1000 }],
  purchaseUnitId: 'brik',
  restockAt: 1,
  restockQty: 6,
})
const foods = new Map([[leche.id, leche]])
const needsOf = (...list: FoodNeed[]): NeedsResult => ({
  needs: new Map(list.map((entry) => [entry.foodId, entry])),
  byWeek: new Map(),
  coveredMeals: [],
  peopleWithoutTarget: [],
})
const need = (grams: number): FoodNeed => ({ foodId: leche.id, grams, scalableGrams: 0, toTaste: false, notes: [], firstDate: null, uses: [] })
const item = (quantity: number, extra: Partial<StockItem> = {}): StockItem => ({
  id: 's1',
  foodId: leche.id,
  dishId: null,
  location: 'pantry',
  openedOn: null,
  listWeek: null,
  createdAt: '2026-11-01T10:00:00Z',
  quantity,
  ...extra,
})
const purchase = (grams: number): WeekPurchase => ({
  itemId: 'p1', foodId: leche.id, listWeek: MONDAY, location: 'pantry', createdAt: '2026-11-09T10:00:00Z', grams, openedOn: null, touched: false, moved: false,
})
const build = (needs: NeedsResult, stock: StockItem[] = [], purchases: WeekPurchase[] = [], map = foods) =>
  buildShoppingList({ needs, foods: map, stock, purchases, mondays: [MONDAY] })
const rows = (list: ReturnType<typeof build>) => list.stores.flatMap((store) => store.rows)

describe('mínimo en casa', () => {
  it('con el último envase lo pide aunque al plan le baste', () => {
    const [row] = rows(build(needsOf(need(300)), [item(1000)]))
    expect(row).toMatchObject({ checked: false, marginOnly: false, notes: ['restock'], toBuy: { units: 6 } })
  })

  it('lo pide aunque el plan no lo use, también sin nada en casa', () => {
    expect(rows(build(needsOf()))[0]).toMatchObject({ toBuy: { units: 6 }, notes: ['restock'] })
  })

  it('por encima del mínimo no lo pide', () => {
    const list = build(needsOf(), [item(2000)])
    expect(rows(list)).toEqual([])
    expect(list.covered).toEqual([])
  })

  it('el abierto cuenta como medio', () => {
    const open = item(1000, { id: 'o', openedOn: '2026-11-08' })
    expect(rows(build(needsOf(), [open, item(1000)]))).toEqual([])
    expect(rows(build(needsOf(), [open]))).toHaveLength(1)
  })

  it('manda lo mayor entre el plan y el mínimo', () => {
    expect(rows(build(needsOf(need(8000))))[0].toBuy).toMatchObject({ units: 8 })
  })

  it('comprado, queda marcado', () => {
    const stock = [item(1000), item(6000, { id: 'p1', listWeek: MONDAY })]
    expect(rows(build(needsOf(), stock, [purchase(6000)]))[0]).toMatchObject({ checked: true, bought: 6000 })
  })

  it('solo para lo que va por envases', () => {
    const weighed = { ...leche, stockMode: 'weighed' as const }
    expect(rows(build(needsOf(), [], [], new Map([[weighed.id, weighed]])))).toEqual([])
  })
})

describe('mínimo en la ficha', () => {
  const draft = { ...quickFoodDraft(), name: 'Leche', kcal: '47', protein: '3', carbs: '5', fat: '2', stockMode: 'by_pack' as const, units: [{ key: 'b', name: 'Brik', grams: '1000' }], purchaseUnit: 'Brik' }
  const sent = (change: Partial<FoodDraft>) => validateFoodDraft({ ...draft, ...change })

  it('sin «cuántos» pide uno y sin «cuándo» no hay mínimo', () => {
    expect(sent({ restockAt: '1' }).data?.food).toMatchObject({ restock_at: 1, restock_qty: 1 })
    expect(sent({ restockQty: '6' }).data?.food).toMatchObject({ restock_at: '', restock_qty: '' })
  })

  it('fuera de «por envases» se quita', () => {
    expect(sent({ restockAt: '1', restockQty: '6', stockMode: 'weighed' }).data?.food).toMatchObject({ restock_at: '', restock_qty: '' })
  })

  it('solo admite envases enteros', () => {
    expect(sent({ restockAt: '1,5' }).error?.field).toBe('restockAt')
    expect(sent({ restockAt: '1', restockQty: '0' }).error?.field).toBe('restockQty')
  })
})

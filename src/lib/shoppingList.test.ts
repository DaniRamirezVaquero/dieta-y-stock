import { describe, expect, it } from 'vitest'
import { FOODS, FOOD_MAP, makeFood } from '@/test/dayFixtures'
import { BY_PACK_OPEN_SHARE, buildShoppingList, rowKey, SHOPPING_MARGIN_DEFAULT, SHOPPING_MARGIN_MAX, splitBought } from './shoppingList'
import type { FoodNeed, NeedsResult } from './shoppingNeeds'
import type { StockItem, WeekPurchase } from './stock'

const MONDAY = '2026-11-09'
const need = (foodId: string, grams: number, extra: Partial<FoodNeed> = {}): FoodNeed => ({
  foodId,
  grams,
  scalableGrams: 0,
  toTaste: false,
  notes: [],
  firstDate: null,
  uses: [],
  ...extra,
})
const needsOf = (...list: FoodNeed[]): NeedsResult => ({
  needs: new Map(list.map((entry) => [entry.foodId, entry])),
  byWeek: new Map(),
  coveredMeals: [],
  peopleWithoutTarget: [],
})
const item = (extra: Partial<StockItem> = {}): StockItem => ({
  id: 's1',
  foodId: FOODS.pollo.id,
  dishId: null,
  location: 'fridge',
  openedOn: null,
  listWeek: null,
  createdAt: '2026-11-01T10:00:00Z',
  quantity: 200,
  ...extra,
})
const bought = (grams: number, itemId = 'p1', listWeek = MONDAY, foodId: string = FOODS.pollo.id): WeekPurchase => ({
  itemId,
  foodId,
  listWeek,
  location: 'fridge',
  createdAt: '2026-11-09T10:00:00Z',
  grams,
  openedOn: null,
  touched: false, moved: false,
})
const pollo = { ...FOODS.pollo, store: 'butcher' as const }
const foods = new Map([...FOOD_MAP, [pollo.id, pollo]])

const build = (needs: NeedsResult, stock: StockItem[] = [], purchases: WeekPurchase[] = []) =>
  buildShoppingList({ needs, foods, stock, purchases, mondays: [MONDAY], marginPct: 15 })

describe('buildShoppingList', () => {
  it('resta el stock y redondea al formato de compra', () => {
    const row = build(needsOf(need(pollo.id, 450)), [item()]).stores[0].rows[0]
    expect(row).toMatchObject({ checked: false, inStock: 200, toBuy: { grams: 300 } })
  })

  it('lo comprado esta semana no cuenta como stock y marca la fila', () => {
    const stock = [item({ id: 'b', quantity: 300, listWeek: MONDAY })]
    const list = build(needsOf(need(pollo.id, 450)), [item(), ...stock], [bought(300)])
    expect(list.stores[0].rows[0]).toMatchObject({ checked: true, inStock: 200, bought: 300 })
    expect(list.stores[0].checked).toBe(1)
  })

  it('una compra parcial deja la fila sin marcar con lo que falta', () => {
    const row = build(needsOf(need(pollo.id, 300)), [], [bought(200)]).stores[0].rows[0]
    expect(row).toMatchObject({ checked: false, bought: 200, toBuy: { grams: 100 } })
  })

  it('el stock de otra semana sí descuenta', () => {
    const list = build(needsOf(need(pollo.id, 200)), [item({ listWeek: '2026-11-02', quantity: 300 })])
    expect(list.stores).toEqual([])
    expect(list.covered).toEqual([{ foodId: pollo.id, name: pollo.name, inStock: 300 }])
  })

  it('«a gusto»: fila sin cantidad si no hay en casa y cubierto si hay', () => {
    const tomate = makeFood('f-tomate', 'Tomate', 20, 1, 4, 0.2, { store: 'greengrocer' })
    const withTomate = new Map([...foods, [tomate.id, tomate]])
    const toTaste = needsOf(need(tomate.id, 0, { toTaste: true }))
    const empty = buildShoppingList({ needs: toTaste, foods: withTomate, stock: [], purchases: [], mondays: [MONDAY] })
    expect(empty.stores[0].rows[0]).toMatchObject({ name: 'Tomate', toBuy: null, checked: false })
    const stocked = buildShoppingList({
      needs: toTaste,
      foods: withTomate,
      stock: [item({ foodId: tomate.id })],
      purchases: [],
      mondays: [MONDAY],
    })
    expect(stocked.stores).toEqual([])
    expect(stocked.covered).toHaveLength(1)
  })

  it('ordena las tiendas, cuenta las marcadas e ignora lo que ya no está en el catálogo', () => {
    const list = build(
      needsOf(need(FOODS.arroz.id, 100), need(pollo.id, 300), need(FOODS.zanahoria.id, 80), need('borrado', 50)),
      [],
      [bought(300)],
    )
    expect(list.stores.map((group) => group.store)).toEqual(['butcher', 'mercadona'])
    expect(list.stores[0]).toMatchObject({ checked: 1 })
    expect(list.stores[1].rows.map((row) => row.name)).toEqual(['Arroz', 'Zanahoria'])
  })

  it('pasa los avisos de personas sin medidas', () => {
    const people = [{ userId: 'u1', name: 'Ana' }]
    const needs = { ...needsOf(), peopleWithoutTarget: people }
    expect(build(needs).peopleWithoutTarget).toEqual(people)
  })

  it('lo comprado es lo que queda: una compra gastada en parte deja la fila sin marcar', () => {
    // Se compraron 300 g, quedan 100 g (se ajustó a la baja) y hacen falta 300 g.
    const row = build(needsOf(need(pollo.id, 300)), [], [{ ...bought(100), touched: true }]).stores[0].rows[0]
    expect(row).toMatchObject({ checked: false, bought: 100, toBuy: { grams: 200 } })
  })

  it('suma lo que queda de varias compras de la semana', () => {
    const row = build(needsOf(need(pollo.id, 300)), [], [bought(100, 'p1'), bought(200, 'p2')]).stores[0].rows[0]
    expect(row).toMatchObject({ checked: true, bought: 300 })
  })

  it('el ruido de coma flotante no deja una fila sin marcar (300,0000001 g)', () => {
    const row = build(needsOf(need(pollo.id, 300.0000001)), [], [bought(300)]).stores[0].rows[0]
    expect(row).toMatchObject({ checked: true })
  })

  it('una falta de menos de un céntimo de gramo no pide nada', () => {
    const list = build(needsOf(need(pollo.id, 200.004)), [item({ quantity: 200 })])
    expect(list.stores).toEqual([])
    expect(list.covered).toHaveLength(1)
  })

  it('una unidad de 33,334 g: la compra cubre la necesidad y la fila queda marcada', () => {
    const lata = { id: 'u-lata', name: 'lata', grams: 33.334 }
    const atun = makeFood('f-atun', 'Atún', 100, 20, 0, 1, { store: 'mercadona', units: [lata], purchaseUnitId: lata.id })
    const withAtun = new Map([...foods, [atun.id, atun]])
    const input = { needs: needsOf(need(atun.id, 100.002)), foods: withAtun, stock: [], mondays: [MONDAY] }
    const first = buildShoppingList({ ...input, purchases: [] }).stores[0].rows[0]
    expect(first.toBuy?.units).toBe(3)
    expect(first.toBuy?.grams).toBeGreaterThanOrEqual(100.002)
    const purchases = [bought(first.toBuy?.grams ?? 0, 'p', MONDAY, atun.id)]
    expect(buildShoppingList({ ...input, purchases }).stores[0].rows[0]).toMatchObject({ checked: true })
  })

  it('una fila marcada con una cantidad fuera del formato de compra se enseña en gramos', () => {
    const row = build(needsOf(need(pollo.id, 250)), [], [bought(250)]).stores[0].rows[0]
    expect(row).toMatchObject({ checked: true, toBuy: { grams: 250, units: null } })
  })
})

describe('compra con margen', () => {
  const arroz = FOODS.arroz
  const stockOf = (grams: number, extra: Partial<StockItem> = {}) => item({ foodId: arroz.id, location: 'pantry', quantity: grams, ...extra })
  const boughtArroz = (grams: number): WeekPurchase => bought(grams, 'pa', MONDAY, arroz.id)
  const kg = {
    id: 'p1', name: 'Arroz', packaging: 'Paquete', thumbnailUrl: null, sizeFormat: 'kg' as const, unitSize: 1, totalUnits: null,
    unitName: null, packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null,
  }
  const buildWith = (list: FoodNeed[], stock: StockItem[], purchases: WeekPurchase[] = [], food = arroz) =>
    buildShoppingList({ needs: needsOf(...list), foods: new Map([...foods, [food.id, food]]), stock, purchases, mondays: [MONDAY], marginPct: 15 })

  it('el margen por defecto es 5 y el tope 20', () => {
    expect(SHOPPING_MARGIN_DEFAULT).toBe(5)
    expect(SHOPPING_MARGIN_MAX).toBe(20)
    const input = { needs: needsOf(need(arroz.id, 500, { scalableGrams: 500 })), foods: new Map([...foods, [arroz.id, arroz]]), stock: [stockOf(500)], purchases: [], mondays: [MONDAY] }
    expect(buildShoppingList(input).stores[0].rows[0].toBuy?.grams).toBe(30)
  })

  it('con margen 0 no hay margen: queda cubierto y hasMargin es false', () => {
    const list = buildShoppingList({ needs: needsOf(need(arroz.id, 500, { scalableGrams: 500 })), foods: new Map([...foods, [arroz.id, arroz]]), stock: [stockOf(500)], purchases: [], mondays: [MONDAY], marginPct: 0 })
    expect(list.stores).toEqual([])
    expect(list.hasMargin).toBe(false)
  })

  it('con margen 20 pide 100 g de más sobre 500 g de principales', () => {
    const list = buildShoppingList({ needs: needsOf(need(arroz.id, 500, { scalableGrams: 500 })), foods: new Map([...foods, [arroz.id, arroz]]), stock: [stockOf(500)], purchases: [], mondays: [MONDAY], marginPct: 20 })
    expect(list.stores[0].rows[0]).toMatchObject({ marginOnly: true, toBuy: { grams: 100 } })
  })

  it('500 g en casa y 500 g de principales piden el margen: 75 g → 80 g, solo por el margen', () => {
    const row = buildWith([need(arroz.id, 500, { scalableGrams: 500 })], [stockOf(500)]).stores[0].rows[0]
    expect(row).toMatchObject({ checked: false, marginOnly: true, toBuy: { grams: 80 }, inStock: 500 })
  })

  // Antes (#282) este caso pedía 1 paquete solo por el margen; ahora el formato entero manda desde la falta real.
  it('con el alimento vinculado a un producto de 1 kg y stock exacto, el margen no pide un paquete', () => {
    const food = { ...arroz, mercadonaProduct: kg }
    const list = buildWith([need(arroz.id, 500, { scalableGrams: 500 })], [stockOf(500)], [], food)
    expect(list.stores).toEqual([])
    expect(list.covered).toEqual([{ foodId: arroz.id, name: arroz.name, inStock: 500 }])
  })

  it('formato entero (#282): stock exacto con docena y margen queda cubierto, sin pedir otra docena', () => {
    const huevos = makeFood('f-huevos', 'Huevos', 140, 12.5, 0.7, 10, {
      units: [{ id: 'u-docena', name: 'docena', grams: 720 }],
      purchaseUnitId: 'u-docena',
    })
    const list = buildShoppingList({
      needs: needsOf(need(huevos.id, 960, { scalableGrams: 960 })),
      foods: new Map([[huevos.id, huevos]]),
      stock: [item({ foodId: huevos.id, quantity: 960 })],
      purchases: [],
      mondays: [MONDAY],
      marginPct: 5,
    })
    expect(list.stores).toEqual([])
    expect(list.covered).toEqual([{ foodId: huevos.id, name: huevos.name, inStock: 960 }])
  })

  it('formato entero (#282): falta real de 297 g con botella de 300 g y margen 5 % pide 1 botella; 301 g pide 2', () => {
    const claras = makeFood('f-claras', 'Claras de huevo', 52, 11, 0.7, 0.2, {
      units: [{ id: 'u-botella', name: 'botella', grams: 300 }],
      purchaseUnitId: 'u-botella',
    })
    const rowForGrams = (grams: number) =>
      buildShoppingList({
        needs: needsOf(need(claras.id, grams, { scalableGrams: grams })),
        foods: new Map([[claras.id, claras]]),
        stock: [],
        purchases: [],
        mondays: [MONDAY],
        marginPct: 5,
      }).stores[0].rows[0]
    expect(rowForGrams(297)).toMatchObject({ checked: false, marginOnly: false, toBuy: { grams: 300, units: 1, unitName: 'botella' } })
    expect(rowForGrams(301)).toMatchObject({ checked: false, marginOnly: false, toBuy: { grams: 600, units: 2, unitName: 'botella' } })
  })

  it('formato entero (#282): lo comprado que cubre la falta real no genera pendiente por margen', () => {
    const claras = makeFood('f-claras', 'Claras de huevo', 52, 11, 0.7, 0.2, {
      units: [{ id: 'u-botella', name: 'botella', grams: 300 }],
      purchaseUnitId: 'u-botella',
    })
    const list = buildShoppingList({
      needs: needsOf(need(claras.id, 297, { scalableGrams: 297 })),
      foods: new Map([[claras.id, claras]]),
      stock: [item({ foodId: claras.id, quantity: 300, listWeek: MONDAY })],
      purchases: [bought(300, 'p-claras', MONDAY, claras.id)],
      mondays: [MONDAY],
      marginPct: 5,
    })
    expect(list.stores[0].rows[0]).toMatchObject({ checked: true, marginOnly: false, bought: 300, toBuy: { units: 1 } })
    expect(list.stores[0].checked).toBe(1)
  })

  it('formato entero (#282): una compra parcial repone desde la falta real, sin que el margen añada otra botella', () => {
    const claras = makeFood('f-claras', 'Claras de huevo', 52, 11, 0.7, 0.2, {
      units: [{ id: 'u-botella', name: 'botella', grams: 300 }],
      purchaseUnitId: 'u-botella',
    })
    // Faltan 590 g de verdad y ya hay 1 botella comprada: queda 1 por comprar, aunque con margen faltarían 319,5 g.
    const list = buildShoppingList({
      needs: needsOf(need(claras.id, 590, { scalableGrams: 590 })),
      foods: new Map([[claras.id, claras]]),
      stock: [item({ foodId: claras.id, quantity: 300, listWeek: MONDAY })],
      purchases: [bought(300, 'p-claras', MONDAY, claras.id)],
      mondays: [MONDAY],
      marginPct: 5,
    })
    expect(list.stores[0].rows[0]).toMatchObject({ checked: false, bought: 300, toBuy: { grams: 300, units: 1 } })
  })

  it('sin parte escalable (un fijo) no hay margen: queda cubierto', () => {
    const list = buildWith([need(arroz.id, 500)], [stockOf(500)])
    expect(list.stores).toEqual([])
    expect(list.covered).toHaveLength(1)
  })

  it('con margen y stock parcial: 450 g, 200 en casa, pide 317,5 → 400 g (no solo por el margen)', () => {
    const row = build(needsOf(need(pollo.id, 450, { scalableGrams: 450 })), [item()]).stores[0].rows[0]
    expect(row).toMatchObject({ checked: false, marginOnly: false, toBuy: { grams: 400 } })
  })

  it('histéresis: comprado 80 g y la ración sube un 10 % (550 g, 500 en casa) sigue marcada', () => {
    const stock = [stockOf(500), stockOf(80, { id: 'pa', listWeek: MONDAY })]
    const list = buildWith([need(arroz.id, 550, { scalableGrams: 550 })], stock, [boughtArroz(80)])
    expect(list.stores[0].rows[0]).toMatchObject({ checked: true, bought: 80, toBuy: { grams: 80 }, marginOnly: false })
  })

  it('histéresis: si falta de verdad (700 g, 500 en casa, comprado 80) repone hasta el margen: 230 g', () => {
    const stock = [stockOf(500), stockOf(80, { id: 'pa', listWeek: MONDAY })]
    const list = buildWith([need(arroz.id, 700, { scalableGrams: 700 })], stock, [boughtArroz(80)])
    expect(list.stores[0].rows[0]).toMatchObject({ checked: false, bought: 80, toBuy: { grams: 230 }, marginOnly: false })
  })

  it('margen parcial: solo la parte de principales lleva margen (600 g, 400 de principal)', () => {
    const row = buildWith([need(arroz.id, 600, { scalableGrams: 400 })], [stockOf(600)]).stores[0].rows[0]
    expect(row).toMatchObject({ marginOnly: true, toBuy: { grams: 60 } })
  })

  it('un stock que ya cubre el margen no pide nada', () => {
    const list = buildWith([need(arroz.id, 500, { scalableGrams: 500 })], [stockOf(600)])
    expect(list.stores).toEqual([])
    expect(list.covered).toEqual([{ foodId: arroz.id, name: arroz.name, inStock: 600 }])
  })

  it('el ruido de coma flotante no sube el margen (500 × 1,15 − 500 = 75 → 80, no 90)', () => {
    const row = buildWith([need(arroz.id, 500, { scalableGrams: 500 })], [stockOf(500)]).stores[0].rows[0]
    expect(row.toBuy?.grams).toBe(80)
  })

  it('«a gusto» sin stock sigue sin cantidad y sin margen', () => {
    const row = buildWith([need(arroz.id, 0, { toTaste: true })], []).stores[0].rows[0]
    expect(row).toMatchObject({ toBuy: null, marginOnly: false })
  })

  it('hasMargin: no sale si todo lo que lleva principales está cubierto por el stock', () => {
    const list = buildWith([need(arroz.id, 500, { scalableGrams: 500 })], [stockOf(600)])
    expect(list.stores).toEqual([])
    expect(list.hasMargin).toBe(false)
  })

  it('con algo comprado y nada que falte sin margen (real = 0) queda marcada, sin marginOnly', () => {
    const stock = [stockOf(500), stockOf(80, { id: 'pa', listWeek: MONDAY })]
    const row = buildWith([need(arroz.id, 500, { scalableGrams: 500 })], stock, [boughtArroz(80)]).stores[0].rows[0]
    expect(row).toMatchObject({ checked: true, marginOnly: false, bought: 80 })
  })

  it('necesidad 0 con algo comprado: la fila sigue marcada', () => {
    const stock = [stockOf(80, { id: 'pa', listWeek: MONDAY })]
    const row = buildWith([need(arroz.id, 0, { toTaste: true })], stock, [boughtArroz(80)]).stores[0].rows[0]
    expect(row).toMatchObject({ checked: true, bought: 80, marginOnly: false })
  })

  it('nunca pide 0 con algo comprado y margen: repone al menos un paso del formato', () => {
    const stock = [stockOf(300, { id: 'pa', listWeek: MONDAY })]
    const row = buildWith([need(arroz.id, 1000, { scalableGrams: 1000 })], stock, [boughtArroz(300)]).stores[0].rows[0]
    expect(row.checked).toBe(false)
    expect(row.toBuy?.grams).toBeGreaterThan(0)
  })

  it('hasMargin: solo si alguna necesidad lleva parte escalable', () => {
    expect(buildWith([need(arroz.id, 500, { scalableGrams: 500 })], []).hasMargin).toBe(true)
    expect(buildWith([need(arroz.id, 500)], []).hasMargin).toBe(false)
  })
})

describe('splitBought', () => {
  const list = () =>
    build(needsOf(need(FOODS.arroz.id, 100), need(pollo.id, 300), need(FOODS.zanahoria.id, 80)), [], [bought(300)])

  it('deja en las tiendas solo lo que falta y lleva lo marcado a un grupo aparte', () => {
    const { pending, done } = splitBought(list().stores, (row) => row.checked)
    expect(pending.map((group) => group.store)).toEqual(['mercadona'])
    expect(pending[0].rows.map((row) => row.name)).toEqual(['Arroz', 'Zanahoria'])
    expect(done.map((row) => row.name)).toEqual(['Pechuga de pollo'])
  })

  it('con todo marcado no queda ninguna tienda', () => {
    const { pending, done } = splitBought(list().stores, () => true)
    expect(pending).toEqual([])
    expect(done).toHaveLength(3)
  })

  it('ordena lo comprado por tienda y luego por nombre', () => {
    const { done } = splitBought(list().stores, () => true)
    expect(done.map((row) => row.name)).toEqual(['Pechuga de pollo', 'Arroz', 'Zanahoria'])
  })
})

describe('varias semanas de compra', () => {
  const M1 = '2026-11-09'
  const M2 = '2026-11-16'
  const canonigos = makeFood('f-canon', 'Canónigos', 20, 2, 3, 0.3, { store: 'greengrocer', keeping: 'weekly' })
  const yogur = makeFood('f-yogur', 'Yogur', 60, 5, 4, 2, { store: 'mercadona', keeping: 'keeps' })
  const all = new Map([...foods, [canonigos.id, canonigos], [yogur.id, yogur]])
  const week = (list: FoodNeed[]) => new Map(list.map((entry) => [entry.foodId, entry]))
  // El total de dos semanas y su reparto por semana.
  const twoWeeks = (m1: FoodNeed[], m2: FoodNeed[]): NeedsResult => {
    const total = new Map<string, FoodNeed>()
    for (const entry of [...m1, ...m2]) {
      const current = total.get(entry.foodId)
      total.set(
        entry.foodId,
        current ? { ...current, grams: current.grams + entry.grams, scalableGrams: current.scalableGrams + entry.scalableGrams } : entry,
      )
    }
    return { needs: total, byWeek: new Map([[M1, week(m1)], [M2, week(m2)]]), coveredMeals: [], peopleWithoutTarget: [] }
  }
  const buildTwo = (needs: NeedsResult, stock: StockItem[] = [], purchases: WeekPurchase[] = []) =>
    buildShoppingList({ needs, foods: all, stock, purchases, mondays: [M1, M2], weekOf: (monday) => (monday === M2 ? 2 : null) })
  const canon = (grams: number) => need(canonigos.id, grams)

  it('lo «weekly» va en su semana: la primera al grupo principal y la segunda a «Compra de la semana 2»', () => {
    const list = buildTwo(twoWeeks([canon(100)], [canon(200)]))
    expect(list.stores[0].rows).toHaveLength(1)
    expect(list.stores[0].rows[0]).toMatchObject({ foodId: canonigos.id, listWeek: M1, toBuy: { grams: 100 } })
    expect(list.freshWeeks).toHaveLength(1)
    expect(list.freshWeeks[0]).toMatchObject({ monday: M2, week: 2, checked: 0 })
    expect(list.freshWeeks[0].rows[0]).toMatchObject({ foodId: canonigos.id, listWeek: M2, toBuy: { grams: 200 } })
  })

  it('lo que solo se necesita la semana 2 no sale en el grupo principal', () => {
    const list = buildTwo(twoWeeks([], [canon(200)]))
    expect(list.stores).toEqual([])
    expect(list.freshWeeks[0].rows).toHaveLength(1)
  })

  it('el stock cubre primero la semana 1 y el sobrante pasa a la 2', () => {
    const list = buildTwo(twoWeeks([canon(100)], [canon(200)]), [item({ foodId: canonigos.id, quantity: 150 })])
    expect(list.stores).toEqual([])
    expect(list.covered).toEqual([])
    expect(list.freshWeeks[0].rows[0]).toMatchObject({ inStock: 50 })
    expect(list.freshWeeks[0].rows[0].toBuy?.grams).toBeGreaterThanOrEqual(150)
  })

  it('lo que sobra de lo comprado para la semana 1 también pasa a la 2 (regresión)', () => {
    const stock = [item({ id: 'b1', foodId: canonigos.id, quantity: 500, listWeek: M1 })]
    const list = buildTwo(twoWeeks([canon(100)], [canon(300)]), stock, [bought(500, 'b1', M1, canonigos.id)])
    expect(list.stores[0].rows[0]).toMatchObject({ checked: true, bought: 500 })
    expect(list.freshWeeks).toEqual([])
  })

  it('lo que se congela y lo que aguanta van enteros al grupo principal, con el total de las dos semanas', () => {
    const both = [need(pollo.id, 300, { scalableGrams: 300 }), need(yogur.id, 125)]
    const list = buildTwo(twoWeeks(both, both))
    expect(list.freshWeeks).toEqual([])
    const rows = list.stores.flatMap((group) => group.rows)
    expect(rows.map((row) => row.listWeek)).toEqual([M1, M1])
    // 600 g de pollo + 15 % de margen = 690 g
    expect(rows.find((row) => row.foodId === pollo.id)?.toBuy?.grams).toBeGreaterThanOrEqual(690)
    expect(list.hasMargin).toBe(true)
  })

  it('una compra de la semana 2 marca solo su fila y no cuenta como stock', () => {
    const stock = [item({ id: 'b2', foodId: canonigos.id, quantity: 200, listWeek: M2 })]
    const list = buildTwo(twoWeeks([canon(100)], [canon(200)]), stock, [bought(200, 'b2', M2, canonigos.id)])
    expect(list.stores[0].rows[0]).toMatchObject({ checked: false, inStock: 0 })
    expect(list.freshWeeks[0].rows[0]).toMatchObject({ checked: true, inStock: 0, bought: 200 })
    expect(list.freshWeeks[0].checked).toBe(1)
  })

  it('el mismo alimento tiene una clave distinta en cada grupo', () => {
    const list = buildTwo(twoWeeks([canon(100)], [canon(200)]))
    expect(rowKey(list.stores[0].rows[0])).not.toBe(rowKey(list.freshWeeks[0].rows[0]))
  })

  it('histéresis por semana de compra: lo comprado que cubre lo real deja la fila marcada', () => {
    const arrozNeed = need(FOODS.arroz.id, 500, { scalableGrams: 500 })
    const stock = [item({ id: 'ba', foodId: FOODS.arroz.id, location: 'pantry', quantity: 500, listWeek: M1 })]
    const list = buildTwo(twoWeeks([arrozNeed], []), stock, [bought(500, 'ba', M1, FOODS.arroz.id)])
    expect(list.stores[0].rows[0]).toMatchObject({ checked: true })
  })

  it('un «weekly» con stock que lo cubre todo y sin fila sale como «ya en casa»', () => {
    const list = buildTwo(twoWeeks([canon(100)], [canon(100)]), [item({ foodId: canonigos.id, quantity: 500 })])
    expect(list.stores).toEqual([])
    expect(list.freshWeeks).toEqual([])
    expect(list.covered).toEqual([{ foodId: canonigos.id, name: canonigos.name, inStock: 500 }])
  })

  it('lo comprado para una semana de compra que ningún grupo reclama cuenta como comprado y no como stock', () => {
    // Pollo (se congela) comprado desde la lista de la semana 2: la fila del grupo principal lo ve como suyo.
    const stock = [item({ id: 'p2', quantity: 450, listWeek: M2 })]
    const both = [need(pollo.id, 225)]
    const list = buildTwo(twoWeeks(both, both), stock, [bought(450, 'p2', M2)])
    const row = list.stores[0].rows[0]
    expect(row).toMatchObject({ checked: true, bought: 450, inStock: 0, purchaseWeeks: [M1, M2] })
  })

  it('un «weekly» comprado para la semana 2 sin necesidad ese día no se pierde en el grupo principal', () => {
    const stock = [item({ id: 'c2', foodId: canonigos.id, quantity: 100, listWeek: M2 })]
    const list = buildTwo(twoWeeks([canon(100)], []), stock, [bought(100, 'c2', M2, canonigos.id)])
    expect(list.stores[0].rows[0]).toMatchObject({ checked: true, bought: 100 })
  })

  it('con una sola semana de compra, un «weekly» va entero al grupo principal', () => {
    const list = buildShoppingList({ needs: needsOf(canon(100)), foods: all, stock: [], purchases: [], mondays: [M1] })
    expect(list.stores[0].rows[0]).toMatchObject({ foodId: canonigos.id, listWeek: M1 })
    expect(list.freshWeeks).toEqual([])
  })
})

describe('lo que se usa a ojo por envase', () => {
  const leche = makeFood('f-leche', 'Leche', 47, 3, 5, 2, {
    stockMode: 'by_pack',
    units: [{ id: 'u-brik', name: 'brik', grams: 1000 }],
    purchaseUnitId: 'u-brik',
  })
  const all = new Map([...foods, [leche.id, leche]])
  const briks = [
    item({ id: 'c1', foodId: leche.id, quantity: 1000 }),
    item({ id: 'c2', foodId: leche.id, quantity: 1000 }),
    item({ id: 'o', foodId: leche.id, quantity: 1000, openedOn: '2026-11-08' }),
  ]
  const list = (stock: StockItem[]) =>
    buildShoppingList({ needs: needsOf(need(leche.id, 3000)), foods: all, stock, purchases: [], mondays: [MONDAY] })

  it('el envase abierto cuenta como medio', () => {
    expect(BY_PACK_OPEN_SHARE).toBe(0.5)
    expect(list(briks).stores[0].rows[0]).toMatchObject({ inStock: 2500, toBuy: { grams: 1000, units: 1, unitName: 'brik' } })
  })

  it('un abierto de lo comprado para esta lista no se descuenta dos veces', () => {
    const bought = item({ id: 'p', foodId: leche.id, quantity: 1000, openedOn: '2026-11-09', listWeek: MONDAY })
    expect(list([...briks, bought]).stores[0].rows[0]).toMatchObject({ inStock: 2500 })
  })

  it('lo que se pesa cuenta el abierto entero', () => {
    const open = [item({ quantity: 200, openedOn: '2026-11-08' })]
    expect(build(needsOf(need(pollo.id, 450)), open).stores[0].rows[0]).toMatchObject({ inStock: 200 })
  })
})

describe('abiertos caducados', () => {
  const today = '2026-11-09'
  const cottage = makeFood('f-cottage', 'Cottage', 100, 11, 3, 4, { openDays: 4 })
  const all = new Map([...foods, [cottage.id, cottage]])
  const list = (stock: StockItem[], food = cottage, purchases: WeekPurchase[] = []) =>
    buildShoppingList({
      needs: needsOf(need(food.id, 180)),
      foods: new Map([...all, [food.id, food]]),
      stock,
      purchases,
      mondays: [MONDAY],
      today,
    })
  const boughtCottage = (openedOn: string, extra: Partial<WeekPurchase> = {}): WeekPurchase => ({
    ...bought(180, 'p-cottage', MONDAY, cottage.id),
    openedOn,
    touched: true,
    ...extra,
  })
  const open = (openedOn: string, extra: Partial<StockItem> = {}) =>
    item({ foodId: cottage.id, quantity: 180, openedOn, ...extra })

  it('un abierto que ya pasó su fecha no cubre la necesidad', () => {
    expect(list([open('2026-11-03')]).stores[0].rows[0]).toMatchObject({ foodId: cottage.id, inStock: 0 })
  })

  it('un abierto en su último día sí cubre', () => {
    expect(list([open('2026-11-05')]).stores).toHaveLength(0)
  })

  it('un abierto sin «Abierto dura» sigue contando', () => {
    expect(list([open('2026-10-01')], { ...cottage, openDays: null }).stores).toHaveLength(0)
  })

  it('el congelador no caduca', () => {
    expect(list([open('2026-10-01', { location: 'freezer' })]).stores).toHaveLength(0)
  })

  it('lo comprado para esta lista, abierto y caducado, tampoco cubre', () => {
    // Abierto el 3 con «Abierto dura» 4: gastar hasta el 7, y hoy es 9. Como stock ya no contaba; como comprado
    // de la lista seguía marcando la fila cubierta, al contrario que el aviso de falta.
    const row = list([], cottage, [boughtCottage('2026-11-03')]).stores[0].rows[0]
    expect(row).toMatchObject({ foodId: cottage.id, checked: false, bought: 0, inStock: 0 })
  })

  it('lo comprado para esta lista en su último día sí cubre, y en el congelador no caduca', () => {
    expect(list([], cottage, [boughtCottage('2026-11-05')]).stores[0].rows[0]).toMatchObject({ checked: true, bought: 180 })
    expect(list([], cottage, [boughtCottage('2026-11-03', { location: 'freezer' })]).stores[0].rows[0]).toMatchObject({
      checked: true,
      bought: 180,
    })
  })
})

describe('lo de «hay / no hay»', () => {
  const M2 = '2026-11-16'
  const fruta = makeFood('f-fruta', 'Fruta', 53, 1, 12, 0, {
    store: 'greengrocer',
    stockMode: 'presence',
    keeping: 'weekly',
    units: [{ id: 'u-pieza', name: 'pieza', grams: 150 }],
    portionUnitId: 'u-pieza',
  })
  const all = new Map([...foods, [fruta.id, fruta]])
  const needs = needsOf(need(fruta.id, 2000))
  const list = (presence?: Array<[string, { foodId: string; inStock: boolean; listWeek: string | null }]>, wanted = needs, catalog = all) =>
    buildShoppingList({ needs: wanted, foods: catalog, stock: [], purchases: [], mondays: [MONDAY, M2], presence: new Map(presence) })
  const state = (inStock: boolean, listWeek: string | null) => [[fruta.id, { foodId: fruta.id, inStock, listWeek }]] as Array<
    [string, { foodId: string; inStock: boolean; listWeek: string | null }]
  >

  it('si no hay, va pendiente, sin cantidad, con las piezas orientativas y sin repartir por semanas', () => {
    const result = list()
    expect(result.freshWeeks).toEqual([])
    expect(result.hasMargin).toBe(false)
    expect(result.stores[0].rows).toHaveLength(1)
    expect(result.stores[0].rows[0]).toMatchObject({
      listWeek: MONDAY,
      purchaseWeeks: [MONDAY, M2],
      toBuy: null,
      checked: false,
      presence: { pieces: 14 },
    })
  })

  it('lleva «para qué comidas», como lo que se pesa', () => {
    const uses = [{ date: MONDAY, meal: 'lunch' as const, dishName: 'Ensalada', grams: 150 }]
    const result = list(undefined, needsOf(need(fruta.id, 150, { uses })))
    expect(result.stores[0].rows[0].uses).toEqual(uses)
  })

  it('sin unidad de ración no orienta con piezas', () => {
    const plain = { ...fruta, portionUnitId: null }
    const result = list(undefined, needs, new Map([...foods, [plain.id, plain]]))
    expect(result.stores[0].rows[0].presence).toEqual({ pieces: null })
  })

  it('marcada si la puso comprada esta lista, también para su segunda semana', () => {
    for (const week of [MONDAY, M2]) {
      expect(list(state(true, week)).stores[0].rows[0]).toMatchObject({ checked: true })
    }
  })

  it('si hay a mano o de otra lista, ya está en casa', () => {
    for (const week of [null, '2026-11-02']) {
      const result = list(state(true, week))
      expect(result.stores).toEqual([])
      expect(result.covered).toEqual([{ foodId: fruta.id, name: 'Fruta', inStock: 0, present: true }])
    }
  })

  it('marcada como que no hay vuelve a pendiente', () => {
    expect(list(state(false, null)).stores[0].rows[0]).toMatchObject({ checked: false })
  })

  it('un extra de presencia queda pendiente aunque figure que hay; sin extra queda cubierto', () => {
    const wanted = needsOf(need(fruta.id, 1000, { notes: ['extra'] }))
    const extraRow = list(state(true, null), wanted).stores[0].rows[0]
    expect(extraRow).toMatchObject({ checked: true, notes: ['extra'] })
    expect(list(state(true, null)).stores).toEqual([])
  })
})

describe('extras en la lista de compra', () => {
  it('pide los gramos añadidos sin aplicarles margen', () => {
    const naranja = makeFood('f-naranja-extra', 'Naranja', 47, 1, 12, 0)
    const result = buildShoppingList({
      needs: needsOf(need(naranja.id, 1000, { notes: ['extra'] })),
      foods: new Map([...foods, [naranja.id, naranja]]), stock: [], purchases: [], mondays: [MONDAY], marginPct: 5,
    })
    expect(result.stores[0].rows[0]).toMatchObject({ toBuy: { grams: 1000 }, notes: ['extra'] })
  })
})

describe('productos de la casa', () => {
  const papel = makeFood('f-papel', 'Papel higiénico', 0, 0, 0, 0, { store: 'mercadona', stockMode: 'presence', household: true })
  const catalog = new Map([...foods, [papel.id, papel]])
  type Presence = Array<[string, { foodId: string; inStock: boolean; listWeek: string | null }]>
  const state = (inStock: boolean, listWeek: string | null): Presence => [[papel.id, { foodId: papel.id, inStock, listWeek }]]
  const list = (presence?: Presence, wanted = needsOf()) =>
    buildShoppingList({ needs: wanted, foods: catalog, stock: [], purchases: [], mondays: [MONDAY], presence: new Map(presence) })

  it('salen en la lista sin que los pida el plan: sin cantidad, sin margen y en su tienda', () => {
    const result = list()
    expect(result.hasMargin).toBe(false)
    expect(result.stores).toHaveLength(1)
    expect(result.stores[0]).toMatchObject({ store: 'mercadona' })
    expect(result.stores[0].rows[0]).toMatchObject({
      foodId: papel.id,
      listWeek: MONDAY,
      toBuy: null,
      checked: false,
      household: true,
      presence: { pieces: null },
    })
  })

  it('apuntado como que no hay, o sin apuntar nada, está pendiente', () => {
    expect(list(state(false, null)).stores[0].rows[0]).toMatchObject({ checked: false })
  })

  it('marcado si lo puso comprado esta lista', () => {
    const result = list(state(true, MONDAY))
    expect(result.stores[0].rows[0]).toMatchObject({ checked: true, household: true })
    expect(result.stores[0].checked).toBe(1)
  })

  it('lleva la cantidad apuntada en su unidad, y la recuerda aunque ya se comprara', () => {
    const agua = { ...papel, id: 'f-agua', name: 'Agua', householdUnit: 'pack' }
    const rows = (inStock: boolean, listWeek: string | null) =>
      buildShoppingList({
        needs: needsOf(),
        foods: new Map([[agua.id, agua]]),
        stock: [],
        purchases: [],
        mondays: [MONDAY],
        presence: new Map([[agua.id, { foodId: agua.id, inStock, listWeek, wantQty: 2 }]]),
      }).stores[0].rows[0]
    expect(rows(false, null).wanted).toEqual({ quantity: 2, unit: 'pack' })
    expect(rows(true, MONDAY)).toMatchObject({ checked: true, wanted: { quantity: 2, unit: 'pack' } })
  })

  it('sin cantidad apuntada no lleva ninguna', () => {
    expect(list(state(false, null)).stores[0].rows[0].wanted).toBeNull()
  })

  it('si hay en casa por otra vía no sale, ni como «ya lo tienes»', () => {
    for (const week of [null, '2026-11-02']) {
      const result = list(state(true, week))
      expect(result.stores).toEqual([])
      expect(result.covered).toEqual([])
    }
  })

  it('no se mezcla con lo del plan', () => {
    const result = list(undefined, needsOf(need(pollo.id, 450)))
    expect(result.stores.map((group) => group.store)).toEqual(['butcher', 'mercadona'])
    expect(result.stores[0].rows[0]).toMatchObject({ foodId: pollo.id, household: false })
  })
})

describe('buildShoppingList pasillos de Mercadona', () => {
  const withProduct = (id: string, name: string, categoryId: number | null) =>
    makeFood(id, name, 100, 10, 0, 1, {
      store: 'mercadona',
      mercadonaProduct: { ...productBase, id: `p-${id}`, name, categoryId },
    })
  const productBase = {
    id: 'p', name: 'p', packaging: null, thumbnailUrl: null, sizeFormat: null, unitSize: null, totalUnits: null,
    unitName: null, packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null,
  } as const
  const atun = withProduct('m-atun', 'Atún', 40)
  const platano = withProduct('m-platano', 'Plátano', 44)
  const yogur = withProduct('m-yogur', 'Yogur', 41)
  const sal = makeFood('m-sal', 'Sal', 0, 0, 0, 0, { store: 'mercadona' })
  const mercadonaFoods = new Map([atun, platano, yogur, sal, pollo].map((food) => [food.id, food]))
  const aisles = new Map([
    [40, { name: 'Atún', rootId: 9, rootName: 'Conservas', position: 3 }],
    [44, { name: 'Fruta', rootId: 27, rootName: 'Fruta y verdura', position: 1 }],
    [41, { name: 'Yogures', rootId: 72, rootName: 'Postres y yogures', position: null }],
  ])
  const needs = needsOf(need(atun.id, 100), need(platano.id, 100), need(yogur.id, 100), need(sal.id, 100), need(pollo.id, 100))
  const listWith = (withAisles?: typeof aisles) =>
    buildShoppingList({ needs, foods: mercadonaFoods, stock: [], purchases: [], mondays: [MONDAY], aisles: withAisles })

  it('agrupa Mercadona por sección en el orden de la tienda, sin posición y «Otros» al final', () => {
    const store = listWith(aisles).stores.find((group) => group.store === 'mercadona')
    expect(store?.aisles?.map((aisle) => aisle.name)).toEqual(['Fruta y verdura', 'Conservas', 'Postres y yogures', 'Otros'])
    expect(store?.rows.map((row) => row.name)).toEqual(['Plátano', 'Atún', 'Yogur', 'Sal'])
  })

  it('si ninguna fila tiene pasillo conocido, Mercadona va sin secciones', () => {
    const store = listWith(new Map()).stores.find((group) => group.store === 'mercadona')
    expect(store?.aisles).toBeUndefined()
  })

  it('las demás tiendas no llevan pasillos', () => {
    const butcher = listWith(aisles).stores.find((group) => group.store === 'butcher')
    expect(butcher?.aisles).toBeUndefined()
  })

  it('sin mapa de pasillos (fallo de red) Mercadona va en una sola sección, por nombre', () => {
    const store = listWith().stores.find((group) => group.store === 'mercadona')
    expect(store?.aisles).toBeUndefined()
    expect(store?.rows.map((row) => row.name)).toEqual(['Atún', 'Plátano', 'Sal', 'Yogur'])
  })

  it('splitBought conserva los pasillos con lo que falta', () => {
    const { pending, done } = splitBought(listWith(aisles).stores, (row) => row.foodId === platano.id)
    const store = pending.find((group) => group.store === 'mercadona')
    expect(store?.aisles?.map((aisle) => aisle.name)).toEqual(['Conservas', 'Postres y yogures', 'Otros'])
    expect(store?.rows.map((row) => row.name)).toEqual(['Atún', 'Yogur', 'Sal'])
    expect(done.map((row) => row.name)).toEqual(['Plátano'])
    expect(pending.find((group) => group.store === 'butcher')).not.toHaveProperty('aisles')
  })
})

describe('«Esta vez no» (fase 42)', () => {
  const skipPollo = new Set([rowKey({ listWeek: MONDAY, foodId: pollo.id })])
  const withSkips = (skips: ReadonlySet<string>, purchases: WeekPurchase[] = [], stock: StockItem[] = []) =>
    buildShoppingList({ needs: needsOf(need(pollo.id, 450), need(FOODS.zanahoria.id, 300)), foods, stock, purchases, mondays: [MONDAY], marginPct: 15, skips })

  it('la fila saltada sale de las pendientes y va a «skipped», sin contar en la tienda', () => {
    const list = withSkips(skipPollo)
    expect(list.skipped.map((row) => row.foodId)).toEqual([pollo.id])
    expect(list.stores.flatMap((group) => group.rows).map((row) => row.foodId)).not.toContain(pollo.id)
    expect(list.stores.flatMap((group) => group.rows)).toHaveLength(1)
  })

  it('el salto es de esa semana de compra: otra semana no lo ve', () => {
    const list = withSkips(new Set([rowKey({ listWeek: '2026-11-16', foodId: pollo.id })]))
    expect(list.skipped).toEqual([])
    expect(list.stores.flatMap((group) => group.rows).map((row) => row.foodId)).toContain(pollo.id)
  })

  it('si el salto es lo único de una tienda, la tienda desaparece', () => {
    const list = buildShoppingList({ needs: needsOf(need(pollo.id, 450)), foods, stock: [], purchases: [], mondays: [MONDAY], skips: skipPollo })
    expect(list.stores).toEqual([])
    expect(list.skipped).toHaveLength(1)
  })

  it('una fila ya comprada no se salta: se queda en la lista, marcada', () => {
    const list = withSkips(skipPollo, [bought(450)], [item({ id: 'b', quantity: 450, listWeek: MONDAY })])
    expect(list.skipped).toEqual([])
    expect(list.stores.flatMap((group) => group.rows).find((row) => row.foodId === pollo.id)?.checked).toBe(true)
  })

  it('un salto sin necesidad no inventa filas', () => {
    const list = buildShoppingList({ needs: needsOf(), foods, stock: [], purchases: [], mondays: [MONDAY], skips: skipPollo })
    expect(list.skipped).toEqual([])
  })

  it('si la necesidad crece, el salto se mantiene esa semana', () => {
    const small = buildShoppingList({ needs: needsOf(need(pollo.id, 100)), foods, stock: [], purchases: [], mondays: [MONDAY], skips: skipPollo })
    const big = buildShoppingList({ needs: needsOf(need(pollo.id, 900)), foods, stock: [], purchases: [], mondays: [MONDAY], skips: skipPollo })
    expect(small.skipped).toHaveLength(1)
    expect(big.skipped).toHaveLength(1)
  })

  it('una semana de «Compra de la semana N» sin filas deja de salir', () => {
    const M2 = '2026-11-16'
    const canonigos = makeFood('f-canon', 'Canónigos', 20, 2, 3, 0.3, { store: 'greengrocer', keeping: 'weekly' })
    const all = new Map([...foods, [canonigos.id, canonigos]])
    const entry = need(canonigos.id, 200)
    const needs: NeedsResult = { needs: new Map([[canonigos.id, entry]]), byWeek: new Map([[M2, new Map([[canonigos.id, entry]])]]), coveredMeals: [], peopleWithoutTarget: [] }
    const list = buildShoppingList({ needs, foods: all, stock: [], purchases: [], mondays: [MONDAY, M2], skips: new Set([rowKey({ listWeek: M2, foodId: canonigos.id })]) })
    expect(list.freshWeeks).toEqual([])
    expect(list.skipped).toHaveLength(1)
  })
})

import { describe, expect, it } from 'vitest'
import type { StockItem } from '@/lib/stock'
import { FOODS, LENTEJAS_CON_POLLO } from '@/test/dayFixtures'
import { allocationText, leftoverAfter, stockPerLine } from './mealAllocation'
import type { ProposalLine } from './mealConsumption'

function item(extra: Partial<StockItem> = {}): StockItem {
  return {
    id: 's1',
    foodId: FOODS.pollo.id,
    dishId: null,
    location: 'fridge',
    openedOn: null,
    listWeek: null,
    createdAt: '2026-11-01T10:00:00Z',
    quantity: 500,
    ...extra,
  }
}

describe('allocationText', () => {
  const line = (quantity: number, id = FOODS.pollo.id): ProposalLine => ({
    key: id,
    target: { foodId: id },
    name: 'x',
    quantity,
    unit: 'g',
    hint: null,
    diners: 1,
    owner: 'u1',
    role: 'main',
  })

  it('primero el abierto y luego el cerrado de la nevera', () => {
    const stock = [item({ id: 'closed' }), item({ id: 'open', openedOn: '2026-11-02', quantity: 200 })]
    expect(allocationText(line(300), stock)).toEqual({ text: 'del abierto de la nevera', short: 0 })
  })

  it('varios sitios en el orden del servidor', () => {
    const stock = [
      item({ id: 'a', location: 'pantry', quantity: 100 }),
      item({ id: 'b', location: 'freezer', quantity: 100 }),
      item({ id: 'c', location: 'fridge', quantity: 100 }),
    ]
    expect(allocationText(line(150), stock)).toEqual({ text: 'de la nevera y la despensa', short: 0 })
  })

  it('el cerrado de la nevera sale antes que el abierto del congelador', () => {
    const stock = [item({ id: 'frozen', location: 'freezer', openedOn: '2026-11-02', quantity: 50 }), item({ id: 'closed' })]
    expect(allocationText(line(300), stock)).toEqual({ text: 'de la nevera', short: 0 })
  })

  it('abierto de fuera, cerrado de fuera y, solo si no llega, el congelador', () => {
    const stock = [
      item({ id: 'frozen', location: 'freezer', openedOn: '2026-11-01', quantity: 100 }),
      item({ id: 'pantry', location: 'pantry', quantity: 100 }),
      item({ id: 'open', location: 'pantry', openedOn: '2026-11-03', quantity: 100 }),
    ]
    expect(allocationText(line(200), stock)).toEqual({ text: 'del abierto de la despensa', short: 0 })
    expect(allocationText(line(250), stock)).toEqual({
      text: 'del abierto de la despensa y del abierto del congelador',
      short: 0,
    })
  })

  it('dentro del congelador, primero el abierto', () => {
    const stock = [
      item({ id: 'closed', location: 'freezer', quantity: 100, createdAt: '2026-10-01T10:00:00Z' }),
      item({ id: 'open', location: 'freezer', openedOn: '2026-11-02', quantity: 100 }),
    ]
    expect(leftoverAfter(line(80), stock)).toEqual({ itemId: 'open', grams: 20 })
  })

  it('apunta lo que falta', () => {
    expect(allocationText(line(800), [item()])).toEqual({ text: 'de la nevera', short: 300 })
  })

  it('sin stock: no hay en casa', () => {
    expect(allocationText(line(80), [])).toEqual({ text: 'No hay en casa', short: 80 })
  })

  it('un plato preparado sale por raciones, nevera antes que congelador', () => {
    const dishLine: ProposalLine = { key: 'd', target: { dishId: 'd1' }, name: 'x', quantity: 2, unit: 'servings', hint: null, diners: 1, owner: 'u1', role: 'main' }
    const stock = [
      item({ id: 'f', foodId: null, dishId: 'd1', location: 'freezer', quantity: 3 }),
      item({ id: 'n', foodId: null, dishId: 'd1', location: 'fridge', quantity: 1 }),
    ]
    expect(allocationText(dishLine, stock)).toEqual({ text: 'de la nevera y el congelador', short: 0 })
  })
})

describe('allocationText con un solo sitio', () => {
  it('del congelador sin «de el»', () => {
    const line: ProposalLine = { key: 'k', target: { foodId: FOODS.pollo.id }, name: 'x', quantity: 100, unit: 'g', hint: null, diners: 1, owner: 'u1', role: 'main' }
    expect(allocationText(line, [item({ location: 'freezer' })]).text).toBe('del congelador')
  })
})

describe('leftoverAfter', () => {
  const line = (quantity: number): ProposalLine => ({
    key: `food:${FOODS.pollo.id}`,
    target: { foodId: FOODS.pollo.id },
    name: 'Pechuga de pollo',
    quantity,
    unit: 'g',
    hint: null,
    diners: 2,
    owner: null,
    role: 'cook',
  })
  const opened = (extra: Partial<StockItem> = {}) => item({ openedOn: '2026-11-01', ...extra })
  const packed = { ...FOODS.pollo, units: [{ id: 'u-pack', name: 'paquete', grams: 500 }], purchaseUnitId: 'u-pack' }

  it('con unidad suelta, el resto es el de una lata y no el del pack', () => {
    const multipack = {
      ...FOODS.pollo,
      units: [
        { id: 'u-pack', name: 'pack', grams: 1080 },
        { id: 'u-lata', name: 'lata', grams: 180 },
      ],
      purchaseUnitId: 'u-pack',
      openUnitId: 'u-lata',
    }
    const closed = item({ quantity: 1080 })
    expect(leftoverAfter(line(150), [closed], multipack)).toEqual({ itemId: 's1', grams: 30 })
    expect(leftoverAfter(line(180), [closed], multipack)).toBeNull()
    expect(leftoverAfter(line(150), [closed], { ...multipack, openUnitId: null })).toBeNull()
  })

  it('lo que le queda al envase es un culillo hasta la mitad de lo que usa la línea', () => {
    expect(leftoverAfter(line(80), [opened({ quantity: 120 })])).toEqual({ itemId: 's1', grams: 40 })
    expect(leftoverAfter(line(80), [opened({ quantity: 200 })])).toBeNull()
  })

  it('mira el último envase que usa, en el orden del servidor', () => {
    expect(leftoverAfter(line(80), [item({ id: 's2', quantity: 500 }), opened({ quantity: 50 })])).toBeNull()
    expect(leftoverAfter(line(80), [opened({ quantity: 50 }), item({ id: 's2', quantity: 60 })])).toEqual({
      itemId: 's2',
      grams: 30,
    })
  })

  it('no hay culillo si no queda nada, falta stock o no hay envases', () => {
    expect(leftoverAfter(line(80), [opened({ quantity: 80 })])).toBeNull()
    expect(leftoverAfter(line(80), [opened({ quantity: 50 })])).toBeNull()
    expect(leftoverAfter(line(80), [])).toBeNull()
    expect(leftoverAfter(line(0), [opened({ quantity: 50 })])).toBeNull()
  })

  it('un plato preparado no tiene culillo', () => {
    const dishLine: ProposalLine = { ...line(1), target: { dishId: LENTEJAS_CON_POLLO.id }, unit: 'servings' }
    expect(leftoverAfter(dishLine, [item({ foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 1.5 })])).toBeNull()
  })

  it('conserva los dos decimales del envase: usarlo todo lo deja justo a 0', () => {
    expect(leftoverAfter(line(80.4), [opened({ quantity: 120.25 })])).toEqual({ itemId: 's1', grams: 39.85 })
  })

  it('de un lote cerrado cuenta el envase que se abre, no el lote entero', () => {
    expect(leftoverAfter(line(480), [item({ quantity: 1000 })], packed)).toEqual({ itemId: 's1', grams: 20 })
    expect(leftoverAfter(line(980), [item({ quantity: 1500 })], packed)).toEqual({ itemId: 's1', grams: 20 })
    // El último del lote está a medias: lo que queda es lo que le quede a la fila.
    expect(leftoverAfter(line(620), [item({ quantity: 700 })], packed)).toEqual({ itemId: 's1', grams: 80 })
    expect(leftoverAfter(line(500), [item({ quantity: 1000 })], packed)).toBeNull()
  })

  it('el medio gramo que el servidor ya se lleva de un cerrado no se ofrece', () => {
    expect(leftoverAfter(line(80), [item({ quantity: 80.4 })])).toBeNull()
    expect(leftoverAfter(line(500.3), [item({ quantity: 1000 })], packed)).toBeNull()
  })
})

describe('stockPerLine', () => {
  const line = (key: string, quantity: number): ProposalLine => ({
    key,
    target: { foodId: FOODS.pollo.id },
    name: 'Pechuga de pollo',
    quantity,
    unit: 'g',
    hint: null,
    diners: 1,
    owner: key,
    role: 'main',
  })
  const foods = new Map([[FOODS.pollo.id, FOODS.pollo]])
  const shorts = (lines: ProposalLine[], stock: StockItem[], map = foods) =>
    stockPerLine(lines, stock, map).map((found, index) => allocationText(lines[index], found).short)

  it('cada línea mira lo que dejan las de antes', () => {
    expect(shorts([line('u1', 100), line('u2', 100)], [item({ quantity: 150 })])).toEqual([0, 50])
    expect(shorts([line('u1', 200), line('u2', 10)], [item({ quantity: 150 })])).toEqual([50, 10])
  })

  it('el resto de un cerrado queda abierto para la siguiente', () => {
    const stock = [item({ id: 'closed', quantity: 500 }), item({ id: 'pantry', location: 'pantry', quantity: 500 })]
    const [, second] = stockPerLine([line('u1', 100), line('u2', 100)], stock, foods)
    expect(allocationText(line('u2', 100), second)).toEqual({ text: 'del abierto de la nevera', short: 0 })
  })

  it('lo que se abre se va a su sitio: si es el congelador, la siguiente saca de otro cerrado', () => {
    const frozenOnceOpened = { ...FOODS.pollo, openedLocation: 'freezer' as const }
    const stock = [item({ id: 'first' }), item({ id: 'second', createdAt: '2026-11-02T10:00:00Z' })]
    const [, found] = stockPerLine([line('u1', 100), line('u2', 100)], stock, new Map([[frozenOnceOpened.id, frozenOnceOpened]]))
    expect(allocationText(line('u2', 100), found)).toEqual({ text: 'de la nevera', short: 0 })
  })

  it('de un lote cerrado se abre un envase y el resto sigue cerrado, sin perder gramos', () => {
    const packed = { ...FOODS.pollo, units: [{ id: 'u-pack', name: 'paquete', grams: 500 }], purchaseUnitId: 'u-pack' }
    const map = new Map([[packed.id, packed]])
    const [, second] = stockPerLine([line('u1', 100), line('u2', 100)], [item({ quantity: 1000 })], map)
    expect(second.map((row) => [row.quantity, row.openedOn !== null])).toEqual([
      [400, true],
      [500, false],
    ])
    // Con envases justos no se abre ninguno.
    const [, rest] = stockPerLine([line('u1', 500), line('u2', 100)], [item({ quantity: 1000 })], map)
    expect(rest.map((row) => [row.quantity, row.openedOn])).toEqual([[500, null]])
  })

  it('el envase de Mercadona cuenta como pack aunque no haya unidad propia (regresión)', () => {
    const product = {
      id: 'p', name: 'Pollo', packaging: 'Bandeja', thumbnailUrl: null, sizeFormat: 'kg' as const, unitSize: 0.36,
      totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null,
    }
    const fromShop = { ...FOODS.pollo, mercadonaProduct: product }
    // Lote cerrado de tres bandejas: la línea de 340 g abre una y deja 20 g.
    expect(leftoverAfter(line('u1', 340), [item({ quantity: 1080 })], fromShop)).toEqual({ itemId: 's1', grams: 20 })
  })

  it('los platos preparados bajan por raciones', () => {
    const dish = (key: string): ProposalLine => ({
      ...line(key, 1),
      target: { dishId: LENTEJAS_CON_POLLO.id },
      unit: 'servings',
      role: 'dish',
    })
    const stock = [item({ foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 1 })]
    expect(shorts([dish('u1'), dish('u2')], stock)).toEqual([0, 1])
  })
})

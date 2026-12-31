import { describe, expect, it } from 'vitest'
import { makeFood } from '@/test/dayFixtures'
import type { FoodNeed, NeedsResult } from './shoppingNeeds'
import { isPendingStoreLine, pendingStoreLines, proposeLocation, purchaseLocation, splitStoreLines, storeLines, storeMoves, type StoreLine } from './shoppingStore'
import type { StockItem, WeekPurchase } from './stock'

const TODAY = '2026-11-26'
const MONDAY = '2026-11-23'
const NEXT_MONDAY = '2026-11-30'
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 10).toISOString()

const fridge = (extra = {}) => makeFood('f1', 'Pollo', 110, 23, 0, 1.5, { location: 'fridge', ...extra })

describe('proposeLocation', () => {
  it('la despensa y el congelador se quedan donde están', () => {
    expect(proposeLocation(fridge({ location: 'pantry' }), '2026-11-27', TODAY)).toEqual({ location: 'pantry', reason: 'default' })
    expect(proposeLocation(fridge({ location: 'freezer' }), TODAY, TODAY)).toEqual({ location: 'freezer', reason: 'default' })
  })

  it.each(['keeps', 'weekly'] as const)('«%s» nunca va al congelador, aunque se use más tarde', (keeping) => {
    expect(proposeLocation(fridge({ keeping }), '2026-12-01', TODAY)).toEqual({ location: 'fridge', reason: 'noFreeze' })
  })

  it('lo que se usa hoy o mañana va a la nevera', () => {
    expect(proposeLocation(fridge(), TODAY, TODAY)).toEqual({ location: 'fridge', reason: 'soon' })
    expect(proposeLocation(fridge(), '2026-11-27', TODAY)).toEqual({ location: 'fridge', reason: 'soon' })
  })

  it('lo que se usa pasado mañana o después va al congelador', () => {
    expect(proposeLocation(fridge(), '2026-11-28', TODAY)).toEqual({ location: 'freezer', reason: 'later' })
  })

  it('sin próximo uso, la ubicación de siempre', () => {
    expect(proposeLocation(fridge(), null, TODAY)).toEqual({ location: 'fridge', reason: 'default' })
  })
})

const need = (foodId: string, firstDate: string | null): FoodNeed => ({
  foodId, grams: 100, scalableGrams: 0, toTaste: false, notes: [], firstDate, uses: [],
})
const needsOf = (total: FoodNeed[], byWeek: Record<string, FoodNeed[]> = {}): NeedsResult => ({
  needs: new Map(total.map((n) => [n.foodId, n])),
  byWeek: new Map(Object.entries(byWeek).map(([week, list]) => [week, new Map(list.map((n) => [n.foodId, n]))])),
  coveredMeals: [],
  peopleWithoutTarget: [],
})
const purchase = (extra: Partial<WeekPurchase> = {}): WeekPurchase => ({
  itemId: 'i1', foodId: 'f1', listWeek: MONDAY, location: 'fridge', createdAt: at(2026, 11, 26), grams: 600, openedOn: null, touched: false, moved: false, ...extra,
})

describe('storeLines', () => {
  const pollo = fridge()
  const canonigos = makeFood('f2', 'Canónigos', 20, 2, 3, 0, { location: 'fridge', keeping: 'weekly' })
  const foods = new Map([pollo, canonigos].map((f) => [f.id, f]))

  it('solo cuenta compras de hoy e intactas', () => {
    const lines = storeLines({
      purchases: [
        purchase(),
        purchase({ itemId: 'ayer', createdAt: at(2026, 11, 25) }),
        purchase({ itemId: 'tocada', touched: true }),
      ],
      foods,
      needs: needsOf([need('f1', '2026-11-30')]),
      stock: [], today: TODAY,
    })
    expect(lines.map((line) => line.itemId)).toEqual(['i1'])
    expect(lines[0]).toMatchObject({ proposed: 'freezer', reason: 'later', nextUse: '2026-11-30', grams: 600 })
  })

  it('no propone los paquetes numerados y marca lo de la carnicería con su semana de compra', () => {
    const butcher = makeFood('f3', 'Contramuslo', 110, 23, 0, 1.5, { store: 'butcher' as const, location: 'freezer' as const })
    const lines = storeLines({
      purchases: [
        purchase({ itemId: 'entero', foodId: 'f3' }),
        purchase({ itemId: 'paquete', foodId: 'f3', packed: true }),
      ],
      foods: new Map([...foods, ['f3', butcher]]),
      needs: needsOf([]),
      stock: [], today: TODAY,
    })
    expect(lines.map((line) => line.itemId)).toEqual(['entero'])
    expect(lines[0]).toMatchObject({ butcher: true, listWeek: MONDAY })
  })

  // Issue 304: guardar 400 g en un paquete de 200 g deja un resto sin numerar de 200 g en el congelador.
  // Al reentrar no se propone reempaquetarlo para la misma comida: ese resto ya quedó guardado.
  it('no propone el resto sin numerar de un reparto en paquetes ya guardado', () => {
    const butcher = makeFood('f3', 'Muslo de pollo', 110, 23, 0, 1.5, { store: 'butcher' as const, location: 'fridge' as const })
    const lines = storeLines({
      purchases: [
        purchase({ itemId: 'paquete', foodId: 'f3', location: 'freezer', grams: 200, packed: true }),
        purchase({ itemId: 'resto', foodId: 'f3', location: 'freezer', grams: 200, leftover: true }),
      ],
      foods: new Map([...foods, ['f3', butcher]]),
      needs: needsOf([need('f3', '2026-11-30')]),
      stock: [], today: TODAY,
    })
    expect(lines).toEqual([])
  })

  it('una compra ya movida de sitio sigue apareciendo', () => {
    const lines = storeLines({ purchases: [purchase({ location: 'freezer' })], foods, needs: needsOf([]), stock: [], today: TODAY })
    expect(lines).toHaveLength(1)
    expect(lines[0].current).toBe('freezer')
  })

  it('toma las compras de todas las semanas de la lista y usa el primer uso de su semana si se compra en su semana', () => {
    const lines = storeLines({
      purchases: [
        purchase({ itemId: 'a', foodId: 'f2', listWeek: NEXT_MONDAY }),
        purchase({ itemId: 'b', foodId: 'f1', listWeek: MONDAY }),
      ],
      foods,
      needs: needsOf(
        [need('f1', '2026-11-26'), need('f2', '2026-11-27')],
        { [MONDAY]: [need('f2', '2026-11-27')], [NEXT_MONDAY]: [need('f2', '2026-12-02')] },
      ),
      stock: [], today: TODAY,
    })
    expect(lines.find((l) => l.itemId === 'a')).toMatchObject({ nextUse: '2026-12-02', proposed: 'fridge', reason: 'noFreeze' })
    expect(lines.find((l) => l.itemId === 'b')).toMatchObject({ nextUse: '2026-11-26', reason: 'soon' })
  })

  it('ordena por nombre y se salta alimentos desconocidos', () => {
    const lines = storeLines({
      purchases: [purchase({ itemId: 'a', foodId: 'f2' }), purchase({ itemId: 'x', foodId: 'nope' }), purchase()],
      foods,
      needs: needsOf([]),
      stock: [], today: TODAY,
    })
    expect(lines.map((l) => l.name)).toEqual(['Canónigos', 'Pollo'])
  })
})

describe('storeMoves', () => {
  const line = (itemId: string, current: StoreLine['current'], proposed: StoreLine['proposed']): StoreLine => ({
    itemId, itemIds: [itemId], atHome: [], foodId: 'f', name: 'x', grams: 1, current, proposed, nextUse: null, reason: 'default', moved: false, listWeek: MONDAY, butcher: false,
  })
  it('solo las que cambian, con la elegida o, si no se tocó, la propuesta', () => {
    const lines = [line('a', 'fridge', 'freezer'), line('b', 'fridge', 'fridge'), line('c', 'fridge', 'freezer')]
    expect(storeMoves(lines, new Map([['c', 'fridge']]))).toEqual([{ itemId: 'a', to: 'freezer' }])
    expect(storeMoves(lines, new Map([['b', 'pantry']]))).toEqual([
      { itemId: 'a', to: 'freezer' },
      { itemId: 'b', to: 'pantry' },
      { itemId: 'c', to: 'freezer' },
    ])
  })
})

describe('pendingStoreLines', () => {
  const line = (itemId: string, current: StoreLine['current'], proposed: StoreLine['proposed'], moved = false): StoreLine => ({
    itemId, itemIds: [itemId], atHome: [], foodId: 'f', name: 'x', grams: 1, current, proposed, nextUse: null, reason: 'default', moved, listWeek: MONDAY, butcher: false,
  })
  it('deja fuera lo ya movido y lo que ya está donde se propone', () => {
    const lines = [line('a', 'fridge', 'freezer'), line('b', 'fridge', 'freezer', true), line('c', 'fridge', 'fridge')]
    expect(pendingStoreLines(lines).map((l) => l.itemId)).toEqual(['a'])
  })
})

describe('excepciones de «Dónde guardar» (mejora 68)', () => {
  const line = (itemId: string, extra: Partial<StoreLine> = {}): StoreLine => ({
    itemId, itemIds: [itemId], atHome: [], foodId: 'f', name: 'x', grams: 1, current: 'fridge', proposed: 'fridge', nextUse: null, reason: 'default', moved: false, listWeek: MONDAY, butcher: false, ...extra,
  })
  it('queda por colocar lo que no está donde se propone', () => {
    expect(isPendingStoreLine(line('a', { proposed: 'pantry' }))).toBe(true)
    expect(isPendingStoreLine(line('b', { proposed: 'freezer', reason: 'later' }))).toBe(true)
  })
  it('lo ya movido o que ya está en su sitio no, aunque se use pronto', () => {
    expect(isPendingStoreLine(line('c', { moved: true, proposed: 'freezer' }))).toBe(false)
    expect(isPendingStoreLine(line('d', { reason: 'soon' }))).toBe(false)
    expect(isPendingStoreLine(line('e', { current: 'freezer', proposed: 'freezer', reason: 'later' }))).toBe(false)
  })
  it('la carnicería que va al congelador con uso previsto queda por colocar: lleva paquetes', () => {
    const inFreezer = { butcher: true, current: 'freezer' as const, proposed: 'freezer' as const }
    expect(isPendingStoreLine(line('g', { ...inFreezer, nextUse: '2026-11-28' }))).toBe(true)
    expect(isPendingStoreLine(line('h', inFreezer))).toBe(false)
    expect(isPendingStoreLine(line('i', { butcher: true, nextUse: '2026-11-28' }))).toBe(false)
  })
  it('lo que enseña la pantalla a la vista es justo lo que cuenta el botón, sin perder ninguna línea', () => {
    const lines = [line('a', { proposed: 'freezer' }), line('b', { reason: 'soon' }), line('c', { moved: true })]
    const { pending, placed } = splitStoreLines(lines)
    expect(pending).toEqual(pendingStoreLines(lines))
    expect(pending.map((l) => l.itemId)).toEqual(['a'])
    expect(placed.map((l) => l.itemId)).toEqual(['b', 'c'])
  })
})

const inStock = (location: StockItem['location'], extra: Partial<StockItem> = {}): StockItem => ({
  id: `s-${location}`, foodId: 'f1', dishId: null, location, openedOn: null, listWeek: null, createdAt: at(2026, 11, 20), quantity: 720, ...extra,
})

describe('purchaseLocation (issue 307)', () => {
  const naranja = fridge({ location: 'pantry' })

  it('entra donde ya está lo fresco, y si no queda o está repartido, en su sitio habitual', () => {
    expect(purchaseLocation(naranja, [inStock('fridge')])).toBe('fridge')
    expect(purchaseLocation(naranja, [])).toBe('pantry')
    expect(purchaseLocation(naranja, [inStock('fridge'), inStock('pantry')])).toBe('pantry')
  })

  it('el congelador, lo descongelándose y lo abierto fuera de su sitio no arrastran la compra', () => {
    expect(purchaseLocation(naranja, [inStock('freezer')])).toBe('pantry')
    expect(purchaseLocation(naranja, [inStock('fridge', { thawedOn: TODAY })])).toBe('pantry')
    expect(purchaseLocation({ ...naranja, openedLocation: 'fridge' }, [inStock('fridge', { openedOn: TODAY })])).toBe('pantry')
    expect(purchaseLocation(fridge({ location: 'freezer' }), [inStock('fridge')])).toBe('freezer')
  })
})

describe('storeLines con lo que ya había (issue 307)', () => {
  const naranja = fridge({ location: 'pantry' })
  const foods = new Map([[naranja.id, naranja]])

  it('propone el sitio de lo que ya había, junta las compras iguales y dice cuánto había', () => {
    const purchases = [purchase({ itemId: 'a', location: 'pantry', grams: 1000 }), purchase({ itemId: 'b', location: 'pantry', grams: 500 })]
    const stock = [inStock('fridge'), inStock('pantry', { id: 'a', quantity: 1000 }), inStock('pantry', { id: 'b', quantity: 500 })]
    const lines = storeLines({ purchases, foods, needs: needsOf([]), stock, today: TODAY })
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ itemIds: ['a', 'b'], grams: 1500, proposed: 'fridge', atHome: [{ location: 'fridge', grams: 720 }] })
    expect(storeMoves(lines, new Map())).toEqual([{ itemId: 'a', to: 'fridge' }, { itemId: 'b', to: 'fridge' }])
  })
})

import { describe, expect, it } from 'vitest'
import type { StockItem } from '@/lib/stock'
import { coverageOutsideFreezer } from './freezerCoverage'

let counter = 0
const item = (quantity: number, location: StockItem['location'], extra: Partial<StockItem> = {}): StockItem => ({
  id: `s${(counter += 1)}`,
  foodId: 'f1',
  dishId: null,
  location,
  openedOn: null,
  listWeek: null,
  createdAt: '2026-11-01T10:00:00Z',
  quantity,
  ...extra,
})
const POLLO = { foodId: 'f1' }

describe('coverageOutsideFreezer', () => {
  it('50 g en la nevera no cubren una comida de 300 g aunque haya 500 g congelados (regresión)', () => {
    const stock = [item(50, 'fridge'), item(500, 'freezer')]
    expect(coverageOutsideFreezer(stock, POLLO, 300)).toEqual({ outside: 50, missing: 250, covers: false })
  })

  it('suma nevera y despensa, y con holgura de medio gramo cubre', () => {
    const stock = [item(200, 'fridge'), item(99.6, 'pantry')]
    expect(coverageOutsideFreezer(stock, POLLO, 300)).toMatchObject({ covers: true, missing: 0 })
  })

  it('sin saber cuánto hace falta, basta con que haya algo fuera', () => {
    expect(coverageOutsideFreezer([item(10, 'fridge')], POLLO, null)).toMatchObject({ covers: true })
    expect(coverageOutsideFreezer([item(10, 'freezer')], POLLO, null)).toEqual({ outside: 0, missing: 0, covers: false })
  })

  it('sin nada fuera no cubre ni una necesidad de cero', () => {
    expect(coverageOutsideFreezer([item(500, 'freezer')], POLLO, 0)).toMatchObject({ covers: false })
  })

  it('las raciones de un plato se cuentan sin holgura y sin mezclar alimentos', () => {
    const stock = [item(1.5, 'fridge', { foodId: null, dishId: 'd1' }), item(900, 'fridge')]
    expect(coverageOutsideFreezer(stock, { dishId: 'd1' }, 2)).toEqual({ outside: 1.5, missing: 0.5, covers: false })
  })
})

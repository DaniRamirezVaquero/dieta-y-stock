import { describe, expect, it } from 'vitest'
import { formatWanted, householdUnitByAlias, HOUSEHOLD_UNITS, wantedQuantity } from './householdUnits'

describe('householdUnits', () => {
  it('el catálogo trae las unidades acordadas', () => {
    expect(HOUSEHOLD_UNITS.map((unit) => unit.key)).toEqual(['ud', 'pack', 'botella', 'bolsa', 'rollo', 'caja', 'bote', 'kg', 'l'])
  })

  it('reconoce plurales y sinónimos sin distinguir mayúsculas', () => {
    expect(householdUnitByAlias('Packs')?.key).toBe('pack')
    expect(householdUnitByAlias('litros')?.key).toBe('l')
    expect(householdUnitByAlias('unidades')?.key).toBe('ud')
    expect(householdUnitByAlias('huevos')).toBeUndefined()
  })

  it('wantedQuantity usa la unidad del producto y, sin ella, «ud»', () => {
    expect(wantedQuantity('pack', { wantQty: 2 })).toEqual({ quantity: 2, unit: 'pack' })
    expect(wantedQuantity(null, { wantQty: 1 })).toEqual({ quantity: 1, unit: 'ud' })
    expect(wantedQuantity('raro', { wantQty: 1 })).toEqual({ quantity: 1, unit: 'ud' })
    expect(wantedQuantity('pack', { wantQty: null })).toBeNull()
    expect(wantedQuantity('pack', undefined)).toBeNull()
  })

  it('formatWanted concuerda en singular y plural', () => {
    expect(formatWanted({ quantity: 2, unit: 'pack' })).toBe('2 packs')
    expect(formatWanted({ quantity: 1, unit: 'botella' })).toBe('1 botella')
    expect(formatWanted({ quantity: 0.5, unit: 'l' })).toBe('0,5 l')
  })
})

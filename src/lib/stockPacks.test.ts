import { describe, expect, it } from 'vitest'
import { makeFood } from '@/test/dayFixtures'
import type { StockItem } from '@/lib/stock'
import { packCountText, packEntryText } from './stockPacks'

function item(quantity: number, extra: Partial<StockItem> = {}): StockItem {
  return {
    id: 's1', foodId: 'f1', dishId: null, location: 'pantry', openedOn: null, listWeek: null,
    createdAt: '2026-12-01T10:00:00Z', quantity, ...extra,
  }
}

const milk = makeFood('f1', 'Leche', 60, 3, 5, 3, {
  stockMode: 'by_pack', purchaseUnitId: 'brik', units: [{ id: 'brik', name: 'Brik', grams: 1000 }],
})

describe('packCountText', () => {
  it('muestra envases y fracciones de envase', () => {
    expect(packCountText(item(6000), milk)).toBe('6 briks')
    expect(packCountText(item(1000), milk)).toBe('1 brik')
    expect(packCountText(item(500), milk)).toBe('½ brik')
  })

  it('devuelve null si no se puede contar por envases', () => {
    expect(packCountText(item(1000), makeFood('f1', 'Leche', 60, 3, 5, 3))).toBeNull()
    expect(packCountText(item(1000), undefined)).toBeNull()
    expect(packCountText(item(1000, { dishId: 'd1' }), milk)).toBeNull()
  })
})

describe('packEntryText', () => {
  it('resume el número de paquetes y sus gramos', () => {
    expect(packEntryText(3, { grams: 360, name: 'Paquete' })).toBe('3 paquetes = 1080 g')
    expect(packEntryText(0, { grams: 360, name: 'Paquete' })).toBeNull()
  })
})

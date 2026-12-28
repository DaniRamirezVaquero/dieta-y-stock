import { describe, expect, it } from 'vitest'
import { makeFood } from '@/test/dayFixtures'
import type { StockItem } from '@/lib/stock'
import { groupByFood } from '@/lib/stockView'
import { foodAmount, foodAmountText } from './foodAmount'

const item = (foodId: string, quantity: number): StockItem => ({
  id: `s-${foodId}-${quantity}`,
  foodId,
  dishId: null,
  location: 'pantry',
  openedOn: null,
  listWeek: null,
  createdAt: '2026-11-01T10:00:00Z',
  quantity,
})

describe('foodAmount', () => {
  it('el total de la ficha de un pesado va en gramos exactos, con la compra en pequeño (#278)', () => {
    const arroz = makeFood('f-arroz', 'Arroz', 350, 7, 78, 0.6, {
      units: [{ id: 'u-paquete', name: 'paquete', grams: 1000 }],
      purchaseUnitId: 'u-paquete',
    })
    const [group] = groupByFood([item(arroz.id, 490), item(arroz.id, 910)], new Map([[arroz.id, arroz]]))
    expect(foodAmount(group, arroz)).toEqual({ primary: '1.400 g', secondary: '~1½ paquetes' })
    expect(foodAmount(group, arroz, [item(arroz.id, 490)])).toEqual({ primary: '490 g', secondary: '~½ paquete' })
    expect(foodAmountText(group, arroz)).toBe('1.400 g')
  })

  it('por unidades manda en unidades y por envases en envases', () => {
    const pan = makeFood('f-pan', 'Pan de molde', 240, 9.5, 44, 2, {
      units: [{ id: 'u-rebanada', name: 'rebanada', grams: 30 }],
      portionUnitId: 'u-rebanada',
    })
    const [panGroup] = groupByFood([item(pan.id, 210)], new Map([[pan.id, pan]]))
    expect(foodAmount(panGroup, pan)).toEqual({ primary: '7 rebanadas', secondary: '210 g' })

    const leche = makeFood('f-leche', 'Leche', 47, 3, 5, 2, {
      stockMode: 'by_pack',
      units: [{ id: 'u-brik', name: 'brik', grams: 1000 }],
      purchaseUnitId: 'u-brik',
    })
    const [lecheGroup] = groupByFood([item(leche.id, 2000)], new Map([[leche.id, leche]]))
    expect(foodAmount(lecheGroup, leche)).toEqual({ primary: '2 briks', secondary: null })
  })
})

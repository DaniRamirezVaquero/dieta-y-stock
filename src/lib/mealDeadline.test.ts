import { describe, expect, it, vi } from 'vitest'
import { takenByItem } from '@/lib/mealAllocation'
import { coveredUsesText } from '@/lib/needUses'
import type { StockItem } from '@/lib/stock'
import { mealDeadlineText } from '@/lib/stockView'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const TODAY = '2026-11-03'
const item = (id: string, quantity: number, openedOn: string | null): StockItem => ({
  id,
  foodId: 'f1',
  dishId: null,
  location: 'fridge',
  openedOn,
  listWeek: null,
  createdAt: '2026-11-01T10:00:00Z',
  quantity,
})

describe('último día de lo abierto según lo que gasta la comida (#324)', () => {
  it('lo gasta entero, sobra o no lo toca', () => {
    expect(mealDeadlineText('2026-11-04', 200, 200, TODAY)).toBe('se gasta hoy')
    expect(mealDeadlineText('2026-11-04', 200, 80, TODAY)).toBe('sobran 120\u00a0g, último día mañana')
    expect(mealDeadlineText('2026-11-03', 200, 80, TODAY)).toBe('sobran 120\u00a0g, último día hoy')
    expect(mealDeadlineText('2026-11-04', 200, 0, TODAY)).toBe('último día: mañana')
    expect(mealDeadlineText('2026-11-06', 200, 0, TODAY)).toBe('último día: el viernes')
    expect(mealDeadlineText('2026-11-02', 200, 200, TODAY)).toBe('ya pasó su fecha')
  })

  it('con varios envases gasta primero el que antes se abrió', () => {
    const taken = takenByItem('f1', 250, [item('b', 200, '2026-11-02'), item('a', 200, '2026-11-01'), item('c', 500, null)])
    expect([...taken]).toEqual([['a', 200], ['b', 50]])
  })

  it('las comidas de lo cubierto: sin repetir, como mucho 3', () => {
    const use = (date: string, meal: 'breakfast' | 'dinner') => ({ date, meal, dishName: null, grams: 10 })
    expect(coveredUsesText([use('2026-11-04', 'dinner'), use('2026-11-04', 'dinner'), use('2026-11-03', 'breakfast')], TODAY)).toBe(
      'Desayuno del martes, cena del miércoles',
    )
    const many = ['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07'].map((date) => use(date, 'dinner'))
    expect(coveredUsesText(many, TODAY)).toBe('Cena del martes, cena del miércoles, cena del jueves y 2 más')
  })
})

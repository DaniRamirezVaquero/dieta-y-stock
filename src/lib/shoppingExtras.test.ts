import { describe, expect, it } from 'vitest'
import { makeFood } from '@/test/dayFixtures'
import type { FoodNeed, NeedsResult } from './shoppingNeeds'
import { amountUnits, extraGrams, withExtras, type ShoppingExtra } from './shoppingExtras'

const MONDAYS = ['2026-11-09', '2026-11-16']
const need = (foodId: string, grams: number, extra: Partial<FoodNeed> = {}): FoodNeed => ({
  foodId, grams, scalableGrams: 200, toTaste: false, notes: [], firstDate: null, uses: [], ...extra,
})
const resultOf = (...list: FoodNeed[]): NeedsResult => ({
  needs: new Map(list.map((entry) => [entry.foodId, entry])),
  byWeek: new Map(), coveredMeals: [], peopleWithoutTarget: [],
})
const orange = makeFood('f-naranja', 'Naranja', 47, 1, 12, 0)
const extra = (grams: number | null, listWeek = MONDAYS[0]): ShoppingExtra => ({ id: 'x1', foodId: orange.id, listWeek, grams })

describe('withExtras', () => {
  it('suma extras al total sin escalar los gramos añadidos', () => {
    const result = resultOf(need(orange.id, 300))
    const next = withExtras(result, [extra(1000)], MONDAYS)
    expect(next.needs.get(orange.id)).toMatchObject({ grams: 1300, scalableGrams: 200, notes: ['extra'] })
  })

  it('crea necesidades cuando el plan no las pide', () => {
    const next = withExtras(resultOf(), [extra(1000)], MONDAYS)
    expect(next.needs.get(orange.id)).toMatchObject({ grams: 1000, uses: [], firstDate: MONDAYS[0] })
  })

  it('suma extras del mismo alimento y conserva el a ojo una sola vez', () => {
    const next = withExtras(resultOf(), [extra(500), extra(null)], MONDAYS)
    expect(next.needs.get(orange.id)).toMatchObject({ grams: 500, toTaste: true, notes: ['extra'] })
  })

  it('ignora extras posteriores al último lunes', () => {
    const result = resultOf()
    expect(withExtras(result, [extra(500, '2026-11-23')], MONDAYS)).toBe(result)
  })

  it('arrastra extras anteriores al rango', () => {
    expect(withExtras(resultOf(), [extra(500, '2026-11-02')], MONDAYS).needs.get(orange.id)?.grams).toBe(500)
  })

  it('reparte el extra en la primera semana y en el total', () => {
    const next = withExtras(resultOf(), [extra(500)], MONDAYS)
    expect(next.byWeek.get(MONDAYS[0])?.get(orange.id)?.grams).toBe(500)
    expect(next.needs.get(orange.id)?.grams).toBe(500)
  })

  it('no modifica la entrada', () => {
    const original = resultOf(need(orange.id, 300))
    withExtras(original, [extra(1000)], MONDAYS)
    expect(original.needs.get(orange.id)).toMatchObject({ grams: 300, notes: [] })
    expect(original.byWeek.size).toBe(0)
  })

  it('genera unidades de cantidad', () => {
    const brik = makeFood('brik-food', 'Leche', 0, 0, 0, 0, {
      units: [{ id: 'brik', name: 'brik', grams: 1000 }, { id: 'vaso', name: 'vaso', grams: 200 }],
      purchaseUnitId: 'brik', portionUnitId: 'vaso',
    })
    expect(amountUnits(brik)).toEqual([
      { key: 'brik', label: 'brik', grams: 1000 }, { key: 'vaso', label: 'vaso', grams: 200 },
      { key: 'g', label: 'g', grams: 1 }, { key: 'eye', label: 'A ojo', grams: null },
    ])
    expect(amountUnits(makeFood('plain', 'Simple', 0, 0, 0, 0))).toEqual([
      { key: 'g', label: 'g', grams: 1 }, { key: 'eye', label: 'A ojo', grams: null },
    ])
  })

  it('convierte cantidades a gramos y valida límites', () => {
    const units = amountUnits(makeFood('brik-food', 'Leche', 0, 0, 0, 0, {
      units: [{ id: 'brik', name: 'brik', grams: 1000 }], purchaseUnitId: 'brik',
    }))
    const brik = units.find((unit) => unit.key === 'brik')!
    const grams = units.find((unit) => unit.key === 'g')!
    const eye = units.find((unit) => unit.key === 'eye')!
    expect(extraGrams(2, brik)).toBe(2000)
    expect(extraGrams(1.5, grams)).toBe(1.5)
    expect(extraGrams(0, grams)).toBe('invalid')
    expect(extraGrams(null, eye)).toBeNull()
    expect(extraGrams(200000, grams)).toBe('invalid')
  })
})

import { describe, expect, it } from 'vitest'
import { DISHES, FOODS, LENTEJAS_CON_POLLO } from '@/test/dayFixtures'
import type { MealNeed } from '@/lib/mealNeeds'
import { proposePacks } from './packProposal'

const POLLO = FOODS.pollo
const PURCHASE = '2026-11-03'
const withPrep = (id: string, prep: string | null) => ({
  ...LENTEJAS_CON_POLLO,
  id,
  ingredients: LENTEJAS_CON_POLLO.ingredients.map((item) => (item.foodId === POLLO.id ? { ...item, prep } : item)),
})
const FILETES = withPrep('d-filetes', 'en filetes')
const TIRAS = withPrep('d-tiras', 'en tiras')
const SIN_CORTE = withPrep('d-sin', null)
const FAJITAS = { ...TIRAS, id: 'd-fajitas', name: 'Fajitas de pollo' }
const CATALOG = {
  foods: new Map([[POLLO.id, POLLO]]),
  dishes: new Map([...DISHES, [FILETES.id, FILETES], [TIRAS.id, TIRAS], [SIN_CORTE.id, SIN_CORTE], [FAJITAS.id, FAJITAS]]),
}
const need = (date: string, meal: MealNeed['meal'], dish: { id: string }, grams: number): MealNeed => ({
  date,
  meal,
  foodIds: [POLLO.id],
  dishIds: [dish.id],
  dinerIds: ['u1', 'u2'],
  foodGrams: { [POLLO.id]: grams },
})
const propose = (needs: MealNeed[], quantity: number) =>
  proposePacks({ needs, catalog: CATALOG, foodId: POLLO.id, purchaseDate: PURCHASE, quantity })

describe('proposePacks', () => {
  it('un paquete por comida con la cantidad de la casa y su corte, ordenados por fecha y comida', () => {
    const result = propose(
      [need('2026-11-06', 'dinner', TIRAS, 500), need('2026-11-05', 'lunch', FILETES, 600), need('2026-11-06', 'lunch', SIN_CORTE, 400)],
      2000,
    )
    expect(result.packs).toEqual([
      { mealDate: '2026-11-05', meal: 'lunch', cut: 'en filetes', grams: 600, dishName: 'Lentejas con pollo', wanted: 600 },
      { mealDate: '2026-11-06', meal: 'lunch', cut: null, grams: 400, dishName: 'Lentejas con pollo', wanted: 400 },
      { mealDate: '2026-11-06', meal: 'dinner', cut: 'en tiras', grams: 500, dishName: 'Lentejas con pollo', wanted: 500 },
    ])
    expect(result.leftover).toBe(500)
  })

  it('omite las comidas del día de la compra y del siguiente (se comen frescas)', () => {
    const result = propose(
      [need('2026-11-03', 'dinner', FILETES, 300), need('2026-11-04', 'lunch', FILETES, 300), need('2026-11-05', 'lunch', FILETES, 300)],
      1000,
    )
    expect(result.packs.map((pack) => pack.mealDate)).toEqual(['2026-11-05'])
    expect(result.leftover).toBe(700)
  })

  it('recorta el último paquete a lo que quede y no crea más', () => {
    const result = propose(
      [need('2026-11-05', 'lunch', FILETES, 600), need('2026-11-05', 'dinner', FILETES, 600), need('2026-11-06', 'lunch', FILETES, 600)],
      900,
    )
    expect(result.packs.map((pack) => pack.grams)).toEqual([600, 300])
    expect(result.leftover).toBe(0)
  })

  it('con dos cortes en una comida, un paquete por corte sin pasar de la comida', () => {
    const both: MealNeed = { ...need('2026-11-05', 'lunch', FILETES, 500), dishIds: [FILETES.id, TIRAS.id] }
    const result = propose([both], 2000)
    expect(result.packs).toEqual([{ mealDate: '2026-11-05', meal: 'lunch', cut: 'en filetes', grams: 500, dishName: 'Lentejas con pollo', wanted: 500 }])
    expect(result.leftover).toBe(1500)
  })

  it('ignora comidas que no llevan el alimento o sin gramos subidos', () => {
    const other: MealNeed = { ...need('2026-11-05', 'lunch', FILETES, 300), foodIds: [] }
    const noGrams: MealNeed = { ...need('2026-11-06', 'lunch', FILETES, 0), foodGrams: {} }
    expect(propose([other, noGrams], 500)).toEqual({ packs: [], leftover: 500 })
  })

  it('sin plan, todo es lo que sobra', () => {
    expect(propose([], 800)).toEqual({ packs: [], leftover: 800 })
  })

  it('el paquete lleva el nombre del plato que contiene el alimento, no otro de la comida', () => {
    const salmon = [...DISHES.values()].find((dish) => dish.id === 'd-salmon')!
    const mixed: MealNeed = { ...need('2026-11-05', 'lunch', FILETES, 300), dishIds: [salmon.id, FILETES.id] }
    expect(propose([mixed], 1000).packs[0].dishName).toBe('Lentejas con pollo')
  })

  it('con dos platos con el alimento, los nombra unidos con « + »', () => {
    const both: MealNeed = { ...need('2026-11-05', 'lunch', FILETES, 500), dishIds: [FILETES.id, FAJITAS.id] }
    expect(propose([both], 2000).packs.map((pack) => pack.dishName)).toEqual(['Lentejas con pollo + Fajitas de pollo'])
  })

  it('alimento suelto sin plato cae al nombre de la opción, y sin opción a nulo', () => {
    const loose: MealNeed = { ...need('2026-11-05', 'lunch', SIN_CORTE, 300), dishIds: [], optionName: 'Pollo a la plancha' }
    const unnamed: MealNeed = { ...need('2026-11-06', 'lunch', SIN_CORTE, 300), dishIds: [] }
    const result = propose([loose, unnamed], 1000)
    expect(result.packs.map((pack) => pack.dishName)).toEqual(['Pollo a la plancha', null])
  })
})

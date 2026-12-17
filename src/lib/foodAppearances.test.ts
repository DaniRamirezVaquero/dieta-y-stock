import { describe, expect, it } from 'vitest'
import { dishItem, FOODS, foodItem, LENTEJAS_CON_POLLO, makeDiet, option, slot } from '@/test/dayFixtures'
import { dietFoods, foodAppearances, matchFoods } from './foodAppearances'

const dishes = new Map([[LENTEJAS_CON_POLLO.id, LENTEJAS_CON_POLLO]])

describe('foodAppearances', () => {
  it('encuentra el alimento por un plato que lo lleva y por ir suelto, ordenado por semana, día y comida', () => {
    const diet = makeDiet('d', '2026-10-26', [
      slot('snack', [option('Pollo frío', [foodItem(FOODS.pollo, 100)])], { week: 2, weekday: 3 }),
      slot('lunch', [option('Lentejas', [dishItem(LENTEJAS_CON_POLLO)])], { week: 1, weekday: 1 }),
    ])
    expect(foodAppearances(diet, FOODS.pollo.id, dishes)).toEqual([
      { week: 1, weekday: 1, meal: 'lunch', dishName: LENTEJAS_CON_POLLO.name, optionName: 'Lentejas', selected: true },
      { week: 2, weekday: 3, meal: 'snack', dishName: null, optionName: 'Pollo frío', selected: true },
    ])
  })

  it('sin coincidencias devuelve una lista vacía', () => {
    const diet = makeDiet('d', '2026-10-26', [slot('snack', [option('Yogur', [foodItem(FOODS.yogur, 125)])])])
    expect(foodAppearances(diet, FOODS.pollo.id, dishes)).toEqual([])
  })

  it('una opción descartada sale marcada como no elegida y la semana nula es «todas»', () => {
    const kept = option('Pavo', [foodItem(FOODS.pavo, 40)])
    const dropped = { ...option('Pollo', [foodItem(FOODS.pollo, 40)]), selected: false }
    const diet = makeDiet('d', '2026-10-26', [slot('dinner', [kept], { allOptions: [kept, dropped] })])
    expect(foodAppearances(diet, FOODS.pollo.id, dishes)).toEqual([
      { week: null, weekday: null, meal: 'dinner', dishName: null, optionName: 'Pollo', selected: false },
    ])
  })

  it('incluye la alternativa «o» no elegida', () => {
    const chosen = foodItem(FOODS.pavo, 40)
    const other = foodItem(FOODS.pollo, 40)
    const withOr = { ...option('Bocata', [chosen]), itemGroups: [{ group: 1, alternatives: [chosen, other], selectedId: chosen.id }] }
    const diet = makeDiet('d', '2026-10-26', [slot('snack', [withOr])])
    expect(foodAppearances(diet, FOODS.pollo.id, dishes)).toEqual([
      { week: null, weekday: null, meal: 'snack', dishName: null, optionName: 'Bocata', selected: false },
    ])
  })
})

describe('dietFoods y matchFoods', () => {
  const diet = makeDiet('d', '2026-10-26', [
    slot('lunch', [option('Lentejas', [dishItem(LENTEJAS_CON_POLLO)])]),
    slot('snack', [option('Yogur', [foodItem(FOODS.yogur, 125)])]),
  ])

  it('lista los alimentos sueltos y los de los platos, sin repetir', () => {
    const names = dietFoods(diet, dishes).map((food) => food.name)
    expect(names).toContain(FOODS.yogur.name)
    expect(names).toContain(FOODS.pollo.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('busca por prefijo de palabra, sin acentos ni plural', () => {
    const foods = [{ name: 'Nueces' }, { name: 'Yogur griego' }]
    expect(matchFoods(foods, 'nuez')).toEqual([{ name: 'Nueces' }])
    expect(matchFoods(foods, 'yog gri')).toEqual([{ name: 'Yogur griego' }])
    expect(matchFoods(foods, '')).toEqual([])
  })
})

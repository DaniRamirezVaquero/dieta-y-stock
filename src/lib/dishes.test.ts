import { onPlanChanged } from '@/lib/scheduleSignal'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))

import {
  deleteDish,
  dishToDraft,
  emptyDishDraft,
  fetchDish,
  fetchDishes,
  newIngredientDraft,
  portionRangeUnit,
  saveDish,
  setRangeUnit,
  withFoodRangeUnit,
  evenShares,
  rebalanceShares,
  splitSharesEvenly,
  summarizeDish,
  validateDishDraft,
  type DishDraft,
  type IngredientDraft,
} from './dishes'

function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'order', 'delete', 'maybeSingle']) chain[method] = vi.fn(() => chain)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}

const item = (over: Record<string, unknown>) => ({
  id: 'i',
  food_id: 'f',
  role: 'peripheral',
  amount: 1,
  unit_id: null,
  basis: 'serving',
  counts_kcal: false,
  share_pct: 100,
  min_amount: null,
  max_amount: null,
  prep: null,
  position: 0,
  foods: { name: 'Zanahoria' },
  food_units: null,
  ...over,
})

const dishRow = {
  id: 'd1',
  name: 'Lentejas con verduras y pollo',
  batch_friendly: true,
  fridge_days: 3,
  steps: ['Dora el pollo', 'Sirve'],
  dish_ingredients: [
    item({
      id: 'i3',
      food_id: 'f3',
      position: 2,
      foods: { name: 'Zanahoria' },
      unit_id: 'u1',
      food_units: { name: 'ud', grams: 80 },
    }),
    item({ id: 'i2', food_id: 'f2', role: 'main_carb', amount: null, basis: null, position: 1, foods: { name: 'Lentejas' } }),
    item({
      id: 'i1',
      food_id: 'f1',
      role: 'main_protein',
      amount: null,
      basis: null,
      position: 0,
      foods: { name: 'Pechuga de pollo' },
    }),
    item({ id: 'i4', food_id: 'f4', position: 3, foods: { name: 'Patata' } }),
    item({ id: 'i5', food_id: 'f5', position: 4, foods: { name: 'Cebolla' } }),
    item({ id: 'i6', food_id: 'f6', position: 5, foods: { name: 'Pimiento' } }),
  ],
}

const ing = (over: Partial<IngredientDraft> = {}): IngredientDraft => ({
  key: 'k',
  foodId: 'f1',
  role: 'peripheral',
  amount: '100',
  unitId: '',
  basis: 'serving',
  countsKcal: false,
  share: '100',
  minG: '',
  maxG: '',
  rangeUnit: null,
  prep: '',
  ...over,
})

const draft = (over: Partial<DishDraft> = {}): DishDraft => ({
  name: ' Plato ',
  batchFriendly: false,
  fridgeDays: '3',
  steps: [],
  ingredients: [ing()],
  ...over,
})

const messageOf = (d: DishDraft) => validateDishDraft(d).error?.message

const EGG_UNIT = { id: 'u-egg', name: 'huevo', grams: 60 }
const eggFood = {
  id: 'f-egg',
  portionUnitId: 'u-egg',
  units: [EGG_UNIT],
} as unknown as import('./foods').Food

describe('rango por ración en unidades', () => {
  const main = (over: Partial<IngredientDraft> = {}): IngredientDraft => ({
    ...newIngredientDraft(),
    foodId: 'f-egg',
    role: 'main_protein',
    ...over,
  })
  const range = (ingredient: IngredientDraft) => {
    const draft: DishDraft = { ...emptyDishDraft(), name: 'Revuelto', ingredients: [ingredient] }
    return validateDishDraft(draft)
  }

  it('2–3 huevos de 60 g se guardan como 120–180 g', () => {
    const result = range(main({ minG: '2', maxG: '3', rangeUnit: EGG_UNIT }))
    expect((result.data?.ingredients as unknown[] | undefined)?.[0]).toMatchObject({ min_amount: 120, max_amount: 180 })
  })

  it('cambiar de huevo a gramos convierte lo escrito, y de gramos a huevo con decimales', () => {
    expect(setRangeUnit(main({ minG: '2', maxG: '3', rangeUnit: EGG_UNIT }), null)).toMatchObject({ minG: '120', maxG: '180', rangeUnit: null })
    expect(setRangeUnit(main({ minG: '150', maxG: '' }), EGG_UNIT)).toMatchObject({ minG: '2,5', maxG: '', rangeUnit: EGG_UNIT })
    expect(setRangeUnit(main({ minG: 'x' }), EGG_UNIT).minG).toBe('x')
  })

  it('withFoodRangeUnit usa la unidad de ración y deja en gramos sin ella o en periféricos', () => {
    expect(portionRangeUnit(eggFood)).toEqual(EGG_UNIT)
    expect(portionRangeUnit(undefined)).toBeNull()
    expect(withFoodRangeUnit(main({ minG: '120' }), eggFood).minG).toBe('2')
    expect(withFoodRangeUnit(main({ minG: '120' }), { ...eggFood, portionUnitId: null }).rangeUnit).toBeNull()
    expect(withFoodRangeUnit(main({ role: 'peripheral', minG: '120' }), eggFood).rangeUnit).toBeNull()
    expect(withFoodRangeUnit(main({ rangeUnit: null, minG: '120' }), undefined).minG).toBe('120')
  })

  it('la conversión automática solo se hace si los gramos caben exactos en la unidad', () => {
    const exact = withFoodRangeUnit(main({ minG: '120', maxG: '180' }), eggFood)
    expect(exact).toMatchObject({ minG: '2', maxG: '3', rangeUnit: EGG_UNIT })

    const food55 = { ...eggFood, units: [{ ...EGG_UNIT, grams: 55 }] } as unknown as import('./foods').Food
    const inexact = withFoodRangeUnit(main({ minG: '100', maxG: '' }), food55)
    expect(inexact).toMatchObject({ minG: '100', rangeUnit: null })
    // Lo guardado no cambia al abrir y guardar sin tocar nada.
    const saved = range(inexact).data?.ingredients as unknown[] | undefined
    expect(saved?.[0]).toMatchObject({ min_amount: 100 })
    // La conversión manual sigue convirtiendo.
    expect(setRangeUnit(main({ minG: '100' }), { ...EGG_UNIT, grams: 55 }).minG).toBe('1,82')
  })

  it('una unidad de 0 g no sirve como unidad del rango', () => {
    const zero = { ...eggFood, units: [{ ...EGG_UNIT, grams: 0 }] } as unknown as import('./foods').Food
    expect(portionRangeUnit(zero)).toBeNull()
    expect(withFoodRangeUnit(main({ minG: '120' }), zero)).toMatchObject({ minG: '120', rangeUnit: null })
  })

  it('dishToDraft pasa 120–180 g a 2–3 huevos cuando el alimento tiene unidad de ración', () => {
    const dish = {
      id: 'd',
      name: 'Revuelto',
      batchFriendly: false,
      fridgeDays: 3,
      steps: [],
      ingredients: [
        { id: 'i', foodId: 'f-egg', foodName: 'Huevo', role: 'main_protein', amount: null, unitId: null, unitName: null, unitGrams: null, basis: null, countsKcal: false, share: 100, minAmount: 120, maxAmount: 180 },
      ],
    } as unknown as import('./dishes').Dish
    const withUnit = dishToDraft(dish, [eggFood]).ingredients[0]
    expect([withUnit.minG, withUnit.maxG, withUnit.rangeUnit]).toEqual(['2', '3', EGG_UNIT])
    const grams = dishToDraft(dish, []).ingredients[0]
    expect([grams.minG, grams.maxG, grams.rangeUnit]).toEqual(['120', '180', null])
  })

  it('el tope de 1000 g se aplica en gramos y el mensaje habla en la unidad', () => {
    const result = range(main({ minG: '17', maxG: '', rangeUnit: EGG_UNIT }))
    expect(result.error?.message).toBe('El rango por ración va de más de 0 a 16,6 huevos.')
    expect(range(main({ minG: '1001' })).error?.message).toBe('El rango por ración va de más de 0 a 1000 g.')
  })
})

describe('dishes', () => {
  beforeEach(() => {
    from.mockReset()
    rpc.mockReset()
  })

  describe('fetch', () => {
    it('fetchDishes mapea e ingredientes ordenados por posición', async () => {
      from.mockReturnValue(queryChain({ data: [dishRow], error: null }))
      const { data } = await fetchDishes('h1')
      expect(data?.[0]).toMatchObject({ name: 'Lentejas con verduras y pollo', batchFriendly: true, fridgeDays: 3 })
      expect(data?.[0].ingredients.map((i) => i.foodName)).toEqual([
        'Pechuga de pollo',
        'Lentejas',
        'Zanahoria',
        'Patata',
        'Cebolla',
        'Pimiento',
      ])
      expect(data?.[0].ingredients[2]).toMatchObject({ unitName: 'ud', unitGrams: 80, unitId: 'u1' })
    })

    it('fetchDishes devuelve el error', async () => {
      from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
      expect((await fetchDishes('h1')).error?.message).toBe('boom')
    })

    it('fetchDish devuelve el plato o null', async () => {
      from.mockReturnValue(queryChain({ data: dishRow, error: null }))
      expect((await fetchDish('d1')).data?.id).toBe('d1')
      from.mockReturnValue(queryChain({ data: null, error: null }))
      expect((await fetchDish('d1')).data).toBeNull()
      from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
      expect((await fetchDish('d1')).error?.message).toBe('boom')
    })

    it('tolera ingredientes sin alimento cargado', async () => {
      const row = { ...dishRow, dish_ingredients: [item({ foods: null })] }
      from.mockReturnValue(queryChain({ data: [row], error: null }))
      expect((await fetchDishes('h1')).data?.[0].ingredients[0].foodName).toBe('')
    })
  })

  describe('summarizeDish', () => {
    it('lista los principales y cuenta el resto', async () => {
      from.mockReturnValue(queryChain({ data: [dishRow], error: null }))
      const { data } = await fetchDishes('h1')
      expect(summarizeDish(data![0])).toBe('Pechuga de pollo · Lentejas · 4 más')
    })

    it('con varias principales del mismo tipo muestra el % de cada una', async () => {
      const mains = [
        item({ id: 'a', food_id: 'fa', role: 'main_protein', amount: null, basis: null, share_pct: 40, foods: { name: 'Huevo' } }),
        item({ id: 'b', food_id: 'fb', role: 'main_protein', amount: null, basis: null, share_pct: 60, foods: { name: 'Gambas' } }),
        item({ id: 'c', food_id: 'fc', role: 'main_carb', amount: null, basis: null, foods: { name: 'Arroz' } }),
        item({ id: 'd', food_id: 'fd', foods: { name: 'Pimiento' } }),
      ]
      from.mockReturnValue(queryChain({ data: [{ ...dishRow, dish_ingredients: mains }], error: null }))
      const { data } = await fetchDishes('h1')
      expect(summarizeDish(data![0])).toBe('Huevo 40 % · Gambas 60 % · Arroz · 1 más')
      expect(data![0].ingredients[0].share).toBe(40)
    })

    it('sin principales usa los dos primeros', async () => {
      const row = { ...dishRow, dish_ingredients: dishRow.dish_ingredients.filter((i) => i.role === 'peripheral') }
      from.mockReturnValue(queryChain({ data: [row], error: null }))
      const { data } = await fetchDishes('h1')
      expect(summarizeDish(data![0])).toBe('Zanahoria · Patata · 2 más')
    })
  })

  describe('reparto de porcentajes', () => {
    it('evenShares suma siempre 100', () => {
      expect(evenShares(1)).toEqual([100])
      expect(evenShares(2)).toEqual([50, 50])
      expect(evenShares(3)).toEqual([33.33, 33.33, 33.34])
      for (const n of [1, 2, 3, 4, 6, 7]) expect(evenShares(n).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5)
    })

    const mains = () => [
      ing({ key: 'a', role: 'main_protein', share: '100' }),
      ing({ key: 'b', foodId: 'f2', role: 'main_protein', share: '100' }),
      ing({ key: 'c', foodId: 'f3', role: 'main_carb', share: '100' }),
      ing({ key: 'd', foodId: 'f4', role: 'peripheral', share: '100' }),
    ]

    it('splitSharesEvenly reparte un tipo sin tocar el resto ni mutar', () => {
      const before = mains()
      const frozen = structuredClone(before)
      const next = splitSharesEvenly(before, 'main_protein')
      expect(before).toEqual(frozen)
      expect(next.map((i) => i.share)).toEqual(['50', '50', '100', '100'])
    })

    it('rebalanceShares solo toca los tipos que dejaron de sumar 100', () => {
      const ok = [ing({ key: 'a', role: 'main_protein', share: '40' }), ing({ key: 'b', foodId: 'f2', role: 'main_protein', share: '60' })]
      expect(rebalanceShares(ok)).toEqual(ok)
      expect(rebalanceShares(mains()).map((i) => i.share)).toEqual(['50', '50', '100', '100'])
      const alone = [ing({ role: 'main_protein', share: '40' })]
      expect(rebalanceShares(alone)[0].share).toBe('100')
      expect(rebalanceShares([ing({ role: 'main_protein', share: 'x' }), ing({ key: 'b', foodId: 'f2', role: 'main_protein', share: '10' })]).map((i) => i.share)).toEqual(['50', '50'])
    })
  })

  describe('borradores', () => {
    it('newIngredientDraft es un periférico en gramos', () => {
      expect(newIngredientDraft()).toMatchObject({ foodId: '', role: 'peripheral', basis: 'serving', unitId: '', share: '100', countsKcal: true })
      expect(newIngredientDraft().key).not.toBe(newIngredientDraft().key)
    })

    it('emptyDishDraft pide 3 días en nevera', () => {
      expect(emptyDishDraft()).toMatchObject({ name: '', fridgeDays: '3', ingredients: [] })
    })

    it('dishToDraft convierte la cantidad con coma', async () => {
      const row = { ...dishRow, dish_ingredients: [item({ amount: 0.5, unit_id: 'u1' })] }
      from.mockReturnValue(queryChain({ data: [row], error: null }))
      const { data } = await fetchDishes('h1')
      expect(dishToDraft(data![0]).ingredients[0]).toMatchObject({ amount: '0,5', unitId: 'u1' })
    })

    it('los pasos viajan de la fila al plato y al borrador', async () => {
      from.mockReturnValue(queryChain({ data: [dishRow], error: null }))
      const { data } = await fetchDishes('h1')
      expect(data![0].steps).toEqual(['Dora el pollo', 'Sirve'])
      expect(dishToDraft(data![0]).steps).toEqual(['Dora el pollo', 'Sirve'])
    })

    it('dishToDraft deja vacíos los principales', async () => {
      from.mockReturnValue(queryChain({ data: [dishRow], error: null }))
      const { data } = await fetchDishes('h1')
      expect(dishToDraft(data![0]).ingredients[0]).toMatchObject({ role: 'main_protein', amount: '', basis: 'serving' })
    })
  })

  describe('validateDishDraft', () => {
    it('valida nombre y días', () => {
      expect(messageOf(draft({ name: ' ' }))).toBe('Escribe el nombre del plato.')
      expect(messageOf(draft({ name: 'x'.repeat(81) }))).toContain('hasta 80')
      expect(messageOf(draft({ fridgeDays: '0' }))).toBe('Los días en nevera van de 1 a 14.')
      expect(messageOf(draft({ fridgeDays: '2,5' }))).toBe('Los días en nevera van de 1 a 14.')
    })

    it('valida los ingredientes', () => {
      expect(messageOf(draft({ ingredients: [] }))).toBe('Añade al menos un ingrediente.')
      expect(messageOf(draft({ ingredients: [ing({ foodId: '' })] }))).toBe('Elige el alimento de cada ingrediente.')
      expect(messageOf(draft({ ingredients: [ing(), ing({ key: 'b' })] }))).toBe(
        'Ese alimento está dos veces en el plato.',
      )
      expect(messageOf(draft({ ingredients: [ing({ amount: '' })] }))).toBe('Pon la cantidad de cada periférico.')
      expect(messageOf(draft({ ingredients: [ing({ role: 'staple', amount: '0' })] }))).toBe(
        'Revisa la cantidad de los básicos.',
      )
    })

    it('valida la proporción fija: una sola principal, gramos de la receta y ración total coherente', () => {
      const principal = ing({ role: 'main_carb' })
      const fixed = (over: Partial<DishDraft>) => draft({ fixedProportion: true, referenceG: '200', ingredients: [principal], ...over })
      expect(messageOf(fixed({ ingredients: [ing()] }))).toBe('Un plato de proporción fija lleva una sola principal.')
      expect(messageOf(fixed({ referenceG: '' }))).toBe('Pon los gramos de la principal en la receta.')
      expect(messageOf(fixed({ totalMinG: '400', totalMaxG: '300' }))).toBe(
        'El máximo de la ración total no puede ser menor que el mínimo.',
      )
      expect(messageOf(fixed({ totalMaxG: 'x' }))).toBe('La ración total va de más de 0 a 2000 g.')
      expect(validateDishDraft(fixed({ totalMinG: '250', totalMaxG: '450' })).data?.dish).toMatchObject({
        fixed_proportion: true,
        reference_g: 200,
        total_min_g: 250,
        total_max_g: 450,
      })
    })

    it('sin la marca manda fixed_proportion: false para borrar una proporción anterior', () => {
      expect(validateDishDraft(draft({ fixedProportion: false, referenceG: '200' })).data?.dish).toMatchObject({
        fixed_proportion: false,
      })
    })

    it('envía los principales sin cantidad, unidad ni base', () => {
      const { data } = validateDishDraft(
        draft({ ingredients: [ing({ role: 'main_protein', amount: '200', unitId: 'u', countsKcal: true })] }),
      )
      expect(data?.ingredients).toEqual([
        { food_id: 'f1', role: 'main_protein', counts_kcal: false, share_pct: 100, min_amount: null, max_amount: null, prep: null, amount: null, unit_id: null, basis: null },
      ])
    })

    it('envía periféricos y básicos con su cantidad', () => {
      const { data } = validateDishDraft(
        draft({
          id: 'd1',
          batchFriendly: true,
          ingredients: [
            ing({ amount: '1,5', unitId: 'u1', basis: 'batch' }),
            ing({ foodId: 'f2', role: 'staple', amount: '10', unitId: 'u2', countsKcal: true }),
            ing({ foodId: 'f3', role: 'staple', amount: '' }),
          ],
        }),
      )
      expect(data?.dish).toEqual({ id: 'd1', name: 'Plato', batch_friendly: true, fixed_proportion: false, fridge_days: 3, steps: [] })
      expect(data?.ingredients).toEqual([
        { food_id: 'f1', role: 'peripheral', counts_kcal: false, share_pct: 100, min_amount: null, max_amount: null, prep: null, amount: 1.5, unit_id: 'u1', basis: 'batch' },
        { food_id: 'f2', role: 'staple', counts_kcal: true, share_pct: 100, min_amount: null, max_amount: null, prep: null, amount: 10, unit_id: 'u2', basis: null },
        { food_id: 'f3', role: 'staple', counts_kcal: false, share_pct: 100, min_amount: null, max_amount: null, prep: null, amount: null, unit_id: null, basis: null },
      ])
    })

    it('recorta los pasos, descarta los vacíos y los envía', () => {
      const { data } = validateDishDraft(draft({ steps: ['  Dora el pollo ', '   ', 'Sirve'] }))
      expect(data?.dish).toMatchObject({ steps: ['Dora el pollo', 'Sirve'] })
    })

    it('rechaza más de 8 pasos o uno de más de 200 caracteres', () => {
      expect(validateDishDraft(draft({ steps: Array(9).fill('Paso') })).error).toEqual({
        message: 'Los pasos admiten hasta 8.',
        field: 'steps',
      })
      expect(validateDishDraft(draft({ steps: ['x'.repeat(201)] })).error).toEqual({
        message: 'Cada paso admite hasta 200 caracteres.',
        field: 'steps',
      })
      expect(validateDishDraft(draft({ steps: Array(8).fill('x'.repeat(200)) })).error).toBeNull()
    })

    describe('rango por ración de las principales', () => {
      const main = (minG: string, maxG: string) => draft({ ingredients: [ing({ role: 'main_protein', minG, maxG })] })

      it('manda el rango de una principal, con coma decimal', () => {
        const { data, error } = validateDishDraft(main('120', '200,5'))
        expect(error).toBeNull()
        expect(data?.ingredients).toMatchObject([{ min_amount: 120, max_amount: 200.5 }])
      })

      it('acepta solo mínimo, solo máximo o ninguno', () => {
        expect(validateDishDraft(main('120', '')).data?.ingredients).toMatchObject([{ min_amount: 120, max_amount: null }])
        expect(validateDishDraft(main('', '90')).data?.ingredients).toMatchObject([{ min_amount: null, max_amount: 90 }])
        expect(validateDishDraft(main('', '')).data?.ingredients).toMatchObject([{ min_amount: null, max_amount: null }])
      })

      it('rechaza máximo menor que mínimo, 0, negativos, texto y más de 1000 g', () => {
        expect(messageOf(main('200', '120'))).toBe('El máximo por ración no puede ser menor que el mínimo.')
        for (const bad of ['0', '-5', 'x', '1001']) {
          expect(messageOf(main(bad, ''))).toBe('El rango por ración va de más de 0 a 1000 g.')
          expect(messageOf(main('', bad))).toBe('El rango por ración va de más de 0 a 1000 g.')
        }
        expect(validateDishDraft(main('', '1000')).error).toBeNull()
      })

      it('el rango de un periférico o un básico no se manda', () => {
        const { data } = validateDishDraft(
          draft({ ingredients: [ing({ role: 'peripheral', minG: '10', maxG: '20' }), ing({ key: 'b', foodId: 'f2', role: 'staple', amount: '', minG: '5' })] }),
        )
        expect(data?.ingredients).toMatchObject([{ min_amount: null, max_amount: null }, { min_amount: null, max_amount: null }])
      })

      it('el rango viaja de la fila al borrador', async () => {
        const row = { ...dishRow, dish_ingredients: [item({ id: 'a', food_id: 'fa', role: 'main_protein', amount: null, basis: null, min_amount: 100, max_amount: 180.5 }), item({ id: 'b', food_id: 'fb' })] }
        from.mockReturnValue(queryChain({ data: [row], error: null }))
        const { data } = await fetchDishes('h1')
        expect(data![0].ingredients[0]).toMatchObject({ minAmount: 100, maxAmount: 180.5 })
        expect(dishToDraft(data![0]).ingredients.map((i) => [i.minG, i.maxG])).toEqual([['100', '180,5'], ['', '']])
      })
    })

    describe('varias principales con reparto', () => {
      const two = (a: string, b: string, role: 'main_protein' | 'main_carb' = 'main_protein') =>
        draft({ ingredients: [ing({ role, share: a }), ing({ key: 'b', foodId: 'f2', role, share: b })] })

      it('acepta varias principales de un tipo si suman 100 y manda sus %', () => {
        const { data, error } = validateDishDraft(two('40', '60'))
        expect(error).toBeNull()
        expect(data?.ingredients).toMatchObject([{ share_pct: 40 }, { share_pct: 60 }])
      })

      it('acepta coma decimal y la tolerancia de ±0,5', () => {
        expect(validateDishDraft(two('33,3', '66,6')).error).toBeNull()
        expect(validateDishDraft(two('60', '40,4')).error).toBeNull()
      })

      it('rechaza lo que no suma 100 con el total en el mensaje', () => {
        expect(messageOf(two('60', '30'))).toBe('Los porcentajes de la proteína principal suman 90 %: tienen que sumar 100.')
        expect(messageOf(two('70', '70', 'main_carb'))).toBe('Los porcentajes del hidrato principal suman 140 %: tienen que sumar 100.')
        expect(validateDishDraft(two('60', '30')).error?.field).toBe('ingredients')
      })

      it('rechaza porcentajes vacíos, 0 o mayores de 100', () => {
        for (const bad of ['', '0', '101', 'x']) {
          expect(messageOf(two(bad, '50'))).toBe('Cada porcentaje va de 1 a 100.')
        }
      })

      it('con una sola principal no pregunta y guarda 100, aunque el campo traiga otra cosa', () => {
        const { data, error } = validateDishDraft(draft({ ingredients: [ing({ role: 'main_protein', share: '37' })] }))
        expect(error).toBeNull()
        expect(data?.ingredients).toMatchObject([{ share_pct: 100 }])
      })

      it('proteínas e hidratos se reparten por separado', () => {
        const d = draft({
          ingredients: [
            ing({ role: 'main_protein', share: '50' }),
            ing({ key: 'b', foodId: 'f2', role: 'main_protein', share: '50' }),
            ing({ key: 'c', foodId: 'f3', role: 'main_carb', share: '100' }),
          ],
        })
        expect(validateDishDraft(d).data?.ingredients).toMatchObject([{ share_pct: 50 }, { share_pct: 50 }, { share_pct: 100 }])
      })
    })

    it('usa gramos cuando no hay unidad', () => {
      const { data } = validateDishDraft(draft())
      expect(data?.ingredients).toEqual([
        { food_id: 'f1', role: 'peripheral', counts_kcal: false, share_pct: 100, min_amount: null, max_amount: null, prep: null, amount: 100, unit_id: null, basis: 'serving' },
      ])
      expect(data?.dish).not.toHaveProperty('id')
    })
  })

  describe('corte o preparación (fase 34 A)', () => {
    it('lo guarda recortado y vacío es null', () => {
      const withPrep = validateDishDraft(draft({ ingredients: [ing({ role: 'main_protein', prep: '  en filetes ' })] }))
      expect((withPrep.data?.ingredients as Array<{ prep: string | null }>)[0].prep).toBe('en filetes')
      const without = validateDishDraft(draft({ ingredients: [ing({ role: 'main_protein', prep: '   ' })] }))
      expect((without.data?.ingredients as Array<{ prep: string | null }>)[0].prep).toBeNull()
    })

    it('rechaza un corte de más de 40 caracteres', () => {
      expect(messageOf(draft({ ingredients: [ing({ prep: 'x'.repeat(41) })] }))).toBe('El corte admite hasta 40 caracteres.')
    })

    it('va de la fila al plato y al borrador, y sin corte el borrador queda vacío', async () => {
      const row = { ...dishRow, dish_ingredients: [item({ id: 'a', prep: 'en tiras' }), item({ id: 'b', food_id: 'fb' })] }
      from.mockReturnValue(queryChain({ data: [row], error: null }))
      const { data } = await fetchDishes('h1')
      expect(data![0].ingredients.map((i) => i.prep)).toEqual(['en tiras', null])
      expect(dishToDraft(data![0]).ingredients.map((i) => i.prep)).toEqual(['en tiras', ''])
    })
  })

  describe('saveDish / deleteDish', () => {
    it('saveDish llama a la RPC', async () => {
      rpc.mockResolvedValue({ data: 'd1', error: null })
      expect(await saveDish('h1', { dish: {}, ingredients: [] })).toEqual({ data: 'd1', error: null })
      expect(rpc).toHaveBeenCalledWith('save_dish', { hid: 'h1', dish: {}, ingredients: [] })
    })

    it('saveDish traduce el error', async () => {
      rpc.mockResolvedValue({ data: null, error: { message: 'dishes_household_name_key' } })
      expect((await saveDish('h1', { dish: {}, ingredients: [] })).error?.message).toBe(
        'Ya tienes un plato con ese nombre.',
      )
    })

    it('guardar o borrar un plato avisa de que el plan cambió; un fallo no (C8)', async () => {
      const listener = vi.fn()
      const stop = onPlanChanged(listener)
      rpc.mockResolvedValue({ data: null, error: { message: 'x' } })
      await saveDish('h1', { dish: {}, ingredients: [] })
      from.mockReturnValue(queryChain({ data: [], error: null }))
      await deleteDish('d1')
      expect(listener).not.toHaveBeenCalled()

      rpc.mockResolvedValue({ data: 'd1', error: null })
      await saveDish('h1', { dish: {}, ingredients: [] })
      from.mockReturnValue(queryChain({ data: [{ id: 'd1' }], error: null }))
      await deleteDish('d1')
      expect(listener).toHaveBeenCalledTimes(2)
      stop()
    })

    it('deleteDish borra, avisa si no hay fila y traduce errores', async () => {
      from.mockReturnValue(queryChain({ data: [{ id: 'd1' }], error: null }))
      expect((await deleteDish('d1')).error).toBeNull()
      from.mockReturnValue(queryChain({ data: [], error: null }))
      expect((await deleteDish('d1')).error?.message).toContain('Ya no existe')
      from.mockReturnValue(queryChain({ data: null, error: { message: 'x' } }))
      expect((await deleteDish('d1')).error?.message).toContain('No se ha podido')
    })
  })
})

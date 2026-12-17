import { describe, expect, it } from 'vitest'
import { FOODS, ingredient, makeFood, main as mainIngredient } from '@/test/dayFixtures'
import { CATEGORY_RANGE, portionRange, solveMains, type MainInput } from './dishSolver'

const PROTEIN_RANGE = CATEGORY_RANGE.main_protein
const CARB_RANGE = CATEGORY_RANGE.main_carb

const protein = (key: string, food: MainInput['food'], extra: Partial<MainInput> = {}): MainInput => ({
  key,
  role: 'main_protein',
  food,
  share: 100,
  ...PROTEIN_RANGE,
  ...extra,
})
const carb = (key: string, food: MainInput['food'], extra: Partial<MainInput> = {}): MainInput => ({
  key,
  role: 'main_carb',
  food,
  share: 100,
  ...CARB_RANGE,
  ...extra,
})
const WIDE = { min: 0, max: 1000 }

describe('solveMains', () => {
  it('pollo + arroz cubren la proteína y los hidratos pedidos', () => {
    const result = solveMains([protein('pollo', FOODS.pollo), carb('arroz', FOODS.arroz)], { protein: 40, carbs: 60 })
    expect(result.achieved.protein).toBeCloseTo(40, 0)
    expect(result.achieved.carbs).toBeCloseTo(60, 0)
    expect(result.unmet.protein).toBeCloseTo(0, 0)
    expect(result.saturated).toEqual({ protein: false, carbs: false })
  })

  it('la proteína de las lentejas reduce los gramos de pollo', () => {
    const target = { protein: 60, carbs: 50 }
    const withRice = solveMains([protein('pollo', FOODS.pollo), carb('arroz', FOODS.arroz)], target)
    const withLentils = solveMains([protein('pollo', FOODS.pollo), carb('lentejas', FOODS.lentejas)], target)
    expect(withLentils.grams.pollo).toBeLessThan(withRice.grams.pollo)
    expect(withLentils.achieved.protein).toBeCloseTo(60, 0)
    expect(withLentils.achieved.carbs).toBeCloseTo(50, 0)
  })

  it('reparte la proteína entre varias principales según su porcentaje', () => {
    const result = solveMains(
      [
        protein('huevo', FOODS.huevo, { share: 40, ...WIDE }),
        protein('gambas', FOODS.gambas, { share: 60, ...WIDE }),
      ],
      { protein: 30, carbs: 0 },
    )
    expect(result.grams.huevo * 0.125).toBeCloseTo(0.4 * 30, 5)
    expect(result.grams.gambas * 0.2).toBeCloseTo(0.6 * 30, 5)
  })

  it('al fijar una principal en su máximo, la otra cubre el resto', () => {
    const result = solveMains(
      [
        protein('huevo', FOODS.huevo, { share: 40, min: 0, max: 50 }),
        protein('gambas', FOODS.gambas, { share: 60, ...WIDE }),
      ],
      { protein: 30, carbs: 0 },
    )
    expect(result.grams.huevo).toBe(50)
    expect(result.grams.gambas).toBeCloseTo((30 - 6.25) / 0.2, 5)
  })

  it('topa las lentejas en su máximo y avisa de que faltan hidratos', () => {
    const result = solveMains(
      [protein('pollo', FOODS.pollo), carb('lentejas', FOODS.lentejas, { min: 60, max: 90 })],
      { protein: 40, carbs: 100 },
    )
    expect(result.grams.lentejas).toBe(90)
    expect(result.saturated.carbs).toBe(true)
    expect(result.unmet.carbs).toBeGreaterThan(0)
  })

  it('con un objetivo muy bajo deja las principales en su mínimo y sobra', () => {
    const result = solveMains([protein('pollo', FOODS.pollo), carb('arroz', FOODS.arroz)], { protein: 5, carbs: 5 })
    expect(result.grams).toEqual({ pollo: 60, arroz: 30 })
    expect(result.unmet.protein).toBeLessThan(0)
    expect(result.unmet.carbs).toBeLessThan(0)
  })

  it('solo proteína: los hidratos quedan sin cubrir y cuentan como saturados', () => {
    const result = solveMains([protein('pollo', FOODS.pollo)], { protein: 40, carbs: 50 })
    expect(result.unmet.carbs).toBe(50)
    expect(result.saturated.carbs).toBe(true)
  })

  it('solo hidratos: la proteína queda sin cubrir', () => {
    const result = solveMains([carb('arroz', FOODS.arroz)], { protein: 40, carbs: 50 })
    expect(result.grams.arroz).toBeCloseTo(64.1, 1)
    expect(result.saturated.protein).toBe(true)
    expect(result.unmet.protein).toBeCloseTo(40 - 0.07 * 64.1, 0)
  })

  it('si los hidratos ya traen más proteína de la pedida, las proteicas no escalan', () => {
    const result = solveMains(
      [protein('pollo', FOODS.pollo, WIDE), carb('lentejas', FOODS.lentejas, WIDE)],
      { protein: 5, carbs: 100 },
    )
    expect(result.grams.pollo).toBe(0)
    expect(result.grams.lentejas).toBeCloseTo(100 / 0.49, 5)
  })

  it('si las proteicas ya traen más hidratos de los pedidos, los hidratos no escalan', () => {
    const result = solveMains(
      [protein('huevo', FOODS.huevo, WIDE), carb('arroz', FOODS.arroz, WIDE)],
      { protein: 100, carbs: 1 },
    )
    expect(result.grams.arroz).toBe(0)
    expect(result.grams.huevo).toBeCloseTo(100 / 0.125, 5)
  })

  it('un par degenerado (se arrastran el uno al otro) no da negativos ni NaN', () => {
    const mixed = makeFood('mixto', 'Mixto', 300, 20, 20, 5)
    const result = solveMains(
      [protein('a', mixed, WIDE), carb('b', mixed, WIDE)],
      { protein: 30, carbs: 10 },
    )
    for (const grams of Object.values(result.grams)) {
      expect(Number.isFinite(grams)).toBe(true)
      expect(grams).toBeGreaterThanOrEqual(0)
    }
    expect(result.grams.a).toBeCloseTo(150, 5)
    expect(result.grams.b).toBe(0)
  })

  it('un alimento que no aporta el macro de su papel se queda en su mínimo', () => {
    const result = solveMains([protein('agua', makeFood('agua', 'Agua', 0, 0, 0, 0)), carb('arroz', FOODS.arroz)], {
      protein: 40,
      carbs: 60,
    })
    expect(result.grams.agua).toBe(60)
    expect(result.grams.arroz).toBeGreaterThan(0)
  })

  it('si los hidratos topan en su máximo, la proteína que ya no traen la cubren las proteicas', () => {
    const peas = makeFood('guisantes', 'Guisantes', 78, 5, 9.3, 0.9)
    const result = solveMains(
      [protein('huevo', FOODS.huevo, { min: 60, max: 300 }), carb('guisantes', peas, { min: 80, max: 240 })],
      { protein: 60, carbs: 130 },
    )
    expect(result.grams).toEqual({ huevo: 300, guisantes: 240 })
  })

  it('si las proteicas topan en su máximo, los hidratos que ya no traen los cubren las de hidratos', () => {
    const lentils = makeFood('legumbre', 'Legumbre proteica', 300, 20, 30, 2)
    const bread = makeFood('pan', 'Pan', 250, 8, 50, 2)
    const result = solveMains(
      [protein('legumbre', lentils, { min: 0, max: 50 }), carb('pan', bread, { min: 30, max: 300 })],
      { protein: 150, carbs: 60 },
    )
    expect(result.grams.legumbre).toBe(50)
    expect(result.grams.pan).toBeCloseTo((60 - 15) / 0.5, 5)
  })

  it('con 200 objetivos pseudoaleatorios no deja corto un macro si sus principales admiten más', () => {
    let seed = 987
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const mains = [
      protein('huevo', FOODS.huevo, { share: 40, min: 60, max: 300 }),
      protein('pollo', FOODS.pollo, { share: 60, min: 100, max: 200 }),
      carb('lentejas', FOODS.lentejas, { share: 70, min: 60, max: 90 }),
      carb('arroz', FOODS.arroz, { share: 30, min: 20, max: 120 }),
    ]
    for (let i = 0; i < 200; i += 1) {
      const result = solveMains(mains, { protein: random() * 150, carbs: random() * 220 })
      for (const macro of ['protein', 'carbs'] as const) {
        if (result.unmet[macro] > 1) expect(result.saturated[macro]).toBe(true)
      }
    }
  })

  it('sin principales no hay nada que repartir', () => {
    const result = solveMains([], { protein: 40, carbs: 60 })
    expect(result.grams).toEqual({})
    expect(result.unmet).toEqual({ protein: 40, carbs: 60 })
    expect(result.saturated).toEqual({ protein: true, carbs: true })
    expect(result.absent).toEqual({ protein: true, carbs: true })
  })

  it('distingue el papel ausente del papel en su máximo', () => {
    const result = solveMains([protein('pollo', FOODS.pollo, { max: 100 })], { protein: 90, carbs: 10 })
    expect(result.absent).toEqual({ protein: false, carbs: true })
    expect(result.saturated).toEqual({ protein: true, carbs: true })
  })

  it('con 200 objetivos pseudoaleatorios todos los gramos son finitos y están en su rango', () => {
    let seed = 12345
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const mains = [
      protein('pollo', FOODS.pollo, { share: 60 }),
      protein('huevo', FOODS.huevo, { share: 40, min: 50, max: 180 }),
      carb('lentejas', FOODS.lentejas, { share: 70 }),
      carb('arroz', FOODS.arroz, { share: 30, min: 20, max: 120 }),
    ]
    for (let i = 0; i < 200; i += 1) {
      const result = solveMains(mains, { protein: random() * 120, carbs: random() * 200 })
      for (const input of mains) {
        const grams = result.grams[input.key]
        expect(Number.isFinite(grams)).toBe(true)
        expect(grams).toBeGreaterThanOrEqual(input.min - 1e-9)
        expect(grams).toBeLessThanOrEqual(input.max + 1e-9)
      }
    }
  })
})

describe('portionRange', () => {
  it.each([
    [null, null, null, null, 'main_protein', 60, 250],
    [null, null, null, null, 'main_carb', 30, 150],
    [100, 300, null, null, 'main_protein', 100, 300],
    [100, 300, null, 'lean', 'main_protein', 100, 250],
    [100, 200, null, 'lean', 'main_protein', 100, 200],
    [null, null, null, 'canned', 'main_protein', 60, 120],
    [100, 300, 180, 'lean', 'main_protein', 100, 180],
    [150, 300, null, 'fatty_cheese', 'main_protein', 80, 80],
    [60, 120, null, 'dry_carb', 'main_carb', 40, 100],
    [30, 90, null, 'dry_carb', 'main_carb', 30, 90],
    [null, null, null, 'tuber', 'main_carb', 100, 250],
    [null, null, null, 'bread', 'main_carb', 30, 80],
    [null, 200, null, 'tuber', 'main_carb', 100, 200],
    [40, 50, null, 'dry_carb', 'main_carb', 40, 50],
    [100, 400, 300, 'tuber', 'main_carb', 100, 300],
    [100, 400, 180, 'tuber', 'main_carb', 100, 180],
    [60, 90, null, 'lean', 'main_carb', 60, 90],
  ] as const)('resuelve el rango del plato y del tipo: %j', (minAmount, maxAmount, maxServingG, mainKind, role, expectedMin, expectedMax) => {
    const ing = { role, minAmount, maxAmount }
    expect(portionRange(ing, { maxServingG, mainKind })).toEqual({ min: expectedMin, max: expectedMax })
  })

  // PRD 52: «Patatas a lo pobre» salió con 365 g de patata por persona porque mandaba el rango del plato.
  it.each([
    ['tuber', 100, 400, 250],
    ['dry_carb', 60, 130, 100],
    ['bread', 40, 140, 80],
  ] as const)('el tope del tipo recorta el rango del plato aunque falten hidratos (%s)', (mainKind, minAmount, maxAmount, cap) => {
    const food = { ...FOODS.arroz, mainKind }
    const range = portionRange(mainIngredient(food, 'main_carb', { minAmount, maxAmount }), food)
    const result = solveMains([carb('hidrato', food, range)], { protein: 0, carbs: 500 })
    expect(result.grams.hidrato).toBe(cap)
    expect(result.saturated.carbs).toBe(true)
  })

  it('el máximo del alimento puede reducir el máximo del plato', () => {
    const ing = mainIngredient(FOODS.pollo, 'main_protein', { minAmount: 80, maxAmount: 200 })
    expect(portionRange(ing, { maxServingG: 150, mainKind: null })).toEqual({ min: 80, max: 150 })
  })

  it('sin rango en el plato, el máximo del alimento manda sobre el de la categoría', () => {
    const ing = mainIngredient(FOODS.pollo, 'main_protein')
    expect(portionRange(ing, { maxServingG: 150, mainKind: null })).toEqual({ min: 60, max: 150 })
    expect(portionRange(ing, { maxServingG: null, mainKind: null })).toEqual({ min: 60, max: 250 })
  })

  it('el rango de hidratos usa su propia categoría', () => {
    expect(portionRange(mainIngredient(FOODS.arroz, 'main_carb'), { maxServingG: null, mainKind: null })).toEqual({ min: 30, max: 150 })
  })

  it('si el mínimo supera al máximo, el mínimo baja al máximo', () => {
    const ing = ingredient(FOODS.pollo, { role: 'main_protein', minAmount: 300, maxAmount: 100 })
    expect(portionRange(ing, { maxServingG: null, mainKind: null })).toEqual({ min: 100, max: 100 })
  })
})

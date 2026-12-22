import { describe, expect, it } from 'vitest'
import {
  DISHES,
  FOOD_MAP,
  FOODS,
  LENTEJAS_CON_POLLO,
  SALMON_CON_PATATA,
  dishItem,
  foodItem,
  ingredient,
  main,
  makeDiet,
  makeDish,
  makeFood,
  makeProfile,
  makeTarget,
  option,
  slot,
  standardDiet,
} from '@/test/dayFixtures'
import { macrosOfGrams, ZERO_MACROS } from './nutrition'
import { buildDayMenu } from './dayMenu'
import {
  MAX_RECEIVED_SHARE,
  computeDayPortions,
  estimatedServingG,
  dishFixedLines,
  fixedLines,
  shakeFallbackText,
  shakeMealOf,
  targetMacros,
  type Catalog,
  type PersonInput,
} from './dayPortions'
import type { Dish } from './dishes'
import type { Food } from './foods'

const DATE = '2026-11-03'
const CATALOG: Catalog = { foods: FOOD_MAP, dishes: DISHES }

function menuOf(diet = standardDiet()) {
  return buildDayMenu(new Map([[diet.id, diet]]), [diet], DATE)
}
function person(proteinG: number, extra: Parameters<typeof makeProfile>[1] = {}, kcal = 2600, carbsG = 290): PersonInput {
  return { userId: 'u', target: makeTarget(kcal, proteinG, 70, carbsG), profile: makeProfile('u', extra) }
}
function catalogWith(dishes: Dish[], foods: Food[] = []): Catalog {
  return {
    foods: new Map([...FOOD_MAP, ...foods.map((food): [string, Food] => [food.id, food])]),
    dishes: new Map(dishes.map((dish): [string, Dish] => [dish.id, dish])),
  }
}
const dayWith = (diet: ReturnType<typeof makeDiet>) => menuOf(diet)

describe('computeDayPortions: reparto', () => {
  it('si las lentejas topan, el pollo cubre la proteína que falta antes de pedir batido', () => {
    const shakeOn = { shakeEnabled: true, shakeFoodId: FOODS.whey.id }
    const result = computeDayPortions(menuOf(), person(150, shakeOn), CATALOG, 2)
    expect(result.meals.lunch!.mains[0].grams).toBeGreaterThan(60)
    expect(result.shortfall.protein).toBeLessThan(5)
    expect(result.shake).toBeNull()
  })

  it('lo fijo del desayuno y la merienda no se escala', () => {
    const low = computeDayPortions(menuOf(), person(110), CATALOG, 2)
    const high = computeDayPortions(menuOf(), person(140), CATALOG, 2)
    expect(low.meals.breakfast?.macros).toEqual(high.meals.breakfast?.macros)
    expect(low.meals.breakfast?.mains).toEqual([])
    expect(low.meals.snack?.macros.protein).toBeCloseTo(5, 5)
  })

  it('el resto se reparte entre almuerzo y cena según el perfil', () => {
    const even = computeDayPortions(menuOf(), person(120, { lunchSharePct: 50 }), CATALOG, 2)
    const lunchHeavy = computeDayPortions(menuOf(), person(120, { lunchSharePct: 60 }), CATALOG, 2)
    expect(lunchHeavy.meals.lunch!.macros.protein).toBeGreaterThanOrEqual(even.meals.lunch!.macros.protein)
    expect(lunchHeavy.meals.dinner!.macros.protein).toBeLessThanOrEqual(even.meals.dinner!.macros.protein)
    expect(lunchHeavy.meals.dinner!.mains[0].grams).toBeLessThan(even.meals.dinner!.mains[0].grams)
  })

  it('quien tiene el objetivo más alto recibe más gramos del mismo plato', () => {
    const daniel = computeDayPortions(menuOf(), person(120), CATALOG, 2)
    const laura = computeDayPortions(menuOf(), person(100, {}, 1700, 170), CATALOG, 2)
    expect(daniel.meals.dinner!.mains[0].grams).toBeGreaterThan(laura.meals.dinner!.mains[0].grams)
  })

  it('devuelve el objetivo, lo planificado y los gramos redondeados al paso', () => {
    const result = computeDayPortions(menuOf(), person(120), CATALOG, 2)
    expect(result.target).toEqual(targetMacros(person(120).target))
    expect(result.userId).toBe('u')
    expect(result.planned.kcal).toBeGreaterThan(1000)
    for (const meal of Object.values(result.meals)) {
      for (const portion of meal!.mains) expect(portion.grams % 5).toBe(0)
    }
    expect(result.meals.dinner!.mains.map((main) => main.foodName)).toEqual(['Salmón', 'Patata'])
  })

  it('con el paso del alimento configurado, redondea a sus múltiplos', () => {
    const pollo = { ...FOODS.pollo, portionStepG: 50 }
    const dish = makeDish('d-p', 'Pollo y arroz', [main(pollo, 'main_protein'), main(FOODS.arroz, 'main_carb')])
    const diet = makeDiet('dx', '2026-10-26', [slot('lunch', [option('Pollo', [dishItem(dish)])])])
    const result = computeDayPortions(dayWith(diet), person(60, {}, 2600, 80), catalogWith([dish], [pollo]), 2)
    expect(result.meals.lunch!.mains[0].grams % 50).toBe(0)
  })

  it('el tipo de ración del alimento recorta el rango del plato: una pechuga «magra» no pasa de 250 g', () => {
    const run = (mainKind: Food['mainKind']) => {
      const pollo = { ...FOODS.pollo, mainKind }
      const dish = makeDish('d-t', 'Pollo y arroz', [
        main(pollo, 'main_protein', { minAmount: 100, maxAmount: 300 }),
        main(FOODS.arroz, 'main_carb'),
      ])
      const diet = makeDiet('dx', '2026-10-26', [slot('lunch', [option('Pollo', [dishItem(dish)])])])
      return computeDayPortions(dayWith(diet), person(250, {}, 2600, 80), catalogWith([dish], [pollo]), 2).meals.lunch!.mains[0]
    }
    expect(run(null).grams).toBeGreaterThan(250)
    expect(run('lean').grams).toBeLessThanOrEqual(250)
  })

  it('una ración en unidades enteras devuelve unidades y su nombre', () => {
    const dish = makeDish('d-h', 'Huevos con arroz', [main(FOODS.huevo, 'main_protein'), main(FOODS.arroz, 'main_carb')])
    const diet = makeDiet('dx', '2026-10-26', [slot('lunch', [option('Huevos', [dishItem(dish)])])])
    const result = computeDayPortions(dayWith(diet), person(40, {}, 2600, 80), catalogWith([dish]), 2)
    const eggs = result.meals.lunch!.mains[0]
    expect(eggs).toMatchObject({ unitName: 'ud' })
    expect(eggs.units).toBe(eggs.grams / 60)
    expect(result.meals.lunch!.mains[1]).toMatchObject({ units: null, unitName: null })
  })

  it('con dos platos en la opción, cada principal del mismo papel pone la mitad', () => {
    const diet = makeDiet('dx', '2026-10-26', [
      slot('lunch', [option('Dos platos', [dishItem(LENTEJAS_CON_POLLO), dishItem(SALMON_CON_PATATA)])]),
    ])
    const result = computeDayPortions(dayWith(diet), person(70, {}, 2600, 100), CATALOG, 2)
    const mains = result.meals.lunch!.mains
    expect(mains).toHaveLength(4)
    expect(new Set(mains.map((portion) => portion.ingredientId)).size).toBe(4)
    expect(mains.every((portion) => portion.grams > 0)).toBe(true)
  })

  it('con dos platos, la proteína se reparte según lo que aporta cada principal y no a partes iguales', () => {
    const rosada = makeFood('f-rosada', 'Rosada', 90, 18, 0, 1)
    const sopa = makeDish('d-sopa', 'Sopa con huevo', [
      ingredient(FOODS.huevo, { id: 'i-huevo-sopa', role: 'main_protein', minAmount: 50, maxAmount: 120 }),
    ])
    const pescado = makeDish('d-rosada', 'Rosada a la plancha', [
      ingredient(rosada, { id: 'i-rosada', role: 'main_protein' }),
    ])
    const diet = makeDiet('dx', '2026-10-26', [
      slot('lunch', [option('Sopa y rosada', [dishItem(sopa), dishItem(pescado)])]),
    ])
    const result = computeDayPortions(dayWith(diet), person(90, {}, 2600, 100), catalogWith([sopa, pescado], [rosada]), 2)
    const catalog = catalogWith([sopa, pescado], [rosada])
    const [egg, fish] = result.meals.lunch!.mains.map(
      (portion) => macrosOfGrams(catalog.foods.get(portion.foodId)!, portion.grams).protein,
    )
    expect(egg + fish).toBeGreaterThan(30)
    expect(egg / (egg + fish)).toBeLessThan(0.35)
    expect(fish).toBeGreaterThan(egg * 2)
  })

  it('con dos platos que aportan lo mismo, el reparto sigue siendo a partes iguales', () => {
    const rosada = makeFood('f-rosada', 'Rosada', 90, 18, 0, 1)
    const a = makeDish('d-a', 'Rosada a', [ingredient(rosada, { id: 'i-a', role: 'main_protein' })])
    const b = makeDish('d-b', 'Rosada b', [ingredient(rosada, { id: 'i-b', role: 'main_protein' })])
    const diet = makeDiet('dx', '2026-10-26', [slot('lunch', [option('Dos', [dishItem(a), dishItem(b)])])])
    const result = computeDayPortions(dayWith(diet), person(90, {}, 2600, 100), catalogWith([a, b], [rosada]), 2)
    const [first, second] = result.meals.lunch!.mains
    expect(first.grams).toBeCloseTo(second.grams, 5)
  })

  it('si todo es fijo, lo planificado es la suma de lo fijo', () => {
    const diet = makeDiet('dx', '2026-10-26', [
      slot('breakfast', [option('Pan', [foodItem(FOODS.pan, 60)])]),
      slot('snack', [option('Yogur', [foodItem(FOODS.yogur, 125)])]),
    ])
    const result = computeDayPortions(dayWith(diet), person(120), CATALOG, 2)
    expect(result.planned.kcal).toBeCloseTo(0.6 * 240 + 1.25 * 60, 5)
    expect(result.shortfall).toEqual({ protein: 0, carbs: 0 })
    expect(result.shake).toBeNull()
  })

  it('una comida libre se queda con su parte y no aparece', () => {
    const base = standardDiet()
    const diet = makeDiet('dx', '2026-10-26', [
      ...base.slots.filter((s) => s.meal !== 'dinner'),
      slot('dinner', [option('Cena libre', [])], { isFree: true }),
    ])
    const withFree = computeDayPortions(dayWith(diet), person(120), CATALOG, 2)
    const without = computeDayPortions(menuOf(), person(120), CATALOG, 2)
    expect(withFree.meals.dinner).toBeUndefined()
    expect(withFree.meals.lunch!.macros.protein).toBeCloseTo(without.meals.lunch!.macros.protein, 0)
    expect(withFree.planned.protein).toBeLessThan(without.planned.protein)
  })

  it('un bloque sin opciones ni libre no entra en el cálculo', () => {
    const diet = makeDiet('dx', '2026-10-26', [slot('lunch', [])])
    const result = computeDayPortions(dayWith(diet), person(120), CATALOG, 2)
    expect(result.meals).toEqual({})
    expect(result.planned.kcal).toBe(0)
  })

  it('ignora los platos y alimentos borrados del catálogo', () => {
    const ghostDish = makeDish('d-ghost', 'Plato fantasma', [main(FOODS.pollo, 'main_protein')])
    const noRice = makeDish('d-n', 'Con alimento borrado', [
      main(FOODS.pollo, 'main_protein'),
      main(FOODS.arroz, 'main_carb'),
      ingredient(FOODS.zanahoria, { role: 'peripheral', amount: 1, basis: 'serving', countsKcal: true }),
    ])
    const diet = makeDiet('dx', '2026-10-26', [
      slot('breakfast', [option('Borrado', [dishItem(ghostDish), foodItem(FOODS.pavo, 40)])]),
      slot('lunch', [option('Sin arroz', [dishItem(noRice)])]),
    ])
    const catalog: Catalog = {
      foods: new Map([...FOOD_MAP].filter(([id]) => id !== FOODS.arroz.id && id !== FOODS.zanahoria.id)),
      dishes: new Map([[noRice.id, noRice]]),
    }
    const result = computeDayPortions(dayWith(diet), person(60, {}, 2600, 80), catalog, 2)
    expect(result.meals.breakfast!.mains).toEqual([])
    expect(result.meals.lunch!.mains.map((portion) => portion.foodName)).toEqual(['Pechuga de pollo'])
  })

  it('un alimento borrado de la opción no suma', () => {
    const diet = makeDiet('dx', '2026-10-26', [
      slot('breakfast', [option('Fantasma', [foodItem(makeFood('f-x', 'Borrado', 100, 1, 1, 1), 100)])]),
    ])
    expect(computeDayPortions(dayWith(diet), person(120), CATALOG, 2).planned.kcal).toBe(0)
  })
})

describe('computeDayPortions: traspaso de lo que no cabe', () => {
  const capped = (maxLentils: number) =>
    makeDish('d-cap', 'Lentejas con tope', [
      main(FOODS.pollo, 'main_protein'),
      main(FOODS.lentejas, 'main_carb', { maxAmount: maxLentils }),
    ])
  const dinnerOf = (lunch: Dish, dinner: Dish) =>
    makeDiet('dx', '2026-10-26', [
      slot('lunch', [option('Almuerzo', [dishItem(lunch)])]),
      slot('dinner', [option('Cena', [dishItem(dinner)])]),
    ])
  const riceDinner = makeDish('d-rice', 'Salmón con arroz', [main(FOODS.salmon, 'main_protein'), main(FOODS.arroz, 'main_carb')])

  it('lo que las lentejas topadas no absorben pasa a los hidratos de la cena', () => {
    const catalogFor = (lunch: Dish) => catalogWith([lunch, riceDinner])
    const target = person(70, {}, 2600, 170)
    const tight = computeDayPortions(dayWith(dinnerOf(capped(60), riceDinner)), target, catalogFor(capped(60)), 2)
    const roomy = computeDayPortions(dayWith(dinnerOf(capped(150), riceDinner)), target, catalogFor(capped(150)), 2)
    expect(tight.meals.lunch!.mains[1].grams).toBe(60)
    // El receptor queda limitado al 25 % de su objetivo base; el resto pasa a shortfall.
    expect(tight.meals.dinner!.mains[1].grams).toBeLessThanOrEqual(roomy.meals.dinner!.mains[1].grams)
    expect(tight.shortfall.carbs).toBeGreaterThan(0)
    expect(tight.shortfallReason.carbs).toBe('capped')
  })

  it('si la cena también está topada, queda un déficit de hidratos', () => {
    const lowCap = makeDish('d-low', 'Arroz con tope', [
      main(FOODS.salmon, 'main_protein'),
      main(FOODS.arroz, 'main_carb', { maxAmount: 40 }),
    ])
    const result = computeDayPortions(
      dayWith(dinnerOf(capped(60), lowCap)),
      person(70, {}, 2600, 250),
      catalogWith([capped(60), lowCap]),
      2,
    )
    expect(result.shortfall.carbs).toBeGreaterThan(0)
  })

  it('una comida sin hidratos principales pasa los suyos a las que sí los tienen', () => {
    const proteinOnly = makeDish('d-po', 'Solo proteína', [main(FOODS.pollo, 'main_protein')])
    const result = computeDayPortions(
      dayWith(dinnerOf(capped(150), proteinOnly)),
      person(60, {}, 2600, 90),
      catalogWith([capped(150), proteinOnly]),
      2,
    )
    const alone = computeDayPortions(
      dayWith(
        makeDiet('dx', '2026-10-26', [
          slot('lunch', [option('Almuerzo', [dishItem(capped(150))])]),
          slot('dinner', [option('Cena', [dishItem(riceDinner)])]),
        ]),
      ),
      person(60, {}, 2600, 90),
      catalogWith([capped(150), riceDinner]),
      2,
    )
    expect(result.meals.lunch!.mains[1].grams).toBeGreaterThan(alone.meals.lunch!.mains[1].grams)
  })
})

describe('computeDayPortions: tope a lo que una comida recibe de las demás', () => {
  const riceLunch = makeDish('d-rl', 'Pollo con arroz', [main(FOODS.pollo, 'main_protein'), main(FOODS.arroz, 'main_carb')])
  // La cena apenas admite hidratos: casi todos los suyos se pasan al almuerzo.
  const proteinDinner = makeDish('d-pd', 'Salmón con poco arroz', [
    main(FOODS.salmon, 'main_protein'),
    main(FOODS.arroz, 'main_carb', { maxAmount: 10 }),
  ])
  const riceDay = makeDiet('dx', '2026-10-26', [
    slot('lunch', [option('Almuerzo', [dishItem(riceLunch)])]),
    slot('dinner', [option('Cena', [dishItem(proteinDinner)])]),
  ])
  const riceCatalog = catalogWith([riceLunch, proteinDinner])

  it('el día del arroz: el almuerzo no se dispara a su máximo y el déficit sale como «capped»', () => {
    const result = computeDayPortions(dayWith(riceDay), person(90, {}, 2600, 120), riceCatalog, 2)
    const rice = result.meals.lunch!.mains[1]
    expect(result.shortfall.carbs).toBeGreaterThan(0)
    expect(result.shortfallReason.carbs).toBe('capped')
    // Sin tope el arroz cargaba con los hidratos de la cena (≈ 143 g); con tope, su parte + un 25 %.
    expect(rice.grams).toBeLessThanOrEqual(110)
  })

  it('MAX_RECEIVED_SHARE vale 0,25', () => {
    expect(MAX_RECEIVED_SHARE).toBe(0.25)
  })

  it('con un día normal (las dos comidas con hidratos) no hay «capped»', () => {
    const result = computeDayPortions(menuOf(), person(120), CATALOG, 2)
    expect(result.shortfallReason.carbs).not.toBe('capped')
  })

  it('el tope no frena la reducción por exceso fijo', () => {
    const heavyFixed = makeDiet('dx', '2026-10-26', [
      slot('breakfast', [option('Desayuno', [foodItem(FOODS.arroz, 400)])]),
      slot('lunch', [option('Almuerzo', [dishItem(riceLunch)])]),
      slot('dinner', [option('Cena', [dishItem(riceLunch)])]),
    ])
    const result = computeDayPortions(dayWith(heavyFixed), person(90, {}, 2600, 300), riceCatalog, 2)
    expect(result.meals.lunch!.mains[1].grams).toBeGreaterThanOrEqual(0)
    expect(result.shortfallReason.carbs).not.toBe('capped')
  })
})

// Proteína que no cabe en los máximos de las principales del menú tipo: solo entonces hace falta el batido.
const SHORT_PROTEIN = 180

describe('computeDayPortions: batido', () => {
  const shakeOn = { shakeEnabled: true, shakeFoodId: FOODS.whey.id }

  it('si falta proteína, Daniel recibe el batido en la merienda y bajan los gramos', () => {
    const without = computeDayPortions(menuOf(), person(SHORT_PROTEIN), CATALOG, 2)
    const withShake = computeDayPortions(menuOf(), person(SHORT_PROTEIN, shakeOn), CATALOG, 2)
    expect(withShake.shake).toEqual({ meal: 'snack', foodId: FOODS.whey.id, grams: 25 })
    const proteinGrams = (day: typeof without) => day.meals.lunch!.mains[0].grams + day.meals.dinner!.mains[0].grams
    expect(proteinGrams(withShake)).toBeLessThan(proteinGrams(without))
    expect(withShake.shortfall.protein).toBeLessThan(without.shortfall.protein)
    expect(withShake.meals.snack!.macros.protein).toBeGreaterThan(without.meals.snack!.macros.protein + 19)
  })

  it('la pareja sin batido activado nunca lo recibe y ve lo que le falta', () => {
    const laura = computeDayPortions(menuOf(), person(SHORT_PROTEIN, { shakeEnabled: false, shakeFoodId: FOODS.whey.id }), CATALOG, 2)
    expect(laura.shake).toBeNull()
    expect(laura.shortfall.protein).toBeGreaterThan(0)
  })

  it.each([
    [180, 25],
    [195, 35],
    [200, 40],
    [210, 50],
  ])('con objetivo de %i g de proteína el comodín es de %i g: la menor cantidad que llega', (protein, grams) => {
    const result = computeDayPortions(menuOf(), person(protein, shakeOn), CATALOG, 2)
    expect(result.shake).toEqual({ meal: 'snack', foodId: FOODS.whey.id, grams })
    expect(result.shortfall.protein).toBeLessThan(5)
  })

  it('si faltan menos de 10 g de proteína no merece la pena un batido', () => {
    expect(computeDayPortions(menuOf(), person(175, shakeOn), CATALOG, 2).shake).toBeNull()
    expect(computeDayPortions(menuOf(), person(176, shakeOn), CATALOG, 2).shake).toMatchObject({ grams: 25 })
  })

  it('si ni con el máximo llega, se queda en 40 g de proteína y dice por qué falta', () => {
    const result = computeDayPortions(menuOf(), person(250, shakeOn), CATALOG, 2)
    expect(result.shake).toMatchObject({ grams: 50 })
    expect(result.shortfall.protein).toBeGreaterThan(30)
    expect(result.shortfallReason.protein).toBe('at_max')
  })

  it('lo planificado lleva la dosis elegida, no la mínima', () => {
    const small = computeDayPortions(menuOf(), person(180, shakeOn), CATALOG, 2)
    const big = computeDayPortions(menuOf(), person(210, shakeOn), CATALOG, 2)
    expect(big.meals.snack!.macros.protein - small.meals.snack!.macros.protein).toBeCloseTo(20, 0)
  })

  it('no hay batido si la proteína ya está cubierta', () => {
    expect(computeDayPortions(menuOf(), person(100, shakeOn), CATALOG, 2).shake).toBeNull()
  })

  it('no hay batido si su comida es libre, no está en el menú, no existe el alimento o no se eligió', () => {
    const base = standardDiet()
    const freeSnack = makeDiet('dx', '2026-10-26', [
      ...base.slots.filter((s) => s.meal !== 'snack'),
      slot('snack', [], { isFree: true }),
    ])
    expect(computeDayPortions(dayWith(freeSnack), person(SHORT_PROTEIN, shakeOn), CATALOG, 2).shake).toBeNull()
    expect(computeDayPortions(menuOf(), person(SHORT_PROTEIN, { ...shakeOn, shakeFoodId: 'f-borrado' }), CATALOG, 2).shake).toBeNull()
    expect(computeDayPortions(menuOf(), person(SHORT_PROTEIN, { shakeEnabled: true, shakeFoodId: null }), CATALOG, 2).shake).toBeNull()
  })

  it('el batido en una comida escalable también cuenta en sus macros', () => {
    const result = computeDayPortions(menuOf(), person(SHORT_PROTEIN, { ...shakeOn, shakeMeal: 'snack' }), CATALOG, 2)
    expect(result.planned.protein).toBeGreaterThan(result.meals.lunch!.macros.protein)
  })
})

describe('fixedLines', () => {
  const dish = makeDish('d-f', 'Plato con fijos', [
    main(FOODS.pollo, 'main_protein'),
    ingredient(FOODS.zanahoria, { role: 'peripheral', amount: 2, unitName: 'ud', unitGrams: 80, basis: 'serving', countsKcal: true }),
    ingredient(FOODS.yogur, { role: 'peripheral', amount: 100, basis: 'batch', countsKcal: true }),
    ingredient(FOODS.aove, { role: 'staple', amount: null }),
    ingredient(FOODS.pavo, { role: 'staple', amount: 20, countsKcal: true }),
  ])
  const entryOf = (...items: ReturnType<typeof foodItem>[]) => {
    const diet = makeDiet('dx', '2026-10-26', [slot('lunch', [option('x', items)])])
    return menuOf(diet)[0]
  }

  it('lista los alimentos de la opción con su cantidad y si cuentan', () => {
    const lines = fixedLines(entryOf(foodItem(FOODS.pan, 2, { name: 'tostada', grams: 30 }), foodItem(FOODS.zanahoria, null)), CATALOG)
    expect(lines[0]).toMatchObject({ foodName: 'Pan integral', amount: 2, unitName: 'tostada', grams: 60, counts: true })
    expect(lines[1]).toMatchObject({ amount: null, grams: null, counts: false })
  })

  it('lista los periféricos y básicos de los platos, no las principales', () => {
    const entry = entryOf(dishItem(dish))
    const lines = fixedLines(entry, catalogWith([dish]))
    expect(lines.map((line) => [line.foodName, line.grams, line.basis, line.counts])).toEqual([
      ['Zanahoria', 160, 'serving', true],
      ['Yogur natural', 100, 'batch', true],
      ['AOVE', null, null, false],
      ['Pavo', 20, null, true],
    ])
  })

  it('cada línea sabe de qué plato viene y si es un básico', () => {
    const lines = fixedLines(entryOf(dishItem(dish), foodItem(FOODS.pan, 2, { name: 'tostada', grams: 30 })), catalogWith([dish]))
    expect(lines.map((line) => [line.foodName, line.dishId, line.isStaple])).toEqual([
      ['Zanahoria', 'd-f', false],
      ['Yogur natural', 'd-f', false],
      ['AOVE', 'd-f', true],
      ['Pavo', 'd-f', true],
      ['Pan integral', null, false],
    ])
  })

  it('un alimento marcado como básico de despensa lo es en cualquier línea', () => {
    const staple = { ...FOODS.pan, isStaple: true }
    const catalog = catalogWith([dish])
    catalog.foods.set(staple.id, staple)
    const [line] = fixedLines(entryOf(foodItem(staple, 1)), catalog)
    expect(line).toMatchObject({ dishId: null, isStaple: true })
  })

  it('dishFixedLines solo lista lo que llevan los platos, no los alimentos sueltos', () => {
    const entry = entryOf(dishItem(dish), foodItem(FOODS.pan, 2, { name: 'tostada', grams: 30 }))
    const catalog = catalogWith([dish])
    expect(fixedLines(entry, catalog)).toHaveLength(dishFixedLines(entry, catalog).length + 1)
    expect(dishFixedLines(entry, catalog).map((line) => line.foodName)).not.toContain('Pan integral')
  })

  it('lo de la tanda se reparte entre los comensales en los macros', () => {
    const diet = makeDiet('dx', '2026-10-26', [slot('lunch', [option('x', [dishItem(makeDish('d-b', 'Tanda', [ingredient(FOODS.yogur, { role: 'peripheral', amount: 200, basis: 'batch', countsKcal: true })]))])])])
    const catalog = catalogWith([makeDish('d-b', 'Tanda', [ingredient(FOODS.yogur, { role: 'peripheral', amount: 200, basis: 'batch', countsKcal: true })])])
    const two = computeDayPortions(dayWith(diet), person(100), catalog, 2)
    const one = computeDayPortions(dayWith(diet), person(100), catalog, 1)
    expect(two.planned.kcal).toBeCloseTo(60, 5)
    expect(one.planned.kcal).toBeCloseTo(120, 5)
    expect(computeDayPortions(dayWith(diet), person(100), catalog, 0).planned.kcal).toBeCloseTo(120, 5)
  })

  it('ignora platos y alimentos que no están en el catálogo y las comidas sin opción', () => {
    const entry = entryOf(dishItem(dish), foodItem(makeFood('f-x', 'Borrado', 1, 1, 1, 1), 5))
    expect(fixedLines(entry, CATALOG)).toEqual([])
    expect(fixedLines({ ...entry, option: null }, CATALOG)).toEqual([])
    const withMissingFood = catalogWith([dish])
    withMissingFood.foods.delete(FOODS.zanahoria.id)
    expect(fixedLines(entryOf(dishItem(dish)), withMissingFood).map((line) => line.foodName)).not.toContain('Zanahoria')
  })

  it('un elemento sin plato ni alimento no aporta nada', () => {
    const empty = { ...foodItem(FOODS.pan, 1), foodId: null }
    expect(fixedLines(entryOf(empty), CATALOG)).toEqual([])
  })
})

describe('computeDayPortions: lo que falta y por qué', () => {
  const lunchOnly = (dish: Dish) => makeDiet('dx', '2026-10-26', [slot('lunch', [option('Almuerzo', [dishItem(dish)])])])

  it('con todos los platos en su máximo, el motivo es at_max', () => {
    const result = computeDayPortions(menuOf(), person(300), CATALOG, 2)
    expect(result.shortfall.protein).toBeGreaterThan(0)
    expect(result.shortfallReason.protein).toBe('at_max')
  })

  it('si ninguna comida tiene principal de hidratos, el motivo es no_main', () => {
    const proteinOnly = makeDish('d-po', 'Solo proteína', [main(FOODS.pollo, 'main_protein')])
    const result = computeDayPortions(dayWith(lunchOnly(proteinOnly)), person(40, {}, 2600, 90), catalogWith([proteinOnly]), 2)
    expect(result.shortfall.carbs).toBe(90)
    expect(result.shortfallReason).toEqual({ protein: null, carbs: 'no_main' })
  })

  it('lo que se pierde al redondear cuenta como falta y su motivo es rounds', () => {
    const eggs = makeDish('d-egg', 'Huevos', [main(FOODS.huevo, 'main_protein')])
    // 10,6 g de proteína piden 85 g de huevo (1,4 ud) que se redondean a 1 ud (7,5 g de proteína).
    const result = computeDayPortions(dayWith(lunchOnly(eggs)), person(10.6, {}, 2600, 0), catalogWith([eggs]), 2)
    expect(result.meals.lunch!.mains[0].units).toBe(1)
    expect(result.shortfall.protein).toBe(3)
    expect(result.shortfallReason.protein).toBe('rounds')
    expect(result.planned.protein + result.shortfall.protein).toBeCloseTo(result.target.protein, 0)
  })

  it('el exceso de lo fijo de una comida se resta a las demás', () => {
    const heavyFixed = makeDish('d-heavy', 'Pollo con pavo', [
      main(FOODS.pollo, 'main_protein'),
      ingredient(FOODS.pavo, { role: 'staple', amount: 400, countsKcal: true }),
    ])
    const diet = makeDiet('dx', '2026-10-26', [
      slot('lunch', [option('Almuerzo', [dishItem(heavyFixed)])]),
      slot('dinner', [option('Cena', [dishItem(SALMON_CON_PATATA)])]),
    ])
    const result = computeDayPortions(dayWith(diet), person(100), catalogWith([heavyFixed, SALMON_CON_PATATA]), 2)
    // El pavo fijo ya pone 84 g de proteína: la cena se queda casi en su mínimo, no en su parte entera.
    expect(result.meals.dinner!.mains[0].grams).toBeLessThanOrEqual(65)
    expect(result.planned.protein).toBeLessThan(115)
  })
})

describe('computeDayPortions: batido omitido', () => {
  const shakeOn = { shakeEnabled: true, shakeFoodId: FOODS.whey.id }

  it('mejora 103: sin media mañana ni merienda, el batido crea la media mañana', () => {
    const base = standardDiet()
    const noSnack = makeDiet('dx', '2026-10-26', base.slots.filter((s) => s.meal !== 'snack'))
    const result = computeDayPortions(dayWith(noSnack), person(SHORT_PROTEIN, { ...shakeOn, shakeMeal: 'mid_morning' }), CATALOG, 2)
    expect(result.shake).toMatchObject({ meal: 'mid_morning', foodId: FOODS.whey.id })
    expect(result.shakeCreatedMeal).toBe('mid_morning')
    expect(result.shakeSkipped).toBeNull()
    expect(result.shakeFallback).toBeNull()
    // La comida creada es solo el batido y sus macros cuentan en el día.
    expect(result.meals.mid_morning).toMatchObject({ mains: [], replacedByShake: true })
    expect(result.meals.mid_morning!.macros).toEqual(macrosOfGrams(FOODS.whey, result.shake!.grams))
    expect(result.planned.protein).toBeGreaterThan(result.meals.lunch!.macros.protein)
  })

  it('mejora 103: sin media mañana el batido la crea, no cae a la merienda', () => {
    const result = computeDayPortions(menuOf(), person(SHORT_PROTEIN, { ...shakeOn, shakeMeal: 'mid_morning' }), CATALOG, 2)
    const onSnack = computeDayPortions(menuOf(), person(SHORT_PROTEIN, { ...shakeOn, shakeMeal: 'snack' }), CATALOG, 2)
    expect(result.shake).toMatchObject({ meal: 'mid_morning', foodId: FOODS.whey.id })
    expect(result.shakeCreatedMeal).toBe('mid_morning')
    expect(result.shakeSkipped).toBeNull()
    expect(result.shakeFallback).toBeNull()
    expect(onSnack.shakeCreatedMeal).toBeNull()
    expect(onSnack.shakeFallback).toBeNull()
  })

  it('mejora 103: fuera en la comida del batido no se crea ni se avisa', () => {
    const result = computeDayPortions(
      menuOf(),
      { ...person(SHORT_PROTEIN, { ...shakeOn, shakeMeal: 'mid_morning' }), awayMeals: ['mid_morning'] },
      CATALOG,
      2,
    )
    expect(result.shake).toBeNull()
    expect(result.shakeCreatedMeal).toBeNull()
    expect(result.meals.mid_morning).toBeUndefined()
    expect(result.shakeSkipped).toBeNull()
  })

  it('mejora 103: si el batido no hace falta no se crea la comida', () => {
    const result = computeDayPortions(menuOf(), person(100, { ...shakeOn, shakeMeal: 'mid_morning' }), CATALOG, 2)
    expect(result.shake).toBeNull()
    expect(result.shakeCreatedMeal).toBeNull()
    expect(result.meals.mid_morning).toBeUndefined()
  })

  it('mejora 81: con un batido añadido, shakeWithoutAddition dice qué pondría el motor al quitarlo', () => {
    const added = { meal: 'snack' as const, foodId: FOODS.whey.id, grams: 30 }
    const withAdded = computeDayPortions(menuOf(), { ...person(SHORT_PROTEIN, { ...shakeOn, shakeMeal: 'snack' }), shakeAddition: added }, CATALOG, 2)
    const without = computeDayPortions(menuOf(), person(SHORT_PROTEIN, { ...shakeOn, shakeMeal: 'snack' }), CATALOG, 2)
    expect(withAdded.shakeWithoutAddition).toEqual(without.shake)
    expect(without.shakeWithoutAddition).toBeUndefined()
    // Sin media mañana: al quitarlo, el comodín crea la media mañana (mejora 103).
    const fell = computeDayPortions(menuOf(), { ...person(SHORT_PROTEIN, { ...shakeOn, shakeMeal: 'mid_morning' }), shakeAddition: added }, CATALOG, 2)
    expect(fell.shakeWithoutAddition).toMatchObject({ meal: 'mid_morning' })
  })

  it('mejora 78: si la media mañana es libre cae a la merienda; si la merienda no existe, la crea', () => {
    const base = standardDiet()
    const freeMid = makeDiet('dx', '2026-10-26', [...base.slots, slot('mid_morning', [], { isFree: true })])
    const free = computeDayPortions(dayWith(freeMid), person(260, { ...shakeOn, shakeMeal: 'mid_morning' }), CATALOG, 2)
    expect(free.shake).toMatchObject({ meal: 'snack' })
    expect(free.shakeFallback).toEqual({ from: 'mid_morning', reason: 'free' })
    expect(shakeFallbackText(free.shakeFallback!, 'snack')).toBe('Batido en la merienda: hoy la media mañana es libre')
    const withMid = makeDiet('dx', '2026-10-26', [
      ...base.slots.filter((s) => s.meal !== 'snack'),
      slot('mid_morning', [option('Fruta', [foodItem(FOODS.yogur, 125)])]),
    ])
    const back = computeDayPortions(dayWith(withMid), person(SHORT_PROTEIN, { ...shakeOn, shakeMeal: 'snack' }), CATALOG, 2)
    expect(back.shake).toMatchObject({ meal: 'snack' })
    expect(back.shakeCreatedMeal).toBe('snack')
    expect(back.shakeFallback).toBeNull()
  })

  it('avisa si la comida del batido es libre', () => {
    const base = standardDiet()
    const freeSnack = makeDiet('dx', '2026-10-26', [
      ...base.slots.filter((s) => s.meal !== 'snack'),
      slot('snack', [], { isFree: true }),
    ])
    const result = computeDayPortions(dayWith(freeSnack), person(220, shakeOn), CATALOG, 2)
    expect(result.shakeSkipped).toEqual({ meal: 'snack', reason: 'free' })
  })

  it('no avisa si el batido no hacía falta, está desactivado o no hay proteína elegida', () => {
    expect(computeDayPortions(menuOf(), person(100, { ...shakeOn, shakeMeal: 'mid_morning' }), CATALOG, 2).shakeSkipped).toBeNull()
    expect(computeDayPortions(menuOf(), person(SHORT_PROTEIN, { shakeMeal: 'mid_morning' }), CATALOG, 2).shakeSkipped).toBeNull()
    expect(computeDayPortions(menuOf(), person(SHORT_PROTEIN, { shakeEnabled: true, shakeFoodId: null }), CATALOG, 2).shakeSkipped).toBeNull()
    expect(computeDayPortions(menuOf(), person(SHORT_PROTEIN, shakeOn), CATALOG, 2).shakeSkipped).toBeNull()
  })
})

describe('computeDayPortions: el batido sustituye a la comida', () => {
  const shakeOn = { shakeEnabled: true, shakeFoodId: FOODS.whey.id }
  const replaces = { ...shakeOn, shakeReplacesMeal: true }
  const wheyMacros = (grams: number) => macrosOfGrams(FOODS.whey, grams)

  it('el día con batido quita la comida: solo cuentan los macros del batido y el día cuadra las kcal', () => {
    const kept = computeDayPortions(menuOf(), person(SHORT_PROTEIN, shakeOn), CATALOG, 2)
    const result = computeDayPortions(menuOf(), person(SHORT_PROTEIN, replaces), CATALOG, 2)
    const shake = result.shake!
    expect(result.meals.snack).toMatchObject({ mains: [], replacedByShake: true })
    expect(result.meals.snack!.macros).toEqual(wheyMacros(shake.grams))
    expect(kept.meals.snack!.replacedByShake).toBeUndefined()
    // Las kcal del yogur quitado pasan a comida y cena.
    expect(result.meals.lunch!.macros.kcal + result.meals.dinner!.macros.kcal).toBeGreaterThan(
      kept.meals.lunch!.macros.kcal + kept.meals.dinner!.macros.kcal,
    )
  })

  it('evalúa cada dosis ya con la comida quitada: sin el yogur, la proteína que falta es otra', () => {
    const kept = computeDayPortions(menuOf(), person(195, shakeOn), CATALOG, 2)
    const result = computeDayPortions(menuOf(), person(195, replaces), CATALOG, 2)
    expect(kept.shake).toMatchObject({ grams: 35 })
    expect(result.shake!.grams).toBeGreaterThanOrEqual(kept.shake!.grams)
    expect(result.shortfall.protein).toBeLessThan(5)
  })

  it('sin el ajuste todo queda como hoy', () => {
    const off = computeDayPortions(menuOf(), person(SHORT_PROTEIN, { ...shakeOn, shakeReplacesMeal: false }), CATALOG, 2)
    expect(off.meals.snack!.macros.kcal).toBeGreaterThan(wheyMacros(off.shake!.grams).kcal)
    expect(Object.values(off.meals).some((meal) => meal?.replacedByShake)).toBe(false)
  })

  it('un día sin batido no quita nada', () => {
    const result = computeDayPortions(menuOf(), person(100, replaces), CATALOG, 2)
    const plain = computeDayPortions(menuOf(), person(100, shakeOn), CATALOG, 2)
    expect(result.shake).toBeNull()
    expect(result).toEqual(plain)
  })

  it('un batido añadido en esa comida también la sustituye, aunque el día no pidiera batido', () => {
    const added = { meal: 'snack' as const, foodId: FOODS.whey.id, grams: 45 }
    const result = computeDayPortions(menuOf(), { ...person(100, replaces), shakeAddition: added }, CATALOG, 2)
    // Sin comodín: la comida queda vacía y los gramos del añadido los suma quien lea `meal_additions`.
    expect(result.shake).toBeNull()
    expect(result.meals.snack).toMatchObject({ mains: [], replacedByShake: true, macros: ZERO_MACROS })
  })

  it('el batido añadido no entra en el motor: no recorta comida ni cena', () => {
    const added = { meal: 'snack' as const, foodId: FOODS.whey.id, grams: 60 }
    const without = computeDayPortions(menuOf(), person(SHORT_PROTEIN, replaces), CATALOG, 2)
    const withAdded = computeDayPortions(menuOf(), { ...person(SHORT_PROTEIN, replaces), shakeAddition: added }, CATALOG, 2)
    expect({ ...withAdded, shakeWithoutAddition: undefined }).toEqual({ ...without, shakeWithoutAddition: undefined })
  })

  it('añadir a mano el batido cuando la comida del perfil no existe ese día no recorta las principales (bug 77)', () => {
    const noMidMorning = { ...shakeOn, shakeMeal: 'mid_morning' as const }
    const added = { meal: 'snack' as const, foodId: FOODS.whey.id, grams: 30 }
    const without = computeDayPortions(menuOf(), person(SHORT_PROTEIN, { ...noMidMorning, shakeEnabled: false }), CATALOG, 2)
    const withAdded = computeDayPortions(menuOf(), { ...person(SHORT_PROTEIN, noMidMorning), shakeAddition: added }, CATALOG, 2)
    expect(withAdded.shakeFallback).toBeNull()
    expect(withAdded.shake).toBeNull()
    expect(withAdded.meals.lunch).toEqual(without.meals.lunch)
    expect(withAdded.meals.dinner).toEqual(without.meals.dinner)
  })

  it('con la sustitución activada, el batido añadido a mano la sustituye aunque la comida del perfil no exista', () => {
    const noMidMorning = { ...replaces, shakeMeal: 'mid_morning' as const }
    const added = { meal: 'snack' as const, foodId: FOODS.whey.id, grams: 30 }
    const result = computeDayPortions(menuOf(), { ...person(SHORT_PROTEIN, noMidMorning), shakeAddition: added }, CATALOG, 2)
    expect(result.shake).toBeNull()
    expect(result.meals.snack).toMatchObject({ replacedByShake: true })
  })

  it('con el batido desactivado no sustituye, aunque quede uno añadido', () => {
    const added = { meal: 'snack' as const, foodId: FOODS.whey.id, grams: 30 }
    const off = { ...replaces, shakeEnabled: false }
    const result = computeDayPortions(menuOf(), { ...person(100, off), shakeAddition: added }, CATALOG, 2)
    expect(result.meals.snack!.replacedByShake).toBeUndefined()
  })

  it('un batido añadido sin el ajuste, o en otra comida, no sustituye nada', () => {
    const added = { meal: 'snack' as const, foodId: FOODS.whey.id, grams: 45 }
    const off = computeDayPortions(menuOf(), { ...person(100, shakeOn), shakeAddition: added }, CATALOG, 2)
    expect(off.shake).toBeNull()
    const other = { ...added, meal: 'breakfast' as const }
    const result = computeDayPortions(menuOf(), { ...person(100, replaces), shakeAddition: other }, CATALOG, 2)
    expect(Object.values(result.meals).some((meal) => meal?.replacedByShake)).toBe(false)
  })

  it('con la comida quitada, comida y cena reciben lo que ella aportaba', () => {
    const added = { meal: 'snack' as const, foodId: FOODS.whey.id, grams: 30 }
    const kept = computeDayPortions(menuOf(), person(120, shakeOn), CATALOG, 2)
    const result = computeDayPortions(menuOf(), { ...person(120, replaces), shakeAddition: added }, CATALOG, 2)
    const mainKcal = (day: typeof kept) => day.meals.lunch!.macros.kcal + day.meals.dinner!.macros.kcal
    expect(mainKcal(result)).toBeGreaterThan(mainKcal(kept))
    expect(result.shortfall.protein).toBe(0)
  })
})

describe('computeDayPortions: el batido movido de comida (fase 46)', () => {
  const shakeOn = { shakeEnabled: true, shakeFoodId: FOODS.whey.id, shakeMeal: 'mid_morning' as const }
  const replaces = { ...shakeOn, shakeReplacesMeal: true }
  const base = standardDiet()
  const withMidMorning = makeDiet('dm', '2026-10-26', [
    ...base.slots,
    slot('mid_morning', [option('Fruta', [foodItem(FOODS.yogur, 125)])]),
  ])
  const menu = () => menuOf(withMidMorning)
  // Con una comida más en el día hace falta pedir más proteína para que salga el batido.
  const MORE_PROTEIN = 200
  const moved = (grams: number) => ({ meal: 'snack' as const, foodId: FOODS.whey.id, grams })

  it('el comodín se calcula en la comida donde está el añadido: no hay dos batidos', () => {
    const before = computeDayPortions(menu(), person(MORE_PROTEIN, shakeOn), CATALOG, 2)
    const after = computeDayPortions(menu(), { ...person(MORE_PROTEIN, shakeOn), shakeAddition: moved(before.shake!.grams) }, CATALOG, 2)
    expect(before.shake!.meal).toBe('mid_morning')
    expect(after.shake).toEqual({ ...before.shake!, meal: 'snack' })
    expect(after.planned.protein).toBeCloseTo(before.planned.protein, 0)
  })

  it('si el batido sustituye a la comida, se sustituye la de destino y vuelve la de origen', () => {
    const before = computeDayPortions(menu(), person(MORE_PROTEIN, replaces), CATALOG, 2)
    const after = computeDayPortions(menu(), { ...person(MORE_PROTEIN, replaces), shakeAddition: moved(before.shake!.grams) }, CATALOG, 2)
    expect(before.meals.mid_morning!.replacedByShake).toBe(true)
    expect(after.meals.snack!.replacedByShake).toBe(true)
    expect(after.meals.mid_morning!.replacedByShake).toBeUndefined()
    expect(after.meals.mid_morning!.macros.kcal).toBeGreaterThan(0)
  })

  it('sin añadido el batido sigue en la comida del perfil', () => {
    const result = computeDayPortions(menu(), person(MORE_PROTEIN, shakeOn), CATALOG, 2)
    expect(result.shake!.meal).toBe('mid_morning')
    expect(shakeMealOf(person(MORE_PROTEIN, shakeOn).profile, null)).toBe('mid_morning')
    expect(shakeMealOf(person(MORE_PROTEIN, shakeOn).profile, moved(30))).toBe('snack')
  })

  it('un batido añadido en la cena como remedio no la sustituye', () => {
    const added = { meal: 'dinner' as const, foodId: FOODS.whey.id, grams: 30 }
    const result = computeDayPortions(menu(), { ...person(MORE_PROTEIN, replaces), shakeAddition: added }, CATALOG, 2)
    expect(Object.values(result.meals).some((meal) => meal?.replacedByShake)).toBe(false)
  })
})


describe('computeDayPortions: alimento principal «a gusto» (bug 75)', () => {
  const sal = makeFood('f-sal', 'Sal', 0, 0, 0, 0, { isStaple: true })
  const diet = (items: ReturnType<typeof foodItem>[]) =>
    makeDiet('d-gusto', '2026-10-26', [slot('snack', [option('Merienda', items)])])
  const snackKcal = (items: ReturnType<typeof foodItem>[], foods: Food[] = []) => {
    const catalog = catalogWith([], foods)
    const result = computeDayPortions(menuOf(diet(items)), person(100), catalog, 1)
    return result.meals.snack!.macros
  }

  it('un principal sin cantidad cuenta una ración habitual estimada, no cero', () => {
    const withAmount = snackKcal([foodItem(FOODS.pavo, 60)])
    const toTaste = snackKcal([foodItem(FOODS.pavo, null)])
    expect(toTaste).toEqual(withAmount)
    expect(toTaste.protein).toBeGreaterThan(0)
  })

  it('usa las raciones de las fuentes: skyr 150, cottage 200, queso batido 125, salmón ahumado 40', () => {
    const grams = (name: string) => {
      const food = { ...FOODS.pavo, name } as Food
      return estimatedServingG(food)
    }
    expect(grams('Skyr natural')).toBe(150)
    expect(grams('Cottage cheese')).toBe(200)
    expect(grams('Queso fresco batido 0 %')).toBe(125)
    expect(grams('Salmón ahumado')).toBe(40)
    expect(grams('Salmón')).toBe(125)
  })

  it('un básico «a gusto» sigue sin contar', () => {
    expect(snackKcal([foodItem(sal, null)], [sal])).toEqual(ZERO_MACROS)
  })

  it('la estimación no sustituye a una cantidad escrita', () => {
    expect(snackKcal([foodItem(FOODS.pavo, 30)]).protein).toBeCloseTo(snackKcal([foodItem(FOODS.pavo, 60)]).protein / 2, 5)
  })
})

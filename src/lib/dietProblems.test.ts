import { describe, expect, it } from 'vitest'
import { buildImportDraft } from './dietImport'
import {
  UNKNOWN_UNIT,
  addUnit,
  invalidNewUnits,
  pendingCount,
  createMissingFoods,
  dishReviewReason,
  findProblems,
  isDishInUse,
  replaceNewFood,
  resolveDish,
  resolveFood,
  resolveUnit,
  usedNewFoods,
  usedNewUnits,
} from './dietProblems'
import { CATALOG, counter, food } from './dietTestKit'
import { dietFileSchema } from './dietSchema'
import { unitKey } from './unitNames'

type Json = Record<string, unknown>

function draftOf(elementos: Json[], extra: Json = {}) {
  const file = dietFileSchema.parse({
    version: 1,
    semanas: 1,
    comidas: [
      { comida: 'almuerzo', semana: 1, dia: 'lunes', opciones: [{ nombre: 'A', elementos }] },
      { comida: 'cena', semana: 1, dia: 'lunes', opciones: [{ nombre: 'B', elementos }] },
    ],
    ...extra,
  })
  return buildImportDraft(file, CATALOG, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
}

describe('findProblems', () => {
  it('agrupa por nombre, ordena platos, alimentos y unidades', () => {
    const draft = draftOf([
      { plato: 'Misterio' },
      { alimento: 'Pechuga pavo', cantidad: 100 },
      { alimento: 'pechuga PAVO', cantidad: 50 },
      { alimento: 'Tomate', cantidad: 1, unidad: 'rodaja' },
    ])
    expect(findProblems(draft, CATALOG)).toEqual([
      { key: 'dish:misterio', kind: 'dish', name: 'Misterio' },
      { key: 'food:pechuga pavo', kind: 'food', name: 'Pechuga pavo' },
      { key: 'unit:rodaja:f-tomate', kind: 'unit', foodId: 'f-tomate', foodName: 'Tomate', unitName: 'rodaja' },
    ])
  })

  it('«Pechuga pollo» casa con «Pechuga de pollo» del catálogo', () => {
    const draft = draftOf([{ alimento: 'Pechuga pollo', cantidad: 100 }])
    expect(findProblems(draft, CATALOG)).toEqual([])
  })

  it('no avisa de lo que se resuelve ni de platos nuevos sin uso', () => {
    const recipe = { nombre: 'Sin uso', ingredientes: [{ alimento: 'Coco raro', papel: 'proteina_principal' }] }
    const draft = draftOf([{ alimento: 'Tomate', cantidad: 1, unidad: 'ud' }], { platos_nuevos: [recipe] })
    expect(findProblems(draft, CATALOG)).toEqual([])
  })

  it('avisa de los ingredientes sin resolver de un plato nuevo usado', () => {
    const recipe = {
      nombre: 'Guiso',
      ingredientes: [
        { alimento: 'Coco raro', papel: 'proteina_principal' },
        { alimento: 'Tomate', papel: 'basico', cantidad: 1, unidad: 'rodaja' },
      ],
    }
    const draft = draftOf([{ plato: 'Guiso' }], { platos_nuevos: [recipe] })
    expect(findProblems(draft, CATALOG).map((problem) => problem.key)).toEqual(['food:coco raro', 'unit:rodaja:f-tomate'])
  })
})

describe('resolve*', () => {
  it('resuelve un plato y lo marca como reutilizado, sin mutar', () => {
    const draft = draftOf([{ plato: 'Misterio' }])
    const before = structuredClone(draft)
    const next = resolveDish(draft, 'misterio', 'd-lentejas')
    expect(draft).toEqual(before)
    expect(next.reusedDishIds).toEqual(['d-lentejas'])
    expect(findProblems(next, CATALOG)).toEqual([])
    expect(isDishInUse(next, 'd-lentejas')).toBe(true)
    expect(isDishInUse(draft, 'd-lentejas')).toBe(false)
  })

  it('arregla las tres apariciones de un alimento y deja el problema de unidad si no existe', () => {
    const draft = draftOf([{ alimento: 'Pollo troceado', cantidad: 1, unidad: 'rodaja' }, { alimento: 'Pollo troceado', cantidad: 2 }])
    const before = structuredClone(draft)
    const next = resolveFood(draft, 'Pollo troceado', 'f-pollo', CATALOG)
    expect(draft).toEqual(before)
    const kinds = next.slots.flatMap((slot) => slot.options[0].items.map((item) => item.target.kind))
    expect(kinds).toEqual(['food', 'food', 'food', 'food'])
    expect(findProblems(next, CATALOG).map((problem) => problem.key)).toEqual(['unit:rodaja:f-pollo'])
  })

  it('resuelve una unidad a gramos o a una unidad del alimento', () => {
    const draft = resolveFood(draftOf([{ alimento: 'Pan raro', cantidad: 1, unidad: 'rebanada' }]), 'Pan raro', 'f-pan', CATALOG)
    const grams = resolveUnit(draft, 'f-pan', 'rebanada', null, CATALOG)
    expect(grams.slots[0].options[0].items[0].unitName).toBeNull()
    expect(findProblems(grams, CATALOG)).toEqual([])
    const unit = resolveUnit(draft, 'f-pan', 'rebanada', 'u-mini', CATALOG)
    expect(unit.slots[0].options[0].items[0].unitName).toBe('mini bocadillo')
    expect(findProblems(unit, CATALOG)).toEqual([])
  })

  it('resuelve los ingredientes de un plato nuevo, con su unidad si el alimento elegido la tiene', () => {
    const recipe = {
      nombre: 'Guiso',
      ingredientes: [
        { alimento: 'Pan raro', papel: 'basico', cantidad: 1, unidad: 'mini bocadillo' },
        { alimento: 'Tomate raro', papel: 'basico', cantidad: 1, unidad: 'rodaja' },
      ],
    }
    const draft = draftOf([{ plato: 'Guiso' }], { platos_nuevos: [recipe] })
    const bread = resolveFood(draft, 'Pan raro', 'f-pan', CATALOG)
    const [first] = bread.newDishes[0].draft.ingredients
    expect(first).toMatchObject({ foodId: 'f-pan', unitId: 'u-mini' })
    expect(bread.newDishes[0].sources[first.key]).toBeUndefined()

    const tomato = resolveFood(bread, 'Tomate raro', 'f-tomate', CATALOG)
    expect(findProblems(tomato, CATALOG).map((problem) => problem.key)).toEqual(['unit:rodaja:f-tomate'])
    const done = resolveUnit(tomato, 'f-tomate', 'rodaja', 'u-ud', CATALOG)
    expect(done.newDishes[0].draft.ingredients[1].unitId).toBe('u-ud')
    expect(findProblems(done, CATALOG)).toEqual([])
    expect(tomato.newDishes[0].draft.ingredients[1].unitId).toBe('')
  })
})

const NEW_FOOD = {
  nombre: 'Curry',
  tipo: 'otro',
  kcal: 300,
  proteina: 14,
  hidratos: 40,
  grasa: 14,
  tienda: 'otra',
  ubicacion: 'despensa',
  unidades: [
    { nombre: 'pizca', gramos: 1 },
    { nombre: 'cucharada', gramos: 10 },
  ],
}
const CURRY_DISH = {
  nombre: 'Guiso',
  ingredientes: [
    { alimento: 'Pechuga de pollo', papel: 'proteina_principal' },
    { alimento: 'Curry', papel: 'basico', cantidad: 1, unidad: 'cucharada' },
  ],
}

describe('replaceNewFood', () => {
  const base = () =>
    draftOf([{ plato: 'Guiso' }, { alimento: 'Curry', cantidad: 1, unidad: 'cucharada' }], {
      platos_nuevos: [CURRY_DISH],
      alimentos_nuevos: [NEW_FOOD],
    })

  it('al quitar una unidad que usa un plato nuevo la deja como aviso de unidad, sin mutar', () => {
    const draft = base()
    const before = structuredClone(draft)
    const food = draft.newFoods[0]
    expect(findProblems(draft, CATALOG)).toEqual([])
    const edited = { ...food, units: food.units.filter((unit) => unit.name !== 'cucharada') }
    const next = replaceNewFood(draft, edited, CATALOG)
    expect(draft).toEqual(before)
    const ingredient = next.newDishes[0].draft.ingredients[1]
    expect(ingredient.unitId).toBe('')
    expect(next.newDishes[0].sources[ingredient.key]).toEqual({ food: null, unit: 'cucharada' })
    expect(findProblems(next, CATALOG).map((problem) => problem.key)).toEqual([`unit:cucharada:${food.id}`])
  })

  it('el elemento de la dieta con esa unidad también sale como aviso', () => {
    const draft = base()
    const food = draft.newFoods[0]
    const next = replaceNewFood(draft, { ...food, units: [] }, CATALOG)
    expect(findProblems(next, CATALOG).map((problem) => problem.kind)).toEqual(['unit'])
    expect(next.slots[0].options[0].items[1].unitName).toBe('cucharada')
  })

  it('el aviso se resuelve con otra unidad', () => {
    const draft = base()
    const food = draft.newFoods[0]
    const pizca = food.units.find((unit) => unit.name === 'pizca')!
    const next = replaceNewFood(draft, { ...food, units: [pizca] }, CATALOG)
    const done = resolveUnit(next, food.id, 'cucharada', pizca.id ?? pizca.key, CATALOG)
    expect(done.newDishes[0].draft.ingredients[1].unitId).toBe(pizca.id)
    expect(done.slots[0].options[0].items[1].unitName).toBe('pizca')
    expect(findProblems(done, CATALOG)).toEqual([])
  })

  it('no toca nada si las unidades siguen', () => {
    const draft = base()
    const next = replaceNewFood(draft, { ...draft.newFoods[0], name: 'Curry fuerte' }, CATALOG)
    expect(next.newDishes).toEqual(draft.newDishes)
    expect(next.newFoods[0].name).toBe('Curry fuerte')
  })
})

describe('unitId colgando', () => {
  it('findProblems avisa de una unidad que el alimento ya no tiene aunque no haya origen', () => {
    const draft = draftOf([{ plato: 'Guiso' }], { platos_nuevos: [CURRY_DISH], alimentos_nuevos: [NEW_FOOD] })
    const food = draft.newFoods[0]
    const dangling = {
      ...draft,
      newDishes: draft.newDishes.map((dish) => ({
        ...dish,
        draft: {
          ...dish.draft,
          ingredients: dish.draft.ingredients.map((ingredient) =>
            ingredient.foodId === food.id ? { ...ingredient, unitId: 'ya-no-existe' } : ingredient,
          ),
        },
      })),
    }
    expect(findProblems(dangling, CATALOG)).toEqual([
      { key: `unit:${unitKey(UNKNOWN_UNIT)}:${food.id}`, kind: 'unit', foodId: food.id, foodName: 'Curry', unitName: UNKNOWN_UNIT },
    ])
    const fixed = resolveUnit(dangling, food.id, UNKNOWN_UNIT, null, CATALOG)
    expect(findProblems(fixed, CATALOG)).toEqual([])
  })
})

describe('lo que se guarda de verdad', () => {
  it('usedNewFoods deja solo los alimentos que usa la dieta o un plato usado', () => {
    const unused = { ...NEW_FOOD, nombre: 'Sin uso' }
    const draft = draftOf([{ plato: 'Guiso' }], { platos_nuevos: [CURRY_DISH], alimentos_nuevos: [NEW_FOOD, unused] })
    expect(usedNewFoods(draft).map((food) => food.name)).toEqual(['Curry'])
    const noDish = draftOf([{ alimento: 'Tomate' }], { platos_nuevos: [CURRY_DISH], alimentos_nuevos: [NEW_FOOD, unused] })
    expect(usedNewFoods(noDish)).toEqual([])
  })

  it('usedNewUnits deja solo las unidades nuevas que alguien usa', () => {
    const units = [
      { alimento: 'Tomate', nombre: 'rodaja', gramos: 20 },
      { alimento: 'Tomate', nombre: 'gajo', gramos: 15 },
    ]
    const draft = draftOf([{ alimento: 'Tomate', cantidad: 2, unidad: 'rodaja' }], { unidades_nuevas: units })
    expect(draft.newUnits).toHaveLength(2)
    expect(usedNewUnits(draft, CATALOG).map((unit) => unit.name)).toEqual(['rodaja'])
  })
})

describe('addUnit', () => {
  it('crea la unidad en un alimento del catálogo y resuelve elementos e ingredientes', () => {
    const recipe = { nombre: 'Guiso', ingredientes: [{ alimento: 'Tomate', papel: 'basico', cantidad: 2, unidad: 'puñado' }] }
    const draft = draftOf([{ alimento: 'Tomate', cantidad: 1, unidad: 'puñado' }, { plato: 'Guiso' }], { platos_nuevos: [recipe] })
    const next = addUnit(draft, CATALOG, 'f-tomate', 'puñado', 40, () => 'u-nueva')
    expect(findProblems(next, CATALOG)).toEqual([])
    expect(usedNewUnits(next, CATALOG)).toEqual([{ id: 'u-nueva', foodId: 'f-tomate', name: 'puñado', grams: 40 }])
    expect(next.newDishes[0].draft.ingredients[0].unitId).toBe('u-nueva')
    expect(draft.newUnits).toEqual([])
  })

  it('en un alimento nuevo la añade a sus unidades', () => {
    const draft = draftOf([{ alimento: 'Curry', cantidad: 1, unidad: 'pizca' }], { alimentos_nuevos: [NEW_FOOD] })
    const foodId = draft.newFoods[0].id
    const next = addUnit(draft, CATALOG, foodId, 'pizca', 1.5, () => 'u-nueva')
    expect(next.newUnits).toEqual([])
    expect(next.newFoods[0].units).toContainEqual({ key: 'u-nueva', id: 'u-nueva', name: 'pizca', grams: '1,5' })
    expect(findProblems(next, CATALOG)).toEqual([])
  })

  it('una unidad nueva sin gramos válidos cuenta como pendiente', () => {
    const draft = draftOf([{ alimento: 'Tomate', cantidad: 1, unidad: 'puñado' }])
    const added = addUnit(draft, CATALOG, 'f-tomate', 'puñado', 40)
    expect(invalidNewUnits(added, CATALOG)).toEqual([])
    expect(pendingCount(added, CATALOG)).toBe(0)
    for (const grams of [0, 0.04, 5001]) {
      const broken = { ...added, newUnits: [{ ...added.newUnits[0], grams }] }
      expect(invalidNewUnits(broken, CATALOG)).toHaveLength(1)
      expect(pendingCount(broken, CATALOG)).toBe(1)
    }
  })
})

describe('plurales y sinónimos de una unidad', () => {
  it('usan la que el alimento ya tiene, sin aviso ni unidad nueva', () => {
    const draft = draftOf([{ alimento: 'Tomate', cantidad: 2, unidad: 'unidades' }], {
      unidades_nuevas: [{ alimento: 'Tomate', nombre: 'uds', gramos: 99 }],
    })
    expect(findProblems(draft, CATALOG)).toEqual([])
    expect(draft.newUnits).toEqual([])
  })

  it('«puñado» y «puñados» son un solo aviso y se resuelven a la vez, también en un plato', () => {
    const recipe = { nombre: 'Guiso', ingredientes: [{ alimento: 'Tomate', papel: 'basico', cantidad: 2, unidad: 'puñados' }] }
    const draft = draftOf([{ alimento: 'Tomate', cantidad: 1, unidad: 'puñado' }, { plato: 'Guiso' }], { platos_nuevos: [recipe] })
    expect(findProblems(draft, CATALOG)).toHaveLength(1)
    const next = addUnit(draft, CATALOG, 'f-tomate', 'puñado', 40, () => 'u-nueva')
    expect(findProblems(next, CATALOG)).toEqual([])
    expect(next.newDishes[0].draft.ingredients[0].unitId).toBe('u-nueva')
  })
})

describe('dishReviewReason', () => {
  const dishWith = (ingredientes: Json[], extra: Json = {}) =>
    draftOf([{ plato: 'Guiso' }], { platos_nuevos: [{ nombre: 'Guiso', ingredientes, ...extra }] }).newDishes[0]

  it('dice qué falta: alimento, unidad o ingredientes', () => {
    expect(dishReviewReason(dishWith([{ alimento: 'Coco raro', papel: 'proteina_principal' }]))).toBe('Falta un alimento')
    expect(
      dishReviewReason(dishWith([{ alimento: 'Tomate', papel: 'basico', cantidad: 1, unidad: 'rodaja' }])),
    ).toBe('Falta una unidad')
    const empty = dishWith([{ alimento: 'Tomate', papel: 'basico' }])
    expect(dishReviewReason({ ...empty, draft: { ...empty.draft, ingredients: [] } })).toBe('Faltan los ingredientes')
  })

  it('«Revisa el plato» si el fallo no es de los ingredientes y null si está listo', () => {
    const ready = dishWith([{ alimento: 'Pechuga de pollo', papel: 'proteina_principal' }])
    expect(dishReviewReason(ready)).toBeNull()
    expect(dishReviewReason({ ...ready, draft: { ...ready.draft, fridgeDays: '40' } })).toBe('Revisa el plato')
  })
})

describe('createMissingFoods con genéricos', () => {
  const withFruit = { ...CATALOG, foods: [...CATALOG.foods, food('g-fruta', 'Fruta', [['u-pieza', 'pieza', 150]])] }
  const file = dietFileSchema.parse({
    version: 1,
    semanas: 1,
    comidas: [
      {
        comida: 'merienda',
        opciones: [
          {
            nombre: 'Fruta',
            elementos: [{ alimento: 'Fruta de temporada', cantidad: 1, unidad: 'pieza' }, { alimento: 'Manzana' }],
          },
        ],
      },
    ],
  })
  const draftFrom = (catalog: typeof CATALOG) =>
    createMissingFoods(buildImportDraft(file, catalog, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() }), catalog, counter('new'))

  it('un nombre de grupo va al genérico de la casa y no crea un alimento', () => {
    const draft = draftFrom(withFruit)
    expect(draft.slots[0].options[0].items[0].target).toEqual({ kind: 'food', id: 'g-fruta' })
    // El alimento concreto que falta sí se crea.
    expect(draft.newFoods.map((item) => item.name)).toEqual(['Manzana'])
    expect(findProblems(draft, withFruit)).toEqual([])
  })

  it('sin el genérico se crea como cualquier otro', () => {
    expect(draftFrom(CATALOG).newFoods.map((item) => item.name)).toEqual(['Fruta de temporada', 'Manzana'])
  })
})


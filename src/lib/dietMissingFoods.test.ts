import { describe, expect, it } from 'vitest'
import { buildImportDraft, unitsOfFood, type ImportDraft } from './dietImport'
import {
  createMissingFoods,
  defaultedFieldsHint,
  finalReplacementId,
  findProblems,
  foodsNeedingData,
  importFoods,
  pendingCount,
  replaceNewFood,
  resolveUnit,
  undoOtherFood,
  useOtherFood,
  usedNewFoods,
} from './dietProblems'
import { CATALOG, counter } from './dietTestKit'
import { dietFileSchema } from './dietSchema'

type Json = Record<string, unknown>

function build(elementos: Json[], extra: Json = {}): ImportDraft {
  const file = dietFileSchema.parse({
    version: 1,
    semanas: 1,
    comidas: [{ comida: 'almuerzo', semana: 1, dia: 'lunes', opciones: [{ nombre: 'A', elementos }] }],
    ...extra,
  })
  return buildImportDraft(file, CATALOG, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
}

function created(elementos: Json[], extra: Json = {}): ImportDraft {
  return createMissingFoods(build(elementos, extra), CATALOG, counter('n'))
}

const foodItems = (draft: ImportDraft) => draft.slots[0].options[0].items
const byName = (draft: ImportDraft, name: string) => draft.newFoods.find((food) => food.name === name)!

describe('createMissingFoods', () => {
  it('con un nombre, crea solo ese alimento (singular o plural) y deja el resto como problema', () => {
    const draft = createMissingFoods(
      build([{ alimento: 'Kéfir', cantidad: 100 }, { alimento: 'Quinoa', cantidad: 50 }]),
      CATALOG,
      counter('n'),
      'quinoas',
    )
    expect(draft.newFoods.map((food) => food.name)).toEqual(['Quinoa'])
    expect(findProblems(draft, CATALOG).map((problem) => problem.key)).toEqual(['food:kefir'])
  })

  it('crea un alimento nuevo por cada nombre sin resolver', () => {
    const draft = created([
      { alimento: 'Kéfir', cantidad: 100 },
      { alimento: 'Quinoa', cantidad: 50 },
      { alimento: 'kefir', cantidad: 20 },
    ])
    expect(draft.newFoods.map((food) => [food.name, food.origin, food.replacement])).toEqual([
      ['Kéfir', 'missing', null],
      ['Quinoa', 'missing', null],
    ])
    expect(findProblems(draft, CATALOG)).toEqual([])
    expect(foodItems(draft).every((item) => item.target.kind === 'food')).toBe(true)
  })

  it('deduce la categoría del papel en un plato nuevo usado', () => {
    const recipe = {
      nombre: 'Guiso',
      ingredientes: [
        { alimento: 'Ternera rara', papel: 'proteina_principal' },
        { alimento: 'Boniato raro', papel: 'hidrato_principal' },
        { alimento: 'Pimentón raro', papel: 'basico', cantidad: 1 },
      ],
    }
    const draft = created([{ plato: 'Guiso' }], { platos_nuevos: [recipe] })
    expect(byName(draft, 'Ternera rara').category).toBe('protein')
    expect(byName(draft, 'Boniato raro').category).toBe('carb')
    expect(byName(draft, 'Pimentón raro')).toMatchObject({ category: 'other', isStaple: true })
    expect(findProblems(draft, CATALOG)).toEqual([])
  })

  it('crea las unidades usadas con los gramos vacíos y deja resuelto el elemento', () => {
    const draft = created([{ alimento: 'Torta', cantidad: 2, unidad: 'tostada' }])
    const food = byName(draft, 'Torta')
    expect(food.units.map((unit) => [unit.name, unit.grams])).toEqual([['tostada', '']])
    expect(findProblems(draft, CATALOG)).toEqual([])
    expect(unitsOfFood(draft, CATALOG, food.id).map((unit) => unit.name)).toEqual(['tostada'])
  })

  it('deja como problema el elemento con el nombre vacío', () => {
    const base = build([{ alimento: 'x', cantidad: 5 }])
    const slots = base.slots.map((slot) => ({
      ...slot,
      options: slot.options.map((option) => ({
        ...option,
        items: option.items.map((item) => ({ ...item, target: { kind: 'missingFood' as const, name: '' } })),
      })),
    }))
    const draft = createMissingFoods({ ...base, slots }, CATALOG, counter('n'))
    expect(draft.newFoods).toEqual([])
    expect(findProblems(draft, CATALOG)).toHaveLength(1)
  })

  it('es idempotente', () => {
    const once = created([{ alimento: 'Kéfir', cantidad: 100 }])
    expect(createMissingFoods(once, CATALOG, counter('z'))).toEqual(once)
  })
})

describe('finalReplacementId / defaultedFieldsHint', () => {
  it('sigue la cadena hasta el destino final', () => {
    const draft = created([{ alimento: 'Kéfir', cantidad: 1 }, { alimento: 'Quinoa', cantidad: 1 }])
    const [a, b] = draft.newFoods
    expect(finalReplacementId(draft.newFoods, a)).toBeNull()
    const aToB = useOtherFood(draft, a.id, b.id, CATALOG)
    expect(finalReplacementId(aToB.newFoods, aToB.newFoods[0])).toBe(b.id)
    const bToC = useOtherFood(aToB, b.id, 'f-tomate', CATALOG)
    expect(finalReplacementId(bToC.newFoods, bToC.newFoods[0])).toBe('f-tomate')
  })

  it('la pista nombra el tipo solo si no se dedujo', () => {
    const draft = created([{ plato: 'Guiso' }, { alimento: 'Kéfir', cantidad: 1 }], {
      platos_nuevos: [{ nombre: 'Guiso', ingredientes: [{ alimento: 'Ternera rara', papel: 'proteina_principal' }] }],
    })
    expect(defaultedFieldsHint(byName(draft, 'Kéfir'))).toBe('Comprueba el tipo, la tienda y la ubicación: los hemos puesto por defecto.')
    expect(defaultedFieldsHint(byName(draft, 'Ternera rara'))).toBe('Comprueba la tienda y la ubicación: los hemos puesto por defecto.')
    expect(defaultedFieldsHint({ ...byName(draft, 'Kéfir'), origin: 'ai' })).toBeNull()
  })
})

describe('foodsNeedingData / pendingCount', () => {
  it('cuenta alimentos sin datos y problemas de platos', () => {
    const draft = created([{ alimento: 'Kéfir', cantidad: 100 }, { plato: 'Misterio' }])
    expect(foodsNeedingData(draft).map((food) => food.name)).toEqual(['Kéfir'])
    expect(pendingCount(draft, CATALOG)).toBe(2)
  })

  it('un alimento con datos válidos no cuenta', () => {
    const draft = created([{ alimento: 'Kéfir', cantidad: 100 }])
    const food = byName(draft, 'Kéfir')
    const done = replaceNewFood(draft, { ...food, kcal: '61', protein: '3', carbs: '4', fat: '3' }, CATALOG)
    expect(pendingCount(done, CATALOG)).toBe(0)
  })
})

describe('useOtherFood / undoOtherFood', () => {
  const unitRecipe = {
    nombre: 'Tostas',
    ingredientes: [{ alimento: 'Torta', papel: 'basico', cantidad: 2, unidad: 'tostada' }],
  }

  it('mueve las referencias a un alimento del catálogo y no guarda el reemplazado', () => {
    const draft = created([{ alimento: 'Huevos raros', cantidad: 2 }])
    const food = byName(draft, 'Huevos raros')
    const next = useOtherFood(draft, food.id, 'f-tomate', CATALOG)
    expect(foodItems(next)[0].target).toEqual({ kind: 'food', id: 'f-tomate' })
    expect(byName(next, 'Huevos raros').replacement).toMatchObject({ foodId: 'f-tomate' })
    expect(usedNewFoods(next)).toEqual([])
    expect(importFoods(next).map((item) => item.name)).toEqual(['Huevos raros'])
  })

  it('una unidad que el destino no tiene vuelve como problema de unidad', () => {
    const draft = created([{ plato: 'Tostas' }], { platos_nuevos: [unitRecipe] })
    const food = byName(draft, 'Torta')
    const next = useOtherFood(draft, food.id, 'f-arroz', CATALOG)
    const ingredient = next.newDishes[0].draft.ingredients[0]
    expect(ingredient).toMatchObject({ foodId: 'f-arroz', unitId: '' })
    expect(next.newDishes[0].sources[ingredient.key]).toEqual({ food: null, unit: 'tostada' })
    expect(findProblems(next, CATALOG).map((problem) => problem.kind)).toEqual(['unit'])
  })

  it('usa la unidad del destino si tiene una con el mismo nombre', () => {
    const draft = created([{ plato: 'Tostas' }], { platos_nuevos: [{ ...unitRecipe, ingredientes: [{ alimento: 'Torta', papel: 'basico', cantidad: 1, unidad: 'ud' }] }] })
    const next = useOtherFood(draft, byName(draft, 'Torta').id, 'f-tomate', CATALOG)
    expect(next.newDishes[0].draft.ingredients[0]).toMatchObject({ foodId: 'f-tomate', unitId: 'u-ud' })
    expect(findProblems(next, CATALOG)).toEqual([])
  })

  it('deshacer deja el borrador como estaba', () => {
    const draft = created([{ plato: 'Tostas' }, { alimento: 'Torta', cantidad: 1, unidad: 'tostada' }], {
      platos_nuevos: [unitRecipe],
    })
    const food = byName(draft, 'Torta')
    const moved = useOtherFood(draft, food.id, 'f-arroz', CATALOG)
    expect(undoOtherFood(moved, food.id, CATALOG)).toEqual(draft)
  })

  it('deshacer devuelve la unidad original aunque en el destino se resolviera a gramos', () => {
    const draft = created([{ plato: 'Tostas' }, { alimento: 'Torta', cantidad: 1, unidad: 'tostada' }], {
      platos_nuevos: [unitRecipe],
    })
    const food = byName(draft, 'Torta')
    const moved = useOtherFood(draft, food.id, 'f-arroz', CATALOG)
    const asGrams = resolveUnit(moved, 'f-arroz', 'tostada', null, CATALOG)
    expect(foodItems(asGrams).find((item) => item.target.kind === 'food')?.unitName).toBeNull()
    const undone = undoOtherFood(asGrams, food.id, CATALOG)
    expect(foodItems(undone).find((item) => item.target.kind === 'food')?.unitName).toBe('tostada')
    expect(undone.newDishes[0].draft.ingredients[0].unitId).toBe(draft.newDishes[0].draft.ingredients[0].unitId)
    expect(findProblems(undone, CATALOG)).toEqual([])
    expect(undone).toEqual(draft)
  })

  it('deshacer no se lleva lo que ya no está en el alimento sustituto', () => {
    const draft = created([{ alimento: 'Kéfir', cantidad: 1 }, { alimento: 'Kéfir', cantidad: 2 }])
    const food = byName(draft, 'Kéfir')
    const moved = useOtherFood(draft, food.id, 'f-tomate', CATALOG)
    const elsewhere = {
      ...moved,
      slots: moved.slots.map((slot) => ({
        ...slot,
        options: slot.options.map((option) => ({
          ...option,
          items: option.items.map((item, index) => (index === 0 ? { ...item, target: { kind: 'food' as const, id: 'f-arroz' } } : item)),
        })),
      })),
    }
    const undone = undoOtherFood(elsewhere, food.id, CATALOG)
    expect(foodItems(undone).map((item) => item.target)).toEqual([
      { kind: 'food', id: 'f-arroz' },
      { kind: 'food', id: food.id },
    ])
  })

  it('rechaza destino igual, reemplazado o inexistente', () => {
    const draft = created([{ alimento: 'Kéfir', cantidad: 1 }, { alimento: 'Quinoa', cantidad: 1 }])
    const [a, b] = draft.newFoods
    expect(useOtherFood(draft, a.id, a.id, CATALOG)).toBe(draft)
    expect(useOtherFood(draft, a.id, 'no-existe', CATALOG)).toBe(draft)
    const replaced = useOtherFood(draft, a.id, 'f-tomate', CATALOG)
    expect(useOtherFood(replaced, b.id, a.id, CATALOG)).toBe(replaced)
  })

  it('cadena A→B→C: deshacer B y luego A no deja referencias colgando', () => {
    const draft = created([{ alimento: 'Kéfir', cantidad: 1 }, { alimento: 'Quinoa', cantidad: 1 }])
    const [a, b] = draft.newFoods
    const aToB = useOtherFood(draft, a.id, b.id, CATALOG)
    expect(foodItems(aToB).map((item) => item.target)).toEqual([
      { kind: 'food', id: b.id },
      { kind: 'food', id: b.id },
    ])
    const bToC = useOtherFood(aToB, b.id, 'f-tomate', CATALOG)
    expect(foodItems(bToC).every((item) => item.target.kind === 'food' && item.target.id === 'f-tomate')).toBe(true)
    const undoB = undoOtherFood(bToC, b.id, CATALOG)
    expect(foodItems(undoB).map((item) => item.target)).toEqual([
      { kind: 'food', id: b.id },
      { kind: 'food', id: b.id },
    ])
    const undoA = undoOtherFood(undoB, a.id, CATALOG)
    expect(foodItems(undoA).map((item) => item.target)).toEqual([
      { kind: 'food', id: a.id },
      { kind: 'food', id: b.id },
    ])
    expect(undoA.newFoods.every((food) => food.replacement === null)).toBe(true)
  })

  it('deshacer A con B ya reemplazado lleva sus referencias a A', () => {
    const draft = created([{ alimento: 'Kéfir', cantidad: 1 }, { alimento: 'Quinoa', cantidad: 1 }])
    const [a, b] = draft.newFoods
    const bToC = useOtherFood(useOtherFood(draft, a.id, b.id, CATALOG), b.id, 'f-tomate', CATALOG)
    const undoA = undoOtherFood(bToC, a.id, CATALOG)
    expect(foodItems(undoA).map((item) => item.target)).toEqual([
      { kind: 'food', id: a.id },
      { kind: 'food', id: 'f-tomate' },
    ])
    // Deshacer B ya no le quita lo que se devolvió a A.
    const undoB = undoOtherFood(undoA, b.id, CATALOG)
    expect(foodItems(undoB).map((item) => item.target)).toEqual([
      { kind: 'food', id: a.id },
      { kind: 'food', id: b.id },
    ])
  })

  it('replaceNewFood conserva origen y reemplazo', () => {
    const draft = created([{ alimento: 'Kéfir', cantidad: 1 }])
    const food = byName(draft, 'Kéfir')
    const moved = useOtherFood(draft, food.id, 'f-tomate', CATALOG)
    const edited = replaceNewFood(moved, { ...byName(moved, 'Kéfir'), kcal: '10' }, CATALOG)
    expect(byName(edited, 'Kéfir')).toMatchObject({ origin: 'missing', kcal: '10', replacement: { foodId: 'f-tomate' } })
  })
})

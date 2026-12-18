import { describe, expect, it } from 'vitest'
import { allFoods, buildImportDraft, type ImportDraft } from './dietImport'
import { createMissingDishes, finalReplacementDishId, importDishes, undoOtherDish, useOtherDish } from './dietMissingDishes'
import { toImportPayload } from './dietPayload'
import { dishReviewReason, dishesNeedingData, findProblems, pendingCount, resolveFood } from './dietProblems'
import { CATALOG, counter, food } from './dietTestKit'
import { dietFileSchema } from './dietSchema'

type Json = Record<string, unknown>

function build(elementos: Json[], extra: Json = {}, catalog = CATALOG): ImportDraft {
  const file = dietFileSchema.parse({
    version: 1,
    semanas: 1,
    comidas: [{ comida: 'almuerzo', semana: 1, dia: 'lunes', opciones: [{ nombre: 'A', elementos }] }],
    ...extra,
  })
  return buildImportDraft(file, catalog, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
}

const created = (elementos: Json[], extra: Json = {}) => createMissingDishes(build(elementos, extra), CATALOG, counter('n'))
const items = (draft: ImportDraft) => draft.slots[0].options[0].items
const named = (draft: ImportDraft, name: string) => draft.newDishes.find((dish) => dish.draft.name === name)!
const targetIds = (draft: ImportDraft) => items(draft).map((item) => (item.target.kind === 'dish' ? item.target.id : ''))

describe('createMissingDishes', () => {
  it('con un nombre, crea solo ese plato y deja el resto como problema', () => {
    const base = build([{ plato: 'Revuelto de setas' }, { plato: 'Misterio' }])
    const draft = createMissingDishes(base, CATALOG, counter('n'), 'revuelto DE setas')
    expect(draft.newDishes.map((dish) => dish.draft.name)).toEqual(['Revuelto de setas'])
    expect(findProblems(draft, CATALOG).map((problem) => problem.key)).toEqual(['dish:misterio'])
  })

  it('crea un plato por nombre aunque salga en dos elementos', () => {
    const draft = created([{ plato: 'Revuelto de setas' }, { plato: 'revuelto de setas' }])
    expect(draft.newDishes).toHaveLength(1)
    expect(draft.newDishes[0]).toMatchObject({ origin: 'missing', replacement: null, sources: {} })
    expect(draft.newDishes[0].draft.ingredients).toEqual([])
    expect(targetIds(draft)).toEqual([draft.newDishes[0].draft.id, draft.newDishes[0].draft.id])
    expect(findProblems(draft, CATALOG)).toEqual([])
  })

  it('deja como problema el elemento con el nombre vacío y es idempotente', () => {
    const base = build([{ plato: 'x' }])
    const slots = base.slots.map((slot) => ({
      ...slot,
      options: slot.options.map((option) => ({
        ...option,
        items: option.items.map((item) => ({ ...item, target: { kind: 'missingDish' as const, name: '' } })),
      })),
    }))
    const draft = createMissingDishes({ ...base, slots }, CATALOG, counter('n'))
    expect(draft.newDishes).toEqual([])
    expect(findProblems(draft, CATALOG)).toHaveLength(1)
    const once = created([{ plato: 'Misterio' }])
    expect(createMissingDishes(once, CATALOG, counter('z'))).toEqual(once)
  })
})

describe('pendingCount con platos', () => {
  it('un plato vacío cuenta una vez y avisa de que faltan los ingredientes', () => {
    const draft = created([{ plato: 'Misterio' }])
    expect(dishesNeedingData(draft)).toHaveLength(1)
    expect(pendingCount(draft, CATALOG)).toBe(1)
    expect(dishReviewReason(draft.newDishes[0])).toBe('Faltan los ingredientes')
  })

  it('no cuenta dos veces un plato con un alimento pendiente', () => {
    const recipe = { nombre: 'Guiso', ingredientes: [{ alimento: 'Rarísimo', papel: 'proteina_principal' }] }
    const draft = created([{ plato: 'Guiso' }], { platos_nuevos: [recipe] })
    expect(findProblems(draft, CATALOG)).toHaveLength(1)
    expect(dishesNeedingData(draft)).toEqual([])
    expect(pendingCount(draft, CATALOG)).toBe(1)
  })
})

describe('useOtherDish / undoOtherDish', () => {
  const two = () => created([{ plato: 'Revuelto A' }, { plato: 'Revuelto B' }, { plato: 'Revuelto A' }])

  it('mueve los elementos al plato elegido, el sustituido no se guarda y deshacer los devuelve', () => {
    const draft = two()
    const a = named(draft, 'Revuelto A')
    const moved = useOtherDish(draft, a.draft.id, 'd-lentejas', CATALOG)
    expect(targetIds(moved).filter((id) => id === 'd-lentejas')).toHaveLength(2)
    expect(moved.reusedDishIds).toContain('d-lentejas')
    expect(importDishes(moved).map((dish) => dish.draft.name)).toContain('Revuelto A')
    expect(dishesNeedingData(moved).map((dish) => dish.draft.name)).toEqual(['Revuelto B'])
    expect(pendingCount(moved, CATALOG)).toBe(1)

    const undone = undoOtherDish(moved, a.draft.id)
    expect(targetIds(undone)).toEqual(targetIds(draft))
    expect(named(undone, 'Revuelto A').replacement).toBeNull()
  })

  it('rechaza destinos inválidos', () => {
    const draft = two()
    const a = named(draft, 'Revuelto A')
    expect(useOtherDish(draft, a.draft.id, a.draft.id, CATALOG)).toBe(draft)
    expect(useOtherDish(draft, a.draft.id, 'no-existe', CATALOG)).toBe(draft)
  })

  it('cadena A→B→C y deshacer A deja C sin las claves de A', () => {
    const draft = two()
    const a = named(draft, 'Revuelto A')
    const b = named(draft, 'Revuelto B')
    const aKeys = items(draft)
      .filter((item) => item.target.kind === 'dish' && item.target.id === a.draft.id)
      .map((item) => item.key)
    const aToB = useOtherDish(draft, a.draft.id, b.draft.id, CATALOG)
    expect(finalReplacementDishId(aToB.newDishes, named(aToB, 'Revuelto A'))).toBe(b.draft.id)
    const bToC = useOtherDish(aToB, b.draft.id, 'd-lentejas', CATALOG)
    expect(finalReplacementDishId(bToC.newDishes, named(bToC, 'Revuelto A'))).toBe('d-lentejas')

    const undoneA = undoOtherDish(bToC, a.draft.id)
    for (const item of items(undoneA)) {
      if (aKeys.includes(item.key)) expect(item.target).toEqual({ kind: 'dish', id: a.draft.id })
    }
    expect(named(undoneA, 'Revuelto B').replacement?.itemKeys.some((key) => aKeys.includes(key))).toBe(false)
  })
})

describe('payload, alimentos nuevos y rango', () => {
  it('el plato sustituido no entra en el payload', () => {
    const draft = created([{ plato: 'Revuelto A' }])
    const moved = useOtherDish(draft, named(draft, 'Revuelto A').draft.id, 'd-lentejas', CATALOG)
    const payload = toImportPayload(moved, CATALOG, [])
    expect(payload.error).toBeNull()
    expect(JSON.stringify(payload.data)).not.toContain('Revuelto A')
  })

  it('allFoods da portionUnitId a un alimento nuevo con unidad de ración', () => {
    const draft = created([{ plato: 'Misterio' }])
    const withFood: ImportDraft = {
      ...draft,
      newFoods: [
        {
          id: 'nf',
          name: 'Huevo raro',
          category: 'protein',
          kcal: '140',
          protein: '12',
          carbs: '1',
          fat: '10',
          store: 'mercadona',
          location: 'fridge',
          isStaple: false,
          keeping: 'freezes',
          stockMode: 'weighed',
          maxServingG: '',
          mainKind: '',
          openDays: '',
          thawNeeded: true,
          openedLocation: '',
          portionStepG: '',
          portionUnit: 'huevo',
          purchaseStepG: '',
          purchaseUnit: 'huevo',
          mercadonaProduct: null,
          units: [{ key: 'u', id: 'u-nf', name: 'Huevo', grams: '60' }],
          origin: 'manual',
          replacement: null,
        },
      ],
    }
    const found = allFoods(withFood, CATALOG).find((item) => item.id === 'nf')
    expect(found).toMatchObject({ portionUnitId: 'u-nf', purchaseUnitId: 'u-nf' })
  })

  it('un principal «Huevo» de 120–180 g de la IA se escribe en 2–3 huevos', () => {
    const catalog = { ...CATALOG, foods: [{ ...food('f-huevo', 'Huevo', [['u-h', 'huevo', 60]]), portionUnitId: 'u-h' }] }
    const recipe = {
      nombre: 'Tortilla',
      ingredientes: [{ alimento: 'Huevo', papel: 'proteina_principal', racion_min_g: 120, racion_max_g: 180 }],
    }
    const draft = build([{ plato: 'Tortilla' }], { platos_nuevos: [recipe] }, catalog)
    const ingredient = draft.newDishes[0].draft.ingredients[0]
    expect([ingredient.minG, ingredient.maxG, ingredient.rangeUnit?.name]).toEqual(['2', '3', 'huevo'])
  })

  it('resolver un alimento conserva origin y replacement de los platos nuevos', () => {
    const recipe = { nombre: 'Guiso', ingredientes: [{ alimento: 'Rarísimo', papel: 'proteina_principal' }] }
    const draft = created([{ plato: 'Guiso' }], { platos_nuevos: [recipe] })
    const next = resolveFood(draft, 'Rarísimo', 'f-pollo', CATALOG)
    expect(next.newDishes[0]).toMatchObject({ origin: 'ai', replacement: null })
  })
})

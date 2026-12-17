import { describe, expect, it } from 'vitest'
import { buildImportDraft, type Catalog, type ImportDraft } from './dietImport'
import { createMissingDishes } from './dietMissingDishes'
import { reuseLookalikeDishes } from './dietDishLookalikes'
import { CATALOG, counter, dish } from './dietTestKit'
import { dietFileSchema } from './dietSchema'
import type { Dish, DishIngredient } from './dishes'

function ingredient(foodId: string): DishIngredient {
  return {
    id: `i-${foodId}`,
    foodId,
    foodName: foodId,
    role: 'peripheral',
    amount: null,
    unitId: null,
    unitName: null,
    unitGrams: null,
    basis: null,
    countsKcal: true,
    share: 100,
    minG: null,
    maxG: null,
  } as unknown as DishIngredient
}

const withIngredients = (base: Dish, foodIds: string[]): Dish => ({ ...base, ingredients: foodIds.map(ingredient) })

function catalogWith(...names: Array<[string, string, string[]?]>): Catalog {
  return { ...CATALOG, dishes: names.map(([id, name, foods = []]) => withIngredients(dish(id, name), foods)) }
}

function draftWith(plato: string, catalog: Catalog): ImportDraft {
  const file = dietFileSchema.parse({
    version: 1,
    semanas: 1,
    comidas: [{ comida: 'almuerzo', semana: 1, dia: 'lunes', opciones: [{ nombre: 'A', elementos: [{ plato }] }] }],
  })
  const built = buildImportDraft(file, catalog, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
  return createMissingDishes(built, catalog, counter('n'))
}

const targets = (draft: ImportDraft) =>
  draft.slots[0].options[0].items.map((item) => (item.target.kind === 'dish' ? item.target.id : item.target.kind))

describe('reuseLookalikeDishes', () => {
  it('reutiliza el plato de la biblioteca cuando solo cambian palabras de relleno («a la plancha»)', () => {
    const catalog = catalogWith(['d-merluza', 'Merluza con calabacín, pimiento y cebolla'])
    const draft = reuseLookalikeDishes(draftWith('Merluza a la plancha con calabacín, pimiento y cebolla', catalog), catalog)
    expect(targets(draft)).toEqual(['d-merluza'])
    expect(draft.reusedDishIds).toEqual(['d-merluza'])
    expect(draft.newDishes[0].replacement?.dishId).toBe('d-merluza')
  })

  it('reutiliza el plato aunque cambie el orden de los ingredientes', () => {
    const catalog = catalogWith(['d-ens', 'Ensalada de canónigos con queso fresco, zanahoria y remolacha'])
    const draft = reuseLookalikeDishes(draftWith('Ensalada de canónigos con zanahoria, remolacha y queso fresco', catalog), catalog)
    expect(targets(draft)).toEqual(['d-ens'])
  })

  it('«integral» tampoco distingue un plato de otro', () => {
    const catalog = catalogWith(['d-tostada', 'Tostada con tomate y pavo'])
    const draft = reuseLookalikeDishes(draftWith('Tostada integral con pavo y tomate', catalog), catalog)
    expect(targets(draft)).toEqual(['d-tostada'])
  })

  it('no confunde platos distintos cuyo nombre contiene al otro', () => {
    const catalog = catalogWith(['d-atun', 'Picadillo de tomate con atún'])
    const draft = reuseLookalikeDishes(draftWith('Picadillo de tomate con atún y burrata', catalog), catalog)
    expect(targets(draft)).toEqual([draft.newDishes[0].draft.id])
    expect(draft.newDishes[0].replacement).toBeNull()
  })

  it('con los mismos ingredientes, un nombre más largo que contiene al de la biblioteca es el mismo plato', () => {
    const catalog = catalogWith(['d-faji', 'Faji-pizza integral', ['f-atun', 'f-tomate']])
    const base = draftWith('Faji-pizza integral con tomate, atún, mozzarella y orégano', catalog)
    const withRecipe: ImportDraft = {
      ...base,
      newDishes: base.newDishes.map((d) => ({
        ...d,
        draft: { ...d.draft, ingredients: [{ foodId: 'f-tomate' }, { foodId: 'f-atun' }] as never },
      })),
    }
    expect(targets(reuseLookalikeDishes(withRecipe, catalog))).toEqual(['d-faji'])
  })

  it('con ingredientes distintos el nombre más largo sigue siendo un plato nuevo', () => {
    const catalog = catalogWith(['d-faji', 'Faji-pizza integral', ['f-atun']])
    const base = draftWith('Faji-pizza integral con kebab', catalog)
    const withRecipe: ImportDraft = {
      ...base,
      newDishes: base.newDishes.map((d) => ({ ...d, draft: { ...d.draft, ingredients: [{ foodId: 'f-kebab' }] as never } })),
    }
    expect(reuseLookalikeDishes(withRecipe, catalog).newDishes[0].replacement).toBeNull()
  })

  it('es idempotente y no toca lo que ya se cambió por otro', () => {
    const catalog = catalogWith(['d-merluza', 'Merluza con calabacín'])
    const once = reuseLookalikeDishes(draftWith('Merluza a la plancha con calabacín', catalog), catalog)
    expect(reuseLookalikeDishes(once, catalog)).toEqual(once)
  })
})

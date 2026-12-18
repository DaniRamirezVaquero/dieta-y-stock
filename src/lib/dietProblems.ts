import {
  findUnit,
  unitsOfFood,
  type Catalog,
  type ImportDraft,
  type FoodReplacement,
  type IngredientSource,
  type ItemDraft,
  type NewDish,
  type NewFood,
  type NewUnit,
  type Target,
} from '@/lib/dietImport'
import { validateDishDraft } from '@/lib/dishes'
import { emptyFoodDraft, UNIT_GRAMS_MAX, validateFoodDraft, type FoodDraft } from '@/lib/foods'
import { foodKey } from '@/lib/foodNames'
import { genericFor, groupOf, isGroupWord } from '@/lib/genericFoods'
import { formatNumber } from '@/lib/nutrition'
import { normalizeSearch } from '@/lib/text'
import { sameUnit, unitKey } from '@/lib/unitNames'

export type Problem =
  | { key: string; kind: 'dish'; name: string } // elemento con plato desconocido
  | { key: string; kind: 'food'; name: string } // elemento o ingrediente con alimento desconocido
  | { key: string; kind: 'unit'; foodId: string; foodName: string; unitName: string } // unidad que ese alimento no tiene

const sameName = (a: string, b: string) => normalizeSearch(a) === normalizeSearch(b)
// Solo para alimentos: ignora plurales, artículos y signos.
const sameFood = (a: string, b: string) => foodKey(a) === foodKey(b)

export function isDishInUse(draft: ImportDraft, dishId: string): boolean {
  return draft.slots.some((slot) =>
    slot.options.some((option) => option.items.some((item) => item.target.kind === 'dish' && item.target.id === dishId)),
  )
}

// Los platos nuevos que ningún elemento usa se descartan al guardar: sus avisos no cuentan.
export const usedNewDishes = (draft: ImportDraft) => draft.newDishes.filter((dish) => isDishInUse(draft, dish.draft.id))

const allItems = (draft: ImportDraft): ItemDraft[] =>
  draft.slots.flatMap((slot) => slot.options.flatMap((option) => option.items))

// Nombre con el que se muestra una unidad cuya referencia se ha perdido y de la que no queda el original.
export const UNKNOWN_UNIT = 'sin nombre'

// Alimentos nuevos que la dieta usa (directamente o desde un plato nuevo usado): solo esos se guardan.
export function usedNewFoods(draft: ImportDraft): NewFood[] {
  const used = new Set<string>()
  for (const item of allItems(draft)) if (item.target.kind === 'food') used.add(item.target.id)
  for (const dish of usedNewDishes(draft)) for (const ingredient of dish.draft.ingredients) used.add(ingredient.foodId)
  return draft.newFoods.filter((food) => used.has(food.id))
}

// Unidades nuevas de alimentos del catálogo que la dieta usa en un elemento o en un ingrediente de un plato usado.
export function usedNewUnits(draft: ImportDraft, catalog: Catalog): NewUnit[] {
  const used = new Set<string>()
  for (const item of allItems(draft)) {
    if (item.target.kind !== 'food' || item.unitName === null) continue
    const unit = findUnit(unitsOfFood(draft, catalog, item.target.id), item.unitName)
    if (unit?.kind === 'unit') used.add(unit.id)
  }
  for (const dish of usedNewDishes(draft)) for (const ingredient of dish.draft.ingredients) used.add(ingredient.unitId)
  return draft.newUnits.filter((unit) => used.has(unit.id))
}

function foodName(draft: ImportDraft, catalog: Catalog, foodId: string): string {
  return (
    catalog.foods.find((food) => food.id === foodId)?.name ?? draft.newFoods.find((food) => food.id === foodId)?.name ?? ''
  )
}

// Un problema por nombre, no por aparición. Orden: platos, alimentos, unidades.
export function findProblems(draft: ImportDraft, catalog: Catalog): Problem[] {
  const dishes = new Map<string, Problem>()
  const foods = new Map<string, Problem>()
  const units = new Map<string, Problem>()

  const addFood = (name: string) => {
    const key = `food:${foodKey(name)}`
    if (!foods.has(key)) foods.set(key, { key, kind: 'food', name })
  }
  const addUnit = (foodId: string, unitName: string) => {
    const key = `unit:${unitKey(unitName)}:${foodId}`
    if (!units.has(key)) units.set(key, { key, kind: 'unit', foodId, foodName: foodName(draft, catalog, foodId), unitName })
  }

  for (const item of allItems(draft)) {
    const { target } = item
    if (target.kind === 'missingDish') {
      const key = `dish:${normalizeSearch(target.name)}`
      if (!dishes.has(key)) dishes.set(key, { key, kind: 'dish', name: target.name })
    } else if (target.kind === 'missingFood') {
      addFood(target.name)
    } else if (target.kind === 'food' && item.unitName !== null) {
      if (findUnit(unitsOfFood(draft, catalog, target.id), item.unitName) === null) addUnit(target.id, item.unitName)
    }
  }

  for (const dish of usedNewDishes(draft)) {
    for (const ingredient of dish.draft.ingredients) {
      const source = dish.sources[ingredient.key]
      if (!source) continue
      if (source.food) addFood(source.food)
      else if (source.unit && ingredient.foodId && ingredient.unitId === '') addUnit(ingredient.foodId, source.unit)
    }
    // Una unidad que el alimento ya no tiene (se quitó al editarlo) también hay que resolverla.
    for (const ingredient of dish.draft.ingredients) {
      if (!ingredient.foodId || ingredient.unitId === '') continue
      if (unitsOfFood(draft, catalog, ingredient.foodId).some((unit) => unit.id === ingredient.unitId)) continue
      addUnit(ingredient.foodId, dish.sources[ingredient.key]?.unit ?? UNKNOWN_UNIT)
    }
  }

  return [...dishes.values(), ...foods.values(), ...units.values()]
}

export function mapItems(draft: ImportDraft, change: (item: ItemDraft) => ItemDraft): ImportDraft {
  return {
    ...draft,
    slots: draft.slots.map((slot) => ({
      ...slot,
      options: slot.options.map((option) => ({ ...option, items: option.items.map(change) })),
    })),
  }
}

function mapSources(
  draft: ImportDraft,
  change: (dish: NewDish, key: string, source: IngredientSource) => Partial<{ foodId: string; unitId: string; source: IngredientSource }> | null,
): ImportDraft {
  return {
    ...draft,
    newDishes: draft.newDishes.map((dish) => {
      const sources = { ...dish.sources }
      const ingredients = dish.draft.ingredients.map((ingredient) => {
        const source = dish.sources[ingredient.key]
        const result = source ? change(dish, ingredient.key, source) : null
        if (!result) return ingredient
        const next = result.source ?? source
        if (next.food === null && next.unit === null) delete sources[ingredient.key]
        else sources[ingredient.key] = next
        return { ...ingredient, foodId: result.foodId ?? ingredient.foodId, unitId: result.unitId ?? ingredient.unitId }
      })
      return { ...dish, draft: { ...dish.draft, ingredients }, sources }
    }),
  }
}

export function resolveDish(draft: ImportDraft, name: string, dishId: string): ImportDraft {
  const target: Target = { kind: 'dish', id: dishId }
  const resolved = mapItems(draft, (item) =>
    item.target.kind === 'missingDish' && sameName(item.target.name, name) ? { ...item, target } : item,
  )
  const isNew = draft.newDishes.some((dish) => dish.draft.id === dishId)
  const reusedDishIds = isNew || draft.reusedDishIds.includes(dishId) ? draft.reusedDishIds : [...draft.reusedDishIds, dishId]
  return { ...resolved, reusedDishIds }
}

// catalog: hace falta para ver si la unidad de origen existe en el alimento elegido.
export function resolveFood(draft: ImportDraft, name: string, foodId: string, catalog: Catalog): ImportDraft {
  const resolved = mapItems(draft, (item) =>
    item.target.kind === 'missingFood' && sameFood(item.target.name, name)
      ? { ...item, target: { kind: 'food', id: foodId } }
      : item,
  )
  const units = unitsOfFood(resolved, catalog, foodId)
  return mapSources(resolved, (_dish, _key, source) => {
    if (!source.food || !sameFood(source.food, name)) return null
    if (!source.unit) return { foodId, source: { food: null, unit: null } }
    const unit = findUnit(units, source.unit)
    if (unit === null) return { foodId, source: { food: null, unit: source.unit } }
    return { foodId, unitId: unit.kind === 'unit' ? unit.id : '', source: { food: null, unit: null } }
  })
}

// unitId null = gramos.
export function resolveUnit(
  draft: ImportDraft,
  foodId: string,
  unitName: string,
  unitId: string | null,
  catalog: Catalog,
): ImportDraft {
  const chosen = unitId ? unitsOfFood(draft, catalog, foodId).find((unit) => unit.id === unitId) : undefined
  const resolved = mapItems(draft, (item) =>
    item.target.kind === 'food' && item.target.id === foodId && item.unitName !== null && sameUnit(item.unitName, unitName)
      ? { ...item, unitName: chosen?.name ?? null }
      : item,
  )
  const withSources = mapSources(resolved, (dish, key, source) => {
    const ingredient = dish.draft.ingredients.find((candidate) => candidate.key === key)
    if (!ingredient || ingredient.foodId !== foodId || !source.unit || !sameUnit(source.unit, unitName)) return null
    return { unitId: unitId ?? '', source: { food: source.food, unit: null } }
  })
  if (!sameName(unitName, UNKNOWN_UNIT)) return withSources
  // Referencias rotas sin nombre original: se arreglan con lo que se haya elegido.
  const valid = new Set(unitsOfFood(withSources, catalog, foodId).map((unit) => unit.id))
  return {
    ...withSources,
    newDishes: withSources.newDishes.map((dish) => ({
      ...dish,
      draft: {
        ...dish.draft,
        ingredients: dish.draft.ingredients.map((ingredient) =>
          ingredient.foodId === foodId && ingredient.unitId !== '' && !valid.has(ingredient.unitId)
            ? { ...ingredient, unitId: unitId ?? '' }
            : ingredient,
        ),
      },
    })),
  }
}

// Crea la unidad que un alimento no tenía (en el nuevo, o aparte si es del catálogo) y resuelve su aviso.
export function addUnit(
  draft: ImportDraft,
  catalog: Catalog,
  foodId: string,
  unitName: string,
  grams: number,
  newId: () => string = () => crypto.randomUUID(),
): ImportDraft {
  const id = newId()
  const name = unitName.trim()
  const isNewFood = draft.newFoods.some((food) => food.id === foodId)
  const added: ImportDraft = isNewFood
    ? {
        ...draft,
        newFoods: draft.newFoods.map((food) =>
          food.id === foodId ? { ...food, units: [...food.units, { key: id, id, name, grams: formatNumber(grams, 2) }] } : food,
        ),
      }
    : { ...draft, newUnits: [...draft.newUnits, { id, foodId, name, grams }] }
  return resolveUnit(added, foodId, unitName, id, catalog)
}

// La base de datos guarda un decimal: lo que se queda en 0 al redondear tampoco vale.
export const isValidUnitGrams = (grams: number): boolean => Math.round(grams * 10) > 0 && grams <= UNIT_GRAMS_MAX

// Unidades nuevas de alimentos del catálogo que la dieta usa: son las que se enseñan en la revisión y se guardan.
export const usedCatalogUnits = (draft: ImportDraft, catalog: Catalog): NewUnit[] =>
  usedNewUnits(draft, catalog).filter((unit) => catalog.foods.some((food) => food.id === unit.foodId))

export const invalidNewUnits = (draft: ImportDraft, catalog: Catalog): NewUnit[] =>
  usedCatalogUnits(draft, catalog).filter((unit) => !isValidUnitGrams(unit.grams))

// Sustituye un alimento nuevo editado. Las unidades que ya no tiene y que usaba algún ingrediente
// se vacían y su nombre pasa a `sources`, para que salgan como aviso en vez de quedarse colgando.
// Los elementos de la dieta guardan el nombre de la unidad: findProblems ya lo detecta si ya no existe.
export function replaceNewFood(draft: ImportDraft, updated: NewFood, catalog: Catalog): ImportDraft {
  const next = { ...draft, newFoods: draft.newFoods.map((food) => (food.id === updated.id ? updated : food)) }
  const before = unitsOfFood(draft, catalog, updated.id)
  const valid = new Set(unitsOfFood(next, catalog, updated.id).map((unit) => unit.id))
  return {
    ...next,
    newDishes: next.newDishes.map((dish) => {
      const sources = { ...dish.sources }
      const ingredients = dish.draft.ingredients.map((ingredient) => {
        if (ingredient.foodId !== updated.id || ingredient.unitId === '' || valid.has(ingredient.unitId)) return ingredient
        const name = before.find((unit) => unit.id === ingredient.unitId)?.name ?? UNKNOWN_UNIT
        sources[ingredient.key] = { food: sources[ingredient.key]?.food ?? null, unit: name }
        return { ...ingredient, unitId: '' }
      })
      return { ...dish, draft: { ...dish.draft, ingredients }, sources }
    }),
  }
}

// Por qué un plato nuevo pide revisión, en una frase corta; null = está listo.
export function dishReviewReason(dish: NewDish): string | null {
  if (dish.draft.ingredients.length === 0) return 'Faltan los ingredientes'
  const sources = Object.values(dish.sources)
  if (sources.some((source) => source.food)) return 'Falta un alimento'
  if (sources.some((source) => source.unit)) return 'Falta una unidad'
  const error = validateDishDraft(dish.draft).error
  if (!error) return null
  return error.field === 'ingredients' ? 'Revisa los ingredientes' : 'Revisa el plato'
}

type FoodUses = { units: string[]; roles: Array<string | null> }

// Cómo usa la dieta un alimento sin resolver: los nombres de unidad y el papel en cada plato nuevo usado.
function usesOfMissingFood(draft: ImportDraft, name: string): FoodUses {
  const units: string[] = []
  const roles: Array<string | null> = []
  const addUnit = (unit: string | null) => {
    if (unit && !units.some((known) => sameUnit(known, unit))) units.push(unit)
  }
  for (const item of allItems(draft)) {
    if (item.target.kind !== 'missingFood' || !sameFood(item.target.name, name)) continue
    roles.push(null)
    addUnit(item.unitName)
  }
  for (const dish of usedNewDishes(draft)) {
    for (const ingredient of dish.draft.ingredients) {
      const source = dish.sources[ingredient.key]
      if (!source?.food || !sameFood(source.food, name)) continue
      roles.push(ingredient.role)
      addUnit(source.unit)
    }
  }
  return { units, roles }
}

function categoryOf(roles: Array<string | null>): FoodDraft['category'] {
  if (roles.includes('main_protein')) return 'protein'
  if (roles.includes('main_carb')) return 'carb'
  return 'other'
}

// Cada alimento sin resolver pasa a ser un alimento nuevo (sin datos si Gemini no los dio): la revisión no se queda
// bloqueada en desplegables. Los de nombre vacío siguen como problema.
// `only`: crea solo el de ese nombre («Crear nuevo» de «Para resolver»).
export function createMissingFoods(
  draft: ImportDraft,
  catalog: Catalog,
  newId: () => string = () => crypto.randomUUID(),
  only?: string,
): ImportDraft {
  let next = draft
  for (const problem of findProblems(draft, catalog)) {
    if (problem.kind !== 'food' || problem.name.trim() === '') continue
    if (only !== undefined && !sameFood(problem.name, only)) continue
    // «Fruta de temporada» no es un alimento nuevo: es el genérico de la casa, si lo tiene.
    const group = isGroupWord(problem.name) ? groupOf(problem.name) : null
    const generic = group ? genericFor(group, catalog.foods) : undefined
    if (generic) {
      next = resolveFood(next, problem.name, generic.id, catalog)
      continue
    }
    const id = newId()
    const uses = usesOfMissingFood(next, problem.name)
    const food: NewFood = {
      ...emptyFoodDraft(),
      id,
      name: problem.name.trim(),
      category: categoryOf(uses.roles),
      isStaple: uses.roles.length > 0 && uses.roles.every((role) => role === 'staple'),
      units: uses.units.map((name) => {
        const unitId = newId()
        return { key: unitId, id: unitId, name, grams: '' }
      }),
      origin: 'missing',
      replacement: null,
    }
    next = resolveFood({ ...next, newFoods: [...next.newFoods, food] }, problem.name, id, catalog)
  }
  return next
}

// Alimentos nuevos que la dieta usa y todavía no se pueden guardar (faltan kcal, macros o gramos de una unidad).
export const foodsNeedingData = (draft: ImportDraft): NewFood[] =>
  usedNewFoods(draft).filter((food) => validateFoodDraft(food).error !== null)

// Platos nuevos que la dieta usa y todavía no se pueden guardar (p. ej. sin ingredientes). Los que tienen un
// alimento o una unidad sin resolver ya cuentan como problema: no se cuentan dos veces.
export const dishesNeedingData = (draft: ImportDraft): NewDish[] =>
  usedNewDishes(draft).filter(
    (dish) => Object.keys(dish.sources).length === 0 && validateDishDraft(dish.draft).error !== null,
  )

// Lo que falta para poder guardar: avisos, alimentos nuevos sin datos, platos incompletos y unidades sin gramos.
export const pendingCount = (draft: ImportDraft, catalog: Catalog): number =>
  findProblems(draft, catalog).length +
  foodsNeedingData(draft).length +
  dishesNeedingData(draft).length +
  invalidNewUnits(draft, catalog).length

// A qué alimento lleva por fin un alimento reemplazado (sigue la cadena A→B→C); null = no está reemplazado.
export function finalReplacementId(newFoods: readonly NewFood[], food: NewFood): string | null {
  const seen = new Set<string>([food.id])
  let id = food.replacement?.foodId ?? null
  while (id !== null && !seen.has(id)) {
    seen.add(id)
    const next: NewFood | undefined = newFoods.find((candidate) => candidate.id === id)
    if (!next?.replacement) return id
    id = next.replacement.foodId
  }
  return id
}

// Pista de la ficha de un alimento creado por la importación: qué campos se pusieron por defecto.
export function defaultedFieldsHint(food: NewFood): string | null {
  if (food.origin !== 'missing') return null
  const fields = food.category === 'other' ? 'el tipo, la tienda y la ubicación' : 'la tienda y la ubicación'
  return `Comprueba ${fields}: los hemos puesto por defecto.`
}

// Los que se listan en la revisión: los que se guardan y los que se cambiaron por otro alimento.
export function importFoods(draft: ImportDraft): NewFood[] {
  const used = new Set(usedNewFoods(draft).map((food) => food.id))
  return draft.newFoods.filter((food) => used.has(food.id) || food.replacement !== null)
}

// Nombre de la unidad con la que un ingrediente usa su alimento; null = gramos.
function ingredientUnitName(draft: ImportDraft, catalog: Catalog, dish: NewDish, ingredient: NewDish['draft']['ingredients'][number]): string | null {
  if (ingredient.unitId === '') return dish.sources[ingredient.key]?.unit ?? null
  return unitsOfFood(draft, catalog, ingredient.foodId).find((unit) => unit.id === ingredient.unitId)?.name ?? UNKNOWN_UNIT
}

// Mueve elementos e ingredientes (por clave) a otro alimento; las unidades de los ingredientes se buscan por nombre.
// `restore`: unidad original de cada clave (al deshacer), que manda sobre la que tengan ahora.
function moveRefs(
  draft: ImportDraft,
  catalog: Catalog,
  itemKeys: ReadonlySet<string>,
  ingredientKeys: ReadonlySet<string>,
  toFoodId: string,
  restore?: Readonly<Record<string, string | null>>,
): ImportDraft {
  const moved = mapItems(draft, (item) => {
    if (!itemKeys.has(item.key)) return item
    const target: Target = { kind: 'food', id: toFoodId }
    return restore && item.key in restore ? { ...item, target, unitName: restore[item.key] } : { ...item, target }
  })
  const toUnits = unitsOfFood(moved, catalog, toFoodId)
  return {
    ...moved,
    newDishes: moved.newDishes.map((dish) => {
      const sources = { ...dish.sources }
      const ingredients = dish.draft.ingredients.map((ingredient) => {
        if (!ingredientKeys.has(ingredient.key)) return ingredient
        const source = dish.sources[ingredient.key]
        const name = restore && ingredient.key in restore ? restore[ingredient.key] : ingredientUnitName(moved, catalog, dish, ingredient)
        if (name === null) {
          const keepsFood = source?.food ?? null
          if (keepsFood === null) delete sources[ingredient.key]
          else sources[ingredient.key] = { food: keepsFood, unit: null }
          return { ...ingredient, foodId: toFoodId, unitId: '' }
        }
        const found = findUnit(toUnits, name)
        const keepFood = source?.food ?? null
        if (found === null) {
          sources[ingredient.key] = { food: keepFood, unit: name }
          return { ...ingredient, foodId: toFoodId, unitId: '' }
        }
        if (keepFood === null) delete sources[ingredient.key]
        else sources[ingredient.key] = { food: keepFood, unit: null }
        return { ...ingredient, foodId: toFoodId, unitId: found.kind === 'unit' ? found.id : '' }
      })
      return { ...dish, draft: { ...dish.draft, ingredients }, sources }
    }),
  }
}

const withoutKeys = (keys: string[], removed: ReadonlySet<string>) => keys.filter((key) => !removed.has(key))

// Devuelve a un alimento nuevo lo que se movió a otro. Los alimentos a los que llevaba (cadena A→B→C) dejan de
// poseer esas referencias, para que deshacerlos después no se las lleve de nuevo.
export function undoOtherFood(draft: ImportDraft, newFoodId: string, catalog: Catalog): ImportDraft {
  const food = draft.newFoods.find((candidate) => candidate.id === newFoodId)
  if (!food?.replacement) return draft
  const itemKeys = new Set(food.replacement.itemKeys)
  const ingredientKeys = new Set(food.replacement.ingredientKeys)
  // Los alimentos a los que llevaba la cadena (A→B→C) ya no poseen estas referencias.
  const chain = new Set<string>()
  for (let id: string | undefined = food.replacement.foodId; id && !chain.has(id); ) {
    chain.add(id)
    id = draft.newFoods.find((candidate) => candidate.id === id)?.replacement?.foodId
  }
  // Solo vuelve lo que sigue en el sustituto o en su cadena: lo que se llevó a otro sitio a mano se queda allí.
  const stillThere = (foodId: string) => chain.has(foodId)
  const movableItems = new Set(
    allItems(draft)
      .filter((item) => itemKeys.has(item.key) && item.target.kind === 'food' && stillThere(item.target.id))
      .map((item) => item.key),
  )
  const movableIngredients = new Set(
    draft.newDishes.flatMap((dish) =>
      dish.draft.ingredients.filter((ingredient) => ingredientKeys.has(ingredient.key) && stillThere(ingredient.foodId)).map((ingredient) => ingredient.key),
    ),
  )
  const moved = moveRefs(draft, catalog, movableItems, movableIngredients, newFoodId, food.replacement.units)
  return {
    ...moved,
    newFoods: moved.newFoods.map((candidate): NewFood => {
      if (candidate.id === newFoodId) return { ...candidate, replacement: null }
      if (!candidate.replacement || !chain.has(candidate.id)) return candidate
      const replacement: FoodReplacement = {
        ...candidate.replacement,
        units: Object.fromEntries(Object.entries(candidate.replacement.units).filter(([key]) => !itemKeys.has(key) && !ingredientKeys.has(key))),
        itemKeys: withoutKeys(candidate.replacement.itemKeys, itemKeys),
        ingredientKeys: withoutKeys(candidate.replacement.ingredientKeys, ingredientKeys),
      }
      return { ...candidate, replacement }
    }),
  }
}

// Cambia un alimento nuevo por otro (del catálogo o nuevo): sus usos pasan al elegido y el original no se guarda.
export function useOtherFood(draft: ImportDraft, newFoodId: string, targetId: string, catalog: Catalog): ImportDraft {
  const food = draft.newFoods.find((candidate) => candidate.id === newFoodId)
  if (!food || targetId === newFoodId) return draft
  const inCatalog = catalog.foods.some((candidate) => candidate.id === targetId)
  const target = draft.newFoods.find((candidate) => candidate.id === targetId)
  if (!inCatalog && (!target || target.replacement !== null)) return draft

  const base = food.replacement ? undoOtherFood(draft, newFoodId, catalog) : draft
  const itemKeys = allItems(base)
    .filter((item) => item.target.kind === 'food' && item.target.id === newFoodId)
    .map((item) => item.key)
  const ingredientKeys = base.newDishes.flatMap((dish) =>
    dish.draft.ingredients.filter((ingredient) => ingredient.foodId === newFoodId).map((ingredient) => ingredient.key),
  )
  const units: Record<string, string | null> = {}
  for (const item of allItems(base)) if (itemKeys.includes(item.key)) units[item.key] = item.unitName
  for (const dish of base.newDishes) {
    for (const ingredient of dish.draft.ingredients) {
      if (ingredientKeys.includes(ingredient.key)) units[ingredient.key] = ingredientUnitName(base, catalog, dish, ingredient)
    }
  }
  const moved = moveRefs(base, catalog, new Set(itemKeys), new Set(ingredientKeys), targetId)
  const replacement: FoodReplacement = { foodId: targetId, itemKeys, ingredientKeys, units }
  return {
    ...moved,
    newFoods: moved.newFoods.map((candidate) => (candidate.id === newFoodId ? { ...candidate, replacement } : candidate)),
  }
}

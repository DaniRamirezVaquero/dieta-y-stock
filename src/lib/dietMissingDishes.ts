import type { Catalog, DishReplacement, ImportDraft, NewDish, Target } from '@/lib/dietImport'
import { findProblems, mapItems, resolveDish, usedNewDishes } from '@/lib/dietProblems'
import { emptyDishDraft } from '@/lib/dishes'
import { normalizeSearch } from '@/lib/text'

// Platos que la dieta nombra y nadie declaró ni existen: se crean vacíos en la revisión (como los alimentos que
// faltan) y se completan o se cambian por otro. Los de nombre vacío siguen como problema.
// `only`: crea solo el de ese nombre («Crear nuevo» de «Para resolver»).
export function createMissingDishes(
  draft: ImportDraft,
  catalog: Catalog,
  newId: () => string = () => crypto.randomUUID(),
  only?: string,
): ImportDraft {
  let next = draft
  for (const problem of findProblems(draft, catalog)) {
    if (problem.kind !== 'dish' || problem.name.trim() === '') continue
    if (only !== undefined && normalizeSearch(problem.name) !== normalizeSearch(only)) continue
    const id = newId()
    const dish: NewDish = {
      draft: { ...emptyDishDraft(), id, name: problem.name.trim() },
      sources: {},
      origin: 'missing',
      replacement: null,
    }
    next = resolveDish({ ...next, newDishes: [...next.newDishes, dish] }, problem.name, id)
  }
  return next
}

// Los que se listan en la revisión: los que se guardan y los que se cambiaron por otro plato.
export function importDishes(draft: ImportDraft): NewDish[] {
  const used = new Set(usedNewDishes(draft).map((dish) => dish.draft.id))
  return draft.newDishes.filter((dish) => used.has(dish.draft.id) || dish.replacement !== null)
}

// A qué plato lleva por fin un plato reemplazado (sigue la cadena A→B→C); null = no está reemplazado.
export function finalReplacementDishId(newDishes: readonly NewDish[], dish: NewDish): string | null {
  const seen = new Set<string>([dish.draft.id])
  let id = dish.replacement?.dishId ?? null
  while (id !== null && !seen.has(id)) {
    seen.add(id)
    const next: NewDish | undefined = newDishes.find((candidate) => candidate.draft.id === id)
    if (!next?.replacement) return id
    id = next.replacement.dishId
  }
  return id
}

const dishKeys = (draft: ImportDraft, dishId: string): string[] =>
  draft.slots.flatMap((slot) =>
    slot.options.flatMap((option) =>
      option.items.filter((item) => item.target.kind === 'dish' && item.target.id === dishId).map((item) => item.key),
    ),
  )

function moveItems(draft: ImportDraft, keys: ReadonlySet<string>, toDishId: string): ImportDraft {
  const target: Target = { kind: 'dish', id: toDishId }
  return mapItems(draft, (item) => (keys.has(item.key) ? { ...item, target } : item))
}

// Devuelve a un plato nuevo lo que se movió a otro. Los platos a los que llevaba (cadena A→B→C) dejan de poseer
// esos elementos, para que deshacerlos después no se los lleve de nuevo.
export function undoOtherDish(draft: ImportDraft, newDishId: string): ImportDraft {
  const dish = draft.newDishes.find((candidate) => candidate.draft.id === newDishId)
  if (!dish?.replacement) return draft
  const keys = new Set(dish.replacement.itemKeys)
  const chain = new Set<string>()
  for (let id: string | undefined = dish.replacement.dishId; id && !chain.has(id); ) {
    chain.add(id)
    id = draft.newDishes.find((candidate) => candidate.draft.id === id)?.replacement?.dishId
  }
  // Solo vuelve lo que sigue en el sustituto o en su cadena.
  const movable = new Set(
    draft.slots.flatMap((slot) =>
      slot.options.flatMap((option) =>
        option.items
          .filter((item) => keys.has(item.key) && item.target.kind === 'dish' && chain.has(item.target.id))
          .map((item) => item.key),
      ),
    ),
  )
  const moved = moveItems(draft, movable, newDishId)
  return {
    ...moved,
    newDishes: moved.newDishes.map((candidate): NewDish => {
      if (candidate.draft.id === newDishId) return { ...candidate, replacement: null }
      if (!candidate.replacement || !chain.has(candidate.draft.id)) return candidate
      const replacement: DishReplacement = {
        ...candidate.replacement,
        itemKeys: candidate.replacement.itemKeys.filter((key) => !keys.has(key)),
      }
      return { ...candidate, replacement }
    }),
  }
}

// Cambia un plato nuevo por otro (del catálogo o nuevo): sus elementos pasan al elegido y el original no se guarda.
export function useOtherDish(draft: ImportDraft, newDishId: string, targetId: string, catalog: Catalog): ImportDraft {
  const dish = draft.newDishes.find((candidate) => candidate.draft.id === newDishId)
  if (!dish || targetId === newDishId) return draft
  const inCatalog = catalog.dishes.some((candidate) => candidate.id === targetId)
  const target = draft.newDishes.find((candidate) => candidate.draft.id === targetId)
  if (!inCatalog && (!target || target.replacement !== null)) return draft

  const base = dish.replacement ? undoOtherDish(draft, newDishId) : draft
  const itemKeys = dishKeys(base, newDishId)
  const moved = moveItems(base, new Set(itemKeys), targetId)
  const replacement: DishReplacement = { dishId: targetId, itemKeys }
  const reusedDishIds =
    inCatalog && !moved.reusedDishIds.includes(targetId) ? [...moved.reusedDishIds, targetId] : moved.reusedDishIds
  return {
    ...moved,
    reusedDishIds,
    newDishes: moved.newDishes.map((candidate) => (candidate.draft.id === newDishId ? { ...candidate, replacement } : candidate)),
  }
}

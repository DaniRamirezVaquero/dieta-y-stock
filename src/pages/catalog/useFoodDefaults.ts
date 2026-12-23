import { useRef, useState } from 'react'
import type { FoodCategory, FoodKeeping, StorageLocation } from '@/lib/catalogLabels'
import { draftMacros, suggestCategory, suggestKeeping, suggestLocation } from '@/lib/foodDefaults'
import type { FoodDraft } from '@/lib/foods'
import { isStapleName } from '@/lib/stockDefaults'

type Change = Partial<FoodDraft>
type Proposed = { category: FoodCategory | null; location: StorageLocation | null; keeping: FoodKeeping | null }

const NONE_PROPOSED: Proposed = { category: null, location: null, keeping: null }

// Deduce tipo y ubicación de un alimento nuevo cuando sus macros pasan de vacíos a rellenos en esta ficha (da igual de
// dónde vengan), y la conservación cuando cambia la tienda. Solo toca lo que la persona no ha tocado y sigue en su valor inicial (o en lo que propuso esto mismo).
// Todos los cambios del borrador pasan por `change`; `onCategory`/`onLocation` son los de la persona.
export function useFoodDefaults(draft: FoodDraft, onChange: (change: Change) => void) {
  const enabled = draft.id === undefined
  const initialCategory = useRef(draft.category)
  const initialKeeping = useRef(draft.keeping)
  // Hubo un momento sin macros completos en esta ficha: si ya venían rellenos, no se deduce nada.
  const armed = useRef(draftMacros(draft) === null)
  const touched = useRef({ category: false, location: false, keeping: false })
  const proposedRef = useRef<Proposed>(NONE_PROPOSED)
  const [proposed, setProposed] = useState<Proposed>(NONE_PROPOSED)

  function remember(next: Proposed) {
    proposedRef.current = next
    setProposed(next)
  }

  // La tienda propone la conservación si la persona no la ha elegido.
  function keepingChange(patch: Change, before: Proposed, next: Proposed, extra: Change) {
    if (patch.keeping !== undefined) touched.current.keeping = true
    if (patch.store === undefined || touched.current.keeping) return
    const current = patch.keeping ?? draft.keeping
    if (current !== initialKeeping.current && current !== before.keeping) return
    // Sin propuesta para la tienda nueva, lo que propuso la anterior vuelve al valor de partida.
    const suggested = suggestKeeping(patch.store)
    next.keeping = suggested
    const keeping = suggested ?? initialKeeping.current
    if (keeping !== current) extra.keeping = keeping
  }

  function change(patch: Change) {
    if (!enabled) return onChange(patch)
    const merged = { ...draft, ...patch }
    const before = proposedRef.current
    const extra: Change = {}
    const next = { ...before }
    keepingChange(patch, before, next, extra)
    const macros = draftMacros(merged)
    if (macros === null) armed.current = true
    if (macros === null || !armed.current) {
      if (next.keeping !== before.keeping) remember(next)
      return onChange({ ...patch, ...extra })
    }

    // Las especias tienen muchos hidratos, pero no son el hidrato de ninguna comida.
    const category = isStapleName(merged.name) ? null : suggestCategory(macros)
    const categoryFree = !touched.current.category && (merged.category === initialCategory.current || merged.category === before.category)
    if (category !== null && categoryFree && category !== merged.category) {
      extra.category = category
      next.category = category
    }
    const location = suggestLocation(extra.category ?? merged.category, merged.store)
    const locationFree = !touched.current.location && (merged.location === 'pantry' || merged.location === before.location)
    if (location !== null && locationFree && location !== merged.location) {
      extra.location = location
      next.location = location
    }
    if (next.category !== before.category || next.location !== before.location || next.keeping !== before.keeping) remember(next)
    onChange({ ...patch, ...extra })
  }

  function onCategory(category: FoodCategory) {
    touched.current.category = true
    remember({ ...proposedRef.current, category: null })
    onChange({ category })
  }

  function onLocation(location: StorageLocation) {
    touched.current.location = true
    remember({ ...proposedRef.current, location: null })
    onChange({ location })
  }

  return {
    change,
    onCategory,
    onLocation,
    categoryProposed: proposed.category !== null && proposed.category === draft.category,
    locationProposed: proposed.location !== null && proposed.location === draft.location,
    keepingProposed: proposed.keeping !== null && proposed.keeping === draft.keeping,
  }
}

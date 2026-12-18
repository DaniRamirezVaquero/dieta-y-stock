// De dónde sale cada nombre de «Para resolver»: la primera comida donde aparece y cuántos sitios más.
import type { ImportDraft, ItemDraft, SlotDraft } from '@/lib/dietImport'
import { MEAL_LABEL, WEEKDAY_LABEL } from '@/lib/dietLabels'
import { usedNewDishes, type Problem } from '@/lib/dietProblems'
import { foodKey } from '@/lib/foodNames'
import { normalizeSearch } from '@/lib/text'
import { sameUnit } from '@/lib/unitNames'

function slotPlace(slot: SlotDraft, rotationWeeks: number): string {
  const meal = MEAL_LABEL[slot.meal].toLowerCase()
  if (slot.week === null || slot.weekday === null) return `todos los días · ${meal}`
  const week = rotationWeeks > 1 ? `semana ${slot.week} · ` : ''
  return `${week}${WEEKDAY_LABEL[slot.weekday].toLowerCase()} · ${meal}`
}

function itemMatches(item: ItemDraft, problem: Problem): boolean {
  if (problem.kind === 'dish') return item.target.kind === 'missingDish' && normalizeSearch(item.target.name) === normalizeSearch(problem.name)
  if (problem.kind === 'food') return item.target.kind === 'missingFood' && foodKey(item.target.name) === foodKey(problem.name)
  return item.target.kind === 'food' && item.target.id === problem.foodId && item.unitName !== null && sameUnit(item.unitName, problem.unitName)
}

// Sitios donde aparece un problema: comidas de la dieta (sin repetir) y platos nuevos que lo usan.
export function problemPlaces(draft: ImportDraft, problem: Problem): string[] {
  const places: string[] = []
  const add = (place: string) => {
    if (!places.includes(place)) places.push(place)
  }
  for (const slot of draft.slots) {
    if (slot.options.some((option) => option.items.some((item) => itemMatches(item, problem)))) add(slotPlace(slot, draft.rotationWeeks))
  }
  for (const dish of usedNewDishes(draft)) {
    const uses = dish.draft.ingredients.some((ingredient) => {
      const source = dish.sources[ingredient.key]
      if (!source) return false
      if (problem.kind === 'food') return source.food !== null && foodKey(source.food) === foodKey(problem.name)
      if (problem.kind === 'unit') return ingredient.foodId === problem.foodId && source.unit !== null && sameUnit(source.unit, problem.unitName)
      return false
    })
    if (uses) add(`el plato «${dish.draft.name}»`)
  }
  return places
}

// «Sale en semana 1 · lunes · cena, y en 3 sitios más»; null si no se encuentra dónde.
export function problemContext(draft: ImportDraft, problem: Problem): string | null {
  const [first, ...rest] = problemPlaces(draft, problem)
  if (first === undefined) return null
  if (rest.length === 0) return `Sale en ${first}`
  return `Sale en ${first}, y en ${rest.length} ${rest.length === 1 ? 'sitio' : 'sitios'} más`
}

import type { MissingFood } from '@/lib/dietChunks'
import type { Catalog, ImportDraft, NewFood } from '@/lib/dietImport'
import { addUnit, findProblems, UNKNOWN_UNIT, usedNewFoods } from '@/lib/dietProblems'
import { applyFoodData, isBlankMacros, missingData, type FoodData } from '@/lib/foodData'
import { foodKey } from '@/lib/foodNames'
import { normalizeSearch } from '@/lib/text'

// Alimentos nuevos de la revisión a los que una IA puede completar datos: los que la dieta usa, no se han cambiado por
// otro y siguen sin macros o con unidades sin gramos.
export function dataTargets(draft: ImportDraft): NewFood[] {
  return usedNewFoods(draft).filter((food) => food.replacement === null && missingData(food) !== null)
}

// Avisos de «ese alimento no tiene esa unidad»: la IA puede estimar sus gramos.
const unknownUnits = (draft: ImportDraft, catalog: Catalog) =>
  findProblems(draft, catalog).flatMap((problem) => (problem.kind === 'unit' && problem.unitName !== UNKNOWN_UNIT ? [problem] : []))

// Lo que se pide a la IA, una entrada por alimento: lo vacío de los nuevos y las unidades que a alguno le faltan.
export function dataRequests(draft: ImportDraft, catalog: Catalog): MissingFood[] {
  const requests = new Map<string, MissingFood>()
  for (const food of dataTargets(draft)) {
    const missing = missingData(food)
    if (missing) requests.set(foodKey(missing.name), missing)
  }
  for (const { foodName, unitName } of unknownUnits(draft, catalog)) {
    const key = foodKey(foodName)
    const entry = requests.get(key) ?? { name: foodName, units: [] }
    const listed = entry.units.some((unit) => normalizeSearch(unit) === normalizeSearch(unitName))
    requests.set(key, listed ? entry : { ...entry, units: [...entry.units, unitName] })
  }
  return [...requests.values()]
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

// «2 alimentos no tienen macros y 1 unidad no tiene gramos.»
export function pendingText(foods: number, units: number): string {
  const parts: string[] = []
  if (foods > 0) parts.push(`${plural(foods, 'alimento no tiene', 'alimentos no tienen')} macros`)
  if (units > 0) parts.push(`${plural(units, 'unidad no tiene', 'unidades no tienen')} gramos`)
  return `${parts.join(' y ')}.`
}

export type TargetCounts = { foods: number; units: number }

// «N alimentos sin macros» y «M unidades sin gramos» para el texto de la tarjeta.
export function targetCounts(draft: ImportDraft, catalog: Catalog): TargetCounts {
  return {
    foods: dataTargets(draft).filter(isBlankMacros).length,
    units: dataRequests(draft, catalog).reduce((sum, request) => sum + request.units.length, 0),
  }
}

// `filled`: ids de los alimentos a los que se ha rellenado algo.
export type AppliedDraftData = { draft: ImportDraft; macros: number; units: number; filled: string[] }

// Vuelca los datos sobre el borrador ACTUAL (lo editado entre medias no se pisa) y solo en los objetivos de ahora.
export function applyDraftData(draft: ImportDraft, data: Map<string, FoodData>, catalog: Catalog): AppliedDraftData {
  const targets = new Set(dataTargets(draft).map((food) => food.id))
  let macros = 0
  let units = 0
  const filled: string[] = []
  const newFoods = draft.newFoods.map((food) => {
    const found = targets.has(food.id) ? data.get(foodKey(food.name)) : undefined
    if (!found) return food
    const applied = applyFoodData(food, found)
    if (applied.macros) macros += 1
    units += applied.units
    if (applied.macros || applied.units > 0) filled.push(food.id)
    return applied.draft === food ? food : { ...food, ...applied.draft }
  })
  let next: ImportDraft = macros + units === 0 ? draft : { ...draft, newFoods }
  for (const { foodId, foodName, unitName } of unknownUnits(next, catalog)) {
    const grams = data.get(foodKey(foodName))?.unitGrams.get(normalizeSearch(unitName))
    if (grams === undefined) continue
    next = addUnit(next, catalog, foodId, unitName, grams)
    units += 1
    if (next.newFoods.some((food) => food.id === foodId) && !filled.includes(foodId)) filled.push(foodId)
  }
  return { draft: next, macros, units, filled }
}

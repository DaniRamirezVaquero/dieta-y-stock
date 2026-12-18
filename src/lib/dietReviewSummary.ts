// Lo que queda por hacer antes de guardar, por sección de la revisión (para el resumen encima del botón de guardar).
import type { Catalog, ImportDraft } from '@/lib/dietImport'
import { startDateError } from '@/lib/dietValidity'
import { dishesNeedingData, findProblems, foodsNeedingData, invalidNewUnits } from '@/lib/dietProblems'
import type { DietSummary } from '@/lib/diets'

export type PendingKey = 'validity' | 'problems' | 'foods' | 'dishes' | 'units'
export type PendingItem = { key: PendingKey; count: number; label: string }

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

// Una entrada por sección con algo pendiente, en el orden en que salen en pantalla. `diets`: las de la casa, para ver
// si la fecha de inicio choca con otra.
export function pendingItems(draft: ImportDraft, catalog: Catalog, diets: DietSummary[]): PendingItem[] {
  const items: PendingItem[] = []
  if (startDateError(draft.startsOn, '', diets) !== null) items.push({ key: 'validity', count: 1, label: 'Fecha de inicio' })
  const problems = findProblems(draft, catalog).length
  if (problems > 0) items.push({ key: 'problems', count: problems, label: plural(problems, 'nombre por resolver', 'nombres por resolver') })
  const foods = foodsNeedingData(draft).length
  if (foods > 0) items.push({ key: 'foods', count: foods, label: plural(foods, 'alimento sin datos', 'alimentos sin datos') })
  const units = invalidNewUnits(draft, catalog).length
  if (units > 0) items.push({ key: 'units', count: units, label: plural(units, 'unidad sin gramos', 'unidades sin gramos') })
  const dishes = dishesNeedingData(draft).length
  if (dishes > 0) items.push({ key: 'dishes', count: dishes, label: plural(dishes, 'plato por completar', 'platos por completar') })
  return items
}

export const pendingTotal = (items: PendingItem[]): number => items.reduce((total, item) => total + item.count, 0)

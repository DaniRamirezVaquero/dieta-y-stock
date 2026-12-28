import { UNIT_GRAMS_MAX } from '@/lib/amountLimits'
import type { FoodDraft } from '@/lib/foods'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import { failure, type Result } from '@/lib/result'

// «Por unidades» no es un modo guardado: es el preset de `weighed` con unidad de ración contable
// (rebanada, huevo, loncha…). La unidad escrita desde el preset lleva la marca `portion` para seguir
// a la vista mientras se escribe, igual que el envase de «Por envases».

type Unit = FoodDraft['units'][number]

const COUNTABLE = new Set([
  'rebanada', 'huevo', 'tortilla', 'loncha', 'ud', 'unidad', 'pieza', 'capsula', 'porcion',
  'barrita', 'palito', 'nido', 'quesito', 'hamburguesa', 'tostada',
])

const normalize = (name: string) =>
  name.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const same = (a: string, b: string) => normalize(a) === normalize(b) && a.trim() !== ''

export const isCountableUnitName = (name: string): boolean => COUNTABLE.has(normalize(name))

// Qué opción de «Cómo se gasta» se enseña elegida para el apartado de gramos: la elegida en la
// ficha, o la que se deduce de la unidad de ración guardada.
export function usesUnitsPreset(draft: Pick<FoodDraft, 'stockMode' | 'portionUnit' | 'usageChoice'>): boolean {
  if (draft.stockMode !== 'weighed') return false
  if (draft.usageChoice) return draft.usageChoice === 'units'
  return isCountableUnitName(draft.portionUnit)
}

export function presetUnit(draft: Pick<FoodDraft, 'units' | 'portionUnit'>): Unit | null {
  const typed = draft.units.find((unit) => unit.portion)
  const chosen = draft.portionUnit.trim()
  if (chosen === '') return typed ?? null
  if (typed && same(typed.name, chosen)) return typed
  return draft.units.find((unit) => same(unit.name, chosen)) ?? null
}

const validGrams = (text: string): number | null => {
  const value = parseDecimal(text)
  return value !== null && value > 0 && value <= UNIT_GRAMS_MAX ? value : null
}

// La unidad ya puesta, como frase («Una unidad: rebanada de 30 g»); null si hay que pedirla.
export function presetUnitLine(draft: Pick<FoodDraft, 'units' | 'portionUnit'>): string | null {
  const unit = presetUnit(draft)
  if (!unit || unit.portion || draft.portionUnit.trim() === '') return null
  const grams = validGrams(unit.grams)
  if (grams === null || !isCountableUnitName(unit.name)) return null
  return `Una unidad: ${unit.name.trim().toLowerCase()} de ${formatNumber(grams)} g`
}

// Lo que cambia al escribir el nombre o los gramos de la unidad del preset.
export function presetUnitChange(draft: FoodDraft, patch: { name?: string; grams?: string }): Partial<FoodDraft> {
  const current = presetUnit(draft)
  const next: Unit = { ...(current ?? { key: crypto.randomUUID(), name: '', grams: '' }), ...patch, portion: true }
  const units = current ? draft.units.map((unit) => (unit === current ? next : unit)) : [...draft.units, next]
  const renamed = (name: string) => (current && same(name, current.name) ? next.name.trim() : name)
  return {
    units,
    portionUnit: next.name.trim(),
    portionStepG: '',
    purchaseUnit: renamed(draft.purchaseUnit),
    openUnit: renamed(draft.openUnit ?? ''),
  }
}

function adopt(draft: FoodDraft, unit: Unit): Result<FoodDraft> {
  const twin = draft.units.find((other) => other !== unit && same(other.name, unit.name))
  if (!twin) return { data: { ...draft, portionUnit: unit.name.trim(), portionStepG: '' }, error: null }
  if (parseDecimal(twin.grams) !== parseDecimal(unit.grams)) {
    return failure(`Ya tienes una unidad «${twin.name.trim()}» de ${twin.grams} g: cambia el nombre o los gramos.`, 'unitName')
  }
  const units = draft.units.filter((other) => other !== unit)
  return { data: { ...draft, units, portionUnit: twin.name.trim(), portionStepG: '' }, error: null }
}

// Revisa la unidad del preset antes de guardar. Solo manda si la persona eligió «Por unidades» en
// la ficha; con otra opción, lo escrito a medias se descarta y lo completo se queda como unidad.
export function checkUnitsPreset(draft: FoodDraft): Result<FoodDraft> {
  const unit = presetUnit(draft)
  const wanted = draft.usageChoice === 'units' && draft.stockMode === 'weighed' && !draft.isStaple
  if (!wanted) {
    if (!unit?.portion || (unit.name.trim() !== '' && validGrams(unit.grams) !== null)) return { data: draft, error: null }
    const portionUnit = same(draft.portionUnit, unit.name) ? '' : draft.portionUnit
    return { data: { ...draft, portionUnit, units: draft.units.filter((other) => other !== unit) }, error: null }
  }
  const name = unit?.name.trim() ?? ''
  const gramsText = unit?.grams.trim() ?? ''
  if (name === '') return failure('Falta cómo se llama la unidad.', 'unitName')
  if (gramsText === '') return failure('Falta cuántos gramos pesa la unidad.', 'unitGrams')
  if (validGrams(gramsText) === null) {
    return failure(`Revisa cuántos gramos pesa la unidad: entre 0 y ${UNIT_GRAMS_MAX}.`, 'unitGrams')
  }
  return adopt(draft, unit as Unit)
}

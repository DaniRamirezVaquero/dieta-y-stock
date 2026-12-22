import { UNIT_GRAMS_MAX } from '@/lib/amountLimits'
import type { FoodDraft } from '@/lib/foods'
import { productGrams, purchaseUnitName } from '@/lib/mercadonaFormat'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import { failure, type Result } from '@/lib/result'

// El «envase» de un alimento «Por envases» no es un dato aparte: es su unidad de compra (nombre y gramos). Lo que la
// persona escribe en los campos de envase lleva la marca `envase` para que sigan a la vista mientras escribe.

type Unit = FoodDraft['units'][number]

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function envaseUnit(draft: Pick<FoodDraft, 'units' | 'purchaseUnit'>): Unit | null {
  const chosen = draft.purchaseUnit.trim()
  const typed = draft.units.find((unit) => unit.envase)
  if (chosen === '') return typed ?? null
  if (typed && same(typed.name, chosen)) return typed
  return draft.units.find((unit) => same(unit.name, chosen)) ?? null
}

const validGrams = (text: string): number | null => {
  const value = parseDecimal(text)
  return value !== null && value > 0 && value <= UNIT_GRAMS_MAX ? value : null
}

// El envase ya puesto, como frase («Un envase: brick de 1000 g, de Mercadona»); null si hay que pedirlo.
export function envaseLine(draft: Pick<FoodDraft, 'units' | 'purchaseUnit' | 'mercadonaProduct'>): string | null {
  const unit = envaseUnit(draft)
  if (!unit || unit.envase || draft.purchaseUnit.trim() === '') return null
  const grams = validGrams(unit.grams)
  if (grams === null) return null
  const product = draft.mercadonaProduct
  const fromProduct = product !== null && same(unit.name, purchaseUnitName(product)) && productGrams(product) === grams
  return `Un envase: ${unit.name.trim().toLowerCase()} de ${formatNumber(grams)} g${fromProduct ? ', de Mercadona' : ''}`
}

// Lo que cambia al escribir el nombre o los gramos del envase.
export function envaseChange(draft: FoodDraft, patch: { name?: string; grams?: string }): Partial<FoodDraft> {
  const current = envaseUnit(draft)
  const next: Unit = { ...(current ?? { key: crypto.randomUUID(), name: '', grams: '' }), ...patch, envase: true }
  const units = current ? draft.units.map((unit) => (unit === current ? next : unit)) : [...draft.units, next]
  const renamed = (name: string) => (current && current.name.trim() !== '' && same(name, current.name) ? next.name.trim() : name)
  return {
    units,
    purchaseUnit: next.name.trim(),
    purchaseStepG: '',
    portionUnit: renamed(draft.portionUnit),
    openUnit: renamed(draft.openUnit ?? ''),
  }
}

// Un envase completo es por lo que se compra, aunque después se pidiera «al peso» o «en gramos» en «Más ajustes». Si
// ya había una unidad igual (mismo nombre y gramos), se usa esa en vez de duplicarla.
function adopt(draft: FoodDraft, unit: Unit): Result<FoodDraft> {
  const twin = draft.units.find((other) => other !== unit && same(other.name, unit.name))
  if (!twin) return { data: { ...draft, purchaseUnit: unit.name.trim(), purchaseStepG: '' }, error: null }
  if (parseDecimal(twin.grams) !== parseDecimal(unit.grams)) {
    return failure(`Ya tienes una unidad «${twin.name.trim()}» de ${twin.grams} g: cambia el nombre o los gramos.`, 'packName')
  }
  const units = draft.units.filter((other) => other !== unit)
  return { data: { ...draft, units, purchaseUnit: twin.name.trim(), purchaseStepG: '' }, error: null }
}

// Revisa el envase antes de guardar y devuelve el borrador a validar. Obligatorio solo en un alimento nuevo «Por
// envases» (salvo al importar una dieta, `optional`); con otro modo (o básico) los campos no se ven y lo que quedara a
// medias se descarta.
export function checkEnvase(draft: FoodDraft, { optional = false } = {}): Result<FoodDraft> {
  const unit = envaseUnit(draft)
  const name = unit?.name.trim() ?? ''
  const gramsText = unit?.grams.trim() ?? ''
  const wanted = draft.stockMode === 'by_pack' && !draft.isStaple
  if (!wanted) {
    if (!unit?.envase || (name !== '' && validGrams(gramsText) !== null)) return { data: draft, error: null }
    const purchaseUnit = same(draft.purchaseUnit, unit.name) ? '' : draft.purchaseUnit
    return { data: { ...draft, purchaseUnit, units: draft.units.filter((other) => other !== unit) }, error: null }
  }
  if (name === '' && gramsText === '') {
    return draft.id === undefined && !optional ? failure('Falta cómo se llama el envase.', 'packName') : { data: draft, error: null }
  }
  if (name === '') return failure('Falta cómo se llama el envase.', 'packName')
  if (gramsText === '') return failure('Falta cuántos gramos trae el envase.', 'packGrams')
  if (validGrams(gramsText) === null) {
    return failure(`Revisa cuántos gramos trae el envase: entre 0 y ${UNIT_GRAMS_MAX}.`, 'packGrams')
  }
  return adopt(draft, unit as Unit)
}

import { CATEGORY_RANGE } from '@/lib/dishSolver'
import type { FoodDraft } from '@/lib/foods'
import { MAIN_KINDS } from '@/lib/mainKinds'
import { formatNumber, parseDecimal } from '@/lib/nutrition'

// Tope efectivo de un alimento como principal de un plato, igual que `portionRange()` sin los topes de cada plato:
// el máximo propio (solo proteínas), el de su tipo o el de la categoría. Los «otros» sin tipo no son principales.
function effectiveCapG(draft: Pick<FoodDraft, 'category' | 'mainKind' | 'maxServingG'>): number | null {
  if (draft.category === 'other' && draft.mainKind === '') return null
  const own = draft.category === 'protein' ? parseDecimal(draft.maxServingG) : null
  if (own !== null && own > 0) return own
  if (draft.mainKind !== '') return MAIN_KINDS[draft.mainKind].max ?? null
  return CATEGORY_RANGE[draft.category === 'carb' ? 'main_carb' : 'main_protein'].max
}

// Aviso (no bloquea el guardado) si la unidad de ración no cabe dos veces en el tope efectivo: el motor solo puede
// poner una unidad y, si el día pide más, el déficit pasa al resto de comidas (mejora 79).
export function portionUnitFitWarning(draft: Pick<FoodDraft, 'category' | 'mainKind' | 'maxServingG' | 'portionUnit' | 'units'>): string | null {
  if (draft.portionUnit === '') return null
  const unit = draft.units.find((candidate) => candidate.name.trim() === draft.portionUnit)
  const unitG = unit ? parseDecimal(unit.grams) : null
  const cap = effectiveCapG(draft)
  if (unitG === null || unitG <= 0 || cap === null || 2 * unitG <= cap) return null
  const [unitText, capText] = [`${formatNumber(unitG)} g`, `${formatNumber(cap)} g`]
  return unitG > cap
    ? `Con una unidad de ${unitText} y un tope de ${capText}, la ración no cabe ni en una unidad entera. Sube el tope o cambia el tipo.`
    : `Con una unidad de ${unitText} y un tope de ${capText}, la ración nunca pasará de 1 unidad aunque el día pida más. Sube el tope, cambia el tipo o quita la ración en unidades. Puedes guardar igualmente.`
}

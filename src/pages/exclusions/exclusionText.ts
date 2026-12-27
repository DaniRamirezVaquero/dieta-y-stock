import { formatDecimal } from '@/lib/decimal'
import type { Food } from '@/lib/foods'
import { kcalDiffText, lowerFirst, type ExclusionPreview, type MainRole } from '@/lib/foodExclusionsView'

const SAME_MACRO_G = 1.5

// Las dos líneas de un plato en «Cómo queda tu plato»: qué cambia y lo que supone.
export function previewLines(item: ExclusionPreview, food: Food, substitute: Food | null, role: MainRole | null): { change: string; effect: string | null } {
  const kcal = item.kcalDiff === null ? null : kcalDiffText(item.kcalDiff)
  if (!substitute) return { change: `Sin ${lowerFirst(food.name)}`, effect: kcal }
  if (item.fromGrams === null || item.toGrams === null) {
    return { change: `Con ${lowerFirst(substitute.name)} en vez de ${lowerFirst(food.name)}`, effect: kcal }
  }
  const change = `${formatDecimal(item.fromGrams, 0)} g de ${lowerFirst(food.name)} → ${formatDecimal(item.toGrams, 0)} g de ${lowerFirst(substitute.name)}`
  const macro = item.isMain && role ? (role === 'main_protein' ? 'protein' : 'carbs') : null
  const diff = macro === 'protein' ? item.proteinDiff : item.carbsDiff
  if (!macro || diff === null) return { change, effect: kcal }
  const word = macro === 'protein' ? 'proteína' : 'hidratos'
  const same = macro === 'protein' ? 'Misma proteína' : 'Mismos hidratos'
  const text = Math.abs(diff) < SAME_MACRO_G
    ? `${same} (${formatDecimal((item.toGrams * substitute[macro]) / 100, 0)} g)`
    : `${formatDecimal(Math.abs(diff), 0)} g ${diff < 0 ? 'menos' : 'más'} de ${word}`
  return { change, effect: kcal ? `${text} · ${kcal}` : text }
}

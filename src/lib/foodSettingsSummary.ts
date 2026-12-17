import { KEEPING_LABEL, LOCATION_LABEL, STOCK_MODE_LABEL } from '@/lib/catalogLabels'
import type { FoodDraft } from '@/lib/foods'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import { DEFAULT_STEP_G } from '@/lib/portionRounding'

const grams = (text: string) => {
  const value = parseDecimal(text)
  return value === null ? null : `${formatNumber(value)} g`
}

function roundingPart(draft: FoodDraft): string {
  if (draft.portionUnit !== '') return `ración en ${draft.portionUnit}`
  const own = grams(draft.portionStepG)
  return `redondeo ${own ?? `${DEFAULT_STEP_G[draft.category]} g`}`
}

// «abierto dura 4 días»: solo si el alimento se estropea abierto (y no es «hay / no hay»).
function openDaysPart(draft: FoodDraft): string | null {
  const days = draft.openDays.trim()
  if (days === '' || draft.stockMode === 'presence') return null
  return `abierto dura ${days} ${days === '1' ? 'día' : 'días'}`
}

// «abierto va a la nevera»: a dónde pasa un envase al abrirse.
function openedLocationPart(draft: FoodDraft): string | null {
  if (draft.openedLocation === '' || draft.stockMode === 'presence') return null
  return `abierto va a ${draft.openedLocation === 'freezer' ? 'el' : 'la'} ${LOCATION_LABEL[draft.openedLocation].toLowerCase()}`
}

function unitsPart(units: FoodDraft['units']): string | null {
  const named = units.filter((unit) => unit.name.trim() !== '')
  if (named.length === 0) return null
  return `unidades: ${named.map((unit) => [unit.name.trim(), grams(unit.grams)].filter(Boolean).join(' ')).join(', ')}`
}

// Una línea con lo que hay en «Más ajustes», para no tener que desplegarlo: «Se congela · Se pesa · redondeo 10 g · …».
export function foodSettingsSummary(draft: FoodDraft): string {
  const maxServing = draft.category === 'protein' ? grams(draft.maxServingG) : null
  const parts = [
    draft.isStaple ? 'Básico de despensa' : null,
    KEEPING_LABEL[draft.keeping],
    STOCK_MODE_LABEL[draft.stockMode],
    openDaysPart(draft),
    openedLocationPart(draft),
    draft.thawNeeded || draft.stockMode === 'presence' ? null : 'se usa sin descongelar',
    maxServing && `máx. ${maxServing} por ración`,
    roundingPart(draft),
    draft.purchaseUnit !== '' ? `se compra por ${draft.purchaseUnit}` : 'se compra por gramos',
    unitsPart(draft.units),
  ]
  return parts.filter(Boolean).join(' · ')
}

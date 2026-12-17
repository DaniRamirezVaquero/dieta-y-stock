import { GRAMS_UNIT, type AmountUnit } from '@/lib/amountUnits'
import { roundToQuarter, stepQuarter } from '@/lib/fractions'
import type { Food } from '@/lib/foods'
import { formatNumber } from '@/lib/nutrition'
import { displayUnit } from '@/lib/stockView'
import { pluralizeUnit } from '@/lib/text'

const DEFAULT_STEP_G = 50
const TOLERANCE_G = 0.5

// Cómo se pide lo que se gasta de un alimento: en su unidad de ración (huevo, lata…) con pasos de ¼, o en gramos.
export type UseSetup = {
  unit: { name: string; grams: number } | null
  // En la unidad (¼) o en gramos.
  step: number
  initial: number
}

export function useSetup(food: Food): UseSetup {
  const unit = displayUnit(food)
  return unit ? { unit, step: 0.25, initial: 1 } : gramSetup(food)
}

function gramSetup(food: Food): UseSetup {
  return { unit: null, step: food.purchaseStepG ?? DEFAULT_STEP_G, initial: DEFAULT_STEP_G }
}

// Lo mismo, para la unidad elegida en el desplegable.
export function setupForUnit(food: Food, unit: AmountUnit): UseSetup {
  return unit.key === GRAMS_UNIT.key ? gramSetup(food) : { unit: { name: unit.label, grams: unit.grams }, step: 0.25, initial: 1 }
}

// El siguiente valor del campo al tocar − o +: múltiplos de ¼ en unidades y del paso en gramos; nunca por debajo de un paso.
export function stepAmount(current: number, dir: 1 | -1, setup: UseSetup): number {
  if (setup.unit) return stepQuarter(current, dir)
  const next = dir === 1 ? Math.floor(current / setup.step) + 1 : Math.ceil(current / setup.step) - 1
  return Math.max(setup.step, next * setup.step)
}

// «200 g», «1,4 kg» o «1½ huevos».
export function amountText(grams: number, unit: UseSetup['unit']): string {
  if (unit) {
    const count = roundToQuarter(grams / unit.grams)
    if (count > 0) return pluralizeUnit(count, unit.name)
  }
  return `${formatNumber(Math.round(grams * 10) / 10)} g`
}

// Lo que se cuenta al terminar: lo usado, lo que había si era menos, o que no quedaba nada.
export function usedNotice(name: string, taken: number, asked: number, unit: UseSetup['unit']): string {
  if (taken <= TOLERANCE_G) return `No quedaba nada de ${name.toLowerCase()} en el stock.`
  if (taken < asked - TOLERANCE_G) return `Solo quedaban ${amountText(taken, unit)}: apuntado lo que había.`
  const used = amountText(taken, unit)
  return unit ? `${name}: usado ${used}.` : `Usados ${used} de ${name.toLowerCase()}.`
}

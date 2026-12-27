import { formatDecimal } from '@/lib/decimal'
import { roundToQuarter } from '@/lib/fractions'
import { pluralizeUnit } from '@/lib/text'

const TOLERANCE_G = 0.5

// La unidad en la que se escribió lo gastado (huevo, lata…); null = gramos.
export type UsedUnit = { name: string; grams: number } | null

// «200 g», «1.200 g» o «1½ huevos».
export function amountText(grams: number, unit: UsedUnit): string {
  if (unit) {
    const count = roundToQuarter(grams / unit.grams)
    if (count > 0) return pluralizeUnit(count, unit.name)
  }
  return `${formatDecimal(grams, 1)} g`
}

// Lo que se cuenta al usar de un envase: lo usado (o lo que había, si era menos) y lo que queda en él.
export function usedNotice(name: string, taken: number, asked: number, unit: UsedUnit, left: number): string {
  if (taken <= TOLERANCE_G) return `En ese envase ya no quedaba nada de ${name.toLowerCase()}.`
  const used = amountText(taken, unit)
  if (taken < asked - TOLERANCE_G) return `En ese envase solo quedaban ${used}: apuntado lo que había.`
  const done = unit ? `${name}: usado ${used}.` : `Usados ${used} de ${name.toLowerCase()}.`
  return `${done} ${left > TOLERANCE_G ? `Quedan ${formatDecimal(left, 0)} g en ese envase.` : 'Ese envase queda acabado.'}`
}

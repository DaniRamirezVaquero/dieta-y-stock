import type { Food } from '@/lib/foods'
import { MAX_GRAMS, PERSON_MAX_GRAMS } from '@/lib/amountLimits'
import { parseDecimal } from '@/lib/decimal'
import { formatQuarter, parseAmount, roundToQuarter } from '@/lib/fractions'
import type { ProposalLine } from '@/lib/mealConsumption'
import { formatNumber } from '@/lib/nutrition'
import { displayUnit } from '@/lib/stockView'
import { pluralizeUnit } from '@/lib/text'

export type FieldUnit = { name: string; grams: number }

// Por debajo de esta diferencia (g) lo escrito es lo propuesto.
const SAME_GRAMS = 0.05

export function fieldUnit(food: Food | undefined, grams: number): FieldUnit | null {
  if (!food) return null
  const portion = food.portionUnitId === null
    ? undefined
    : food.units.find((unit) => unit.id === food.portionUnitId)
  if (portion) {
    const quarters = roundToQuarter(grams / portion.grams)
    // Con la holgura de «cambiado»: escribir «¼» tiene que dar los mismos gramos que se proponían.
    if (quarters >= 0.25 && Math.abs(grams - quarters * portion.grams) <= SAME_GRAMS) {
      return { name: portion.name, grams: portion.grams }
    }
  }
  const unit = displayUnit(food)
  if (!unit) return null
  const count = Math.round(grams / unit.grams)
  return count >= 1 && Math.abs(grams - count * unit.grams) <= SAME_GRAMS
    ? { name: unit.name, grams: unit.grams }
    : null
}

export function amountText(grams: number, unit: FieldUnit | null): string {
  return unit
    ? formatQuarter(grams / unit.grams) ?? formatNumber(grams / unit.grams, 2)
    : formatNumber(grams, 2)
}

export function gramsFromText(text: string, unit: FieldUnit | null): number | null {
  const amount = parseAmount(text)
  if (amount === null) return null
  const grams = Math.round(amount * (unit?.grams ?? 1) * 100) / 100
  return grams <= MAX_GRAMS ? grams : null
}

// Como `gramsFromText`, con el tope de lo que come una persona.
export function personGrams(text: string, unit: FieldUnit | null): number | null {
  const grams = gramsFromText(text, unit)
  return grams !== null && grams <= PERSON_MAX_GRAMS ? grams : null
}

export function unitLabel(unit: FieldUnit | null, amount: number): string {
  return unit ? pluralizeUnit(amount, unit.name).replace(/^\S+\s/, '') : 'g'
}

// Los gramos (o raciones, si es un plato preparado) que una línea de «Sale del stock» lleva escritos; null si no valen.
export function lineAmount(line: Pick<ProposalLine, 'unit' | 'fieldUnit'>, text: string): number | null {
  return line.unit === 'servings' ? parseDecimal(text) : gramsFromText(text, line.fieldUnit ?? null)
}

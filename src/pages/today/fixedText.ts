import { formatDecimal } from '@/lib/decimal'
import type { FixedLine } from '@/lib/dayPortions'
import { pluralizeUnit } from '@/lib/text'

const quantityText = (amount: number, unitName: string | null): string =>
  unitName === null ? `${formatDecimal(amount)} g` : pluralizeUnit(amount, unitName)

export function fixedText(line: FixedLine): string {
  if (line.amount === null) {
    return line.estimatedG === null ? `${line.foodName} · a gusto` : `${line.foodName} · a gusto (cuenta ≈ ${line.estimatedG} g, estimado)`
  }
  return `${line.foodName} ${quantityText(line.amount, line.unitName)}`
}

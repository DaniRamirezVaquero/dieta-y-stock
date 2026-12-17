import { formatNumber } from '@/lib/nutrition'

type Amount = number | string
type Macros = { kcal: Amount; protein: Amount; carbs: Amount; fat: Amount }

const toNumber = (value: Amount): number => (typeof value === 'number' ? value : Number(value.replace(',', '.')) || 0)

// «61 kcal · P 3 · H 4 · G 3»: las macros por 100 g de un alimento, del catálogo (números) o de un borrador (texto).
export function macrosLine(macros: Macros): string {
  return `${formatNumber(toNumber(macros.kcal))} kcal · P ${formatNumber(toNumber(macros.protein))} · H ${formatNumber(toNumber(macros.carbs))} · G ${formatNumber(toNumber(macros.fat))}`
}

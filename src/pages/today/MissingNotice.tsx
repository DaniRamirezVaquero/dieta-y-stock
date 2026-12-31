import { TriangleAlert } from 'lucide-react'
import type { Catalog } from '@/lib/dayPortions'
import { formatDecimal } from '@/lib/decimal'
import type { MissingLine } from '@/lib/mealLogs'
import { pluralizeUnit } from '@/lib/text'
import { MealNoticeRow } from './MealNoticeRow'

function missingText(line: MissingLine, catalog: Catalog): string {
  if (line.dishId !== null) return `${pluralizeUnit(line.quantity, 'ración')} de ${catalog.dishes.get(line.dishId)?.name ?? 'un plato'}`
  const name = (line.foodId ? catalog.foods.get(line.foodId)?.name : undefined) ?? 'un alimento'
  return `${formatDecimal(line.quantity, 0)} g de ${name.toLowerCase()}`
}

// Lo que no había en casa al confirmar, como un aviso más de la tarjeta.
export function MissingNotice({ missing, catalog }: { missing: MissingLine[]; catalog: Catalog }) {
  if (missing.length === 0) return null
  return (
    <MealNoticeRow
      icon={TriangleAlert}
      role="status"
      note
      name={`Faltaban ${missing.map((line) => missingText(line, catalog)).join(', ')} al confirmar.`}
    />
  )
}

import { TriangleAlert } from 'lucide-react'
import { Notice } from '@/components/Notice'
import type { Catalog } from '@/lib/dayPortions'
import { formatDecimal } from '@/lib/decimal'
import type { MissingLine } from '@/lib/mealLogs'
import { pluralizeUnit } from '@/lib/text'
import { MEAL_NOTICE_CLASS } from './mealNoticeClass'

function missingText(line: MissingLine, catalog: Catalog): string {
  if (line.dishId !== null) return `${pluralizeUnit(line.quantity, 'ración')} de ${catalog.dishes.get(line.dishId)?.name ?? 'un plato'}`
  const name = (line.foodId ? catalog.foods.get(line.foodId)?.name : undefined) ?? 'un alimento'
  return `${formatDecimal(line.quantity, 0)} g de ${name.toLowerCase()}`
}

// Lo que no había en casa al confirmar, como un aviso más de la tarjeta.
export function MissingNotice({ missing, catalog, onCard }: { missing: MissingLine[]; catalog: Catalog; onCard: boolean }) {
  if (missing.length === 0) return null
  return (
    <div role="status" data-meal-notice className={MEAL_NOTICE_CLASS}>
      <Notice icon={TriangleAlert} onCard={onCard} title={`Faltaban ${missing.map((line) => missingText(line, catalog)).join(', ')} al confirmar.`} />
    </div>
  )
}

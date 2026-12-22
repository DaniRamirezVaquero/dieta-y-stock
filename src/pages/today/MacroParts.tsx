import { Fragment } from 'react'
import { formatDecimal } from '@/lib/decimal'
import type { Macros } from '@/lib/nutrition'

// «P 60 · H 95 · G 75»: el desglose de unas kcal, a su lado.
export function MacroParts({ macros }: { macros: Macros }) {
  const parts: ReadonlyArray<[string, string, number]> = [
    ['P', 'proteína', macros.protein],
    ['H', 'hidratos', macros.carbs],
    ['G', 'grasa', macros.fat],
  ]
  // Solo el bloque: la separación la pone quien lo usa, sin punto delante para que no quede un «·» colgando.
  return (
    <span data-macros className="whitespace-nowrap">
      {parts.map(([letter, title, value], index) => (
        <Fragment key={letter}>
          {index > 0 && <span aria-hidden>{' · '}</span>}
          <span aria-label={`${title} ${formatDecimal(value, 0)} gramos`}>
            {letter} {formatDecimal(value, 0)}
          </span>
        </Fragment>
      ))}
    </span>
  )
}

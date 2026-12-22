import { Fragment } from 'react'
import { formatDecimal } from '@/lib/decimal'
import type { Macros } from '@/lib/nutrition'

// «· P 60 · H 95 · G 75»: el desglose de unas kcal, pegado a ellas en la misma línea.
export function MacroParts({ macros }: { macros: Macros }) {
  const parts: ReadonlyArray<[string, string, number]> = [
    ['P', 'proteína', macros.protein],
    ['H', 'hidratos', macros.carbs],
    ['G', 'grasa', macros.fat],
  ]
  return (
    <>
      {/* El punto va pegado a las kcal; el desglose es un bloque que baja entero si no cabe. */}
      {'\u00a0· '}
      <span className="whitespace-nowrap">
        {parts.map(([letter, title, value], index) => (
          <Fragment key={letter}>
            {index > 0 && <span aria-hidden>{' · '}</span>}
            <span aria-label={`${title} ${formatDecimal(value, 0)} gramos`}>
              {letter} {formatDecimal(value, 0)}
            </span>
          </Fragment>
        ))}
      </span>
    </>
  )
}

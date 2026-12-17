import { formatDecimal } from '@/lib/decimal'
import { formatQuarter } from '@/lib/fractions'
import { pluralizeUnit } from '@/lib/text'

// La cantidad de una fila de comida: gramos, o «1½ cacitos» si va en unidades de ración.
export function Quantity({ grams, units, unitName }: { grams: number; units: number | null; unitName: string | null }) {
  const [value, unit] =
    units === null
      ? [formatDecimal(grams), 'g']
      : [
          formatQuarter(units) ?? formatDecimal(units),
          // «1½ cacitos»: la fracción va en plural; solo «½» se queda en singular.
          pluralizeUnit(Math.ceil(units), unitName ?? 'ud').replace(/^\S+\s/, ''),
        ]
  return (
    <span className="text-quantity whitespace-nowrap tabular-nums">
      {value}
      <small className="text-label font-normal text-muted-foreground"> {unit}</small>
    </span>
  )
}

import { formatDecimal } from '@/lib/decimal'
import { formatQuarter } from '@/lib/fractions'
import { pluralizeUnit } from '@/lib/text'

// La cantidad de una fila de comida: gramos, o «1½ cacitos» si va en unidades de ración.
// `plain`: sin tamaños propios, para meterla dentro de otro texto (la cantidad de antes, tachada).
export function Quantity({ grams, units, unitName, plain }: { grams: number; units: number | null; unitName: string | null; plain?: boolean }) {
  const [value, unit] =
    units === null
      ? [formatDecimal(grams), 'g']
      : [
          formatQuarter(units) ?? formatDecimal(units),
          // «1½ cacitos»: la fracción va en plural; solo «½» se queda en singular.
          pluralizeUnit(Math.ceil(units), unitName ?? 'ud').replace(/^\S+\s/, ''),
        ]
  if (plain) return <>{`${value} ${unit}`}</>
  return (
    <span className="text-quantity whitespace-nowrap tabular-nums">
      {value}
      <small className="text-label font-normal text-muted-foreground"> {unit}</small>
    </span>
  )
}

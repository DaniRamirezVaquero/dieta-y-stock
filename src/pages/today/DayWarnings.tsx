import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { formatDecimal } from '@/lib/decimal'
import type { DayWarning } from '@/lib/dayWarnings'
import type { ShortfallReason } from '@/lib/dayPortions'
import { MEAL_LABEL, mealWithArticle, type MealType } from '@/lib/dietLabels'

function reasonText(reason: ShortfallReason, hasShake: boolean): string {
  if (reason === 'no_main') return 'Ninguna comida de hoy tiene una proteína que se pueda ajustar.'
  if (reason === 'capped') return 'La dieta de hoy trae menos proteína que tu objetivo y no se fuerza. Si es cosa de la nutricionista, no hace falta hacer nada.'
  if (reason === 'rounds') return 'No se ha podido repartir del todo entre las comidas.'
  return `Los platos ya llevan la ración máxima${hasShake ? ' y ya cuenta el batido' : ''}. Consulta con tu nutricionista o añade proteína a mano.`
}

function warningContent(warning: DayWarning, mealLink?: (meal: MealType) => string): ReactNode {
  if (warning.kind === 'shortfall') {
    return (
      <>
        A <strong>{warning.name}</strong> le faltan {formatDecimal(warning.grams, 0)} g de proteína hoy.{' '}
        {reasonText(warning.reason, warning.hasShake)}
      </>
    )
  }
  const label = MEAL_LABEL[warning.meal].toLowerCase()
  if (warning.kind === 'protein_low') {
    return (
      <>
        <strong>
          {warning.name}, hoy vas a quedarte en ~{formatDecimal(warning.forecastG, 0)} g de proteína
        </strong>{' '}
        (objetivo {formatDecimal(warning.targetG, 0)}).
        {mealLink && (
          <>
            {/* En su propia línea: dentro del párrafo, sus 44 px abrían el interlineado. */}
            <Link to={mealLink(warning.meal)} className="-mb-2 flex min-h-11 w-fit items-center font-[650] underline">
              Ver {mealWithArticle(warning.meal)}
            </Link>
          </>
        )}
      </>
    )
  }
  const why = warning.reason === 'free' ? `la ${label} de hoy es libre` : `la dieta no tiene ${label} hoy`
  return (
    <>
      <strong>{warning.name}:</strong> el batido no se ha añadido, {why}.
    </>
  )
}

// Bloques de aviso de la dieta del día (sin controles, así que cada uno es una región «status»).
// `mealLink`: a dónde lleva «Ver la merienda» del aviso de proteína baja (la tarjeta de «Hoy» que lleva el botón).
export function DayWarnings({ warnings, mealLink }: { warnings: DayWarning[]; mealLink?: (meal: MealType) => string }) {
  return (
    <>
      {warnings.map((warning) => (
        <p
          key={warning.key}
          role="status"
          className="flex items-start gap-2 rounded-card bg-warning-soft p-3 text-body text-warning-foreground"
        >
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <span>{warningContent(warning, mealLink)}</span>
        </p>
      ))}
    </>
  )
}

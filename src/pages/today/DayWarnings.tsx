import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { formatDecimal } from '@/lib/decimal'
import type { DayWarning } from '@/lib/dayWarnings'
import type { ShortfallReason } from '@/lib/dayPortions'
import { MEAL_LABEL, mealWithArticle, type MealType } from '@/lib/dietLabels'
import { proteinLowTitle } from './proteinLowTitle'

type Voice = {
  // A quien mira se le habla de tú; de los demás se habla por su nombre.
  self: boolean
  isToday: boolean
}

function reasonText(reason: ShortfallReason, hasShake: boolean, { self, isToday }: Voice): string {
  const day = isToday ? 'hoy' : 'ese día'
  if (reason === 'no_main') return `Ninguna comida de ${day} tiene una proteína que se pueda ajustar.`
  if (reason === 'capped') return `La dieta de ${day} trae menos proteína que ${self ? 'tu' : 'su'} objetivo y no se fuerza. Si es cosa de ${self ? 'tu' : 'su'} nutricionista, no hace falta hacer nada.`
  if (reason === 'rounds') return 'No se ha podido repartir del todo entre las comidas.'
  return `Los platos ya llevan la ración máxima${hasShake ? ' y ya cuenta el batido' : ''}. Consulta con ${self ? 'tu' : 'su'} nutricionista o añade proteína a mano.`
}

function warningContent(warning: DayWarning, voice: Voice, mealLink?: MealLink): ReactNode {
  const { self, isToday } = voice
  if (warning.kind === 'shortfall') {
    const missing = `${formatDecimal(warning.grams, 0)} g de proteína ${isToday ? 'hoy' : 'ese día'}`
    return (
      <>
        {self ? (
          <strong>Te faltan {missing}.</strong>
        ) : (
          <>
            A <strong>{warning.name}</strong> le faltan {missing}.
          </>
        )}{' '}
        {reasonText(warning.reason, warning.hasShake, voice)}
      </>
    )
  }
  if (warning.kind === 'protein_low') {
    return (
      <>
        <strong>{proteinLowTitle({ ...voice, name: warning.name, forecastG: warning.forecastG })}</strong> (objetivo{' '}
        {formatDecimal(warning.targetG, 0)}).
        {mealLink && (
          <>
            {/* En su propia línea: dentro del párrafo, sus 44 px abrían el interlineado. */}
            <Link to={mealLink(warning.meal, warning.userId)} className="-mb-2 flex min-h-11 w-fit items-center font-[650] underline">
              Ver {mealWithArticle(warning.meal)}
            </Link>
          </>
        )}
      </>
    )
  }
  const day = isToday ? 'hoy' : 'ese día'
  const why =
    warning.reason === 'free' ? `${mealWithArticle(warning.meal)} de ${day} es libre` : `la dieta no tiene ${MEAL_LABEL[warning.meal].toLowerCase()} ${day}`
  return (
    <>
      <strong>{self ? 'Tu batido' : `El batido de ${warning.name}`} no se ha añadido:</strong> {why}.
    </>
  )
}

type MealLink = (meal: MealType, userId: string) => string

type Props = {
  warnings: DayWarning[]
  // Quien mira.
  userId: string | null
  isToday: boolean
  // A dónde lleva «Ver la merienda» del aviso de proteína baja (la tarjeta de «Hoy» de esa persona, que lleva el botón).
  mealLink?: MealLink
}

// Bloques de aviso de la dieta del día (sin controles, así que cada uno es una región «status»).
export function DayWarnings({ warnings, userId, isToday, mealLink }: Props) {
  return (
    <>
      {warnings.map((warning) => (
        <p
          key={warning.key}
          role="status"
          className="flex items-start gap-2 rounded-card bg-warning-soft p-3 text-body text-warning-foreground"
        >
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <span>{warningContent(warning, { self: warning.userId === userId, isToday }, mealLink)}</span>
        </p>
      ))}
    </>
  )
}

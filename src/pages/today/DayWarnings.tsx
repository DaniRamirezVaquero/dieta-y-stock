import { Beef } from 'lucide-react'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { formatDecimal } from '@/lib/decimal'
import { shakeReason, type DayWarning } from '@/lib/dayWarnings'
import type { ShortfallReason } from '@/lib/dayPortions'
import { mealWithArticle, type MealType } from '@/lib/dietLabels'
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

type MealLink = (meal: MealType, userId: string) => string

type Props = {
  warnings: DayWarning[]
  // Quien mira.
  userId: string | null
  isToday: boolean
  // A dónde lleva «Ver la merienda» del aviso de proteína baja (la tarjeta de «Hoy» de esa persona, que lleva el botón).
  mealLink?: MealLink
}

function content(warning: DayWarning, voice: Voice) {
  const { self, isToday } = voice
  if (warning.kind === 'shortfall') {
    const missing = `${formatDecimal(warning.grams, 0)} g de proteína ${isToday ? 'hoy' : 'ese día'}`
    return {
      icon: Beef,
      // La dieta trae menos a propósito: no pide hacer nada.
      level: warning.reason === 'capped' ? ('note' as const) : ('attention' as const),
      title: self ? `Te faltan ${missing}` : `A ${warning.name} le faltan ${missing}`,
      detail: reasonText(warning.reason, warning.hasShake, voice),
    }
  }
  if (warning.kind === 'protein_low') {
    return {
      icon: Beef,
      level: 'attention' as const,
      title: proteinLowTitle({ ...voice, name: warning.name, forecastG: warning.forecastG }),
      detail: `${self ? 'Tu' : 'Su'} objetivo es ${formatDecimal(warning.targetG, 0)}.`,
    }
  }
  const reason = shakeReason(warning, isToday)
  return {
    icon: Beef,
    level: 'attention' as const,
    title: `${self ? 'Tu batido' : `El batido de ${warning.name}`} no se ha añadido`,
    detail: `${reason.charAt(0).toUpperCase()}${reason.slice(1)}.`,
  }
}

// Los avisos de la dieta del día, en filas; el recipiente lo pone quien la usa.
export function DayWarnings({ warnings, userId, isToday, mealLink }: Props) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {warnings.map((warning) => (
        <li key={warning.key} className="py-2.5">
          <Notice {...content(warning, { self: warning.userId === userId, isToday })}>
            {warning.kind === 'protein_low' && mealLink && (
              <Button asChild variant="outline" className="min-h-11 text-foreground">
                <Link to={mealLink(warning.meal, warning.userId)}>Ver {mealWithArticle(warning.meal)}</Link>
              </Button>
            )}
          </Notice>
        </li>
      ))}
    </ul>
  )
}

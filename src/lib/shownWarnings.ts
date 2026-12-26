import { compensationState } from '@/lib/compensationState'
import { todayWarnings, type DayWarning } from '@/lib/dayWarnings'
import type { DayView } from '@/lib/dayView'
import type { MealConfirmation } from '@/lib/mealLogs'

type Viewer = { userId: string | null; mine: boolean }

// Los avisos de la dieta que ve quien mira: en «Mi día», solo los suyos. Con la propuesta de aligerar delante, el de su
// proteína espera: la propuesta ya dice cuánta faltaría, y añadir comida a la vez que se recorta sería contradecirse.
export function shownWarnings(view: DayView, confirmations: MealConfirmation[], date: string, now: Date, { userId, mine }: Viewer): DayWarning[] {
  const lightening = userId !== null && compensationState(view, userId, date, now).offer !== null
  return todayWarnings(view, confirmations, date, now).filter((warning) => {
    if (warning.userId !== userId) return !mine
    return !lightening || warning.kind === 'shake'
  })
}

// Lo que pide atención en la lista de «Hoy»: que la dieta traiga menos proteína a propósito no pide hacer nada, y se queda
// en «Pendientes».
export const needsAttention = (warning: DayWarning): boolean => !(warning.kind === 'shortfall' && warning.reason === 'capped')

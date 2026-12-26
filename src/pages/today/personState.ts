import { isNoPlanDay, type DayPerson } from '@/lib/dayView'
import type { MenuEntry } from '@/lib/dayMenu'
import { isEstimated, SIZE_TEXT } from '@/lib/mealConfirmationText'
import type { MealLog } from '@/lib/mealLogs'
import type { Macros } from '@/lib/nutrition'
import type { StateKind } from './choiceIcons'
import { eatsNothing } from './compensationView'

// Lo que la tarjeta dice de una persona en una comida: círculo, texto y, ya registrada, sus cifras.
export type PersonMealState = {
  kind: StateKind
  // En tercera persona («comió») o, en «Mi día», en primera («Comí»).
  text: string
  kcal: number | null
  estimated: boolean
  // Solo con estimación: el desglose de esas kcal.
  macros: Macros | null
  note: string | null
}

type Wording = readonly [third: string, first: string]

const PENDING: Wording = ['pendiente', 'Pendiente']
const PLAN_AWAY: Wording = ['come fuera', 'Como fuera']
const NO_PLAN: Wording = ['sin plan', 'Sin plan']
const LIGHTENED: Wording = ['aligerada', 'Aligerada']
const LIGHT_DINNER: Wording = ['cena ligera', 'Cena ligera']
const DROPPED: Wording = ['quitada', 'Quitada']

const sized = (base: Wording, log: MealLog): Wording => {
  if (isEstimated(log)) return base
  const size = SIZE_TEXT[log.awaySize ?? 'normal']
  return [`${base[0]} (${size})`, `${base[1]} (${size})`]
}

function loggedWording(log: MealLog): Wording {
  if (log.auto) return ['fuera · estaba planificado', 'Fuera · estaba planificado']
  switch (log.status) {
    case 'eaten':
      return ['comió', 'Comí']
    case 'adjusted':
      return ['ajustada', 'Ajustada']
    case 'other':
      return ['otra cosa', 'Otra cosa']
    case 'away':
      return sized(['fuera', 'Fuera'], log)
    case 'free':
      return sized(['libre', 'Libre'], log)
    case 'unrecorded':
      return ['sin registrar', 'Sin registrar']
    default:
      return ['se la saltó', 'Me la salté']
  }
}

const state = (kind: StateKind, wording: Wording, first: boolean): PersonMealState => ({
  kind,
  text: wording[first ? 1 : 0],
  kcal: null,
  estimated: false,
  macros: null,
  note: null,
})

export function loggedState(log: MealLog, first: boolean): PersonMealState {
  const base = state(log.status, loggedWording(log), first)
  const estimated = isEstimated(log)
  return {
    ...base,
    text: log.autoConfirmed ? `${base.text} · apuntada sola` : base.text,
    // Lo resuelto solo («fuera» del plan) no enseña cifras.
    kcal: log.macros && !log.auto ? Math.round(log.macros.kcal) : null,
    estimated,
    macros: estimated ? log.macros : null,
    note: log.estimate?.text || null,
  }
}

type Input = { person: DayPerson; entry: MenuEntry; menu: MenuEntry[]; log: MealLog | undefined; first: boolean }

export function personMealState({ person, entry, menu, log, first }: Input): PersonMealState {
  if (log) return loggedState(log, first)
  if (eatsNothing(person, entry.meal)) return state('light', DROPPED, first)
  if (!entry.isFree && isNoPlanDay(person, menu)) return state('pending', NO_PLAN, first)
  if (person.awayMeals.includes(entry.meal)) return state('away', PLAN_AWAY, first)
  if (person.substituted?.includes(entry.meal)) return state('light', LIGHT_DINNER, first)
  if (person.lightened?.includes(entry.meal)) return state('light', LIGHTENED, first)
  return state('pending', PENDING, first)
}

// ¿Comió el plato del plan?
export const atePlan = (log: MealLog | undefined): boolean => log?.status === 'eaten' || log?.status === 'adjusted'

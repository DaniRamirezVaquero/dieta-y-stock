import { SHORTFALL_SHOW_G, type DayPortions, type ShortfallReason } from '@/lib/dayPortions'
import type { MealType } from '@/lib/dietLabels'
import { isNoPlanDay, type DayPerson, type DayView } from '@/lib/dayView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { belowProteinTarget } from '@/lib/targetTolerance'
import { expectedProtein, proteinLow } from '@/lib/proteinForecast'

export { SHORTFALL_SHOW_G }

export type DayWarning = { key: string; userId: string; name: string } & (
  // Solo de proteína: los hidratos que faltan son margen y no se avisan (fase 41 A).
  | { kind: 'shortfall'; grams: number; reason: ShortfallReason; hasShake: boolean }
  | { kind: 'shake'; meal: MealType; reason: 'missing' | 'free' }
  // Fase 36 C: la previsión del día queda por debajo del objetivo de proteína y aún se puede arreglar.
  | { kind: 'protein_low'; meal: MealType; forecastG: number; targetG: number }
)

// Lo que falta de proteína: contra el objetivo y con lo que se prevé comer (`expected`, lo ya comido más lo que queda del
// plan), la misma referencia que el aviso de proteína baja. Sin previsión (otro día), lo que el motor no llega a cubrir.
function shortfallOf(person: DayPerson, expected: number | null): DayWarning[] {
  const { member, portions } = person
  if (!portions) return []
  const reason = portions.shortfallReason.protein
  const target = person.status?.status === 'ready' ? person.status.target.proteinG : null
  if (expected !== null && target !== null && !belowProteinTarget(expected, target)) return []
  const grams = expected !== null && target !== null ? target - expected : portions.shortfall.protein
  if (reason === null || grams < SHORTFALL_SHOW_G) return []
  return [
    {
      key: `${member.userId}-protein`,
      userId: member.userId,
      name: member.displayName,
      kind: 'shortfall',
      grams,
      reason,
      hasShake: portions.shake !== null,
    },
  ]
}

function shakeOf({ member, portions }: DayPerson): DayWarning[] {
  const skipped: DayPortions['shakeSkipped'] | undefined = portions?.shakeSkipped
  if (!skipped) return []
  return [
    { key: `${member.userId}-shake`, userId: member.userId, name: member.displayName, kind: 'shake', meal: skipped.meal, reason: skipped.reason },
  ]
}

// Los avisos de la dieta del día: la proteína que no llega a cubrirse y el batido que no se ha podido añadir, por persona.
// Con `expectedOf` (hoy) la proteína se mide con lo ya comido; sin él, solo con el plan. En un día sin plan no se
// pide nada del plan (mejora 104): con `menu`, quien lo tiene así no avisa.
export function dayWarnings(
  people: DayPerson[],
  expectedOf?: (userId: string) => number | null,
  menu?: DayView['menu'],
): DayWarning[] {
  return people
    .filter((person) => !menu || !isNoPlanDay(person, menu))
    .flatMap((person) => [...shortfallOf(person, expectedOf?.(person.member.userId) ?? null), ...shakeOf(person)])
}

// Los avisos del mismo día (solo hoy): quien va a quedarse por debajo de su objetivo de proteína con lo que ya ha comido.
export function proteinLowWarnings(view: DayView, confirmations: MealConfirmation[], date: string, now: Date): DayWarning[] {
  return view.people.flatMap(({ member }): DayWarning[] => {
    const low = proteinLow(view, confirmations, date, now, member.userId)
    if (!low) return []
    return [
      { key: `${member.userId}-protein-low`, userId: member.userId, name: member.displayName, kind: 'protein_low', meal: low.meal, forecastG: low.forecastG, targetG: low.targetG },
    ]
  })
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`
}

// Nombres sin repetir, en el orden de las personas.
function namesOf(warnings: DayWarning[], kind: DayWarning['kind']): string[] {
  return [...new Set(warnings.filter((warning) => warning.kind === kind).map((warning) => warning.name))]
}

// Resumen en minúscula para la fila de «Hoy» («falta proteína a Ana y Leo»); la que falta en el plan pesa más que la proteína baja y esta, más que el batido.
export function warningsFragment(warnings: DayWarning[]): string | null {
  const short = namesOf(warnings, 'shortfall')
  if (short.length > 0) return `falta proteína a ${joinNames(short)}`
  const low = namesOf(warnings, 'protein_low')
  if (low.length > 0) return `proteína baja a ${joinNames(low)}`
  const shake = namesOf(warnings, 'shake')
  if (shake.length > 0) return `batido sin añadir a ${joinNames(shake)}`
  return null
}

// Todos los avisos de hoy, con una sola referencia para la proteína: el objetivo y la previsión del día (lo comido más lo
// que queda). Si ya hay aviso de proteína baja, con su ayuda concreta, no se repite como «le faltan N g».
export function todayWarnings(view: DayView, confirmations: MealConfirmation[], date: string, now: Date): DayWarning[] {
  const lows = proteinLowWarnings(view, confirmations, date, now)
  const lowUsers = new Set(lows.map((warning) => warning.userId))
  const base = dayWarnings(view.people, (userId) => expectedProtein(view, confirmations, date, userId), view.menu).filter(
    (warning) => !(warning.kind === 'shortfall' && lowUsers.has(warning.userId)),
  )
  return [...base, ...lows]
}

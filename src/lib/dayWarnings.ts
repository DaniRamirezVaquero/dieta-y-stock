import { SHORTFALL_SHOW_G, type DayPortions, type ShortfallReason } from '@/lib/dayPortions'
import { MEAL_LABEL, mealWithArticle, type MealType } from '@/lib/dietLabels'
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

const list = (items: string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`)

type Named = { userId: string; name: string }

// Las personas de esos avisos, sin repetir; quien mira, la primera.
function peopleOf(warnings: DayWarning[], selfId: string | null): { self: boolean; others: string[] } {
  const people = new Map(warnings.map(({ userId, name }): [string, Named] => [userId, { userId, name }]))
  return {
    self: selfId !== null && people.has(selfId),
    others: [...people.values()].filter((person) => person.userId !== selfId).map((person) => person.name),
  }
}

function proteinText({ self, others }: ReturnType<typeof peopleOf>): string {
  if (!self) return `falta proteína a ${list(others)}`
  return others.length === 0 ? 'te falta proteína' : `os falta proteína a ${list(['ti', ...others.map((name) => `a ${name}`)])}`
}

function shakeText({ self, others }: ReturnType<typeof peopleOf>): string {
  if (!self) return `batido sin añadir a ${list(others)}`
  return others.length === 0 ? 'batido sin añadir' : `batido sin añadir a ${list(['ti', ...others.map((name) => `a ${name}`)])}`
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const oneOf = (self: boolean, name: string) => ({ self, others: self ? [] : [name] })

// El título del aviso de una persona, con la misma voz que el resumen.
export const proteinTitle = (self: boolean, name: string): string => capitalize(proteinText(oneOf(self, name)))
export const shakeTitle = (self: boolean, name: string): string => capitalize(shakeText(oneOf(self, name)))

// Por qué no se ha podido añadir el batido: «el almuerzo de hoy es libre».
export function shakeReason(warning: Extract<DayWarning, { kind: 'shake' }>, isToday: boolean): string {
  const day = isToday ? 'hoy' : 'ese día'
  return warning.reason === 'free'
    ? `${mealWithArticle(warning.meal)} de ${day} es libre`
    : `la dieta no tiene ${MEAL_LABEL[warning.meal].toLowerCase()} ${day}`
}

// Resumen en minúscula de los avisos de otro día («te falta proteína · batido sin añadir a Ana»). Que el plan no llegue o que
// el día vaya a quedarse corto es lo mismo para quien lo lee: falta proteína. El batido sin añadir de quien ya sale
// por la proteína no se repite: es su causa, y «Pendientes» lo explica.
export function warningsFragment(warnings: DayWarning[], selfId: string | null): string | null {
  const protein = warnings.filter((warning) => warning.kind !== 'shake')
  const short = new Set(protein.map((warning) => warning.userId))
  const shake = warnings.filter((warning) => warning.kind === 'shake' && !short.has(warning.userId))
  const texts = [
    ...(protein.length > 0 ? [proteinText(peopleOf(protein, selfId))] : []),
    ...(shake.length > 0 ? [shakeText(peopleOf(shake, selfId))] : []),
  ]
  return texts.length > 0 ? texts.join(' · ') : null
}

// Todos los avisos de hoy (o de un día futuro), con una sola referencia para la proteína: el objetivo y la previsión del día (lo comido más lo
// que queda). Si ya hay aviso de proteína baja, con su ayuda concreta, no se repite como «le faltan N g».
export function todayWarnings(view: DayView, confirmations: MealConfirmation[], date: string, now: Date): DayWarning[] {
  const lows = proteinLowWarnings(view, confirmations, date, now)
  const lowUsers = new Set(lows.map((warning) => warning.userId))
  const base = dayWarnings(view.people, (userId) => expectedProtein(view, confirmations, date, userId), view.menu).filter(
    (warning) => !(warning.kind === 'shortfall' && lowUsers.has(warning.userId)),
  )
  // Por persona, en el orden de la casa.
  return view.people.flatMap(({ member }) => [...base, ...lows].filter((warning) => warning.userId === member.userId))
}

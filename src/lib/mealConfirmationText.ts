import type { Catalog } from '@/lib/dayPortions'
import { ateAtHome } from '@/lib/mealIntake'
import type { AwaySize, MealConfirmation, MealLog, MissingLine } from '@/lib/mealLogs'

export const SIZE_TEXT: Record<AwaySize, string> = { light: 'ligera', normal: 'normal', heavy: 'copiosa' }

type Person = { member: { userId: string; displayName: string } }

// ¿Sus cifras son una estimación escrita (IA o a mano), y no el tamaño ligera/normal/copiosa?
export const isEstimated = (log: MealLog): boolean => log.estimate !== undefined && log.estimate.source !== 'sizes'

// Lo que hizo una persona, en tercera persona: «comió esto».
export function logText(log: MealLog): string {
  if (log.autoConfirmed) return 'comió esto (apuntada sola)'
  switch (log.status) {
    case 'eaten':
      return 'comió esto'
    case 'adjusted':
      return 'la ajustó'
    case 'away':
      return isEstimated(log) ? 'fuera de casa (estimado)' : `fuera de casa (${SIZE_TEXT[log.awaySize ?? 'normal']})`
    case 'free':
      return isEstimated(log) ? 'comida libre (estimada)' : `comida libre (${SIZE_TEXT[log.awaySize ?? 'normal']})`
    case 'unrecorded':
      return 'sin registrar'
    case 'other':
      return 'comió otra cosa'
    default:
      return 'se la saltó'
  }
}

const SAME_FOR_ALL: Partial<Record<MealLog['status'], string>> = {
  eaten: 'Confirmada',
  away: 'Fuera de casa',
  skipped: 'Saltada',
  unrecorded: 'Sin registrar',
  other: 'Otra cosa',
  free: 'Comida libre',
}

// La que se resuelve sola porque toda la casa la tenía fuera en el plan.
export const AUTO_AWAY_TEXT = 'Fuera de casa · estaba planificado'

// La que apuntó el servidor solo, 2 h después de la hora de cada persona.
export const AUTO_CONFIRMED_TEXT = 'Apuntada sola'

// Para quién es una cantidad sumada; null si es de una sola persona.
export function forWhomText(diners: number): string | null {
  if (diners <= 1) return null
  return diners === 2 ? 'para los dos' : `para ${diners}`
}

// Cómo quedó la comida: una palabra si todos hicieron lo mismo; si no, lo de cada persona.
export function confirmationSummary(confirmation: MealConfirmation, people: Person[]): string {
  if (confirmation.auto) return AUTO_AWAY_TEXT
  const { logs } = confirmation
  if (logs.length > 0 && logs.every((log) => log.autoConfirmed)) return AUTO_CONFIRMED_TEXT
  const first = logs[0]?.status
  const same = first === undefined ? undefined : SAME_FOR_ALL[first]
  // Una apuntada sola no se esconde tras «Confirmada»: se dice quién la tiene así.
  if (same && logs.every((log) => log.status === first && !log.autoConfirmed)) return same
  const states = people.flatMap((person) => {
    const log = logs.find((item) => item.userId === person.member.userId)
    return log ? [`${person.member.displayName} ${logText(log)}`] : []
  })
  return states.join(' · ')
}

// Qué se avisa tras deshacer lo de `log` (`name` null = lo de quien mira). Lo compartido (la olla, o todo en las
// confirmaciones antiguas) vuelve con la última persona que comió de ello. Lo que se resolvió solo no cuenta.
export function undoneText(name: string | null, log: MealLog, others: MealLog[]): string {
  const real = others.filter((other) => !other.auto)
  const done = real.length === 0 ? 'Confirmación deshecha.' : `Deshecho ${name === null ? 'lo tuyo' : `lo de ${name}`}.`
  // Lo que no se comió en casa no sacó nada del stock.
  if (!ateAtHome(log.status)) return done
  if (real.length === 0) return `${done} Lo que salió vuelve al stock.`
  if (log.fromPot && real.some((other) => other.fromPot)) {
    return `${done} Vuelve al stock lo que salió solo por ${name === null ? 'tu' : 'su'} parte; lo compartido sigue fuera.`
  }
  return `${done} ${name === null ? 'Lo tuyo' : 'Lo suyo'} vuelve al stock.`
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1)

function missingName(line: MissingLine, catalog: Catalog): string {
  if (line.dishId !== null) return lowerFirst(catalog.dishes.get(line.dishId)?.name ?? 'un plato')
  return lowerFirst((line.foodId ? catalog.foods.get(line.foodId)?.name : undefined) ?? 'un alimento')
}

// Las faltas que tocan a quienes se ven: las suyas y, si alguno de ellos comió en casa, las de la olla. Quien comió
// fuera (o no comió) no ve las de otra persona. Sumadas por alimento o plato.
export function shownMissing(missing: MissingLine[], logs: MealLog[]): MissingLine[] {
  const atHome = logs.filter((log) => ateAtHome(log.status))
  const eaters = new Set(atHome.map((log) => log.userId))
  const totals = new Map<string, MissingLine>()
  for (const { userId, ...line } of missing) {
    if (userId === undefined ? eaters.size === 0 : !eaters.has(userId)) continue
    const key = `${line.foodId}|${line.dishId}`
    const quantity = Math.round(((totals.get(key)?.quantity ?? 0) + line.quantity) * 100) / 100
    totals.set(key, { ...line, quantity })
  }
  return [...totals.values()]
}

// Lo que dice la etiqueta de una comida contraída que se confirmó con faltas; null si no faltó nada.
export function missingBadgeText(missing: MissingLine[], catalog: Catalog): string | null {
  if (missing.length === 0) return null
  return missing.length === 1 ? `Faltó ${missingName(missing[0], catalog)}` : `Faltaron ${missing.length} cosas`
}

const shownKcal = (log: MealLog): number | null => (log.macros && !log.auto ? Math.round(log.macros.kcal) : null)

function ownText(log: MealLog): string {
  if (log.auto) return 'fuera de casa · estaba planificado'
  const base = {
    eaten: 'comió',
    adjusted: 'ajustada',
    other: 'otra cosa',
    away: isEstimated(log) ? 'fuera de casa' : `fuera de casa (${SIZE_TEXT[log.awaySize ?? 'normal']})`,
    free: isEstimated(log) ? 'libre' : `libre (${SIZE_TEXT[log.awaySize ?? 'normal']})`,
    unrecorded: 'sin registrar',
    skipped: 'se la saltó',
  }[log.status]
  return log.autoConfirmed ? `${base} · apuntada sola` : base
}

// Lo de una sola persona en una comida terminada de «Plan»: qué hizo y sus kcal (`estimated`: son una estimación).
export const ownConfirmation = (log: MealLog): { text: string; kcal: number | null; estimated: boolean } => ({
  text: ownText(log),
  kcal: shownKcal(log),
  estimated: isEstimated(log),
})

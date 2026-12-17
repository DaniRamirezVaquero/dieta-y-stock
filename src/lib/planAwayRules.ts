import { addDays, formatDayInline, isoWeekday } from '@/lib/dates'
import { MEAL_LABEL, WEEKDAY_LABEL, type MealType, type Weekday } from '@/lib/dietLabels'
import type { PlanAway } from '@/lib/planResolve'

// «Fuera» recurrente: esta persona hace esta comida fuera estos días de la semana.
export type AwayRule = {
  id: string
  userId: string
  meal: MealType
  weekdays: Weekday[] // ordenados 1…7
  startsOn: string
  endsOn: string | null // incluido; null = sin fin
}
export type AwayRuleInput = Omit<AwayRule, 'id'>

export const NO_DAYS_ERROR = 'Elige al menos un día.'
export const START_ERROR = 'Elige un «Desde» de hoy en adelante.'
export const END_ERROR = '«Hasta» no puede ser antes de «Desde».'

const WORKDAYS = 5
const WEEK_DAYS = 7
const WITH_ARTICLE: Record<MealType, string> = {
  breakfast: 'el desayuno',
  mid_morning: 'la media mañana',
  lunch: 'el almuerzo',
  snack: 'la merienda',
  dinner: 'la cena',
}

const key = (entry: PlanAway) => `${entry.date}|${entry.meal}|${entry.userId}`

// ¿La regla cubre esa comida ese día? Mismo criterio que private.away_rule_covers.
export function ruleCovers(rule: AwayRule, date: string, meal: MealType): boolean {
  return (
    rule.meal === meal &&
    rule.weekdays.includes(isoWeekday(date)) &&
    rule.startsOn <= date &&
    (rule.endsOn === null || date <= rule.endsOn)
  )
}

// Las ausencias efectivas de esas fechas: las marcadas a mano más las que cubre una regla, menos las anuladas.
// Sin duplicados; el orden no importa (resolveWeek agrupa por comida).
export function effectiveAway(manual: PlanAway[], rules: AwayRule[], skips: PlanAway[], dates: string[]): PlanAway[] {
  const skipped = new Set(skips.map(key))
  const fromRules = dates.flatMap((date) =>
    rules
      .filter((rule) => ruleCovers(rule, date, rule.meal))
      .map((rule) => ({ date, meal: rule.meal, userId: rule.userId }))
      .filter((entry) => !skipped.has(key(entry))),
  )
  const inDates = manual.filter((entry) => dates.includes(entry.date))
  return [...new Map([...inDates, ...fromRules].map((entry) => [key(entry), entry])).values()]
}

function joined(parts: string[]): string {
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}`
}

const isWorkWeek = (weekdays: Weekday[]) => weekdays.length === WORKDAYS && weekdays.every((day) => day <= WORKDAYS)

// «Lunes y miércoles», «Lunes, martes y viernes», «Todos los días», «De lunes a viernes».
export function weekdaysText(weekdays: Weekday[]): string {
  if (weekdays.length === WEEK_DAYS) return 'Todos los días'
  if (isWorkWeek(weekdays)) return 'De lunes a viernes'
  const text = joined(weekdays.map((day) => WEEKDAY_LABEL[day].toLowerCase()))
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// «Desayuno · lunes y miércoles · desde el lunes 30 nov».
export function ruleSummary(rule: AwayRule): string {
  const end = rule.endsOn ? ` · hasta el ${formatDayInline(rule.endsOn)}` : ''
  return `${MEAL_LABEL[rule.meal]} · ${weekdaysText(rule.weekdays).toLowerCase()} · desde el ${formatDayInline(rule.startsOn)}${end}`
}

// «Dani hará el desayuno fuera los lunes y miércoles.» Sábado y domingo son los únicos días con plural propio.
export function ruleAddedText(name: string, meal: MealType, weekdays: Weekday[]): string {
  const phrase = weekdaysText(weekdays).toLowerCase()
  const days =
    weekdays.length === WEEK_DAYS || isWorkWeek(weekdays)
      ? phrase
      : `los ${phrase.replace('sábado', 'sábados').replace('domingo', 'domingos')}`
  return `${name} hará ${WITH_ARTICLE[meal]} fuera ${days}.`
}

// Quitarla no reescribe el pasado: se borra si empieza hoy o después; si ya empezó, termina ayer.
export function removalFor(rule: AwayRule, today: string): { kind: 'delete' } | { kind: 'end'; endsOn: string } {
  return rule.startsOn >= today ? { kind: 'delete' } : { kind: 'end', endsOn: addDays(today, -1) }
}

// Validación del formulario antes de enviar; null si vale.
export function ruleInputError(input: AwayRuleInput, today: string): string | null {
  if (input.weekdays.length === 0) return NO_DAYS_ERROR
  if (!input.startsOn || input.startsOn < today) return START_ERROR
  if (input.endsOn !== null && input.endsOn < input.startsOn) return END_ERROR
  return null
}

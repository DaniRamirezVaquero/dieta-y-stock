import type { MenuEntry } from '@/lib/dayMenu'
import type { DayPerson } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { intakeFor, plannedMealMacros } from '@/lib/mealIntake'
import { SIZE_TEXT } from '@/lib/mealConfirmationText'
import type { AwaySize, MealConfirmation, MealLog } from '@/lib/mealLogs'
import type { Macros } from '@/lib/nutrition'
import type { Pills } from '@/components/Pills'

export const SIZE_OPTIONS = [
  { value: 'light', label: 'Ligera' },
  { value: 'normal', label: 'Normal' },
  { value: 'heavy', label: 'Copiosa' },
] as const satisfies Parameters<typeof Pills>[0]['options']

// Cómo está la comida libre de una persona: sin registro (cuenta como normal), marcada u otro registro guardado.
export type FreeMark =
  | { kind: 'derived' }
  // `log` solo cuando lleva lo que escribió la persona (fase 50): con cifras estimadas manda sobre el tamaño.
  | { kind: 'marked'; size: AwaySize; log?: MealLog }
  | { kind: 'other'; log: MealLog }

export function freeMarkOf(confirmation: MealConfirmation | undefined, userId: string): FreeMark {
  const log = confirmation?.logs.find((item) => item.userId === userId && !item.auto)
  if (!log) return { kind: 'derived' }
  if (log.status !== 'free') return { kind: 'other', log }
  return { kind: 'marked', size: log.awaySize ?? 'normal', ...(log.estimate ? { log } : {}) }
}

// ¿Lo guardado son cifras estimadas (no tamaños)?
export const hasEstimate = (mark: FreeMark): boolean =>
  mark.kind === 'marked' && mark.log?.estimate !== undefined && mark.log.estimate.source !== 'sizes'

export function shownSize(mark: FreeMark): AwaySize | null {
  return mark.kind === 'derived' ? 'normal' : mark.kind === 'marked' ? mark.size : null
}

export function freeMealMacros(person: DayPerson, meal: MealType, menu: MenuEntry[], size: AwaySize): Macros | null {
  return intakeFor('free', size, plannedMealMacros(person, meal, menu))
}

export type FreeSizeChange =
  | { kind: 'none' }
  | { kind: 'confirm'; log: MealLog }
  | { kind: 'replace'; log: MealLog }
  | { kind: 'undo' }

// Tocar un tamaño: con una estimación guardada, la quita (y «Normal» deshace); `text` es lo escrito, que se conserva.
export function freeSizeChange(
  mark: FreeMark,
  size: AwaySize,
  userId: string,
  macros: Macros | null,
  text?: string,
): FreeSizeChange {
  if (mark.kind === 'other') return { kind: 'none' }
  const estimated = hasEstimate(mark)
  if (!estimated && size === shownSize(mark)) return { kind: 'none' }
  if (size === 'normal') return mark.kind === 'marked' ? { kind: 'undo' } : { kind: 'none' }
  const estimate = text ? { estimate: { text, source: 'sizes' as const } } : {}
  const log: MealLog = { userId, status: 'free', awaySize: size, macros, fromPot: false, ...estimate }
  return { kind: mark.kind === 'marked' ? 'replace' : 'confirm', log }
}

// Guardar la estimación de una comida libre: manda su macros, con tamaño normal.
export function freeEstimateChange(mark: FreeMark, userId: string, macros: Macros, estimate: NonNullable<MealLog['estimate']>): FreeSizeChange {
  if (mark.kind === 'other') return { kind: 'none' }
  const log: MealLog = { userId, status: 'free', awaySize: 'normal', macros, fromPot: false, estimate }
  return { kind: mark.kind === 'marked' ? 'replace' : 'confirm', log }
}

export function freeMealTitle(marks: FreeMark[]): string {
  const sizes = marks.map(shownSize)
  const first = sizes[0]
  if (!first || first === 'normal' || sizes.some((size) => size !== first)) return 'Comida libre'
  return `Comida libre · ${SIZE_TEXT[first]}`
}

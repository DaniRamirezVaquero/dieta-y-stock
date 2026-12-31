import { addDays, daysBetween, formatDayInline } from '@/lib/dates'
import { GIRTH_FIELDS, type GirthKey } from '@/lib/girths'
import type { Measurement, MeasurementDraft } from '@/lib/profiles'

// Fase 43 C: la revisión cada 2 semanas (báscula → perímetros → fotos). Lógica pura; el asistente solo la orquesta.
export const REVIEW_EVERY_DAYS = 14

// La fecha propuesta para la siguiente revisión, contada desde el día de la que se acaba de hacer.
export const defaultNextReview = (from: string): string => addDays(from, REVIEW_EVERY_DAYS)

export type EmptyReviewChoice = {
  text: string
  // Sale sin tocar la fecha.
  keepLabel: string
  // Guarda `defaultNextReview(today)`; null si no hay nada que mover.
  moveLabel: string | null
}

// Al acabar el asistente sin apuntar nada: qué se pregunta sobre la fecha. `profile` null = sin perfil (no hay dónde guardarla).
export function emptyReviewChoice(profile: { nextReviewOn?: string | null | undefined } | null, today: string): EmptyReviewChoice {
  const noDate = 'Aún no tienes fecha para la próxima revisión.'
  if (!profile) return { text: noDate, keepLabel: 'Volver a Progreso', moveLabel: null }
  const current = profile.nextReviewOn
  const proposed = defaultNextReview(today)
  if (!current) return { text: noDate, keepLabel: 'Dejarla sin fecha', moveLabel: `Ponerla el ${formatDayInline(proposed)}` }
  const moveLabel = current < proposed ? `Pasar al ${formatDayInline(proposed)}` : null
  if (current <= today) return { text: 'La revisión sigue pendiente. Puedes hacerla otro día o pasar a la siguiente.', keepLabel: 'Dejarla pendiente', moveLabel }
  return { text: `Tu próxima revisión sigue siendo el ${formatDayInline(current)}.`, keepLabel: 'Mantener la fecha', moveLabel }
}

export type ReviewStatus =
  | { kind: 'none'; title: string; detail: string }
  | { kind: 'later' | 'today' | 'overdue'; days: number; title: string; detail: string }

const STEPS_TEXT = 'Báscula, perímetros y fotos'

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

// La tarjeta de «Próxima revisión»: sin fecha invita a empezar; el día de la revisión y los posteriores lo dicen.
export function reviewStatus(nextOn: string | null | undefined, today: string): ReviewStatus {
  if (!nextOn) return { kind: 'none', title: 'Programa tu primera revisión', detail: STEPS_TEXT }
  const days = daysBetween(today, nextOn)
  if (days === 0) return { kind: 'today', days, title: 'Hoy toca revisión', detail: `${STEPS_TEXT}. Cada paso se puede saltar.` }
  if (days < 0) {
    return { kind: 'overdue', days, title: `Revisión pendiente desde el ${formatDayInline(nextOn)}`, detail: `Hace ${plural(-days, 'día', 'días')} · ${STEPS_TEXT}` }
  }
  return {
    kind: 'later',
    days,
    title: `Próxima revisión: ${formatDayInline(nextOn)}`,
    detail: `${days === 1 ? 'Mañana' : `En ${plural(days, 'día', 'días')}`} · ${STEPS_TEXT}`,
  }
}

// Lo que el paso 1 (Tanita) puede traer; todo opcional salvo el peso, que es la clave de la medida.
export type TanitaInput = {
  weightKg: number | null
  bodyFatPct: number | null
  muscleMassKg: number | null
  waterPct: number | null
  visceralFat: number | null
  boneMassKg: number | null
}

export type GirthsInput = Record<GirthKey, number | null>

export const emptyGirths = (): GirthsInput => Object.fromEntries(GIRTH_FIELDS.map(({ key }) => [key, null])) as GirthsInput

export type ReviewDevice = 'tanita' | 'renpho'

// La báscula de la última vez (lo escrito a mano o lo del reloj no dicen cuál fue); null si no hay ninguna.
export function lastScale(measurements: Measurement[]): ReviewDevice | null {
  const last = measurements
    .filter((item) => item.source === 'tanita' || item.source === 'renpho')
    .reduce<Measurement | null>((found, item) => (!found || item.measuredOn > found.measuredOn ? item : found), null)
  return (last?.source as ReviewDevice | undefined) ?? null
}

export const lastDevice = (measurements: Measurement[]): ReviewDevice => lastScale(measurements) ?? 'tanita'

export type ReviewDraft =
  | { kind: 'nothing' }
  | { kind: 'needsWeight' }
  | { kind: 'draft'; draft: MeasurementDraft; existingId: string | null }

// Une lo que se apuntó en la revisión con la medida que ya hubiera ese día (una por persona y día): lo nuevo manda,
// lo que no se apuntó se conserva. Sin ninguna medida ese día hace falta el peso (la columna es obligatoria) y no se inventa.
export function buildReviewDraft(
  existing: Measurement | null,
  tanita: TanitaInput | null,
  girths: GirthsInput | null,
  today: string,
  // El peso apuntado aparte cuando no hay otro de ese día (solo perímetros, sin Tanita).
  fallbackWeightKg: number | null = null,
  // La casilla del paso 1; null = conservar la que ya tuviera la medida de ese día.
  visit: boolean | null = null,
  // En qué báscula se ha pesado.
  device: ReviewDevice = 'tanita',
): ReviewDraft {
  const anyTanita = tanita !== null && Object.values(tanita).some((value) => value !== null)
  const anyGirth = girths !== null && Object.values(girths).some((value) => value !== null)
  // Marcar o desmarcar la visita también es un cambio que guardar, aunque no se apunte ninguna cifra.
  const visitChanged = visit !== null && visit !== (existing?.visit ?? false)
  if (!anyTanita && !anyGirth && !visitChanged) return { kind: 'nothing' }
  const weightKg = tanita?.weightKg ?? existing?.weightKg ?? fallbackWeightKg
  if (weightKg === null) return { kind: 'needsWeight' }
  const pick = <T extends number | null>(next: T | undefined, before: number | null): number | null => (next ?? before)
  const source = anyTanita ? device : existing && existing.source !== 'health_connect' ? existing.source : 'manual'
  const draft: MeasurementDraft = {
    measuredOn: today,
    source,
    weightKg,
    bodyFatPct: pick(tanita?.bodyFatPct, existing?.bodyFatPct ?? null),
    muscleMassKg: pick(tanita?.muscleMassKg, existing?.muscleMassKg ?? null),
    boneMassKg: pick(tanita?.boneMassKg, existing?.boneMassKg ?? null),
    waterPct: pick(tanita?.waterPct, existing?.waterPct ?? null),
    visceralFat: pick(tanita?.visceralFat, existing?.visceralFat ?? null),
    deviceBmrKcal: existing?.deviceBmrKcal ?? null,
    waistCm: pick(girths?.waistCm, existing?.waistCm ?? null),
    hipCm: pick(girths?.hipCm, existing?.hipCm ?? null),
    chestCm: pick(girths?.chestCm, existing?.chestCm ?? null),
    bicepsRightCm: pick(girths?.bicepsRightCm, existing?.bicepsRightCm ?? null),
    bicepsLeftCm: pick(girths?.bicepsLeftCm, existing?.bicepsLeftCm ?? null),
    quadRightCm: pick(girths?.quadRightCm, existing?.quadRightCm ?? null),
    quadLeftCm: pick(girths?.quadLeftCm, existing?.quadLeftCm ?? null),
    gluteCm: pick(girths?.gluteCm, existing?.gluteCm ?? null),
    notes: existing?.notes ?? null,
    visit: visit ?? existing?.visit ?? false,
  }
  return { kind: 'draft', draft, existingId: existing?.id ?? null }
}

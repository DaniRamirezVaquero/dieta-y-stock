import { daysBetween, formatDayInline } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import type { Measurement, MeasurementDraft } from '@/lib/profiles'

// Issue 334: cada cifra puede estar en su rango y el conjunto ser imposible (y desplomar el objetivo).

// Margen por el redondeo de la báscula: músculo + grasa + hueso no pasa del peso más este tanto por uno.
const MASS_TOLERANCE = 1.02

// Lo imposible: no se guarda.
export function measurementIncoherence(draft: MeasurementDraft): string | null {
  const { weightKg, bodyFatPct, waterPct, muscleMassKg, boneMassKg } = draft
  if (bodyFatPct !== null && waterPct !== null && bodyFatPct + waterPct > 100) {
    return 'La grasa y el agua suman más del 100 % del peso. Revisa las dos cifras.'
  }
  if (muscleMassKg === null) return null
  const otherKg = (weightKg * (bodyFatPct ?? 0)) / 100 + (boneMassKg ?? 0)
  if (muscleMassKg + otherKg <= weightKg * MASS_TOLERANCE) return null
  const parts = [bodyFatPct === null ? null : 'grasa', boneMassKg === null ? null : 'hueso'].filter(Boolean).join(' y ')
  return parts
    ? `El músculo no cabe en el peso: descontando ${parts} quedan ${formatDecimal(Math.max(weightKg - otherKg, 0), 1)} kg.`
    : 'El músculo no puede pesar más que el cuerpo entero.'
}

// Lo raro pero posible: se avisa y se puede guardar.
const JUMP_MAX_AGE_DAYS = 90
const WEIGHT_JUMP_RATIO = 0.1
const FAT_JUMP_POINTS = 8
const MUSCLE_JUMP_RATIO = 0.1

export type JumpCandidate = {
  measuredOn: string
  source: Measurement['source']
  weightKg: number | null
  bodyFatPct: number | null
  muscleMassKg: number | null
}

type JumpField = 'weightKg' | 'bodyFatPct' | 'muscleMassKg'

const JUMPS: ReadonlyArray<{ field: JumpField; label: string; unit: string; isJump: (next: number, before: number) => boolean }> = [
  { field: 'weightKg', label: 'Peso', unit: 'kg', isJump: (next, before) => Math.abs(next - before) > before * WEIGHT_JUMP_RATIO },
  { field: 'bodyFatPct', label: 'Grasa', unit: '%', isJump: (next, before) => Math.abs(next - before) > FAT_JUMP_POINTS },
  { field: 'muscleMassKg', label: 'Músculo', unit: 'kg', isJump: (next, before) => Math.abs(next - before) > before * MUSCLE_JUMP_RATIO },
]

// La grasa de Health Connect no es fiable (ver `targetFor`): ni se compara ni sirve de referencia.
const comparable = (field: JumpField, source: Measurement['source']) => field !== 'bodyFatPct' || source !== 'health_connect'

// Cifras que se apartan mucho de la medida anterior. `current` es la fila que se está corrigiendo: lo que no cambia no avisa.
export function measurementJumps(next: JumpCandidate, history: readonly Measurement[], current: Measurement | null = null): string[] {
  return JUMPS.flatMap(({ field, label, unit, isJump }) => {
    const value = next[field]
    if (value === null || !Number.isFinite(value) || !comparable(field, next.source)) return []
    if (current && current.measuredOn === next.measuredOn && current[field] === value) return []
    const before = history
      .filter((item) => item.id !== current?.id && item.measuredOn < next.measuredOn && item[field] !== null && comparable(field, item.source))
      .reduce<Measurement | null>((found, item) => (!found || item.measuredOn > found.measuredOn ? item : found), null)
    if (!before || daysBetween(before.measuredOn, next.measuredOn) > JUMP_MAX_AGE_DAYS) return []
    const previous = before[field] as number
    if (!isJump(value, previous)) return []
    return [`${label}: ${formatDecimal(value, 1)} ${unit}, y el ${formatDayInline(before.measuredOn)} eran ${formatDecimal(previous, 1)}.`]
  })
}

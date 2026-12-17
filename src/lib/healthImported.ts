import {
  ACTIVITY_MIN_DAYS,
  ACTIVITY_WINDOW_DAYS,
  activityWindow,
  deriveActivity,
  type DailyActivity,
  type DiscardedDay,
} from '@/lib/activity'
import type { Measurement } from '@/lib/profiles'

export type ImportedState = 'empty' | 'insufficient' | 'ready'

export type ImportedSummary = {
  state: ImportedState
  // Solo diagnóstico (bug 66): las kcal activas de Health Connect vienen duplicadas y el objetivo no las usa.
  averageActiveKcal: number | null
  // Media de kcal totales de la ventana (lo que sí usa el objetivo, menos la basal); null si ningún día las trae.
  averageTotalKcal: number | null
  daysWithData: number
  // Días de la ventana que el objetivo descarta por atípicos, con motivo (vacío si no se conoce la basal).
  discardedDays: DiscardedDay[]
  minDays: number
  windowDays: number
  enough: boolean
  // Último día con cualquier dato de actividad recibido (aunque quede fuera de la ventana).
  lastActivityDay: string | null
  lastMeasurement: { measuredOn: string; weightKg: number; bodyFatPct: number | null } | null
}

const hasData = (row: DailyActivity): boolean => row.activeKcal !== null || row.totalKcal !== null || row.steps !== null

// Resume lo que Health Connect ha traído de una persona: usa la misma ventana (`activityWindow`) y el mismo mínimo de
// días que el objetivo, para que la tarjeta y el cálculo no puedan discrepar.
export function importedSummary(
  activity: DailyActivity[],
  measurements: Measurement[],
  userId: string,
  today: string,
  // Basal de la persona (la del objetivo); sin ella no se puede saber qué días son atípicos.
  bmr: number | null = null,
): ImportedSummary {
  const own = activity.filter((row) => row.userId === userId)
  // Como el objetivo (`measuredActivity`): solo cuenta el día con kcal totales.
  const window = activityWindow(own, today).filter((row) => row.totalKcal !== null)
  const active = activityWindow(own, today)
    .map((row) => row.activeKcal)
    .filter((value): value is number => value !== null)
  const totals = window.map((row) => row.totalKcal).filter((value): value is number => value !== null)
  const lastActivityDay = own.filter(hasData).reduce<string | null>((best, row) => (best === null || row.day > best ? row.day : best), null)

  const imported = measurements
    .filter((m) => m.userId === userId && m.source === 'health_connect')
    .reduce<Measurement | null>((best, m) => (best === null || m.measuredOn > best.measuredOn ? m : best), null)
  const lastMeasurement = imported
    ? { measuredOn: imported.measuredOn, weightKg: imported.weightKg, bodyFatPct: imported.bodyFatPct }
    : null

  const enough = window.length >= ACTIVITY_MIN_DAYS
  const state: ImportedState = lastActivityDay === null && lastMeasurement === null ? 'empty' : enough ? 'ready' : 'insufficient'
  return {
    state,
    averageActiveKcal: active.length > 0 ? active.reduce((sum, value) => sum + value, 0) / active.length : null,
    averageTotalKcal: totals.length > 0 ? totals.reduce((sum, value) => sum + value, 0) / totals.length : null,
    daysWithData: window.length,
    discardedDays: bmr === null ? [] : deriveActivity(window, bmr).discardedDays,
    minDays: ACTIVITY_MIN_DAYS,
    windowDays: ACTIVITY_WINDOW_DAYS,
    enough,
    lastActivityDay,
    lastMeasurement,
  }
}

import { addDays } from '@/lib/dates'
import { supabase } from '@/lib/supabase'
import { failure, success, type Result } from '@/lib/result'

export type DailyActivity = {
  userId: string
  day: string
  activeKcal: number | null
  totalKcal: number | null
  steps: number | null
}

// Días de la mediana y mínimo de días válidos para fiarse de ella (si no, se usa el nivel de actividad del perfil).
export const ACTIVITY_WINDOW_DAYS = 14
export const ACTIVITY_MIN_DAYS = 5
// Actividad derivada (kcal totales − basal) fuera de este rango = dato atípico (fuentes duplicadas, reloj sin llevar).
export const ACTIVITY_MIN_KCAL = 50
export const ACTIVITY_MAX_KCAL = 1200
// Si el dato más reciente tiene más días que esto, se avisa donde se enseña el objetivo (móvil sin sincronizar).
export const ACTIVITY_STALE_NOTICE_DAYS = 3
// Si el dato más reciente es más viejo que esto respecto al día calculado, no se usa (móvil sin sincronizar).
export const ACTIVITY_MAX_STALE_DAYS = 14
// Cuántos días hacia atrás se cargan para calcular.
export const ACTIVITY_LOAD_DAYS = 30

// Días de la ventana para calcular `date`: los 7 días que acaban en min(date − 1, último día con datos). Así un día
// futuro usa lo último que hay, y todas las pantallas y los dos móviles calculan lo mismo. La ventana no incluye `date`.
// `rows` ya viene filtrada por persona.
export function activityWindow(allRows: DailyActivity[], date: string): DailyActivity[] {
  // Una fila con los tres valores a null no es un día con dato.
  const rows = allRows.filter((row) => row.activeKcal !== null || row.totalKcal !== null || row.steps !== null)
  const before = addDays(date, -1)
  const latest = rows.reduce<string | null>((best, row) => (row.day <= before && (best === null || row.day > best) ? row.day : best), null)
  if (latest === null || latest < addDays(date, -ACTIVITY_MAX_STALE_DAYS)) return []
  const first = addDays(latest, 1 - ACTIVITY_WINDOW_DAYS)
  return rows.filter((row) => row.day >= first && row.day <= latest)
}

export type DiscardedDay = {
  day: string | null
  // Actividad derivada (kcal totales − basal) del día descartado.
  kcal: number
  // `low`: por debajo del mínimo (reloj sin llevar o sin sincronizar entero); `high`: por encima del máximo (fuentes duplicadas).
  reason: 'low' | 'high'
}

export type DerivedActivity = {
  // kcal de actividad de los días válidos (totales − basal).
  values: number[]
  // Días con totales cuyo valor derivado es atípico y no se usan.
  discarded: number
  // Esos mismos días, con su valor y el motivo (se enseñan en «Salud»).
  discardedDays: DiscardedDay[]
  // Mediana de `values` (null sin ninguno).
  median: number | null
}

// La actividad diaria sale de las kcal totales menos la basal de la app (una sola, la del perfil). Las kcal activas de
// Health Connect no se usan: varias fuentes las duplican (bug 66). Sin totales no hay actividad ese día.
export function deriveActivity(days: { day?: string; totalKcal: number | null }[], bmr: number): DerivedActivity {
  const derived = days.flatMap((day) => (day.totalKcal === null ? [] : [{ day: day.day ?? null, kcal: day.totalKcal - bmr }]))
  const values = derived.filter((d) => d.kcal >= ACTIVITY_MIN_KCAL && d.kcal <= ACTIVITY_MAX_KCAL).map((d) => d.kcal)
  const discardedDays = derived.flatMap((d): DiscardedDay[] =>
    d.kcal < ACTIVITY_MIN_KCAL
      ? [{ ...d, reason: 'low' }]
      : d.kcal > ACTIVITY_MAX_KCAL
        ? [{ ...d, reason: 'high' }]
        : [],
  )
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const median = sorted.length === 0 ? null : sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
  return { values, discarded: discardedDays.length, discardedDays, median }
}

export async function fetchDailyActivity(householdId: string, since: string): Promise<Result<DailyActivity[]>> {
  const { data, error } = await supabase
    .from('daily_activity')
    .select('user_id, day, active_kcal, total_kcal, steps')
    .eq('household_id', householdId)
    .gte('day', since)
  if (error) return failure(error.message)
  return success(
    data.map((row) => ({
      userId: row.user_id,
      day: row.day,
      activeKcal: row.active_kcal,
      totalKcal: row.total_kcal,
      steps: row.steps,
    })),
  )
}

// Desde cuándo cargar para calcular en `date`.
export const activitySince = (date: string): string => addDays(date, -ACTIVITY_LOAD_DAYS)

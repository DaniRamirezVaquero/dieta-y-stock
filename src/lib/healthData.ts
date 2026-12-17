import { addDays, todayISO } from '@/lib/dates'
import { BODY_FAT_PCT, WEIGHT_KG } from '@/lib/profiles'

// Lógica pura de la fase 12a: convierte lo que devuelve Health Connect en las filas que reciben las RPC
// `import_health_measurements` y `sync_daily_activity`. Sin supabase ni plugin.

export type HealthSample = { value: number; startDate: string } // ISO con hora y zona
export type DayTotal = { day: string; value: number } // día local YYYY-MM-DD
export type HealthMeasurement = { measuredOn: string; weightKg: number; bodyFatPct: number | null }
export type HealthActivityDay = {
  day: string
  activeKcal: number | null
  totalKcal: number | null
  steps: number | null
}

// Health Connect sin permiso de historial solo deja leer unos 30 días.
export const HEALTH_LOOKBACK_DAYS = 30
// Mismos límites que los CHECK de daily_activity (migración 20261119120000).
export const ACTIVE_KCAL_MAX = 10_000
export const TOTAL_KCAL_MAX = 20_000
export const STEPS_MAX = 200_000

// Día local del móvil (la casa y los móviles viven en Europe/Madrid).
export const localDay = (iso: string): string => todayISO(new Date(iso))

const round = (value: number, decimals: number): number => {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

const inRange = (value: number, range: { min: number; max: number }): boolean =>
  Number.isFinite(value) && value >= range.min && value <= range.max

// Último valor de cada día (por hora de la muestra).
function lastPerDay(samples: HealthSample[], today: string, accepts: (value: number) => boolean): Map<string, number> {
  const sorted = [...samples].sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())
  const byDay = new Map<string, number>()
  for (const sample of sorted) {
    const day = localDay(sample.startDate)
    if (day > today || !accepts(sample.value)) continue
    byDay.set(day, sample.value)
  }
  return byDay
}

// Una medida por día (la tabla tiene unique por persona y día): el último peso del día y, si hay, el último % de grasa
// de ese mismo día. Se descartan valores fuera de los rangos de la tabla y días futuros. El plugin da la grasa en
// 0-100; un valor ≤ 1 sería una fracción y no se adivina: se descarta. Peso a 2 decimales, grasa a 1.
export function measurementsFromSamples(
  weights: HealthSample[],
  fats: HealthSample[],
  today: string,
): HealthMeasurement[] {
  const weightByDay = lastPerDay(weights, today, (value) => inRange(value, WEIGHT_KG))
  const fatByDay = lastPerDay(fats, today, (value) => value > 1 && inRange(value, BODY_FAT_PCT))
  return [...weightByDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([measuredOn, weight]) => {
      const fat = fatByDay.get(measuredOn)
      return { measuredOn, weightKg: round(weight, 2), bodyFatPct: fat === undefined ? null : round(fat, 1) }
    })
}

function toMap(totals: DayTotal[], max: number, today: string, since: string): Map<string, number> {
  const byDay = new Map<string, number>()
  for (const { day, value } of totals) {
    if (day >= today || day < since) continue
    const rounded = Math.round(value)
    if (!Number.isFinite(rounded) || rounded < 0 || rounded > max) continue
    byDay.set(day, rounded)
  }
  return byDay
}

// Une kcal activas, totales y pasos por día. Solo días completos (< today) dentro de la ventana de 30 días. Un día sin
// ninguno de los tres no se envía.
export function activityFromTotals(
  active: DayTotal[],
  total: DayTotal[],
  steps: DayTotal[],
  today: string,
): HealthActivityDay[] {
  const since = addDays(today, -HEALTH_LOOKBACK_DAYS)
  const activeByDay = toMap(active, ACTIVE_KCAL_MAX, today, since)
  const totalByDay = toMap(total, TOTAL_KCAL_MAX, today, since)
  const stepsByDay = toMap(steps, STEPS_MAX, today, since)
  const days = new Set([...activeByDay.keys(), ...totalByDay.keys(), ...stepsByDay.keys()])
  return [...days].sort().map((day) => ({
    day,
    activeKcal: activeByDay.get(day) ?? null,
    totalKcal: totalByDay.get(day) ?? null,
    steps: stepsByDay.get(day) ?? null,
  }))
}

import { addDays } from '@/lib/dates'
import {
  activityFromTotals,
  HEALTH_LOOKBACK_DAYS,
  measurementsFromSamples,
  type DayTotal,
  type HealthSample,
} from '@/lib/healthData'
import { failure, success, type Result } from '@/lib/result'
import { supabase } from '@/lib/supabase'
import type { HealthMetric, HealthPlatform } from '@/platform/health'

// `failed`: métricas que no se pudieron leer (el resto se subió igualmente).
export type HealthSyncSummary = { measurements: number; activityDays: number; at: string; failed?: HealthMetric[] }

export const HEALTH_SYNC_FAILED = 'No hemos podido sincronizar con Health Connect.'
export const HEALTH_SAVE_FAILED = 'Hemos leído Health Connect, pero no hemos podido guardarlo. Inténtalo de nuevo.'
export const HEALTH_NO_ACCESS = 'Faltan los permisos de Health Connect.'

const ACTIVITY_METRICS: HealthMetric[] = ['steps', 'calories', 'totalCalories']

// Candado de módulo: dos sincronizaciones a la vez (la del arranque y la de la pantalla Salud) comparten la en curso.
let inFlight: Promise<Result<HealthSyncSummary>> | null = null

export function syncHealth(
  platform: HealthPlatform,
  householdId: string,
  today: string,
  now: Date = new Date(),
): Promise<Result<HealthSyncSummary>> {
  if (inFlight) return inFlight
  const run = runSync(platform, householdId, today, now).finally(() => {
    inFlight = null
  })
  inFlight = run
  return run
}

// Lee los últimos 30 días de las métricas concedidas y los sube. Sin permiso de una métrica, la salta; cada lectura es
// independiente: si una falla, se sube lo demás y `failed` dice cuáles.
async function runSync(
  platform: HealthPlatform,
  householdId: string,
  today: string,
  now: Date,
): Promise<Result<HealthSyncSummary>> {
  const granted = await platform.granted()
  if (granted.length === 0) return failure(HEALTH_NO_ACCESS)
  const has = (metric: HealthMetric) => granted.includes(metric)

  const since = new Date(`${addDays(today, -HEALTH_LOOKBACK_DAYS)}T00:00:00`)
  const range = { start: since.toISOString(), end: now.toISOString() }

  const none = <T>(): Promise<Result<T[]>> => Promise.resolve(success<T[]>([]))
  const safe = async <T>(read: Promise<Result<T[]>>): Promise<Result<T[]>> => {
    try {
      return await read
    } catch {
      return failure(HEALTH_SYNC_FAILED)
    }
  }
  const [weights, fats, active, total, steps] = await Promise.all([
    has('weight') ? safe(platform.readSamples('weight', range)) : none<HealthSample>(),
    has('bodyFat') ? safe(platform.readSamples('bodyFat', range)) : none<HealthSample>(),
    has('calories') ? safe(platform.readDailyTotals('calories', range)) : none<DayTotal>(),
    has('totalCalories') ? safe(platform.readDailyTotals('totalCalories', range)) : none<DayTotal>(),
    has('steps') ? safe(platform.readDailyTotals('steps', range)) : none<DayTotal>(),
  ])
  const reads: [HealthMetric, Result<unknown[]>][] = [
    ['weight', weights],
    ['bodyFat', fats],
    ['calories', active],
    ['totalCalories', total],
    ['steps', steps],
  ]
  const failed = reads.filter(([, read]) => read.error).map(([metric]) => metric)
  if (failed.length > 0 && failed.length === granted.length) return failure(HEALTH_SYNC_FAILED)

  const measurements = measurementsFromSamples(weights.data ?? [], fats.data ?? [], today)
  const activity = activityFromTotals(active.data ?? [], total.data ?? [], steps.data ?? [], today)

  let writtenMeasurements = 0
  if (measurements.length > 0) {
    const { data, error } = await supabase.rpc('import_health_measurements', {
      hid: householdId,
      rows: measurements.map((m) => ({ measured_on: m.measuredOn, weight_kg: m.weightKg, body_fat_pct: m.bodyFatPct })),
    })
    if (error) return failure(HEALTH_SAVE_FAILED)
    writtenMeasurements = data ?? 0
  }
  let writtenDays = 0
  // Con algún permiso de actividad se llama siempre (aunque sea con []): la RPC también purga lo de más de 90 días.
  if (ACTIVITY_METRICS.some(has)) {
    const { data, error } = await supabase.rpc('sync_daily_activity', {
      hid: householdId,
      days: activity.map((d) => ({ day: d.day, active_kcal: d.activeKcal, total_kcal: d.totalKcal, steps: d.steps })),
    })
    if (error) return failure(HEALTH_SAVE_FAILED)
    writtenDays = data ?? 0
  }
  return success({
    measurements: writtenMeasurements,
    activityDays: writtenDays,
    at: now.toISOString(),
    ...(failed.length > 0 ? { failed } : {}),
  })
}

// Estado local del móvil (no de la cuenta): quién lo conectó y la última sincronización.
export const HEALTH_STORAGE_KEY = 'health-connect'
export type HealthLocal = { userId: string | null; connected: boolean; last: HealthSyncSummary | null }
const EMPTY_LOCAL: HealthLocal = { userId: null, connected: false, last: null }

export function readHealthLocal(): HealthLocal {
  try {
    const raw = localStorage.getItem(HEALTH_STORAGE_KEY)
    if (!raw) return EMPTY_LOCAL
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return EMPTY_LOCAL
    const value = parsed as Partial<HealthLocal>
    return {
      userId: typeof value.userId === 'string' ? value.userId : null,
      connected: value.connected === true,
      last: value.last ?? null,
    }
  } catch {
    return EMPTY_LOCAL
  }
}

export function writeHealthLocal(value: HealthLocal): void {
  try {
    localStorage.setItem(HEALTH_STORAGE_KEY, JSON.stringify(value))
  } catch {
    // Sin almacenamiento, la pantalla vuelve a pedir «Conectar».
  }
}

// El estado de este móvil solo vale para la persona que lo conectó: otra sesión no lo hereda.
export const isConnectedFor = (local: HealthLocal, userId: string): boolean => local.connected && local.userId === userId

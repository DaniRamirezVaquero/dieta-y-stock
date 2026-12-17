import { addDays } from '@/lib/dates'
import { localDay, type DayTotal, type HealthSample } from '@/lib/healthData'
import { failure, success, type Result } from '@/lib/result'
import { isNativeApp } from '@/platform/native'

// Health Connect (Android). Única puerta al plugin `@capgo/capacitor-health`, que se importa de forma dinámica para no
// cargarlo en la web. Mismo patrón que `push.ts`: la interfaz no lanza nunca; los fallos son `Result` o valores neutros.
export type HealthAvailability = 'web' | 'unavailable' | 'available'
export type HealthMetric = 'weight' | 'bodyFat' | 'steps' | 'calories' | 'totalCalories'
// `calories` es la energía ACTIVA; `totalCalories`, la total (basal incluida).
export const HEALTH_METRICS: HealthMetric[] = ['weight', 'bodyFat', 'steps', 'calories', 'totalCalories']
export type HealthRange = { start: string; end: string } // ISO

export type HealthPlatform = {
  // Nunca lanza: ante cualquier fallo, 'unavailable'.
  availability(): Promise<HealthAvailability>
  // Métricas con permiso de lectura. Nunca lanza: ante un fallo, [].
  granted(): Promise<HealthMetric[]>
  requestAccess(): Promise<Result<HealthMetric[]>>
  readSamples(metric: 'weight' | 'bodyFat', range: HealthRange): Promise<Result<HealthSample[]>>
  readDailyTotals(metric: 'steps' | 'calories' | 'totalCalories', range: HealthRange): Promise<Result<DayTotal[]>>
  openSettings(): Promise<void>
  showPrivacyPolicy(): Promise<void>
}

export const HEALTH_REQUEST_FAILED = 'No hemos podido pedir los permisos de Health Connect. Inténtalo de nuevo.'
export const HEALTH_READ_FAILED = 'No hemos podido leer Health Connect.'
// Máximo de muestras por lectura: 30 días de pesos caben de sobra.
const SAMPLE_LIMIT = 500

// El proxy de un plugin de Capacitor responde a CUALQUIER propiedad, también a `then`: si se devuelve suelto de una
// promesa, `await` llama a `plugin.then()` como método nativo y no termina nunca. Por eso va envuelto en un objeto.
const loadPlugin = async () => ({ plugin: (await import('@capgo/capacitor-health')).Health })
type Plugin = Awaited<ReturnType<typeof loadPlugin>>['plugin']

// Consultas agregadas en paralelo (una por día local) y tope de páginas al paginar muestras.
export const AGGREGATE_PARALLEL = 6
const MAX_SAMPLE_PAGES = 100

const startOfLocalDay = (day: string): Date => new Date(`${day}T00:00:00`)

// Días locales completos de la ventana: de la medianoche del primero hasta la última medianoche anterior a `end`.
// El día en curso (parcial) no entra.
export function completeLocalDays(range: HealthRange): string[] {
  const end = new Date(range.end).getTime()
  const days: string[] = []
  let day = localDay(range.start)
  while (startOfLocalDay(addDays(day, 1)).getTime() <= end) {
    if (startOfLocalDay(day).getTime() >= new Date(range.start).getTime()) days.push(day)
    day = addDays(day, 1)
  }
  return days
}

// `bucket: 'day'` del plugin son tramos de 24 h desde `startDate`, no días del calendario: tras un cambio de hora
// cada tramo caería en el día anterior. Por eso se pide cada día local de medianoche a medianoche.
async function aggregateByLocalDay(
  plugin: Plugin,
  metric: 'steps' | 'calories',
  range: HealthRange,
): Promise<DayTotal[]> {
  const days = completeLocalDays(range)
  const totals: DayTotal[] = []
  for (let i = 0; i < days.length; i += AGGREGATE_PARALLEL) {
    const batch = days.slice(i, i + AGGREGATE_PARALLEL)
    const results = await Promise.all(
      batch.map(async (day) => {
        const { samples } = await plugin.queryAggregated({
          dataType: metric,
          startDate: startOfLocalDay(day).toISOString(),
          endDate: startOfLocalDay(addDays(day, 1)).toISOString(),
          bucket: 'day',
          aggregation: 'sum',
        })
        // En un día de 25 h el plugin devuelve dos tramos (24 h + 1 h): se suman.
        return samples.length === 0 ? null : { day, value: samples.reduce((sum, sample) => sum + sample.value, 0) }
      }),
    )
    for (const total of results) if (total) totals.push(total)
  }
  return totals
}

// Lee todas las muestras de la ventana (ascendentes, paginando por el fin de la última) y las suma por día local.
async function sumSamplesByDay(plugin: Plugin, range: HealthRange): Promise<DayTotal[]> {
  const seen = new Set<string>()
  const byDay = new Map<string, number>()
  let start = range.start
  for (let page = 0; page < MAX_SAMPLE_PAGES; page++) {
    const { samples } = await plugin.readSamples({
      dataType: 'totalCalories',
      startDate: start,
      endDate: range.end,
      limit: SAMPLE_LIMIT,
      ascending: true,
    })
    for (const sample of samples) {
      const key = `${sample.startDate}|${sample.endDate}|${sample.value}`
      if (seen.has(key)) continue
      seen.add(key)
      const day = localDay(sample.startDate)
      byDay.set(day, (byDay.get(day) ?? 0) + sample.value)
    }
    const last = samples.at(-1)
    if (samples.length < SAMPLE_LIMIT || !last || last.endDate <= start) break
    start = last.endDate
  }
  return [...byDay.entries()].map(([day, value]) => ({ day, value }))
}

export const webHealth: HealthPlatform = {
  async availability() {
    return 'web'
  },
  async granted() {
    return []
  },
  async requestAccess() {
    return failure(HEALTH_REQUEST_FAILED)
  },
  async readSamples() {
    return failure(HEALTH_READ_FAILED)
  },
  async readDailyTotals() {
    return failure(HEALTH_READ_FAILED)
  },
  async openSettings() {},
  async showPrivacyPolicy() {},
}

// Las consultas de estado (disponible, permisos) son inmediatas. Si el plugin no responde (llamada nativa que nunca se
// resuelve), la pantalla se quedaría en «Cargando…» para siempre: pasado este tiempo cuentan como fallo.
export const STATUS_TIMEOUT_MS = 8000

function withTimeout<T>(promise: Promise<T>, ms = STATUS_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('health_timeout')), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(String(error)))
      },
    )
  })
}

export const nativeHealth: HealthPlatform = {
  async availability() {
    try {
      const { available } = await withTimeout(loadPlugin().then(({ plugin }) => plugin.isAvailable()))
      return available ? 'available' : 'unavailable'
    } catch {
      return 'unavailable'
    }
  },
  async granted() {
    try {
      const status = await withTimeout(
        loadPlugin().then(({ plugin }) => plugin.checkAuthorization({ read: HEALTH_METRICS, write: [] })),
      )
      return HEALTH_METRICS.filter((metric) => status.readAuthorized.includes(metric))
    } catch {
      return []
    }
  },
  async requestAccess() {
    try {
      const status = await (await loadPlugin()).plugin.requestAuthorization({ read: HEALTH_METRICS, write: [] })
      return success(HEALTH_METRICS.filter((metric) => status.readAuthorized.includes(metric)))
    } catch {
      return failure(HEALTH_REQUEST_FAILED)
    }
  },
  async readSamples(metric, range) {
    try {
      const { samples } = await (await loadPlugin()).plugin.readSamples({
        dataType: metric,
        startDate: range.start,
        endDate: range.end,
        limit: SAMPLE_LIMIT,
        ascending: true,
      })
      return success(samples.map((sample) => ({ value: sample.value, startDate: sample.startDate })))
    } catch {
      return failure(HEALTH_READ_FAILED)
    }
  },
  async readDailyTotals(metric, range) {
    try {
      const { plugin } = await loadPlugin()
      // El plugin no agrega `totalCalories` (solo STEPS y CALORIES admiten `sum`): se suman las muestras.
      if (metric === 'totalCalories') return success(await sumSamplesByDay(plugin, range))
      return success(await aggregateByLocalDay(plugin, metric, range))
    } catch {
      return failure(HEALTH_READ_FAILED)
    }
  },
  async openSettings() {
    try {
      await (await loadPlugin()).plugin.openHealthConnectSettings()
    } catch {
      // Sin Health Connect no hay nada que abrir.
    }
  },
  async showPrivacyPolicy() {
    try {
      await (await loadPlugin()).plugin.showPrivacyPolicy()
    } catch {
      // La política también está en /privacypolicy.html.
    }
  },
}

export const healthPlatform = (): HealthPlatform => (isNativeApp() ? nativeHealth : webHealth)

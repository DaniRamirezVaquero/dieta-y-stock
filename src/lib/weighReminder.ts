import { isoWeekday } from '@/lib/dates'
import type { NotificationSettings } from '@/lib/notifications'
import { isConnectedFor, readHealthLocal, syncHealth } from '@/lib/healthSync'
import type { Measurement } from '@/lib/profiles'
import { healthPlatform, type HealthPlatform } from '@/platform/health'

// Fase 43 D: recordatorio de pesarse. Los festivos cuentan como laborables (fuera de alcance).

// Sábado y domingo usan la hora del fin de semana; el resto, la de los laborables.
export const isWeekendDay = (isoDate: string): boolean => isoWeekday(isoDate) >= 6

// La hora (HH:MM) a la que toca el recordatorio ese día.
export const weighTimeOn = (settings: Pick<NotificationSettings, 'weighWeekdayTime' | 'weighWeekendTime'>, isoDate: string): string =>
  isWeekendDay(isoDate) ? settings.weighWeekendTime : settings.weighWeekdayTime

// ¿Hay ya un pesaje de ese día? Con él, ni se avisa (el servidor) ni se abre «Apuntar peso de hoy» (la app).
export const hasWeighInOn = (measurements: readonly Pick<Measurement, 'measuredOn'>[], day: string): boolean =>
  measurements.some((item) => item.measuredOn === day)

const SYNC_TIMEOUT_MS = 8000

// Al abrir el aviso de pesarse: trae a la app lo que Health Connect tenga (la báscula puede haber subido ya el peso de hoy).
// Nunca lanza ni espera más de unos segundos: sin la app de Android, sin conexión a Health Connect o con un fallo, sigue sin más.
export async function syncHealthForWeigh(
  householdId: string,
  userId: string,
  today: string,
  deps: { platform?: HealthPlatform; sync?: typeof syncHealth; timeoutMs?: number } = {},
): Promise<void> {
  const { platform = healthPlatform(), sync = syncHealth, timeoutMs = SYNC_TIMEOUT_MS } = deps
  const run = async () => {
    if (!isConnectedFor(readHealthLocal(), userId)) return
    if ((await platform.availability()) !== 'available') return
    await sync(platform, householdId, today)
  }
  try {
    await Promise.race([run(), new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))])
  } catch {
    // Sigue sin más: «Apuntar peso de hoy» queda a mano.
  }
}

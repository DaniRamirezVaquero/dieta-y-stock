import { daysBetween, formatDay, formatDayRecent } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import type { Measurement } from '@/lib/profiles'

// Fase 43 C: fotos de progreso. Lógica pura (rutas, agrupar, vincular, resumen); el acceso a Supabase está en
// `progressPhotosData.ts` y la compresión en `imageCompress.ts`.
export type Pose = 'front' | 'side' | 'back'
export const POSES: readonly Pose[] = ['front', 'side', 'back']
export const POSE_LABEL: Record<Pose, string> = { front: 'Frente', side: 'Perfil', back: 'Espalda' }
// «Hacer foto de perfil»: la postura en minúscula dentro de la frase.
export const POSE_INLINE: Record<Pose, string> = { front: 'frente', side: 'perfil', back: 'espalda' }

export type ProgressPhoto = {
  id: string
  userId: string
  takenOn: string
  pose: Pose
  storagePath: string
  measurementId: string | null
}

export const PHOTO_BUCKET = 'progress-photos'
// La foto se reduce a ~1280 px de lado largo y JPEG ~0,8 antes de subir (≈25 MB al año por persona).
export const PHOTO_MAX_SIDE = 1280
export const PHOTO_JPEG_QUALITY = 0.8

// {household}/{user}/{fecha}/{postura}.jpg: el bucket solo deja pasar a quien es esa persona.
export const photoPath = (householdId: string, userId: string, day: string, pose: Pose): string => `${householdId}/${userId}/${day}/${pose}.jpg`

// La misma fecha mínima que exige la base de datos (`progress_photos.taken_on`).
export const PHOTO_MIN_DAY = '2000-01-01'

// Por qué no vale la fecha de una foto suelta, o null si vale.
export function photoDayProblem(day: string, today: string): string | null {
  if (!day) return 'Apunta la fecha de la foto.'
  if (day > today) return 'La fecha no puede ser futura.'
  if (day < PHOTO_MIN_DAY) return `La fecha no puede ser anterior al ${formatDay(PHOTO_MIN_DAY)}.`
  return null
}

// Tamaño tras reducir: el lado largo no pasa de `max` y nunca se agranda.
export function fitSize(width: number, height: number, max = PHOTO_MAX_SIDE): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= max || longest <= 0) return { width, height }
  const scale = max / longest
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

// Las medidas más cercanas a una fecha: la del mismo día si existe; si no, la de menos días de distancia
// (a igualdad, la anterior a la foto). `maxDays` evita proponer unas medidas de hace meses.
export function nearestMeasurement(measurements: readonly Measurement[], day: string, maxDays = 21): Measurement | null {
  let best: { item: Measurement; distance: number } | null = null
  for (const item of measurements) {
    const diff = daysBetween(item.measuredOn, day)
    const distance = Math.abs(diff)
    if (distance > maxDays) continue
    const better = best === null || distance < best.distance || (distance === best.distance && diff > 0)
    if (better) best = { item, distance }
  }
  return best?.item ?? null
}

export type PhotoSet = { day: string; photos: ProgressPhoto[]; measurementId: string | null }

// Las fotos agrupadas por día (una «revisión» de fotos), de la más nueva a la más antigua.
export function groupByDay(photos: readonly ProgressPhoto[]): PhotoSet[] {
  const byDay = new Map<string, ProgressPhoto[]>()
  for (const photo of photos) byDay.set(photo.takenOn, [...(byDay.get(photo.takenOn) ?? []), photo])
  return [...byDay.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, group]) => ({
      day,
      photos: POSES.flatMap((pose) => group.filter((photo) => photo.pose === pose)),
      measurementId: group.find((photo) => photo.measurementId)?.measurementId ?? null,
    }))
}

export const photoOf = (photos: readonly ProgressPhoto[], day: string, pose: Pose): ProgressPhoto | null =>
  photos.find((photo) => photo.takenOn === day && photo.pose === pose) ?? null

// Los días con foto de esa postura, de más nuevo a más antiguo (para elegir «antes» y «después»).
export const daysWithPose = (photos: readonly ProgressPhoto[], pose: Pose): string[] =>
  photos
    .filter((photo) => photo.pose === pose)
    .map((photo) => photo.takenOn)
    .sort((a, b) => b.localeCompare(a))

// Las dos fechas de una comparación, siempre de la antigua a la reciente: «Antes» nunca es posterior a «Después».
export const chronological = (a: string, b: string): [string, string] => (a <= b ? [a, b] : [b, a])

// «2 fotos en 1 revisión» para la cabecera del plegable.
export function photosSummary(photos: readonly ProgressPhoto[]): string {
  const days = new Set(photos.map((photo) => photo.takenOn)).size
  return `${photos.length} ${photos.length === 1 ? 'foto' : 'fotos'} en ${days} ${days === 1 ? 'revisión' : 'revisiones'}`
}

// Las medidas clave de un conjunto, para el pie de la foto: peso, % graso, cintura y lo que traiga el conjunto.
export function measurementSummary(measurement: Measurement | null | undefined): string[] {
  if (!measurement) return []
  const cm = (label: string, value: number | null) => (value === null ? [] : [`${label} ${formatDecimal(value, 1)} cm`])
  return [
    `${formatDecimal(measurement.weightKg, 1)} kg`,
    ...(measurement.bodyFatPct === null ? [] : [`${formatDecimal(measurement.bodyFatPct, 1)} %`]),
    ...cm('cintura', measurement.waistCm),
  ]
}

// Todo lo que trae el conjunto de medidas (para ver una foto): las claves y el resto de perímetros.
export function measurementDetails(measurement: Measurement | null | undefined): string[] {
  if (!measurement) return []
  const cm = (label: string, value: number | null) => (value === null ? [] : [`${label} ${formatDecimal(value, 1)} cm`])
  return [
    ...measurementSummary(measurement),
    ...cm('cadera', measurement.hipCm),
    ...cm('pecho', measurement.chestCm),
    ...cm('glúteo', measurement.gluteCm),
    ...cm('bíceps D', measurement.bicepsRightCm),
    ...cm('bíceps I', measurement.bicepsLeftCm),
    ...cm('cuádriceps D', measurement.quadRightCm),
    ...cm('cuádriceps I', measurement.quadLeftCm),
  ]
}

// «Frente · 17 dic».
export const photoTitle = (photo: Pick<ProgressPhoto, 'pose' | 'takenOn'>, today: string): string =>
  `${POSE_LABEL[photo.pose]} · ${formatDayRecent(photo.takenOn, today)}`

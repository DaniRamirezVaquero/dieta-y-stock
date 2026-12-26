import type { MealType, RotationWeek, Weekday } from '@/lib/dietLabels'
import type { Macros } from '@/lib/nutrition'
import type { MeasurementSource } from '@/lib/profiles'
import type { Pose } from '@/lib/progressPhotos'
import type { BodyGoal } from '@/lib/targets'
import type { VerdictKind } from '@/lib/weightTrend'

// Fase 59: lo que la Edge Function `reader` (src/reader) manda al nutricionista. Es la frontera de lo que puede ver:
// solo la persona que le invitó, sin stock ni compra. No se distingue lo que apuntó la app sola.

// plan = según el plan; changed = comió otra cosa; none = ese día no tenía plan y no se apuntó nada.
export type ReaderMealState = 'plan' | 'changed' | 'out' | 'skipped' | 'free' | 'unrecorded' | 'none'
export type ReaderMeal = {
  meal: MealType
  state: ReaderMealState
  // Lo que tocaba según la dieta; null en una comida libre.
  planned: string | null
  // Lo que comió en su lugar, si se sabe.
  eaten: string | null
  macros: Macros | null
  // Cifras a ojo: fuera de casa o comida libre.
  approx: boolean
}
export type ReaderExtra = { name: string; time: string; macros: Macros | null; approx: boolean }
export type ReaderTarget = { kcal: number; protein: number; carbs: number; fat: number; proteinMin: number }
export type ReaderDay = {
  date: string
  // Dieta y semana de rotación a las que pertenece, para casarlo con el menú.
  dietId: string | null
  week: RotationWeek | null
  meals: ReaderMeal[]
  extras: ReaderExtra[]
  eaten: Macros | null
  target: ReaderTarget | null
  // Todas sus comidas tienen registro: solo estos días entran en las medias.
  complete: boolean
}
export type ReaderMeasurement = {
  day: string
  source: MeasurementSource
  visit: boolean
  weightKg: number
  bodyFatPct: number | null
  muscleMassKg: number | null
  waistCm: number | null
  hipCm: number | null
}
export type ReaderDiet = {
  id: string
  name: string
  from: string
  // Último día, o null si es la vigente.
  to: string | null
  // Comidas apuntadas y cuántas fueron según el plan (sin contar las libres).
  meals: number
  onPlan: number
}
export type ReaderMenuMeal = { week: RotationWeek; weekday: Weekday; meal: MealType; free: boolean; options: string[]; note?: string }
// `currentWeek`: null en una dieta que ya terminó.
export type ReaderMenu = { dietId: string; weeks: RotationWeek; currentWeek: RotationWeek | null; meals: ReaderMenuMeal[] }
export type ReaderPerson = {
  name: string
  // Su color en la casa. Ausente en una función antigua.
  color?: 'p1' | 'p2'
  age: number | null
  heightCm: number | null
  goal: BodyGoal | null
  // El ajuste vigente (con su etapa), en % de su gasto.
  goalAdjustmentPct: number | null
}
export type ReaderPeriod = {
  from: string
  // Ayer (hoy aún no ha terminado) o el último día de una dieta anterior.
  to: string
  // Una dieta anterior, elegida entera: el periodo no llega a hoy.
  ended: boolean
  // visit = última visita marcada; diet = una dieta entera (la elegida o, sin visita, la vigente).
  since: 'visit' | 'diet'
  // El primer día con detalle: más tarde que `from` si el periodo pasa de READER_MAX_DAYS.
  detailFrom: string
}
export type ReaderReport = {
  v: 1
  today: string
  person: ReaderPerson
  target: ReaderTarget | null
  period: ReaderPeriod | null
  // La dieta elegida para el detalle; null = el periodo por defecto.
  dietId: string | null
  // Desde cuándo contaría por defecto si hay una visita marcada; null = no la hay y cuenta la dieta vigente.
  visitFrom: string | null
  days: ReaderDay[]
  // De la más antigua a la más nueva, desde la primera dieta de `diets`.
  measurements: ReaderMeasurement[]
  // null = aún faltan pesajes para saber el ritmo.
  pace: { kgPerWeek: number; expectedKgPerWeek: number | null; verdict: VerdictKind } | null
  // De la más antigua a la vigente.
  diets: ReaderDiet[]
  // De la dieta elegida o, por defecto, de la vigente.
  menu: ReaderMenu | null
  // Cuántas fotos hay, sin las direcciones: se piden aparte al abrir «Fotos» y caducan enseguida.
  photoCount: number
  // La última revisión «Cómo ha ido» contestada y la anterior; vacía sin ninguna.
  feedback: ReaderFeedback[]
  // Issue 244: lo que la persona no come (la dieta es de la casa; su plato cambia). Ausente en una función antigua.
  exclusions?: ReaderExclusion[]
}
// Nombres de alimentos; `substitute` null = no toma nada en su lugar.
export type ReaderExclusion = {
  food: string
  substitute: string | null
  // En cuántos platos de la dieta que se ve sale, y si es su proteína o su hidrato.
  dishCount?: number
  main?: 'protein' | 'carbs' | null
}
// Hambre, energía y digestión: 1 poca, 2 normal, 3 mucha; null = sin contestar.
export type ReaderFeedback = { day: string; hunger: number | null; energy: number | null; digestion: number | null; note: string | null }
export type ReaderPhoto = { day: string; pose: Pose; url: string }

export type ReaderRequest = { view: 'report' | 'photos'; linkId?: string; dietId?: string }

// Cada día recalcula sus raciones: con más días la función se acercaría a su límite de CPU.
export const READER_MAX_DAYS = 28
// Las dietas que se resumen en «Evolución».
export const READER_MAX_DIETS = 6
// Una visita marcada hoy o ayer es la que se está haciendo: el resumen cuenta desde la anterior.
export const VISIT_MIN_AGE_DAYS = 3

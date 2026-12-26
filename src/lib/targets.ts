import { daysBetween, todayISO } from '@/lib/dates'
import { ACTIVITY_MIN_DAYS, activityWindow, deriveActivity, type DailyActivity } from '@/lib/activity'
import type { Measurement, Profile } from '@/lib/profiles'
import { trendWeightOn } from '@/lib/weightTrend'
import { activePeriodOn, profileWithPeriod, type TargetPeriod } from '@/lib/targetPeriods'
import { recommendTarget, type Recommendation } from '@/lib/recommendedTarget'

export type Sex = 'female' | 'male'
export type ActivityLevel = 'sedentary' | 'semisedentary' | 'light' | 'moderate' | 'high'
export type BodyGoal = 'lose_fat' | 'maintain' | 'gain_muscle'
export type TargetMode = 'recommended' | 'manual'

export const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  semisedentary: 1.3,
  light: 1.375,
  moderate: 1.55,
  high: 1.725,
}
// Con actividad medida: basal × este factor + actividad derivada (kcal totales del reloj − basal, mediana). Solo el 10 % de la digestión: el × 1,2 del nivel
// sedentario ya incluye el movimiento cotidiano, que las kcal activas vuelven a contar (con datos reales salía ~540 kcal
// por encima del gasto total que mide el reloj).
export const MEASURED_REST_FACTOR = 1.1

export const DEFAULT_GOAL_ADJUSTMENT_PCT: Record<BodyGoal, number> = {
  lose_fat: -20,
  maintain: 0,
  gain_muscle: 10,
}
export const DEFAULT_PROTEIN_G_PER_KG = 2
export const DEFAULT_FAT_G_PER_KG = 0.8

const KCAL_PER_G = { protein: 4, fat: 9, carbs: 4 } as const
const KATCH_BASE_KCAL = 370
const KATCH_KCAL_PER_LEAN_KG = 21.6
const MIFFLIN_SEX_OFFSET: Record<Sex, number> = { male: 5, female: -161 }

export type TargetInput = {
  sex: Sex
  birthDate: string // YYYY-MM-DD
  heightCm: number
  activityLevel: ActivityLevel
  goalAdjustmentPct: number
  // Fase 43 E: kcal que suma (o resta) una propuesta de ajuste aceptada, sobre el gasto con el ajuste; ausente = 0.
  kcalCorrection?: number
  proteinGPerKg: number
  // Fase 36 B: mínimo de proteína (g/kg); opcional para quien solo quiere el objetivo.
  proteinMinGPerKg?: number
  fatGPerKg: number
  weightKg: number
  bodyFatPct: number | null
  // Actividad medida de la ventana de 14 días (null = usar el nivel de actividad del perfil). Solo se usan las kcal
  // totales (las activas de Health Connect vienen duplicadas, bug 66).
  activityDays?: { day?: string; totalKcal: number | null }[] | null
  // El perfil pide la actividad real pero no se pudo cargar (distinto de «no hay datos»).
  activityUnavailable?: boolean
}

// 'level' = factor fijo del perfil; 'measured' = basal × 1,1 + mediana de la actividad derivada (`activeKcal`, de `days`
// días válidos; `discarded` atípicos fuera; `lastDay` = último día con dato); 'insufficient' = el perfil pide la
// actividad real pero hay pocos días válidos (`days`) y se usó el nivel; 'unavailable' = no se pudo cargar la actividad.
export type TargetActivity =
  | { source: 'level' }
  | { source: 'measured'; activeKcal: number; days: number; discarded: number; lastDay: string | null }
  | { source: 'insufficient'; days: number; discarded: number }
  | { source: 'unavailable' }

// La grasa de una medida anterior sirve si no pasan más de estos días respecto a la medida del peso.
export const BODY_FAT_MAX_AGE_DAYS = 30

export type DailyTarget = {
  kcal: number
  proteinG: number
  // Mínimo de proteína en gramos (mismo peso que el objetivo; nunca por encima de él).
  proteinMinG: number
  fatG: number
  carbsG: number
  method: 'katch_mcardle' | 'mifflin_st_jeor'
  leanMassKg: number | null
  // Peso con el que se calculó (tendencia o última medida); lo usa el contador de proteína por comida (mejora 100).
  weightKg?: number
  bmrKcal: number
  tdeeKcal: number
  carbsClamped: boolean
  activity: TargetActivity
}

// Años cumplidos a la fecha `on`. Se parte la cadena para evitar desfases de zona horaria.
export function ageOn(birthDate: string, on: Date): number {
  const [year, month, day] = birthDate.split('-').map(Number)
  const hadBirthday =
    on.getMonth() + 1 > month || (on.getMonth() + 1 === month && on.getDate() >= day)
  return on.getFullYear() - year - (hadBirthday ? 0 : 1)
}

// Basal y gasto, sin el objetivo: lo comparten la fórmula y el cálculo recomendado.
function energyOf(input: TargetInput, on: Date) {
  const { weightKg, bodyFatPct } = input
  const leanMassKg = bodyFatPct === null ? null : weightKg * (1 - bodyFatPct / 100)
  const bmr =
    leanMassKg === null
      ? 10 * weightKg +
        6.25 * input.heightCm -
        5 * ageOn(input.birthDate, on) +
        MIFFLIN_SEX_OFFSET[input.sex]
      : KATCH_BASE_KCAL + KATCH_KCAL_PER_LEAN_KG * leanMassKg
  const days = input.activityDays ?? null
  const measured = measuredActivity(days, bmr)
  const tdee = measured ? bmr * MEASURED_REST_FACTOR + measured.activeKcal : bmr * ACTIVITY_FACTOR[input.activityLevel]
  return { leanMassKg, bmr, tdee, days, measured }
}

// API estable: la fase 5 la importa para escalar los gramos de cada plato.
export function computeDailyTarget(input: TargetInput, on: Date): DailyTarget {
  const { weightKg } = input
  const { leanMassKg, bmr, tdee, days, measured } = energyOf(input, on)
  const kcal = tdee * (1 + input.goalAdjustmentPct / 100) + (input.kcalCorrection ?? 0)

  const protein = input.proteinGPerKg * weightKg
  const fat = input.fatGPerKg * weightKg
  const rawCarbs = (kcal - KCAL_PER_G.protein * protein - KCAL_PER_G.fat * fat) / KCAL_PER_G.carbs

  return {
    kcal: Math.round(kcal),
    proteinG: Math.round(protein),
    proteinMinG: Math.round(Math.min(input.proteinMinGPerKg ?? input.proteinGPerKg, input.proteinGPerKg) * weightKg),
    fatG: Math.round(fat),
    carbsG: Math.round(Math.max(rawCarbs, 0)),
    method: leanMassKg === null ? 'mifflin_st_jeor' : 'katch_mcardle',
    leanMassKg,
    weightKg,
    bmrKcal: Math.round(bmr),
    tdeeKcal: Math.round(tdee),
    carbsClamped: rawCarbs < 0,
    activity: measured
      ? {
          source: 'measured',
          activeKcal: Math.round(measured.activeKcal),
          days: measured.days,
          discarded: measured.discarded,
          lastDay: measured.lastDay,
        }
      : input.activityUnavailable
        ? { source: 'unavailable' }
        : days
          ? { source: 'insufficient', days: deriveActivity(days, bmr).values.length, discarded: deriveActivity(days, bmr).discarded }
          : { source: 'level' },
  }
}

// Mediana de la actividad derivada (totales − basal) de los días válidos. Sin ACTIVITY_MIN_DAYS días válidos → null.
function measuredActivity(
  days: { day?: string; totalKcal: number | null }[] | null,
  bmr: number,
): { activeKcal: number; days: number; discarded: number; lastDay: string | null } | null {
  if (!days) return null
  const { values, discarded, median } = deriveActivity(days, bmr)
  if (values.length < ACTIVITY_MIN_DAYS || median === null) return null
  const lastDay = days.reduce<string | null>((best, row) => (row.day && (best === null || row.day > best) ? row.day : best), null)
  return { activeKcal: median, days: values.length, discarded, lastDay }
}

// `bodyFatOn`: fecha de la medida de la que sale el % de grasa (null si no hay); puede ser anterior a `measuredOn`.
export type TargetStatus =
  // `period`: la etapa (fase 62) que fija el ajuste de ese día; null/ausente = vale el perfil.
  | {
      status: 'ready'
      target: DailyTarget
      measuredOn: string
      bodyFatOn: string | null
      period?: TargetPeriod | null
      // #72: ajuste que se ha aplicado de verdad (% sobre el gasto, sin la corrección) y la corrección que entra en las kcal.
      adjustmentPct: number
      kcalCorrection: number
      // Proteína y grasa por kilo de peso que se han usado.
      proteinGPerKg: number
      fatGPerKg: number
      // Modo del perfil; `recommendation` es el cálculo recomendado sin etapa (aunque el perfil esté en Manual o mande una etapa).
      mode: TargetMode
      recommendation: Recommendation
    }
  | { status: 'missingProfile' }
  | { status: 'missingMeasurement' }

// Peso: la tendencia (EWMA, fase 43) que llega a la medida más reciente (de cualquier fuente); el peso diario baila con el agua.
// % de grasa: el de la medida más reciente que lo tenga y no venga de Health Connect (su báscula de casa no es fiable), si no es
// más vieja que BODY_FAT_MAX_AGE_DAYS respecto a la del peso (sin grasa fiable se calcula con Mifflin).
// `activity` null = no se pudo cargar. Indica qué falta si no hay objetivo.
export function targetFor(
  stored: Profile | null,
  allMeasurements: Measurement[],
  on: Date,
  activity: DailyActivity[] | null = [],
  periods: readonly TargetPeriod[] = [],
): TargetStatus {
  if (!stored) return { status: 'missingProfile' }
  // Un día pasado queda como se vio: con las medidas que había hasta entonces y sin la corrección aceptada después.
  const day = todayISO(on)
  const baseProfile = stored.kcalCorrectionOn && day < stored.kcalCorrectionOn ? { ...stored, kcalCorrection: 0 } : stored
  const known = allMeasurements.filter((m) => m.measuredOn <= day)
  // Antes de la primera medida no hay otra cosa que usar.
  const measurements = known.length > 0 ? known : allMeasurements
  const period = activePeriodOn(periods, baseProfile.userId, todayISO(on))
  const latest = newest(measurements)
  if (!latest) return { status: 'missingMeasurement' }
  const withFat = newest(measurements.filter((m) => m.bodyFatPct !== null && m.source !== 'health_connect'))
  const fat =
    withFat && daysBetween(withFat.measuredOn, latest.measuredOn) <= BODY_FAT_MAX_AGE_DAYS ? withFat : null

  const mode: TargetMode = baseProfile.targetMode ?? 'manual'
  // Fase 62: la etapa activa ese día sustituye ajuste, proteína y grasa; la fórmula no cambia, cambian las entradas.
  const profile = profileWithPeriod(baseProfile, period)
  const input: TargetInput = {
    sex: profile.sex,
    birthDate: profile.birthDate,
    heightCm: profile.heightCm,
    activityLevel: profile.activityLevel,
    goalAdjustmentPct: profile.goalAdjustmentPct,
    kcalCorrection: profile.kcalCorrection ?? 0,
    proteinGPerKg: profile.proteinGPerKg,
    proteinMinGPerKg: profile.proteinMinGPerKg,
    fatGPerKg: profile.fatGPerKg,
    weightKg: trendWeightOn(measurements, latest.measuredOn) ?? latest.weightKg,
    bodyFatPct: fat?.bodyFatPct ?? null,
    activityDays:
      profile.useHealthActivity && activity
        ? activityWindow(activity.filter((row) => row.userId === profile.userId), todayISO(on))
        : null,
    activityUnavailable: profile.useHealthActivity && activity === null,
  }
  const energy = energyOf(input, on)
  const recommendation = recommendTarget({
    sex: input.sex,
    goal: profile.goal,
    weightKg: input.weightKg,
    heightCm: input.heightCm,
    bodyFatPct: input.bodyFatPct,
    bmrKcal: energy.bmr,
    tdeeKcal: energy.tdee,
    kcalCorrection: baseProfile.kcalCorrection ?? 0,
  })
  // #72: en Recomendado manda el cálculo; con etapa, la etapa pone el ajuste y, si no trae proteína o grasa, las recomendadas.
  if (mode === 'recommended') {
    input.proteinGPerKg = period?.proteinGPerKg ?? recommendation.proteinGPerKg
    input.fatGPerKg = period?.fatGPerKg ?? recommendation.fatGPerKg
    input.proteinMinGPerKg = Math.min(baseProfile.proteinMinGPerKg, input.proteinGPerKg)
    if (!period) {
      input.goalAdjustmentPct = recommendation.adjustmentPct
      input.kcalCorrection = recommendation.correctionKcal
    }
  }

  const target = computeDailyTarget(input, on)
  return {
    status: 'ready',
    target,
    measuredOn: latest.measuredOn,
    bodyFatOn: fat?.measuredOn ?? null,
    period,
    adjustmentPct: input.goalAdjustmentPct,
    kcalCorrection: input.kcalCorrection ?? 0,
    proteinGPerKg: input.proteinGPerKg,
    fatGPerKg: input.fatGPerKg,
    mode,
    recommendation,
  }
}

const newest = (measurements: Measurement[]): Measurement | null =>
  measurements.reduce<Measurement | null>(
    (best, current) => (best === null || current.measuredOn > best.measuredOn ? current : best),
    null,
  )

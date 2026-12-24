import { activitySince, fetchDailyActivity, type DailyActivity } from '@/lib/activity'
import { targetMacros } from '@/lib/dayPortions'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { fetchTargetPeriods, type TargetPeriod } from '@/lib/targetPeriods'
import { fetchMeasurements, fetchProfiles, type Measurement, type Profile } from '@/lib/profiles'
import { ageOn, targetFor, type ActivityLevel, type BodyGoal, type TargetStatus } from '@/lib/targets'
import { dataOf, macrosOut, round, type Owner } from '../shared'

const GOAL: Record<BodyGoal, string> = { lose_fat: 'Perder grasa', maintain: 'Mantener', gain_muscle: 'Ganar músculo' }
const ACTIVITY: Record<ActivityLevel, string> = {
  sedentary: 'Sedentario',
  semisedentary: 'Semisedentario',
  light: 'Ligero',
  moderate: 'Moderado',
  high: 'Alto',
}
const SOURCE: Record<Measurement['source'], string> = {
  tanita: 'Tanita',
  renpho: 'Renpho',
  manual: 'Manual',
  health_connect: 'Health Connect',
}

const measurementOut = (item: Measurement) => ({
  fecha: item.measuredOn,
  origen: SOURCE[item.source],
  peso_kg: item.weightKg,
  grasa_pct: item.bodyFatPct,
  musculo_kg: item.muscleMassKg,
  hueso_kg: item.boneMassKg,
  agua_pct: item.waterPct,
  grasa_visceral: item.visceralFat,
  basal_segun_aparato_kcal: item.deviceBmrKcal,
  cintura_cm: item.waistCm,
  cadera_cm: item.hipCm,
  notas: item.notes,
})

function targetOut(status: TargetStatus) {
  if (status.status === 'missingProfile') return 'Falta completar el perfil'
  if (status.status === 'missingMeasurement') return 'Falta una medida de peso'
  const { target } = status
  const { activity } = target
  return {
    ...macrosOut(targetMacros(target)),
    etapa_activa: status.period ? status.period.name : null,
    proteina_minima_g: target.proteinMinG,
    metabolismo_basal_kcal: target.bmrKcal,
    gasto_diario_kcal: target.tdeeKcal,
    formula: target.method === 'katch_mcardle' ? 'Katch-McArdle' : 'Mifflin-St Jeor',
    masa_magra_kg: target.leanMassKg === null ? null : round(target.leanMassKg, 1),
    gasto_segun:
      activity.source === 'measured'
        ? `actividad medida: mediana de ${activity.activeKcal} kcal (totales − basal) en ${activity.days} días`
        : 'nivel de actividad del perfil',
  }
}

// En Recomendado, ajuste, proteína y grasa son los vigentes (los calculados hoy), no los guardados.
const profileFields = (profile: Profile, now: Date, status: TargetStatus) => ({
  sexo: profile.sex === 'male' ? 'Hombre' : 'Mujer',
  edad: ageOn(profile.birthDate, now),
  altura_cm: profile.heightCm,
  objetivo: GOAL[profile.goal],
  modo_objetivo: profile.targetMode === 'recommended' ? 'Recomendado' : 'Manual',
  ajuste_kcal_pct: status.status === 'ready' ? round(status.adjustmentPct, 1) : profile.goalAdjustmentPct,
  nivel_actividad: ACTIVITY[profile.activityLevel],
  proteina_g_por_kg: status.status === 'ready' ? round(status.proteinGPerKg, 2) : profile.proteinGPerKg,
  grasa_g_por_kg: status.status === 'ready' ? round(status.fatGPerKg, 2) : profile.fatGPerKg,
  reparto_almuerzo_pct: profile.lunchSharePct,
  batido: profile.shakeEnabled ? `Sí, en ${MEAL_LABEL[profile.shakeMeal].toLowerCase()}` : 'No',
})

export type PersonData = {
  profiles: Profile[]
  measurements: Measurement[]
  activity: DailyActivity[] | null
  // Etapas del objetivo (fase 62); sin ellas vale el perfil.
  periods?: TargetPeriod[]
}

export function profileOut(data: PersonData, owner: Owner, now: Date) {
  const profile = data.profiles.find((item) => item.userId === owner.userId) ?? null
  const measurements = data.measurements.filter((item) => item.userId === owner.userId)
  const status = targetFor(profile, measurements, now, data.activity, data.periods)
  return {
    perfil: profile && profileFields(profile, now, status),
    objetivo_diario: targetOut(status),
    ultima_medida: measurements.length > 0 ? measurementOut(measurements[0]) : null,
  }
}

export function measurementsOut(all: Measurement[], owner: Owner, limit: number, since?: string) {
  const wanted = all.filter((item) => item.userId === owner.userId && (!since || item.measuredOn >= since))
  return { total: wanted.length, medidas: wanted.slice(0, limit).map(measurementOut) }
}

export async function readProfile(owner: Owner, today: string, now: Date) {
  const [profiles, measurements, activity, periods] = await Promise.all([
    fetchProfiles(owner.householdId),
    fetchMeasurements(owner.householdId, owner.userId),
    fetchDailyActivity(owner.householdId, activitySince(today)),
    fetchTargetPeriods(owner.householdId),
  ])
  // Igual que en la app: sin actividad, el objetivo cae al nivel del perfil.
  const data = { profiles: dataOf(profiles), measurements: dataOf(measurements), activity: activity.data, periods: periods.data ?? [] }
  return profileOut(data, owner, now)
}

export const readMeasurements = async (owner: Owner, limit: number, since?: string) =>
  measurementsOut(dataOf(await fetchMeasurements(owner.householdId, owner.userId)), owner, limit, since)

import { measurementIncoherence } from '@/lib/measureCoherence'
import { defaultDayCutoff, MAX_DAY_CUTOFF } from '@/lib/dates'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import { DAY_KINDS, DEFAULT_MEAL_TIMES, type DayKind, type MealTimes } from '@/lib/mealSchedule'
import { supabase } from '@/lib/supabase'
import { failure, success, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { formatDecimal } from '@/lib/decimal'
import { ageOn, type ActivityLevel, type BodyGoal, type Sex, type TargetMode } from '@/lib/targets'
import type { Database } from '@/types/database'

export type MeasurementSource = Database['public']['Enums']['measurement_source']

export type Profile = {
  userId: string
  sex: Sex
  birthDate: string
  heightCm: number
  activityLevel: ActivityLevel
  // Fase 12a: el gasto usa la media de kcal activas de Health Connect en vez del factor fijo del nivel.
  useHealthActivity: boolean
  goal: BodyGoal
  goalAdjustmentPct: number
  proteinGPerKg: number
  // Fase 36 B: por debajo de esto la app propone el batido; nunca por encima del objetivo.
  proteinMinGPerKg: number
  fatGPerKg: number
  // % del reparto diario que se lleva el almuerzo; la cena se lleva el resto.
  lunchSharePct: number
  shakeEnabled: boolean
  shakeMeal: ShakeMeal
  shakeFoodId: string | null
  // Fase 36 H: el día que lleva batido, este sustituye a la opción del plan de su comida (en vez de sumarse).
  shakeReplacesMeal: boolean
  // Fase 43 C: el día de la próxima revisión (Báscula, perímetros y fotos); null = sin programar.
  nextReviewOn?: string | null | undefined
  // Fase 43 E: kcal que una propuesta aceptada suma (o resta) al objetivo; 0 o ausente = sin corrección. `kcalCorrectionOn`:
  // el día en que se aceptó. `kcalProposalOn`: el día de la última decisión (aceptar o «Ahora no»).
  kcalCorrection?: number | undefined
  kcalCorrectionOn?: string | null | undefined
  kcalProposalOn?: string | null | undefined
  // #72: 'recommended' calcula en vivo ajuste, proteína y grasa; ausente = 'manual' (los valores guardados).
  // `targetOfferKcal`: las kcal recomendadas de la oferta que se descartó con «Ahora no».
  targetMode?: TargetMode | undefined
  targetOfferKcal?: number | null | undefined
}

export type ShakeMeal = 'mid_morning' | 'snack'

export type Measurement = {
  id: string
  userId: string
  measuredOn: string
  source: MeasurementSource
  weightKg: number
  bodyFatPct: number | null
  muscleMassKg: number | null
  boneMassKg: number | null
  waterPct: number | null
  visceralFat: number | null
  deviceBmrKcal: number | null
  waistCm: number | null
  hipCm: number | null
  // Fase 43 C: perímetros de la lista cerrada (el resto de la lista son waistCm y hipCm).
  chestCm: number | null
  bicepsRightCm: number | null
  bicepsLeftCm: number | null
  quadRightCm: number | null
  quadLeftCm: number | null
  gluteCm: number | null
  notes: string | null
  // Fase 59: ese día hubo visita con el nutricionista (de ahí cuenta su resumen). Sin ella, no.
  visit?: boolean
}

export type MeasurementDraft = Omit<Measurement, 'id' | 'userId'>

type Range = { min: number; max: number }

// Mismos rangos que los CHECK de la migración.
export const HEIGHT_CM: Range = { min: 100, max: 250 }
// La edad solo se mira en el cliente: la base de datos no la limita.
export const AGE_YEARS: Range = { min: 14, max: 100 }
export const GOAL_ADJUSTMENT_PCT: Range = { min: -40, max: 40 }
export const PROTEIN_G_PER_KG: Range = { min: 0.8, max: 3.5 }
export const PROTEIN_MIN_G_PER_KG: Range = PROTEIN_G_PER_KG
export const DEFAULT_PROTEIN_MIN_G_PER_KG = 1.6
export const FAT_G_PER_KG: Range = { min: 0.3, max: 2 }
export const LUNCH_SHARE_PCT: Range = { min: 20, max: 80 }
export const DEFAULT_LUNCH_SHARE_PCT = 55
export const DEFAULT_SHAKE_MEAL: ShakeMeal = 'snack'
export const WEIGHT_KG: Range = { min: 20, max: 350 }
export const BODY_FAT_PCT: Range = { min: 2, max: 75 }
// Rangos de los perímetros nuevos (los mismos que los CHECK de la migración de la fase 43 C).
export const CHEST_CM: Range = { min: 40, max: 250 }
export const BICEPS_CM: Range = { min: 15, max: 100 }
export const QUAD_CM: Range = { min: 25, max: 150 }
export const GLUTE_CM: Range = { min: 40, max: 250 }
export const NOTES_MAX = 200
// Mismo tope que el CHECK de `kcal_correction` (fase 43 E).
export const KCAL_CORRECTION_MAX = 500
const BIRTH_DATE_MIN = '1900-01-01'
const OPTIONAL_RANGES = {
  bodyFatPct: { label: 'El % de grasa', unit: '%', ...BODY_FAT_PCT },
  muscleMassKg: { label: 'La masa muscular', unit: 'kg', min: 5, max: 200 },
  boneMassKg: { label: 'La masa ósea', unit: 'kg', min: 0.5, max: 10 },
  waterPct: { label: 'El % de agua', unit: '%', min: 20, max: 85 },
  visceralFat: { label: 'La grasa visceral', unit: '', min: 1, max: 59 },
  deviceBmrKcal: { label: 'Las kcal del aparato', unit: 'kcal', min: 500, max: 6000 },
  waistCm: { label: 'La cintura', unit: 'cm', min: 30, max: 250 },
  hipCm: { label: 'La cadera', unit: 'cm', min: 30, max: 250 },
  chestCm: { label: 'El pecho', unit: 'cm', ...CHEST_CM },
  bicepsRightCm: { label: 'El bíceps derecho', unit: 'cm', ...BICEPS_CM },
  bicepsLeftCm: { label: 'El bíceps izquierdo', unit: 'cm', ...BICEPS_CM },
  quadRightCm: { label: 'El cuádriceps derecho', unit: 'cm', ...QUAD_CM },
  quadLeftCm: { label: 'El cuádriceps izquierdo', unit: 'cm', ...QUAD_CM },
  gluteCm: { label: 'El glúteo', unit: 'cm', ...GLUTE_CM },
} as const

const PERMISSION_MESSAGE = 'Solo puedes cambiar tus propios datos.'
const SAVE_ERROR_MESSAGE = 'No se ha podido guardar. Inténtalo de nuevo.'
const DUPLICATE_DAY_MESSAGE = 'Ya hay una medida ese día. Edítala en el histórico.'
const RLS_VIOLATION = '42501'
const UNIQUE_VIOLATION = '23505'

const PROFILE_COLUMNS =
  'user_id, sex, birth_date, height_cm, activity_level, use_health_activity, goal, goal_adjustment_pct, protein_g_per_kg, protein_min_g_per_kg, fat_g_per_kg, lunch_share_pct, shake_enabled, shake_meal, shake_food_id, shake_replaces_meal, next_review_on'
// Con las columnas de la fase 43 E; si la migración aún no está, se lee sin ellas (la corrección vale 0).
const PROFILE_COLUMNS_TARGET = `${PROFILE_COLUMNS}, target_mode, target_offer_kcal`
const PROFILE_COLUMNS_E = `${PROFILE_COLUMNS_TARGET}, kcal_correction, kcal_correction_on, kcal_proposal_on`
const MEASUREMENT_COLUMNS =
  'id, user_id, measured_on, source, weight_kg, body_fat_pct, muscle_mass_kg, bone_mass_kg, water_pct, visceral_fat, device_bmr_kcal, waist_cm, hip_cm, chest_cm, biceps_right_cm, biceps_left_cm, quad_right_cm, quad_left_cm, glute_cm, notes, visit'

type ProfileRow = Database['public']['Tables']['person_profiles']['Row']
type MeasurementRow = Database['public']['Tables']['body_measurements']['Row']

const toNumberOrNull = (value: number | string | null): number | null => (value === null ? null : Number(value))

// `shake_dose_g` sigue en la tabla, pero ya no se usa: la dosis del batido se calcula.
type ProfileColumns = Omit<ProfileRow, 'household_id' | 'updated_at' | 'shake_dose_g' | 'kcal_correction' | 'kcal_correction_on' | 'kcal_proposal_on' | 'target_mode' | 'target_offer_kcal'> &
  Partial<Pick<ProfileRow, 'kcal_correction' | 'kcal_correction_on' | 'kcal_proposal_on' | 'target_mode' | 'target_offer_kcal'>>

function toProfile(row: ProfileColumns): Profile {
  return {
    userId: row.user_id,
    sex: row.sex,
    birthDate: row.birth_date,
    heightCm: Number(row.height_cm),
    activityLevel: row.activity_level,
    useHealthActivity: row.use_health_activity,
    goal: row.goal,
    goalAdjustmentPct: Number(row.goal_adjustment_pct),
    proteinGPerKg: Number(row.protein_g_per_kg),
    proteinMinGPerKg: Number(row.protein_min_g_per_kg),
    fatGPerKg: Number(row.fat_g_per_kg),
    lunchSharePct: Number(row.lunch_share_pct),
    shakeEnabled: row.shake_enabled,
    shakeMeal: row.shake_meal === 'mid_morning' ? 'mid_morning' : DEFAULT_SHAKE_MEAL,
    shakeFoodId: row.shake_food_id,
    shakeReplacesMeal: row.shake_replaces_meal,
    nextReviewOn: row.next_review_on,
    kcalCorrection: row.kcal_correction,
    kcalCorrectionOn: row.kcal_correction_on,
    kcalProposalOn: row.kcal_proposal_on,
    targetMode: row.target_mode === 'recommended' ? 'recommended' : 'manual',
    targetOfferKcal: row.target_offer_kcal,
  }
}

function toMeasurement(row: Omit<MeasurementRow, 'household_id' | 'created_at'>): Measurement {
  return {
    id: row.id,
    userId: row.user_id,
    measuredOn: row.measured_on,
    source: row.source,
    weightKg: Number(row.weight_kg),
    bodyFatPct: toNumberOrNull(row.body_fat_pct),
    muscleMassKg: toNumberOrNull(row.muscle_mass_kg),
    boneMassKg: toNumberOrNull(row.bone_mass_kg),
    waterPct: toNumberOrNull(row.water_pct),
    visceralFat: toNumberOrNull(row.visceral_fat),
    deviceBmrKcal: toNumberOrNull(row.device_bmr_kcal),
    waistCm: toNumberOrNull(row.waist_cm),
    hipCm: toNumberOrNull(row.hip_cm),
    chestCm: toNumberOrNull(row.chest_cm),
    bicepsRightCm: toNumberOrNull(row.biceps_right_cm),
    bicepsLeftCm: toNumberOrNull(row.biceps_left_cm),
    quadRightCm: toNumberOrNull(row.quad_right_cm),
    quadLeftCm: toNumberOrNull(row.quad_left_cm),
    gluteCm: toNumberOrNull(row.glute_cm),
    notes: row.notes,
    visit: row.visit,
  }
}

const inRange = (value: number, range: Range): boolean => value >= range.min && value <= range.max

const outOfRange = (value: number, range: Range): boolean => !Number.isFinite(value) || !inRange(value, range)

// «va de 0,8 a 3,5», con coma decimal.
const span = ({ min, max }: Range): string => `va de ${formatDecimal(min)} a ${formatDecimal(max)}`

export type ProfileField =
  | 'birthDate'
  | 'heightCm'
  | 'goalAdjustmentPct'
  | 'proteinGPerKg'
  | 'proteinMinGPerKg'
  | 'fatGPerKg'
  | 'lunchSharePct'
  | 'shakeFoodId'
export type ProfileFieldError = { field: ProfileField; message: string }

type TargetInput = Pick<Profile, 'heightCm' | 'targetMode' | 'goalAdjustmentPct' | 'proteinGPerKg' | 'fatGPerKg'>

function targetFieldError(input: TargetInput): ProfileFieldError | null {
  if (outOfRange(input.heightCm, HEIGHT_CM)) return { field: 'heightCm', message: `La altura ${span(HEIGHT_CM)} cm.` }
  // En Recomendado el ajuste, la proteína y la grasa no se escriben.
  if (input.targetMode === 'recommended') return null
  if (outOfRange(input.goalAdjustmentPct, GOAL_ADJUSTMENT_PCT)) {
    return { field: 'goalAdjustmentPct', message: `El ajuste ${span(GOAL_ADJUSTMENT_PCT)} %.` }
  }
  if (outOfRange(input.proteinGPerKg, PROTEIN_G_PER_KG)) {
    return { field: 'proteinGPerKg', message: `La proteína ${span(PROTEIN_G_PER_KG)} g por kg.` }
  }
  if (outOfRange(input.fatGPerKg, FAT_G_PER_KG)) return { field: 'fatGPerKg', message: `La grasa ${span(FAT_G_PER_KG)} g por kg.` }
  return null
}

// Lo que mueve las kcal y los macros: con algo de esto mal no se enseña vista previa (saldría «NaN kcal» o 0 g).
export const targetInputError = (input: TargetInput): string | null => targetFieldError(input)?.message ?? null

// El primer dato del perfil que no vale, con su campo para decirlo junto a él.
export function profileFieldError(profile: Profile, today: string): ProfileFieldError | null {
  const birth = (message: string): ProfileFieldError => ({ field: 'birthDate', message })
  if (!profile.birthDate) return birth('Apunta tu fecha de nacimiento.')
  if (profile.birthDate < BIRTH_DATE_MIN || profile.birthDate > today) return birth('La fecha de nacimiento no es válida.')
  const age = ageOn(profile.birthDate, new Date(`${today}T12:00:00`))
  if (!inRange(age, AGE_YEARS)) return birth(`La edad ${span(AGE_YEARS)} años. Revisa el año.`)
  // Se guardan también en Recomendado: se validan todos.
  const inputError = targetFieldError({ ...profile, targetMode: 'manual' })
  if (inputError) return inputError
  if (outOfRange(profile.proteinMinGPerKg, PROTEIN_MIN_G_PER_KG)) {
    return { field: 'proteinMinGPerKg', message: `La proteína mínima ${span(PROTEIN_MIN_G_PER_KG)} g por kg.` }
  }
  if (profile.proteinMinGPerKg > profile.proteinGPerKg) {
    return { field: 'proteinMinGPerKg', message: 'La proteína mínima no puede pasar de la proteína objetivo.' }
  }
  if (outOfRange(profile.lunchSharePct, LUNCH_SHARE_PCT)) {
    return { field: 'lunchSharePct', message: `Almuerzo ${span(LUNCH_SHARE_PCT)} %.` }
  }
  if (profile.shakeEnabled && profile.shakeFoodId === null) return { field: 'shakeFoodId', message: 'Elige la proteína del batido.' }
  return null
}

export function validateProfile(profile: Profile, today: string): Result<Profile> {
  const error = profileFieldError(profile, today)
  return error ? failure(error.message) : success(profile)
}

export function validateMeasurement(draft: MeasurementDraft, today: string): Result<MeasurementDraft> {
  if (!draft.measuredOn) return failure('Apunta la fecha de la medida.')
  if (draft.measuredOn > today) return failure('La fecha no puede ser futura.')
  if (!Number.isFinite(draft.weightKg)) return failure('Apunta el peso.')
  if (!inRange(draft.weightKg, WEIGHT_KG)) return failure(`El peso ${span(WEIGHT_KG)} kg.`)
  // La columna es numeric(5,2): un tercer decimal se redondearía sin decirlo.
  if (Math.abs(draft.weightKg * 100 - Math.round(draft.weightKg * 100)) > 1e-6) return failure('El peso admite hasta 2 decimales.')

  for (const [field, rule] of Object.entries(OPTIONAL_RANGES) as [keyof typeof OPTIONAL_RANGES, (typeof OPTIONAL_RANGES)[keyof typeof OPTIONAL_RANGES]][]) {
    const value = draft[field]
    if (value !== null && !inRange(value, rule)) {
      return failure(`${rule.label} ${span(rule)}${rule.unit ? ` ${rule.unit}` : ''}.`)
    }
  }
  const incoherence = measurementIncoherence(draft)
  if (incoherence) return failure(incoherence)
  if (draft.notes !== null && draft.notes.length > NOTES_MAX) {
    return failure(`Las notas admiten hasta ${NOTES_MAX} caracteres.`)
  }
  return success(draft)
}

export async function fetchProfiles(householdId: string): Promise<Result<Profile[]>> {
  const full = await supabase.from('person_profiles').select(PROFILE_COLUMNS_E).eq('household_id', householdId)
  if (!full.error) return success(full.data.map(toProfile))
  // Sin la migración de la fase 43 E (el cliente puede llegar antes): se leen las columnas de siempre.
  const { data, error } = await supabase.from('person_profiles').select(PROFILE_COLUMNS).eq('household_id', householdId)
  if (error) return failure(error.message)
  return success(data.map(toProfile))
}

export async function fetchMeasurements(householdId: string, userId?: string): Promise<Result<Measurement[]>> {
  let query = supabase.from('body_measurements').select(MEASUREMENT_COLUMNS).eq('household_id', householdId)
  if (userId) query = query.eq('user_id', userId)
  const { data, error } = await query.order('measured_on', { ascending: false })
  if (error) return failure(error.message)
  return success(data.map(toMeasurement))
}

// `resetCorrection`: al cambiar de modo la corrección de kcal (43E) se reinicia.
export async function saveProfile(householdId: string, profile: Profile, today: string, resetCorrection = false): Promise<Result<Profile>> {
  const valid = validateProfile(profile, today)
  if (valid.error) return valid

  const columns = {
    sex: profile.sex,
    birth_date: profile.birthDate,
    height_cm: profile.heightCm,
    activity_level: profile.activityLevel,
    use_health_activity: profile.useHealthActivity,
    goal: profile.goal,
    goal_adjustment_pct: profile.goalAdjustmentPct,
    protein_g_per_kg: profile.proteinGPerKg,
    protein_min_g_per_kg: profile.proteinMinGPerKg,
    fat_g_per_kg: profile.fatGPerKg,
    lunch_share_pct: profile.lunchSharePct,
    shake_enabled: profile.shakeEnabled,
    shake_meal: profile.shakeMeal,
    shake_food_id: profile.shakeFoodId,
    shake_replaces_meal: profile.shakeReplacesMeal,
    target_mode: profile.targetMode ?? 'manual',
    ...(resetCorrection ? { kcal_correction: 0, kcal_correction_on: null } : {}),
  }
  // No se usa upsert: ON CONFLICT DO UPDATE tocaría household_id y user_id, que no tienen permiso de UPDATE.
  const updated = await supabase
    .from('person_profiles')
    .update(columns)
    .eq('household_id', householdId)
    .eq('user_id', profile.userId)
    .select(PROFILE_COLUMNS_TARGET)
  if (updated.error) return failure(SAVE_ERROR_MESSAGE)
  // La comida del batido (y sus avisos) y las cantidades salen del perfil: se vuelven a subir.
  if (updated.data.length > 0) {
    markPlanChanged()
    return success(toProfile(updated.data[0]))
  }

  // Sin fila previa (o RLS la oculta): insertar; si no hay permiso, el insert da 42501.
  const { data, error } = await supabase
    .from('person_profiles')
    .insert({ ...columns, household_id: householdId, user_id: profile.userId })
    .select(PROFILE_COLUMNS_TARGET)
  if (error) return failure(error.code === RLS_VIOLATION ? PERMISSION_MESSAGE : SAVE_ERROR_MESSAGE)
  if (data.length === 0) return failure(PERMISSION_MESSAGE)
  markPlanChanged()
  return success(toProfile(data[0]))
}

// La fecha de la próxima revisión de una persona (null la quita). Edita ella o el admin, como el resto del perfil.
export async function saveNextReview(householdId: string, userId: string, day: string | null): Promise<Result<string | null>> {
  if (day !== null && (day < '2000-01-01' || Number.isNaN(Date.parse(day)))) return failure('La fecha no es válida.')
  const { data, error } = await supabase
    .from('person_profiles')
    .update({ next_review_on: day })
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .select('user_id')
  if (error) return failure(SAVE_ERROR_MESSAGE)
  if (data.length === 0) return failure('Completa antes tu perfil para programar la revisión.')
  return success(day)
}

// #72: la oferta del Recomendado. Usarlo guarda el modo y quita la corrección; «Ahora no» recuerda las kcal ofrecidas.
export async function saveTargetOffer(
  householdId: string,
  userId: string,
  choice: { use: true } | { use: false; kcal: number },
): Promise<Result<Partial<Profile>>> {
  const columns = choice.use
    ? { target_mode: 'recommended', kcal_correction: 0, kcal_correction_on: null }
    : { target_offer_kcal: Math.round(choice.kcal) }
  const { data, error } = await supabase
    .from('person_profiles')
    .update(columns)
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .select('user_id')
  if (error) return failure(SAVE_ERROR_MESSAGE)
  if (data.length === 0) return failure(PERMISSION_MESSAGE)
  if (choice.use) markPlanChanged()
  return success(choice.use ? { targetMode: 'recommended', kcalCorrection: 0, kcalCorrectionOn: null } : { targetOfferKcal: columns.target_offer_kcal })
}

// «Deshacer» de quitar la corrección: vuelve con su fecha, para no cambiar los días que ya la tenían.
export async function restoreKcalCorrection(householdId: string, userId: string, kcal: number, acceptedOn: string | null): Promise<Result<Pick<Profile, 'kcalCorrection' | 'kcalCorrectionOn'>>> {
  const { data, error } = await supabase
    .from('person_profiles')
    .update({ kcal_correction: kcal, kcal_correction_on: acceptedOn })
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .select('kcal_correction, kcal_correction_on')
  if (error) return failure(SAVE_ERROR_MESSAGE)
  if (data.length === 0) return failure(PERMISSION_MESSAGE)
  markPlanChanged()
  return success({ kcalCorrection: data[0].kcal_correction, kcalCorrectionOn: data[0].kcal_correction_on })
}

// Fase 43 E. Aceptar una propuesta de kcal: la corrección (kcal que suma o resta al objetivo) queda en el perfil con su fecha y
// cuenta como decisión de hoy. `kcal` = 0 la quita (la fecha de la última decisión no cambia).
export async function saveKcalCorrection(householdId: string, userId: string, kcal: number, today: string): Promise<Result<Pick<Profile, 'kcalCorrection' | 'kcalCorrectionOn' | 'kcalProposalOn'>>> {
  if (!Number.isInteger(kcal) || Math.abs(kcal) > KCAL_CORRECTION_MAX) return failure(`La corrección va de −${KCAL_CORRECTION_MAX} a ${KCAL_CORRECTION_MAX} kcal.`)
  const accepted = kcal !== 0
  const { data, error } = await supabase
    .from('person_profiles')
    .update({ kcal_correction: kcal, kcal_correction_on: accepted ? today : null, ...(accepted ? { kcal_proposal_on: today } : {}) })
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .select('kcal_correction, kcal_correction_on, kcal_proposal_on')
  if (error) return failure(SAVE_ERROR_MESSAGE)
  if (data.length === 0) return failure(PERMISSION_MESSAGE)
  markPlanChanged()
  const row = data[0]
  return success({ kcalCorrection: row.kcal_correction, kcalCorrectionOn: row.kcal_correction_on, kcalProposalOn: row.kcal_proposal_on })
}

// «Ahora no»: la propuesta se aparca hasta la siguiente ventana (14 días desde hoy). Nada más cambia.
export async function saveProposalDeclined(householdId: string, userId: string, today: string): Promise<Result<string>> {
  const { data, error } = await supabase
    .from('person_profiles')
    .update({ kcal_proposal_on: today })
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .select('user_id')
  if (error) return failure(SAVE_ERROR_MESSAGE)
  if (data.length === 0) return failure(PERMISSION_MESSAGE)
  return success(today)
}

export async function saveMeasurement(
  householdId: string,
  userId: string,
  draft: MeasurementDraft,
  today: string,
  id?: string,
): Promise<Result<Measurement>> {
  const valid = validateMeasurement(draft, today)
  if (valid.error) return valid

  const columns = {
    measured_on: draft.measuredOn,
    source: draft.source,
    weight_kg: draft.weightKg,
    body_fat_pct: draft.bodyFatPct,
    muscle_mass_kg: draft.muscleMassKg,
    bone_mass_kg: draft.boneMassKg,
    water_pct: draft.waterPct,
    visceral_fat: draft.visceralFat,
    device_bmr_kcal: draft.deviceBmrKcal,
    waist_cm: draft.waistCm,
    hip_cm: draft.hipCm,
    chest_cm: draft.chestCm,
    biceps_right_cm: draft.bicepsRightCm,
    biceps_left_cm: draft.bicepsLeftCm,
    quad_right_cm: draft.quadRightCm,
    quad_left_cm: draft.quadLeftCm,
    glute_cm: draft.gluteCm,
    notes: draft.notes,
    visit: draft.visit ?? false,
  }
  const table = supabase.from('body_measurements')
  const { data, error } = id
    ? await table.update(columns).eq('id', id).select(MEASUREMENT_COLUMNS)
    : await table.insert({ ...columns, household_id: householdId, user_id: userId }).select(MEASUREMENT_COLUMNS)

  if (error) {
    if (error.code === UNIQUE_VIOLATION) {
      // La medida manual o de báscula gana a la de Health Connect del mismo día: se sobrescribe esa fila.
      const existing = id ? null : await findHealthConnectMeasurement(householdId, userId, draft.measuredOn)
      if (existing) return saveMeasurement(householdId, userId, draft, today, existing)
      return failure(DUPLICATE_DAY_MESSAGE)
    }
    return failure(error.code === RLS_VIOLATION ? PERMISSION_MESSAGE : SAVE_ERROR_MESSAGE)
  }
  if (data.length === 0) return failure(PERMISSION_MESSAGE)
  return success(toMeasurement(data[0]))
}

// Id de la medida de ese día si viene de Health Connect (null si no hay o es de otro origen).
async function findHealthConnectMeasurement(householdId: string, userId: string, day: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('body_measurements')
    .select('id, source')
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .eq('measured_on', day)
  if (error || !data) return null
  return data.find((row) => row.source === 'health_connect')?.id ?? null
}

export async function deleteMeasurement(id: string): Promise<Result<string>> {
  const { data, error } = await supabase.from('body_measurements').delete().eq('id', id).select('id')
  if (error) return failure('No se ha podido borrar. Inténtalo de nuevo.')
  if (data.length === 0) return failure(PERMISSION_MESSAGE)
  return success(id)
}

const MEAL_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
export const MEAL_TIMES_INVALID = 'Escribe cada hora como HH:MM (por ejemplo, 14:30).'
export const MEAL_TIMES_LOAD_FAILED = 'No se ha podido cargar el horario. Se usan las horas por defecto.'
export const MEAL_TIMES_SAVE_FAILED = 'No se ha podido guardar el horario. Inténtalo de nuevo.'

// El horario de comidas de una persona sobre las horas por defecto (sin filas, todo por defecto).
export async function fetchMealTimes(householdId: string, userId: string): Promise<Result<MealTimes>> {
  const { data, error } = await supabase
    .from('meal_times')
    .select('day_kind, meal, at')
    .eq('household_id', householdId)
    .eq('user_id', userId)
  if (error) return failure(MEAL_TIMES_LOAD_FAILED)
  return success(timesFrom(data))
}

type MealTimeRow = { day_kind: DayKind; meal: MealType; at: string }

function timesFrom(rows: MealTimeRow[]): MealTimes {
  const times: MealTimes = { workday: { ...DEFAULT_MEAL_TIMES.workday }, weekend: { ...DEFAULT_MEAL_TIMES.weekend } }
  for (const row of rows) times[row.day_kind][row.meal] = row.at.slice(0, 5)
  return times
}

// El horario de cada persona de la casa que haya guardado alguno (quien no sale, va con las horas por defecto).
export async function fetchHouseholdMealTimes(householdId: string): Promise<Result<Map<string, MealTimes>>> {
  const { data, error } = await supabase.from('meal_times').select('user_id, day_kind, meal, at').eq('household_id', householdId)
  if (error) return failure(MEAL_TIMES_LOAD_FAILED)
  const userIds = [...new Set(data.map((row) => row.user_id))]
  return success(new Map(userIds.map((userId) => [userId, timesFrom(data.filter((row) => row.user_id === userId))])))
}

// Guarda las 10 horas (laborable y fin de semana × 5 comidas) con un upsert.
export async function saveMealTimes(householdId: string, userId: string, times: MealTimes): Promise<Result<MealTimes>> {
  const rows = DAY_KINDS.flatMap((dayKind) =>
    MEAL_ORDER.map((meal) => ({ day_kind: dayKind, meal, at: times[dayKind][meal] })),
  )
  if (rows.some((row) => !MEAL_TIME_PATTERN.test(row.at))) return failure(MEAL_TIMES_INVALID)
  const { error } = await supabase.rpc('save_meal_times', { hid: householdId, uid: userId, times: rows })
  return error ? failure(MEAL_TIMES_SAVE_FAILED) : success(times)
}

const CUTOFF_PATTERN = /^0[0-6]:[0-5]\d$/
export const DAY_CUTOFF_INVALID = 'El día puede empezar como muy tarde a las 06:00.'
export const DAY_CUTOFF_LOAD_FAILED = 'No se ha podido cargar a qué hora empieza tu día.'
export const DAY_CUTOFF_SAVE_FAILED = 'No se ha podido guardar. Inténtalo de nuevo.'

// A qué hora empieza el día de una persona; sin fila, la de por defecto.
export async function fetchDayCutoff(householdId: string, userId: string): Promise<Result<string>> {
  const { data, error } = await supabase
    .from('day_cutoffs')
    .select('starts_at')
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) return failure(DAY_CUTOFF_LOAD_FAILED)
  return success(data ? data.starts_at.slice(0, 5) : defaultDayCutoff())
}

export async function saveDayCutoff(householdId: string, userId: string, cutoff: string): Promise<Result<string>> {
  if (!CUTOFF_PATTERN.test(cutoff) || cutoff > MAX_DAY_CUTOFF) return failure(DAY_CUTOFF_INVALID)
  const { error } = await supabase.rpc('save_day_cutoff', { hid: householdId, uid: userId, starts: cutoff })
  return error ? failure(DAY_CUTOFF_SAVE_FAILED) : success(cutoff)
}

import { formatDateRange, formatDayRecent } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { FAT_G_PER_KG, GOAL_ADJUSTMENT_PCT, PROTEIN_G_PER_KG, type Profile } from '@/lib/profiles'
import { failure, success, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'

// Fase 62: etapas del objetivo. Una etapa sustituye, mientras dura, el ajuste % del perfil y, si lo trae, la proteína
// y la grasa por kilo (null = hereda del perfil). Fuera de ellas vale el perfil. Nada se guarda ya calculado: el objetivo de
// cada día sale de la etapa activa ese día, así que editar fechas recalcula también los días pasados.
export type TargetPeriod = {
  id: string
  userId: string
  name: string
  startsOn: string // YYYY-MM-DD
  endsOn: string | null // incluido; null = sin fin
  goalAdjustmentPct: number
  proteinGPerKg: number | null
  fatGPerKg: number | null
}

export type TargetPeriodDraft = Omit<TargetPeriod, 'id' | 'userId'>

export const PERIOD_NAME_MAX = 60
const SAVE_ERROR = 'No se ha podido guardar la etapa. Inténtalo de nuevo.'
const LOAD_ERROR = 'No se han podido cargar las etapas.'
const DELETE_ERROR = 'No se ha podido borrar la etapa. Inténtalo de nuevo.'
const PERMISSION_MESSAGE = 'Solo puedes cambiar tus propios datos.'
const OVERLAP_MESSAGE = 'Esas fechas se solapan con otra etapa. Ajusta las fechas de una de las dos.'
const RLS_VIOLATION = '42501'
const EXCLUSION_VIOLATION = '23P01'

const COLUMNS = 'id, user_id, name, starts_on, ends_on, goal_adjustment_pct, protein_g_per_kg, fat_g_per_kg'

type Row = {
  id: string
  user_id: string
  name: string
  starts_on: string
  ends_on: string | null
  goal_adjustment_pct: number | string
  protein_g_per_kg: number | string | null
  fat_g_per_kg: number | string | null
}

const numOrNull = (value: number | string | null): number | null => (value === null ? null : Number(value))

function toPeriod(row: Row): TargetPeriod {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    goalAdjustmentPct: Number(row.goal_adjustment_pct),
    proteinGPerKg: numOrNull(row.protein_g_per_kg),
    fatGPerKg: numOrNull(row.fat_g_per_kg),
  }
}

const inRange = (value: number, range: { min: number; max: number }) => value >= range.min && value <= range.max

// ¿Cubre la etapa ese día? Los dos extremos están incluidos.
export const coversDay = (period: Pick<TargetPeriod, 'startsOn' | 'endsOn'>, day: string): boolean =>
  period.startsOn <= day && (period.endsOn === null || day <= period.endsOn)

// La etapa activa de una persona ese día (sin solapes, a lo sumo una).
export function activePeriodOn(periods: readonly TargetPeriod[], userId: string, day: string): TargetPeriod | null {
  return periods.find((period) => period.userId === userId && coversDay(period, day)) ?? null
}

// El perfil con los valores de la etapa por encima. La etapa solo cambia entradas: la fórmula es la de siempre.
export function profileWithPeriod(profile: Profile, period: TargetPeriod | null): Profile {
  if (!period) return profile
  const proteinGPerKg = period.proteinGPerKg ?? profile.proteinGPerKg
  return {
    ...profile,
    goalAdjustmentPct: period.goalAdjustmentPct,
    proteinGPerKg,
    // El mínimo no puede pasar del objetivo de la etapa.
    proteinMinGPerKg: Math.min(profile.proteinMinGPerKg, proteinGPerKg),
    fatGPerKg: period.fatGPerKg ?? profile.fatGPerKg,
  }
}

// Orden de la lista: la activa, luego las próximas (la más cercana primero) y, al final, las pasadas (la más reciente primero).
export type PeriodGroups = { active: TargetPeriod | null; upcoming: TargetPeriod[]; past: TargetPeriod[] }
export function groupPeriods(periods: readonly TargetPeriod[], today: string): PeriodGroups {
  const active = periods.find((period) => coversDay(period, today)) ?? null
  const upcoming = periods.filter((period) => period.startsOn > today).sort((a, b) => a.startsOn.localeCompare(b.startsOn))
  const past = periods
    .filter((period) => period.endsOn !== null && period.endsOn < today)
    .sort((a, b) => (b.endsOn ?? '').localeCompare(a.endsOn ?? ''))
  return { active, upcoming, past }
}

// Una etapa que se solapa con el borrador (ignorando la que se está editando).
export function overlappingPeriod(
  draft: Pick<TargetPeriodDraft, 'startsOn' | 'endsOn'>,
  others: readonly TargetPeriod[],
  editingId?: string,
): TargetPeriod | null {
  return (
    others.find(
      (period) =>
        period.id !== editingId &&
        period.startsOn <= (draft.endsOn ?? '9999-12-31') &&
        (period.endsOn ?? '9999-12-31') >= draft.startsOn,
    ) ?? null
  )
}

// Rangos del ajuste y de los g/kg: lo que hace falta para poder calcular la etapa.
export function periodValuesError(
  draft: Pick<TargetPeriodDraft, 'goalAdjustmentPct' | 'proteinGPerKg' | 'fatGPerKg'>,
): { message: string; field: keyof TargetPeriodDraft } | null {
  if (!Number.isFinite(draft.goalAdjustmentPct) || !inRange(draft.goalAdjustmentPct, GOAL_ADJUSTMENT_PCT)) {
    return { message: `El ajuste va de ${GOAL_ADJUSTMENT_PCT.min} a ${GOAL_ADJUSTMENT_PCT.max} %.`, field: 'goalAdjustmentPct' }
  }
  if (draft.proteinGPerKg !== null && (!Number.isFinite(draft.proteinGPerKg) || !inRange(draft.proteinGPerKg, PROTEIN_G_PER_KG))) {
    return { message: `La proteína va de ${formatDecimal(PROTEIN_G_PER_KG.min)} a ${formatDecimal(PROTEIN_G_PER_KG.max)} g por kg.`, field: 'proteinGPerKg' }
  }
  if (draft.fatGPerKg !== null && (!Number.isFinite(draft.fatGPerKg) || !inRange(draft.fatGPerKg, FAT_G_PER_KG))) {
    return { message: `La grasa va de ${formatDecimal(FAT_G_PER_KG.min)} a ${formatDecimal(FAT_G_PER_KG.max)} g por kg.`, field: 'fatGPerKg' }
  }
  return null
}

export function validatePeriod(
  draft: TargetPeriodDraft,
  others: readonly TargetPeriod[],
  editingId?: string,
): Result<TargetPeriodDraft> {
  const name = draft.name.trim()
  if (!name) return failure('Ponle un nombre a la etapa.', 'name')
  if (name.length > PERIOD_NAME_MAX) return failure(`El nombre admite hasta ${PERIOD_NAME_MAX} letras.`, 'name')
  if (!draft.startsOn) return failure('Apunta desde qué día empieza.', 'startsOn')
  if (draft.endsOn !== null && draft.endsOn < draft.startsOn) {
    return failure('El último día no puede ser anterior al primero.', 'endsOn')
  }
  const valuesError = periodValuesError(draft)
  if (valuesError) return failure(valuesError.message, valuesError.field)
  const clash = overlappingPeriod(draft, others, editingId)
  if (clash) return failure(`Se solapa con «${clash.name}». Ajusta las fechas de una de las dos.`, 'startsOn')
  return success({ ...draft, name })
}

export async function fetchTargetPeriods(householdId: string): Promise<Result<TargetPeriod[]>> {
  const { data, error } = await supabase
    .from('target_periods')
    .select(COLUMNS)
    .eq('household_id', householdId)
    .order('starts_on', { ascending: true })
  if (error) return failure(LOAD_ERROR)
  return success(data.map(toPeriod))
}

const columnsOf = (draft: TargetPeriodDraft) => ({
  name: draft.name,
  starts_on: draft.startsOn,
  ends_on: draft.endsOn,
  goal_adjustment_pct: draft.goalAdjustmentPct,
  protein_g_per_kg: draft.proteinGPerKg,
  fat_g_per_kg: draft.fatGPerKg,
})

function saveFailure(code: string | undefined): ReturnType<typeof failure> {
  if (code === RLS_VIOLATION) return failure(PERMISSION_MESSAGE)
  if (code === EXCLUSION_VIOLATION) return failure(OVERLAP_MESSAGE, 'startsOn')
  return failure(SAVE_ERROR)
}

// Sin `id` crea la etapa; con `id` la edita. Las cantidades de todos los días salen del perfil y las etapas: se vuelven a subir.
export async function saveTargetPeriod(
  householdId: string,
  userId: string,
  draft: TargetPeriodDraft,
  others: readonly TargetPeriod[],
  id?: string,
): Promise<Result<TargetPeriod>> {
  const valid = validatePeriod(draft, others, id)
  if (valid.error) return valid
  const columns = columnsOf(valid.data)
  if (id) {
    const { data, error } = await supabase
      .from('target_periods')
      .update(columns)
      .eq('id', id)
      .eq('household_id', householdId)
      .select(COLUMNS)
    if (error) return saveFailure(error.code)
    if (data.length === 0) return failure(PERMISSION_MESSAGE)
    markPlanChanged()
    return success(toPeriod(data[0]))
  }
  const { data, error } = await supabase
    .from('target_periods')
    .insert({ ...columns, household_id: householdId, user_id: userId })
    .select(COLUMNS)
  if (error) return saveFailure(error.code)
  if (data.length === 0) return failure(PERMISSION_MESSAGE)
  markPlanChanged()
  return success(toPeriod(data[0]))
}

export async function deleteTargetPeriod(householdId: string, id: string): Promise<Result<string>> {
  const { data, error } = await supabase
    .from('target_periods')
    .delete()
    .eq('id', id)
    .eq('household_id', householdId)
    .select('id')
  if (error) return failure(DELETE_ERROR)
  if (data.length === 0) return failure(PERMISSION_MESSAGE)
  markPlanChanged()
  return success(id)
}

const MINUS = '−'
export const signedPct = (pct: number): string =>
  pct === 0 ? '0 %' : `${pct < 0 ? MINUS : '+'}${formatDecimal(Math.abs(pct))} %`

// «Hasta el 4 ene · −25 %», «11–17 ene · −30 %» o «Desde el 5 ene · −25 %» si no tiene fin.
export function periodSummary(period: TargetPeriod, today: string): string {
  const pct = signedPct(period.goalAdjustmentPct)
  if (period.endsOn === null) return `Desde el ${formatDayRecent(period.startsOn, today)} · ${pct}`
  if (period.startsOn <= today && today <= period.endsOn) return `Hasta el ${formatDayRecent(period.endsOn, today)} · ${pct}`
  return `${formatDateRange(period.startsOn, period.endsOn)} · ${pct}`
}

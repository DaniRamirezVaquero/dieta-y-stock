import type { Lightening } from '@/lib/compensationApply'
import { lighteningsOf, parseCompensation, type CompensationRecord } from '@/lib/compensationRecord'
import { LOAD_FAILED } from '@/lib/catalogErrors'
import { failure, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'
import type { Json } from '@/types/database'

export const COMPENSATION_SAVE_FAILED = 'No se ha podido guardar. Inténtalo de nuevo.'

export type CompensationLoad = { records: CompensationRecord[]; lightenings: Lightening[] }

// Lo que la RLS deja leer (lo propio; el MCP, toda la casa) y, de las demás personas, solo comida y gramos.
export async function fetchCompensations(householdId: string, from: string, to: string): Promise<Result<CompensationLoad>> {
  try {
    const [own, others] = await Promise.all([
      supabase
        .from('day_compensations')
        .select('user_id, plan_date, shown_at, choice, compensation')
        .eq('household_id', householdId)
        .gte('plan_date', from)
        .lte('plan_date', to),
      // GET: la función es de solo lectura y así la puede llamar también el MCP.
      supabase.rpc('lightened_meals', { hid: householdId, from_date: from, to_date: to }, { get: true }),
    ])
    if (own.error || others.error) return failure(LOAD_FAILED)
    const records = own.data.map((row): CompensationRecord => ({
      userId: row.user_id,
      date: row.plan_date,
      shownAt: row.shown_at,
      choice: row.choice === 'accepted' || row.choice === 'rejected' ? row.choice : null,
      compensation: parseCompensation(row.compensation, row.user_id, row.plan_date),
    }))
    const mine = records.flatMap((record): Lightening[] => (record.compensation ? [record.compensation] : []))
    const read = new Set(records.map((record) => `${record.userId}:${record.date}`))
    const theirs = lighteningsOf(others.data).filter((item) => !read.has(`${item.userId}:${item.date}`))
    return { data: { records, lightenings: [...mine, ...theirs] }, error: null }
  } catch {
    return failure(LOAD_FAILED)
  }
}

export async function fetchLightDinnerIds(householdId: string): Promise<Result<string[]>> {
  try {
    const { data, error } = await supabase.from('own_options').select('id').eq('household_id', householdId).eq('light_dinner', true)
    return error ? failure(LOAD_FAILED) : { data: data.map((row) => row.id), error: null }
  } catch {
    return failure(LOAD_FAILED)
  }
}

type Patch = Partial<Pick<CompensationRecord, 'choice' | 'compensation'>>

// Guarda la respuesta. Lo aceptado cambia las cantidades: se vuelven a subir las comidas que se apuntan solas y los avisos.
export async function saveCompensation(householdId: string, userId: string, date: string, patch: Patch): Promise<Result<null>> {
  const { error } = await supabase.from('day_compensations').upsert(
    {
      household_id: householdId,
      user_id: userId,
      plan_date: date,
      ...(patch.choice === undefined ? {} : { choice: patch.choice }),
      ...(patch.compensation === undefined ? {} : { compensation: patch.compensation as Json }),
    },
    { onConflict: 'household_id,user_id,plan_date' },
  )
  if (error) return failure(COMPENSATION_SAVE_FAILED)
  if (patch.compensation !== undefined) markPlanChanged()
  return { data: null, error: null }
}

// El aviso se ha enseñado. No pisa nada si ya había fila.
export async function markCompensationShown(householdId: string, userId: string, date: string): Promise<Result<null>> {
  const { error } = await supabase
    .from('day_compensations')
    .upsert(
      { household_id: householdId, user_id: userId, plan_date: date },
      { onConflict: 'household_id,user_id,plan_date', ignoreDuplicates: true },
    )
  return error ? failure(COMPENSATION_SAVE_FAILED) : { data: null, error: null }
}

import { DELETE_FAILED, LOAD_FAILED, SAVE_FAILED, catalogErrorMessage } from '@/lib/catalogErrors'
import { todayInMadrid } from '@/lib/dates'
import { toExtraMeal, type ExtraMeal, type ExtraMealInput, type ExtraMealRow, type ExtraMissing, type ExtraPersonInput } from '@/lib/extraMeals'
import type { Macros } from '@/lib/nutrition'
import { failure, type Result } from '@/lib/result'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'

// Comida puntual (fase 48): lectura con embed y escritura solo por las RPC `save/confirm/undo/delete_extra_meal`.

export const EXTRA_FUTURE = 'Esa fecha aún no ha llegado: no se puede marcar como hecha.'
export const EXTRA_INVALID = 'Esa comida no encaja. Revisa lo que lleva e inténtalo de nuevo.'
export const EXTRA_LOCKED = 'Alguien ya la ha confirmado. Deshazla antes de cambiarla.'
export const EXTRA_CONFIRM_FAILED = 'Se ha guardado, pero no se ha podido marcar como hecha. Confírmala desde «Hoy».'
export const EXTRA_CONFIRM_FAILED_ACTION = 'No se ha podido confirmar. Inténtalo de nuevo.'

type ErrorLike = { message?: string; code?: string } | null

// Los errores propios de la puntual antes que los compartidos: `future` e `invalid_extra` no están en el catálogo, y
// `already_confirmed` al guardar significa otra cosa que al confirmar.
function extraErrorMessage(error: ErrorLike, fallback: string, op: 'save' | 'other' = 'other'): string {
  const text = `${error?.code ?? ''} ${error?.message ?? ''}`
  if (text.includes('future')) return EXTRA_FUTURE
  if (text.includes('invalid_extra')) return EXTRA_INVALID
  if (op === 'save' && text.includes('already_confirmed')) return EXTRA_LOCKED
  return catalogErrorMessage(error, fallback)
}

const COLUMNS =
  'id, plan_date, meal_time, name, away, created_by, extra_meal_people(user_id, source, kcal, protein_g, carbs_g, fat_g, estimate_text, estimate_source, missing, confirmed_at, extra_meal_items(food_id, grams))'

// Las puntuales entre dos fechas (ISO, ambas incluidas), por fecha y hora, con personas y alimentos.
export async function fetchExtraMeals(householdId: string, from: string, to: string): Promise<Result<ExtraMeal[]>> {
  const { data, error } = await supabase
    .from('extra_meals')
    .select(COLUMNS)
    .eq('household_id', householdId)
    .gte('plan_date', from)
    .lte('plan_date', to)
    .order('plan_date')
    .order('meal_time')
  if (error) return failure(LOAD_FAILED)
  return { data: (data as unknown as ExtraMealRow[]).map(toExtraMeal), error: null }
}

const macroPayload = (macros: Macros | null) =>
  macros ? { kcal: macros.kcal, protein_g: macros.protein, carbs_g: macros.carbs, fat_g: macros.fat } : {}

// Con alimentos, los macros van en la persona; con estimación, dentro de `estimate` (la RPC no admite mezclar).
export function personPayload(person: ExtraPersonInput) {
  if (person.source === 'foods') {
    return {
      user_id: person.userId,
      source: 'foods',
      items: person.items.map((item) => ({ food_id: item.foodId, grams: item.grams })),
      ...macroPayload(person.macros),
    }
  }
  return {
    user_id: person.userId,
    source: 'estimate',
    estimate: {
      ...(person.estimate.text ? { text: person.estimate.text } : {}),
      source: person.estimate.source,
      ...macroPayload(person.macros),
    },
  }
}

const parseMissing = (raw: unknown): ExtraMissingLine[] => {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item): ExtraMissingLine[] => {
    if (typeof item !== 'object' || item === null) return []
    const { food_id: foodId, user_id: userId, quantity } = item as Record<string, unknown>
    const amount = Number(quantity)
    return typeof foodId === 'string' && typeof userId === 'string' && Number.isFinite(amount) && amount > 0
      ? [{ foodId, userId, quantity: amount }]
      : []
  })
}

// Lo que no había en casa al confirmar, por persona.
export type ExtraMissingLine = ExtraMissing & { userId: string }

// Confirma a una persona (o a todas las pendientes con `person` null). Devuelve lo que faltaba en casa.
export async function confirmExtraMeal(
  householdId: string,
  extraId: string,
  person: string | null = null,
): Promise<Result<ExtraMissingLine[]>> {
  const { data, error } = await supabase.rpc('confirm_extra_meal', {
    hid: householdId,
    extra_id: extraId,
    ...(person ? { person } : {}),
  })
  if (error) return failure(extraErrorMessage(error, EXTRA_CONFIRM_FAILED_ACTION))
  markPlanChanged()
  return { data: parseMissing(data), error: null }
}

export type SaveExtraOutcome = {
  id: string
  // Lo que faltaba en casa al confirmarla (solo si la fecha era pasada).
  missing: ExtraMissingLine[]
  // La fecha era pasada y se ha confirmado a la vez.
  confirmed: boolean
  // Se guardó pero la confirmación posterior falló: queda pendiente y la tarjeta ofrece «He comido esto».
  confirmError: string | null
}

// Crea (`input.id` null) o edita una puntual pendiente. Con fecha pasada se confirma justo después en el cliente (una
// sola acción visible): la RPC nunca confirma sola. `today` es el día de Madrid, el mismo que usa el servidor.
export async function saveExtraMeal(
  householdId: string,
  input: ExtraMealInput,
  today: string = todayInMadrid(),
): Promise<Result<SaveExtraOutcome>> {
  const { data, error } = await supabase.rpc('save_extra_meal', {
    hid: householdId,
    // null = crear; los tipos generados lo piden como string porque la función no declara valor por defecto.
    extra_id: input.id as string,
    on_date: input.date,
    at_time: input.time,
    extra_name: (input.name ?? null) as string,
    is_away: input.away,
    people: input.people.map(personPayload),
  })
  if (error) return failure(extraErrorMessage(error, SAVE_FAILED, 'save'))
  const id = data as string
  if (input.date >= today) return { data: { id, missing: [], confirmed: false, confirmError: null }, error: null }

  const confirmed = await confirmExtraMeal(householdId, id)
  if (confirmed.error) return { data: { id, missing: [], confirmed: false, confirmError: EXTRA_CONFIRM_FAILED }, error: null }
  return { data: { id, missing: confirmed.data, confirmed: true, confirmError: null }, error: null }
}

// Deshace lo de una persona: sus salidas vuelven al stock (`confirmation_changed` si ya se tocaron).
export async function undoExtraMeal(householdId: string, extraId: string, person: string): Promise<Result<null>> {
  const { error } = await supabase.rpc('undo_extra_meal', { hid: householdId, extra_id: extraId, person })
  if (error) return failure(extraErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}

// Borra la puntual; lo confirmado se deshace antes (todo o nada).
export async function deleteExtraMeal(householdId: string, extraId: string): Promise<Result<null>> {
  const { error } = await supabase.rpc('delete_extra_meal', { hid: householdId, extra_id: extraId })
  if (error) return failure(extraErrorMessage(error, DELETE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}

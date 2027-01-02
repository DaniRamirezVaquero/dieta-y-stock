import { addDays, mondayOf } from '@/lib/dates'
import { chosenOption } from '@/lib/dayMenu'
import { MEAL_LABEL, mealWithArticle, type MealType } from '@/lib/dietLabels'
import type { PlanWeek } from '@/lib/planWeek'
import type { Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { loadWeek, type LoadWeek } from './planWeekData'

// «Igual para todos» (#476): quita las elecciones personales de una comida. Lo de la otra persona no se dice ni se puede
// reponer desde aquí, así que primero se enseña lo que se pierde y se da una clave del estado visto.

const PLAN_DAYS_AHEAD = 27
type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
const fail = (motivo: string): Outcome => ({ hecho: false, motivo })

async function keyOf(owner: Owner, date: string, meal: MealType, rows: Array<{ userId: string; optionId: string }>) {
  const text = JSON.stringify([owner.householdId, date, meal, rows.map((row) => [row.userId, row.optionId]).sort()])
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash).slice(0, 8), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const personalRows = (week: PlanWeek, date: string, meal: MealType) =>
  week.records.personChoices.filter((choice) => choice.date === date && choice.meal === meal)

async function state(owner: Owner, input: { comida: MealType; fecha?: string }, today: string, load: LoadWeek) {
  const date = input.fecha ?? today
  if (date < today || date > addDays(today, PLAN_DAYS_AHEAD)) return 'Solo se puede cambiar el plan de hoy y de las próximas cuatro semanas.'
  const week = await load(owner.householdId, mondayOf(date))
  const planned = week.days.flatMap((day) => day.meals).find((item) => item.date === date && item.meal === input.comida)
  if (!planned?.option) return `Ese día no hay ${mealWithArticle(input.comida)} con opciones en la dieta.`
  const rows = personalRows(week, date, input.comida)
  if (rows.length === 0) return 'Nadie tiene una elección propia en esa comida: ya es igual para todos.'
  const confirmed = (week.confirmations ?? []).some(
    (item) => item.date === date && item.meal === input.comida && item.logs.some((log) => !log.auto),
  )
  if (confirmed) return 'Esa comida ya está confirmada: el plan no se cambia.'
  const mine = rows.find((row) => row.userId === owner.userId)
  const dietOptions = chosenOption(planned.slot, mine, week.diets)
  return {
    date,
    meal: input.comida,
    rows,
    clave: await keyOf(owner, date, input.comida, rows),
    house: planned.option.name,
    // Solo la mía: de la otra persona, que la hay y nada más.
    mine: mine ? (dietOptions?.name ?? null) : null,
    others: rows.some((row) => row.userId !== owner.userId),
  }
}

export async function previewSameForAll(
  owner: Owner,
  input: { comida: MealType; fecha?: string },
  today: string,
  load: LoadWeek = loadWeek,
) {
  const found = await state(owner, input, today, load)
  if (typeof found === 'string') return { se_puede: false, motivo: found }
  return {
    se_puede: true,
    comida: MEAL_LABEL[found.meal],
    fecha: found.date,
    opcion_de_la_casa: found.house,
    se_quita: {
      ...(found.mine ? { mi_eleccion: found.mine } : {}),
      ...(found.others ? { otra_persona: 'había elegido otra cosa; no se podrá reponer desde aquí' } : {}),
    },
    clave: found.clave,
  }
}

export async function sameForAll(
  owner: Owner,
  input: { comida: MealType; fecha?: string; clave?: string },
  today: string,
  load: LoadWeek = loadWeek,
): Promise<Outcome> {
  const found = await state(owner, input, today, load)
  if (typeof found === 'string') return fail(found)
  if (input.clave !== found.clave) return fail('Falta la clave de previsualizar_igual_para_todos o ha cambiado algo desde entonces: vuelve a mirar.')
  const { error } = await writeRpc('mcp_same_for_all', {
    person: owner.userId,
    hid: owner.householdId,
    on_date: found.date,
    which_meal: found.meal,
    expected: found.rows.map((row) => ({ user_id: row.userId, option_id: row.optionId })),
  })
  if (error) {
    console.error('mcp', { tool: 'cambiar_comida', reason: error.message })
    return fail(error.message.includes('stale') ? 'Algo ha cambiado mientras tanto: vuelve a mirar.' : 'No se ha podido guardar.')
  }
  return {
    hecho: true,
    detalle: {
      comida: MEAL_LABEL[found.meal],
      fecha: found.date,
      ahora: found.house,
      para: 'la casa',
      // Para reponer lo mío: cambiar_comida con esa opción.
      ...(found.mine ? { mi_eleccion_antes: found.mine } : {}),
      ...(found.others ? { aviso: 'La otra persona había elegido otra cosa: también pasa a la de la casa.' } : {}),
    },
  }
}

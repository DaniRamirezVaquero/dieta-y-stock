import { addDays, todayISO } from '@/lib/dates'
import { MEAL_LABEL, mealWithArticle, type MealType } from '@/lib/dietLabels'
import { buildDayView } from '@/lib/dayView'
import { mealSwitch } from '@/lib/mealSwitch'
import { rotationOption } from '@/lib/planRotation'
import { fetchDayData, type DayData } from '@/lib/today'
import type { Result } from '@/lib/result'
import { dataOf, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { pick } from './shoppingWrite'

// Cambiar una comida del plan por otra opción de su bloque (issue 69), con las reglas de «Cambiar» en la app
// (`mealSwitch`): solo lo mío, o la de la casa (que sale de la tanda si la nueva no lleva su plato).

export const PLAN_DAYS_AHEAD = 27

type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
type LoadDay = (householdId: string, date: string) => Promise<Result<DayData>>
const fail = (motivo: string): Outcome => ({ hecho: false, motivo })

const REASONS: Record<string, string> = {
  already_confirmed: 'Esa comida ya está confirmada: el plan no se cambia. Si comiste otra cosa, usa corregir_comida.',
  out_of_range: 'Solo se puede cambiar el plan de hoy y de las próximas cuatro semanas.',
  invalid_choice: 'Esa opción no vale para esa comida.',
  not_member: 'La persona del token no es de esta casa.',
}

export async function changeMeal(
  owner: Owner,
  input: { comida: MealType; fecha?: string; opcion: string; para: 'yo' | 'casa' },
  now: Date,
  loadDay: LoadDay = fetchDayData,
): Promise<Outcome> {
  const today = todayISO(now)
  const fecha = input.fecha ?? today
  const meal = input.comida
  if (fecha < today || fecha > addDays(today, PLAN_DAYS_AHEAD)) return fail(REASONS.out_of_range)

  const view = buildDayView(dataOf(await loadDay(owner.householdId, fecha)), fecha)
  const entry = view.menu.find((item) => item.meal === meal)
  if (!entry || entry.shakeCreated) return fail(`Ese día no hay ${mealWithArticle(meal)} en la dieta.`)
  if (entry.isFree) return fail(`${MEAL_LABEL[meal]} es comida libre ese día: no hay opciones que cambiar.`)
  const me = view.people.find((person) => person.member.userId === owner.userId)
  if (!me) return fail(REASONS.not_member)

  // «Solo para mí» no existe en una casa de una persona: es la de la casa.
  const perPerson = input.para === 'yo' && view.people.length > 1
  const current = perPerson ? (me.planMenu.find((item) => item.meal === meal)?.option ?? entry.option) : entry.option
  const options = entry.slot.options.filter((option) => !option.archived || option.id === current?.id)
  const picked = pick(options, input.opcion, 'entre las opciones de esa comida')
  if (typeof picked === 'string') return fail(`${picked} Opciones: ${options.map((option) => option.name).join(' · ')}.`)
  if (picked.id === current?.id) return fail(`Esa ya es la opción de ${mealWithArticle(meal)} ese día.`)

  const logged = view.confirmations
    .filter((confirmation) => confirmation.date === fecha && confirmation.meal === meal)
    .some((confirmation) => confirmation.logs.some((log) => !log.auto && (!perPerson || log.userId === owner.userId)))
  if (logged) return fail(REASONS.already_confirmed)

  const result = mealSwitch({
    date: fecha,
    meal,
    picked,
    houseOption: entry.option ?? picked,
    defaultOption: rotationOption(entry.slot, entry.diet.startsOn, fecha),
    perPerson,
    userId: owner.userId,
    batches: view.batches,
  })
  const { error } = await writeRpc('mcp_set_plan_choice', {
    person: owner.userId,
    hid: owner.householdId,
    on_date: fecha,
    which_meal: meal,
    option_id: result.change.optionId,
    for_house: result.kind === 'house',
    leaves_batch: result.kind === 'house' && result.dropped.length > 0,
  })
  if (error) {
    console.error('mcp', { tool: 'cambiar_comida', reason: error.message })
    const known = Object.keys(REASONS).find((key) => error.message.includes(key))
    return fail(known ? REASONS[known] : 'No se ha podido guardar.')
  }
  const mine = me.planMenu.find((item) => item.meal === meal)?.option
  const keepsOwn = result.kind === 'house' && view.people.length > 1 && mine && mine.id !== entry.option?.id && mine.id !== picked.id
  return {
    hecho: true,
    detalle: {
      comida: MEAL_LABEL[meal],
      fecha,
      // Para deshacer: volver a llamar con esta.
      antes: current?.name ?? null,
      ahora: picked.name,
      para: perPerson ? 'solo yo' : 'la casa',
      ...(keepsOwn ? { aviso: `Sigo teniendo elegida solo para mí «${mine.name}».` } : {}),
      ...(result.kind === 'house' && result.dropped.length > 0 ? { sale_de_la_tanda: true } : {}),
    },
  }
}

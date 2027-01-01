import { todayISO } from '@/lib/dates'
import { MEAL_LABEL, type MealType } from '@/lib/dietLabels'
import { dataOf, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { loggedIn, REAL_DEPS, REASONS, rpcFailure, whoText, type Deps, type Outcome } from './confirmMealWrite'
import { buildDayView } from '@/lib/dayView'

// Deshacer una confirmación sin sustituto (issue 477), como «Deshacer» en «Hoy»: `undo_meal_confirmation` devuelve el
// stock y la comida queda pendiente, sin que la app la vuelva a apuntar sola.

export async function undoMealWrite(
  owner: Owner,
  input: { comida: MealType; fecha?: string; personas: Array<'yo' | 'otra'> },
  now: Date,
  deps: Deps = REAL_DEPS,
): Promise<Outcome> {
  const fecha = input.fecha ?? todayISO(now)
  const fail = (motivo: string): Outcome => ({ hecho: false, motivo })
  if (fecha > todayISO(now)) return fail(REASONS.future)
  const view = buildDayView(dataOf(await deps.loadDay(owner.householdId, fecha)), fecha)
  const others = view.people.filter((person) => person.member.userId !== owner.userId)
  const logged = loggedIn(view.confirmations, fecha, input.comida)
  for (const quien of input.personas) {
    if (quien === 'otra' && others.length !== 1) return fail(REASONS.no_other_person)
    const userId = quien === 'yo' ? owner.userId : others[0].member.userId
    if (!logged.has(userId)) return fail('Esa comida no está confirmada para esa persona: no hay nada que deshacer.')
  }
  const { error } = await writeRpc('mcp_undo_meal', {
    person: owner.userId,
    hid: owner.householdId,
    on_date: fecha,
    which_meal: input.comida,
    people: input.personas,
  })
  if (error) return rpcFailure('deshacer_confirmacion', 'deshacer', error.message)
  const free = view.menu.find((item) => item.meal === input.comida)?.isFree
  return {
    hecho: true,
    detalle: {
      comida: MEAL_LABEL[input.comida],
      fecha,
      personas: input.personas.map(whoText),
      ahora: free
        ? 'Comida libre sin marcar: vuelve a contar como normal.'
        : 'Queda pendiente, lo que salió ha vuelto al stock y la app ya no la apunta sola.',
    },
  }
}

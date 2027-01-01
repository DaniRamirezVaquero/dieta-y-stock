import { addDays } from '@/lib/dates'
import { buildDayView, type DayView } from '@/lib/dayView'
import { MEAL_LABEL, type MealType } from '@/lib/dietLabels'
import { shakeAdditionOf, shakeGramsIn, shakeLogged } from '@/lib/mealAdditionsView'
import { shakeReplaces } from '@/lib/dayPortions'
import { shakeOffers, type ShakeOffer } from '@/lib/shakeOffers'
import { fetchDayData } from '@/lib/today'
import { dataOf, round, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { RESYNC_NOTE, resyncPlan, type Resync } from './planResync'

// El batido desde fuera (issue 477): solo lo que «Hoy» ofrecería, con su dosis. Tomarlo se marca al confirmar la comida.

export type ShakeAction = 'anadir' | 'cambiar_dosis' | 'quitar' | 'mover' | 'cambiar_modo'
export type ShakeMode = 'ademas' | 'en_vez'

const KIND: Record<ShakeAction, ShakeOffer['kind']> = {
  anadir: 'add',
  cambiar_dosis: 'dose',
  quitar: 'remove',
  mover: 'move',
  cambiar_modo: 'switch',
}
const ACTION: Record<ShakeOffer['kind'], ShakeAction> = { add: 'anadir', dose: 'cambiar_dosis', remove: 'quitar', move: 'mover', switch: 'cambiar_modo' }

const modeOf = (replacesMeal: boolean): ShakeMode => (replacesMeal ? 'en_vez' : 'ademas')

// La comida donde queda (al quitar, de donde sale).
const mealOf = (offer: ShakeOffer): MealType => (offer.kind === 'move' ? offer.move.to : offer.kind === 'switch' ? offer.choice.meal : offer.meal)

// Solo comida, gramos y modo: nada de macros (puede ser de la otra persona).
function offerOut(offer: ShakeOffer) {
  const dose = offer.kind === 'move' ? offer.move : offer.kind === 'switch' ? offer.choice : offer.kind === 'remove' ? null : offer
  return {
    accion: ACTION[offer.kind],
    comida: MEAL_LABEL[mealOf(offer)],
    ...(dose ? { gramos: round(dose.grams, 1), modo: modeOf(dose.replacesMeal) } : {}),
  }
}

// El batido del día y lo que admite, para `plan_del_dia` y para proponerlo antes del sí. null si no hay nada que decir.
export function shakeOut(view: DayView, userId: string, date: string, now: Date) {
  const person = view.people.find((item) => item.member.userId === userId)
  if (!person) return null
  const addition = shakeAdditionOf(person)
  const meal = addition?.meal ?? person.portions?.shake?.meal
  const set = meal ? shakeGramsIn(person, meal) : null
  const offers = shakeOffers(view, userId, date, now)
  if (!set && offers.length === 0) return null
  return {
    puesto:
      meal && set
        ? {
            comida: MEAL_LABEL[meal],
            gramos: round(set.grams, 1),
            modo: modeOf(Boolean(person.profile && shakeReplaces(person.profile, meal, addition))),
            ...(shakeLogged(person, view.confirmations) ? { tomado: true } : {}),
          }
        : null,
    se_puede: offers.map(offerOut),
  }
}

export type ShakeInput = {
  accion: ShakeAction
  fecha: string
  quien: 'yo' | 'otra'
  comida?: MealType
  modo?: ShakeMode
  // Los gramos que se enseñaron: si ya no son los de la app, no se guarda.
  gramos?: number
}

type Deps = {
  loadDay: typeof fetchDayData
  save: (name: string, args: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>
  resync: Resync
}
const REAL: Deps = { loadDay: fetchDayData, save: writeRpc, resync: resyncPlan }

const modeIn = (offer: ShakeOffer): ShakeMode | null =>
  offer.kind === 'add' || offer.kind === 'dose' ? modeOf(offer.replacesMeal) : offer.kind === 'switch' ? modeOf(offer.choice.replacesMeal) : offer.kind === 'move' ? modeOf(offer.move.replacesMeal) : null

const gramsIn = (offer: ShakeOffer): number | null =>
  offer.kind === 'add' || offer.kind === 'dose' ? offer.grams : offer.kind === 'switch' ? offer.choice.grams : offer.kind === 'move' ? offer.move.grams : null

type Row = { additionId: string | null; meal: MealType; foodId: string | null; grams: number | null; replacesMeal: boolean | null; proposed: boolean }

// La fila de `meal_additions` que deja cada oferta, como `useAdditions`.
function rowOf(offer: ShakeOffer): Row {
  if (offer.kind === 'remove') return { additionId: offer.additionId, meal: offer.meal, foodId: null, grams: null, replacesMeal: null, proposed: false }
  if (offer.kind === 'move') {
    const { addition, to, foodId, grams, replacesMeal } = offer.move
    return { additionId: addition?.id ?? null, meal: to, foodId, grams, replacesMeal, proposed: false }
  }
  if (offer.kind === 'switch') {
    const { meal, foodId, grams, replacesMeal } = offer.choice
    return { additionId: offer.additionId, meal, foodId, grams, replacesMeal, proposed: false }
  }
  const { meal, foodId, grams, replacesMeal } = offer
  return { additionId: offer.kind === 'dose' ? offer.additionId : null, meal, foodId, grams, replacesMeal, proposed: true }
}

function failureText(message: string): string {
  if (message.includes('meal_additions_one_shake')) return 'Ya hay un batido ese día.'
  if (message.includes('too_old')) return 'Solo se puede cambiar el batido desde hace 7 días en adelante.'
  return 'No se ha podido guardar. Inténtalo de nuevo.'
}

export async function changeShake(owner: Owner, input: ShakeInput, now: Date, today: string, deps: Deps = REAL) {
  const { fecha, accion, quien } = input
  if (fecha < addDays(today, -7)) return { guardado: false, motivo: failureText('too_old') }
  const view = buildDayView(dataOf(await deps.loadDay(owner.householdId, fecha)), fecha)
  const others = view.people.filter((item) => item.member.userId !== owner.userId)
  const userId = quien === 'yo' ? owner.userId : others.length === 1 ? others[0].member.userId : null
  if (!userId) return { guardado: false, motivo: 'No hay otra persona en la casa.' }
  const offers = shakeOffers(view, userId, fecha, now)
  const matches = offers.filter(
    (offer) =>
      offer.kind === KIND[accion] &&
      (input.comida === undefined || mealOf(offer) === input.comida) &&
      (input.modo === undefined || modeIn(offer) === null || modeIn(offer) === input.modo),
  )
  const refuse = (motivo: string) => ({ guardado: false, motivo, se_puede: offers.map(offerOut) })
  if (matches.length === 0) return refuse('La app no ofrece eso ahora mismo.')
  if (matches.length > 1) return refuse('Hay varias formas: di la comida y el modo.')
  const [offer] = matches
  const grams = gramsIn(offer)
  if (input.gramos !== undefined && grams !== null && Math.abs(grams - input.gramos) > 0.5) return refuse('La dosis ha cambiado desde que se propuso.')
  const row = rowOf(offer)
  const { error } = await deps.save('mcp_shake', {
    person: owner.userId,
    hid: owner.householdId,
    quien,
    accion,
    on_date: fecha,
    addition_id: row.additionId,
    on_meal: row.meal,
    food: row.foodId,
    amount: row.grams,
    replaces: row.replacesMeal,
    is_proposed: row.proposed,
  })
  if (error) return refuse(failureText(error.message))
  const synced = await deps.resync(owner, now)
  return { guardado: true, ...offerOut(offer), ...(synced ? {} : { nota: RESYNC_NOTE }) }
}

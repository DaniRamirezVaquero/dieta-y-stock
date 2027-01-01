import { detectExcess, lightDinnerOffer, type Compensation } from '@/lib/compensation'
import type { LightDinner } from '@/lib/compensationApply'
import { compensationState, mergeCompensation, undoMeals } from '@/lib/compensationState'
import { mondayOf } from '@/lib/dates'
import { projectedDay } from '@/lib/dayProjection'
import { buildDayView, type DayView } from '@/lib/dayView'
import { MEAL_LABEL, type MealType } from '@/lib/dietLabels'
import { dinnerKey } from '@/lib/lightDinner'
import { reservedStock } from '@/lib/lightDinnerStock'
import { withAutoAway } from '@/lib/mealAutoAway'
import { loadShoppingStatic } from '@/lib/shoppingWeek'
import { fetchDayData } from '@/lib/today'
import { dataOf, round, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { RESYNC_NOTE, resyncPlan, type Resync } from './planResync'

// Aligerar un exceso desde fuera (issue 477): la app calcula (`compensationState`) y aquí solo se enseña y se guarda.
// Siempre hoy y siempre del dueño del token.

const BUILT_SHOWN = 4

type Deps = {
  loadDay: typeof fetchDayData
  loadWeek: typeof loadShoppingStatic
  save: (name: string, args: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>
  resync: Resync
}
const REAL: Deps = { loadDay: fetchDayData, loadWeek: loadShoppingStatic, save: writeRpc, resync: resyncPlan }

// El día como lo ve «Hoy» con el stock libre cargado (`useReservedStock`): sin él no hay cena ligera.
async function lightView(owner: Owner, date: string, now: Date, deps: Deps): Promise<DayView> {
  const view = buildDayView(dataOf(await deps.loadDay(owner.householdId, date)), date)
  if (detectExcess(view, owner.userId, date, now) === null) return view
  const week = await deps.loadWeek(owner.householdId, mondayOf(date), date, 'week')
  return { ...view, reserved: week.data ? reservedStock(week.data, view, owner.userId, date) : undefined }
}

const foodName = (view: DayView, id: string) => view.catalog.foods.get(id)?.name ?? 'alimento borrado'

const dinnerOut = (view: DayView, dinner: LightDinner) => ({
  clave: dinnerKey(dinner),
  nombre: dinner.name,
  alimentos: dinner.items.map((item) => ({ alimento: foodName(view, item.foodId), gramos: round(item.grams) })),
})

const mealsOut = (view: DayView, compensation: Compensation) =>
  compensation.meals.map((meal) => ({
    comida: MEAL_LABEL[meal.meal],
    ...(meal.dropped ? { se_quita: true } : {}),
    antes_kcal: round(meal.before.kcal),
    despues_kcal: round(meal.after.kcal),
    ...(meal.lines.length
      ? { cambios: meal.lines.map((line) => ({ alimento: foodName(view, line.foodId), antes_g: round(line.fromGrams), despues_g: round(line.grams) })) }
      : {}),
    ...(meal.light ? { cena_ligera: dinnerOut(view, meal.light) } : {}),
  }))

const proposalOut = (view: DayView, compensation: Compensation) => ({
  prevision_kcal: round(compensation.forecastKcal),
  prevision_si_acepta_kcal: round(compensation.afterKcal),
  comidas: mealsOut(view, compensation),
})

function offerFor(view: DayView, owner: Owner, date: string, now: Date) {
  const state = compensationState(view, owner.userId, date, now)
  const dinners = state.offer && state.offer.meals.some((meal) => meal.light) ? lightDinnerOffer(view, owner.userId, date, now) : null
  return { state, dinners: dinners ? [...dinners.own, ...dinners.built.slice(0, BUILT_SHOWN)] : [], compose: dinners?.compose }
}

function lightenOut(view: DayView, owner: Owner, date: string, now: Date) {
  const { state, dinners, compose } = offerFor(view, owner, date, now)
  const person = view.people.find((item) => item.member.userId === owner.userId)
  const ready = person?.status.status === 'ready'
  return {
    fecha: date,
    objetivo_kcal: ready ? round(person.status.status === 'ready' ? person.status.target.kcal : 0) : null,
    prevision_kcal: ready ? round(projectedDay(view, person, withAutoAway(view, date, now), date).kcal) : null,
    propuesta: state.offer ? proposalOut(view, state.offer) : null,
    ...(compose && dinners.length
      ? { cenas_ligeras: dinners.map((dinner) => ({ ...dinnerOut(view, dinner), prevision_si_acepta_kcal: round(compose(dinner).afterKcal) })) }
      : {}),
    ...(state.record?.choice === 'rejected' ? { rechazada_hoy: true } : {}),
    ...(state.accepted ? { ya_aligerado: mealsOut(view, state.accepted), se_puede_deshacer: state.undoable.map((meal) => MEAL_LABEL[meal]) } : {}),
    ...(state.noLongerNeeded ? { ya_no_hace_falta: true } : {}),
    ...(state.uncompensatedKcal ? { sin_compensar_kcal: state.uncompensatedKcal } : {}),
  }
}

export async function readLighten(owner: Owner, date: string, now: Date, deps: Deps = REAL) {
  return lightenOut(await lightView(owner, date, now, deps), owner, date, now)
}

export type LightenInput = {
  accion: 'aceptar' | 'rechazar' | 'deshacer'
  fecha: string
  cena?: string
  prevision_kcal?: number
  // Solo al deshacer: una comida; sin ella, todas.
  comida?: MealType
}

export async function lightenDay(owner: Owner, input: LightenInput, now: Date, deps: Deps = REAL) {
  const { accion, fecha } = input
  const view = await lightView(owner, fecha, now, deps)
  const { state, dinners, compose } = offerFor(view, owner, fecha, now)
  const refuse = (motivo: string) => ({ guardado: false, motivo, ahora: lightenOut(view, owner, fecha, now) })
  const save = async (choice: 'accepted' | 'rejected' | null, compensation?: Compensation | null) => {
    const { error } = await deps.save('mcp_set_compensation', {
      person: owner.userId,
      hid: owner.householdId,
      on_date: fecha,
      accion,
      choice,
      // Sin `keep`, la compensación guardada no se toca.
      data: compensation ?? null,
      keep: compensation === undefined,
    })
    if (error) return refuse('No se ha podido guardar. Inténtalo de nuevo.')
    const synced = compensation === undefined || (await deps.resync(owner, now))
    return { guardado: true, accion, ...(synced ? {} : { nota: RESYNC_NOTE }) }
  }

  if (accion === 'rechazar') return state.offer ? save('rejected') : refuse('No hay ninguna propuesta que rechazar.')
  if (accion === 'deshacer') {
    const meals = input.comida ? state.undoable.filter((meal) => meal === input.comida) : state.undoable
    // «Hoy no» no tiene nada aplicado: deshacerlo vuelve a ofrecer la propuesta.
    if (!state.accepted && state.record?.choice === 'rejected' && !input.comida) return save(null)
    if (!state.accepted || meals.length === 0) return refuse('No hay nada aligerado que se pueda deshacer.')
    const rest = undoMeals(state.accepted, meals)
    return save(rest ? state.record!.choice : null, rest)
  }

  if (!state.offer) return refuse('No hay ninguna propuesta que aceptar.')
  const hasDinner = state.offer.meals.some((meal) => meal.light)
  let chosen = state.offer
  if (input.cena !== undefined) {
    const dinner = dinners.find((item) => dinnerKey(item) === input.cena)
    if (!dinner || !compose) return refuse('Esa cena ligera ya no está entre las posibles.')
    chosen = compose(dinner)
  } else if (hasDinner) {
    return refuse('La propuesta lleva cena ligera: di cuál con su clave.')
  }
  if (input.prevision_kcal === undefined || round(chosen.afterKcal) !== round(input.prevision_kcal)) {
    return refuse('La propuesta ha cambiado desde que se enseñó: enseña la de ahora.')
  }
  return save('accepted', mergeCompensation(state.accepted, chosen))
}

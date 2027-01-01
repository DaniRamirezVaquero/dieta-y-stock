import { isoWeekday } from '@/lib/dates'
import type { MenuEntry } from '@/lib/dayMenu'
import { fixedLines, targetMacros } from '@/lib/dayPortions'
import { projectedDay } from '@/lib/dayProjection'
import { buildDayView, isNoPlanDay, type DayPerson, type DayView } from '@/lib/dayView'
import { MEAL_LABEL, WEEKDAY_LABEL } from '@/lib/dietLabels'
import { eatenOn } from '@/lib/freeMealIntake'
import { additionsOf, shakeGramsIn } from '@/lib/mealAdditionsView'
import { withAutoAway } from '@/lib/mealAutoAway'
import { plannedMealMacros } from '@/lib/mealIntake'
import { mealTimeOf } from '@/lib/mealSchedule'
import { addMacros, ZERO_MACROS } from '@/lib/nutrition'
import { fetchDayData, type DayData } from '@/lib/today'
import { dataOf, macrosOut, ownerIn, round, type Owner } from '../shared'
import { extrasOut } from './extraList'
import { kitchenOut } from './kitchen'
import { logOf, logOut } from './log'
import { shakeOut } from './shakeWrite'

const MISSING_TARGET = {
  missingProfile: 'Sin objetivo: falta completar el perfil',
  missingMeasurement: 'Sin objetivo: falta una medida de peso',
} as const

function foodsOf(view: DayView, person: DayPerson, entry: MenuEntry) {
  const food = (id: string) => view.catalog.foods.get(id)?.name ?? 'alimento borrado'
  const mains = (person.portions?.meals[entry.meal]?.mains ?? []).map((main) => ({
    alimento: main.foodName,
    gramos: round(main.grams),
    ...(main.units === null ? {} : { unidades: `${round(main.units, 2)} ${main.unitName ?? ''}`.trim() }),
  }))
  const fixed = fixedLines(entry, view.catalog).map((line) => ({
    alimento: line.foodName,
    ...(line.grams === null ? { cantidad: 'a gusto' } : { gramos: round(line.grams) }),
    ...(line.basis === 'batch' && line.grams !== null ? { nota: 'cantidad para toda la olla, no por ración' } : {}),
  }))
  const shake = shakeGramsIn(person, entry.meal)
  const added = additionsOf(person, entry.meal).filter((item) => item.kind !== 'shake')
  return [
    ...mains,
    ...fixed,
    ...(shake ? [{ alimento: food(shake.foodId), gramos: round(shake.grams), nota: 'batido' }] : []),
    ...added.map((item) => ({ alimento: food(item.foodId), gramos: round(item.grams), nota: 'añadido a mano' })),
  ]
}

// Un día del dueño, con las mismas cuentas que «Hoy». De la otra persona de la casa salen solo los gramos de
// ingredientes de cocina (`cocina_de_la_casa`); macros, objetivo y medidas no.
type DayMealOut = {
  comida: string
  hora: string
  libre?: boolean
  plan?: string
  sin_plan?: boolean
  fuera_segun_el_plan?: boolean
  alimentos?: ReturnType<typeof foodsOf>
  cocina_de_la_casa?: ReturnType<typeof kitchenOut>
  macros_planificados: ReturnType<typeof macrosOut>
  registro: string | ReturnType<typeof logOut>
}

export function dayOut(data: DayData, date: string, owner: Owner, now: Date) {
  const view = buildDayView(data, date)
  const person = ownerIn(view, owner)
  const confirmations = withAutoAway(view, date, now)
  const { status } = person
  const ready = status.status === 'ready'
  // Día sin plan (mejora 104): como en «Hoy», sin plato ni macros planificados y sin registro derivado;
  // solo cuenta lo registrado. Si al final comió lo del plan, ese registro sí nombra el plato.
  const noPlan = isNoPlanDay(person, view.menu)
  const planned = person.menu.reduce(
    (sum, entry) => addMacros(sum, plannedMealMacros(person, entry.meal, person.menu) ?? ZERO_MACROS),
    ZERO_MACROS,
  )
  const shake = shakeOut(view, owner.userId, date, now)
  return {
    fecha: date,
    dia: WEEKDAY_LABEL[isoWeekday(date)],
    dieta: view.dietLabel ?? 'Ninguna dieta cubre este día',
    objetivo: ready ? macrosOut(targetMacros(status.target)) : MISSING_TARGET[status.status],
    ...(noPlan ? { dia_sin_plan: true } : {}),
    planificado: ready ? macrosOut(noPlan ? ZERO_MACROS : planned) : null,
    comido_hasta_ahora: macrosOut(eatenOn(view, confirmations, date, now, owner.userId)),
    prevision_fin_del_dia: ready ? macrosOut(projectedDay(view, person, confirmations, date)) : null,
    ...(view.extraMeals?.length ? { comidas_puntuales: extrasOut(view, owner) } : {}),
    ...(shake ? { batido: shake } : {}),
    comidas: person.menu.map((entry): DayMealOut => {
      const away = person.awayMeals.includes(entry.meal)
      const log = logOf(confirmations, date, entry.meal, owner.userId)
      const atePlan = log?.status === 'eaten' || log?.status === 'adjusted'
      if (noPlan && !entry.isFree) {
        return {
          comida: MEAL_LABEL[entry.meal],
          hora: mealTimeOf(person.mealTimes, entry.meal, date),
          sin_plan: true,
          ...(atePlan ? { plan: entry.option?.name ?? 'Sin opción' } : {}),
          macros_planificados: null,
          registro: log ? logOut(log, view.catalog) : 'sin confirmar',
        }
      }
      return {
        comida: MEAL_LABEL[entry.meal],
        hora: mealTimeOf(person.mealTimes, entry.meal, date),
        ...(entry.isFree ? { libre: true } : { plan: entry.option?.name ?? 'Sin opción' }),
        ...(away ? { fuera_segun_el_plan: true } : {}),
        ...(entry.isFree || away ? {} : { alimentos: foodsOf(view, person, entry) }),
        ...(entry.isFree ? {} : { cocina_de_la_casa: kitchenOut(view, owner, entry.meal) ?? undefined }),
        macros_planificados: macrosOut(plannedMealMacros(person, entry.meal, person.menu)),
        registro: log ? logOut(log, view.catalog) : 'sin confirmar',
      }
    }),
  }
}

export async function readDay(owner: Owner, date: string, now: Date) {
  return dayOut(dataOf(await fetchDayData(owner.householdId, date)), date, owner, now)
}

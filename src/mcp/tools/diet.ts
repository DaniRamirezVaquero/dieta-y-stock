import { MEAL_LABEL, WEEKDAY_LABEL } from '@/lib/dietLabels'
import { dietTimeline, fetchDiet, fetchDiets, formatItem, rotationWeekOn, type Diet } from '@/lib/diets'
import { dataOf, type Owner } from '../shared'

// Los bloques de una semana de la rotación, con las opciones marcadas (las que se comen) y lo que lleva cada una.
export function dietOut(diet: Diet, endsOn: string | null, today: string, requestedWeek?: number) {
  const current = rotationWeekOn(diet, today)
  const week = requestedWeek ?? current
  return {
    nombre: diet.name,
    empieza: diet.startsOn,
    termina: endsOn,
    semanas_de_rotacion: diet.rotationWeeks,
    semana_actual: current,
    semana_mostrada: week,
    ...(week > diet.rotationWeeks ? { aviso: `La dieta no tiene semana ${week}` } : {}),
    bloques: diet.slots
      .filter((slot) => slot.week === null || slot.week === week)
      .map((slot) => ({
        comida: MEAL_LABEL[slot.meal],
        dia: slot.weekday === null ? 'Todos los días' : WEEKDAY_LABEL[slot.weekday],
        ...(slot.isFree
          ? { libre: true }
          : {
              opciones: slot.options.map((option) => ({
                nombre: option.name,
                ...(option.description ? { descripcion: option.description } : {}),
                lleva: option.items.map(formatItem),
              })),
            }),
      })),
  }
}

export async function readDiet(owner: Owner, today: string, week?: number) {
  const timeline = dietTimeline(dataOf(await fetchDiets(owner.householdId)), today)
  const current = timeline.find((entry) => entry.status === 'current')
  const diet = current ? dataOf(await fetchDiet(current.diet.id)) : null
  return {
    vigente: current && diet ? dietOut(diet, current.endsOn, today, week) : null,
    proximas: timeline
      .filter((entry) => entry.status === 'upcoming')
      .map((entry) => ({ nombre: entry.diet.name, empieza: entry.diet.startsOn })),
  }
}

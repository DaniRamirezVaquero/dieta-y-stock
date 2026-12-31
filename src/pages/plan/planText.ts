import { formatDayInline, formatDayShort, isoWeekday } from '@/lib/dates'
import { MEAL_LABEL, WEEKDAY_LABEL, WEEKDAY_SHORT, mealWithArticle, type MealType } from '@/lib/dietLabels'

export const servingsLabel = (count: number): string => (count === 1 ? '1 ración' : `${count} raciones`)

export const timesLabel = (count: number): string => (count === 1 ? '1 vez' : `${count} veces`)

// «2 recién hechas · 1 a la nevera · 2 al congelador»; omite las partes a cero.
export function locationLabel(split: { fresh: number; fridge: number; freezer: number }): string {
  return [
    split.fresh > 0 && `${split.fresh} ${split.fresh === 1 ? 'recién hecha' : 'recién hechas'}`,
    split.fridge > 0 && `${split.fridge} a la nevera`,
    split.freezer > 0 && `${split.freezer} al congelador`,
  ]
    .filter(Boolean)
    .join(' · ')
}

const MEAL_WITH_ARTICLE: Record<MealType, string> = {
  breakfast: 'El desayuno',
  mid_morning: 'La media mañana',
  lunch: 'El almuerzo',
  snack: 'La merienda',
  dinner: 'La cena',
}

// «los 7 desayunos», «las 5 cenas».
const MEALS_PLURAL: Record<MealType, [article: string, noun: string]> = {
  breakfast: ['los', 'desayunos'],
  mid_morning: ['las', 'medias mañanas'],
  lunch: ['los', 'almuerzos'],
  snack: ['las', 'meriendas'],
  dinner: ['las', 'cenas'],
}

// «los desayunos», «las cenas».
export const mealsPlural = (meal: MealType): string => MEALS_PLURAL[meal].join(' ')

// «los 14 almuerzos».
export const allMealsText = (meal: MealType, count: number): string => {
  const [article, noun] = MEALS_PLURAL[meal]
  return `${article} ${count} ${noun}`
}

// El bloque de un día se repite en cada vuelta de la dieta: no es una sola vez.
export function onlyThisDayText(date: string, week: number | null, rotationWeeks: number): string {
  const weekday = WEEKDAY_LABEL[isoWeekday(date)].toLowerCase()
  // «lunes»…«viernes» no cambian en plural; «sábado» y «domingo», sí.
  const plural = weekday.endsWith('s') ? weekday : `${weekday}s`
  const inWeek = rotationWeeks > 1 && week !== null ? ` de la semana ${week} de la dieta` : ''
  return `Solo se podrá elegir los ${plural}${inWeek}.`
}

// Aviso de «guardado también en tus platos» al crear un plato desde una opción.
export const dishSavedNotice = (dishName: string): string => `«${dishName}»: guardado también en tus platos.`

export const dishEditedNotice = (dishName: string): string => `«${dishName}»: plato guardado.`

export const alsoInNextDietsText = 'También saldrá en las dietas que vengan.'

// «Ana», «Ana y Dani», «Ana, Dani y Leo».
export const joinNames = (names: string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`

// El aviso tras añadir para hoy.
export const ownOptionTodayNotice = (optionName: string, who: string): string =>
  `«${optionName}» añadida y elegida hoy${who}.`

export const seeInTodayLabel = (meal: MealType): string => `Ver ${mealWithArticle(meal)} en Hoy`

export const ownOptionFailedNotice = (optionName: string, reason: string): string =>
  `No se ha añadido «${optionName}». ${reason}`

// Aviso tras crear una opción propia; sin `chosen`, se guardó pero no se pudo poner en ese día.
export function ownOptionNotice(optionName: string, date: string, chosen: boolean): string {
  return chosen
    ? `Opción «${optionName}» añadida y elegida para el ${formatDayInline(date)}.`
    : `«${optionName}» se ha añadido, pero no se ha podido elegir para el ${formatDayInline(date)}: elígela en su comida.`
}

// «los 4 desayunos de hoy en adelante» si la semana ya está empezada; si no, «de la semana». Si en algún día
// no se puede poner, «2 de los 7 desayunos de la semana».
function reachText(meal: MealType, reach: number, started: boolean, missing: number): string {
  const [article, noun] = MEALS_PLURAL[meal]
  const count = missing > 0 ? `${reach} de ${article} ${reach + missing}` : `${article} ${reach}`
  return `${count} ${noun} ${started ? 'de hoy en adelante' : 'de la semana'}`
}

// «Las del mié 4 y vie 6 no la tienen como opción.»: dónde no se ha podido poner; vacía si está en todas.
function missingText(meal: MealType, dates: string[]): string {
  if (dates.length === 0) return ''
  const [article] = MEALS_PLURAL[meal]
  const one = article === 'los' ? 'El' : 'La'
  const many = article === 'los' ? 'Los' : 'Las'
  const days = joinNames(dates.map(shortDayLabel))
  return dates.length === 1 ? ` ${one} del ${days} no la tiene como opción.` : ` ${many} del ${days} no la tienen como opción.`
}

// Cola del aviso cuando la comida de hoy ya está confirmada y se queda como está.
export function keptTodayText(meal: MealType, kept: boolean): string {
  if (!kept) return ''
  return MEALS_PLURAL[meal][0] === 'los'
    ? ' El de hoy no cambia: ya está confirmado.'
    : ' La de hoy no cambia: ya está confirmada.'
}

// Aviso de «Para toda la semana».
export function wholeWeekNotice(meal: MealType, optionName: string, reach: number, started: boolean, missing: string[]): string {
  return `«${optionName}» en ${reachText(meal, reach, started, missing.length)}.${missingText(meal, missing)}`
}

// «Para toda la semana» sin nada que cambiar.
export function wholeWeekAlreadyNotice(
  meal: MealType,
  optionName: string,
  reach: number,
  started: boolean,
  missing: string[],
): string {
  if (reach === 7) return `«${optionName}» ya está toda la semana.`
  return `«${optionName}» ya está en ${reachText(meal, reach, started, missing.length)}.${missingText(meal, missing)}`
}

// Cola de un aviso cuando los cambios sacan comidas de sus tandas; vacía si no sacan ninguna.
export function leftBatchesText(count: number): string {
  if (count === 0) return ''
  return count === 1 ? ' Una comida ha salido de su tanda.' : ` ${count} comidas han salido de sus tandas.`
}

// «mié 4»: día corto en minúscula para frases corridas.
const shortDayLabel = (date: string): string => `${WEEKDAY_SHORT[isoWeekday(date)].toLowerCase()} ${Number(date.slice(8))}`

// Aviso tras cambiar la opción de una comida que estaba en una tanda (la saca de ella).
export function batchExitNotice(meal: { date: string; meal: MealType }, dishName: string, batchUndone: boolean): string {
  const exit = `${MEAL_WITH_ARTICLE[meal.meal]} del ${shortDayLabel(meal.date)} ha salido de la tanda de ${dishName}`
  return batchUndone ? `${exit}, que se ha deshecho al quedarse con una sola comida.` : `${exit}.`
}

// «lun, mar, mié»: días distintos, en orden, de las comidas dadas.
export function weekdaysLabel(dates: string[]): string {
  const days = [...new Set(dates)].sort().map((date) => WEEKDAY_SHORT[isoWeekday(date)].toLowerCase())
  return days.join(', ')
}

// El resumen del chip de «fuera» de una comida: «Los dos en casa», «Ana fuera», «Ana y Leo fuera», «Los dos fuera».
export function awaySummary(names: string[], awayNames: string[]): string {
  const count = names.length
  if (awayNames.length === 0) return count === 1 ? 'En casa' : count === 2 ? 'Los dos en casa' : 'Todos en casa'
  if (awayNames.length === count && count > 1) return count === 2 ? 'Los dos fuera' : 'Todos fuera'
  const list = awayNames.length === 1 ? awayNames[0] : `${awayNames.slice(0, -1).join(', ')} y ${awayNames.at(-1)}`
  return `${list} fuera`
}

const DAY_MONTH = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' })
const WEEKDAY_DAY_MONTH = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })

// «11 de enero».
export const dayMonthText = (date: string): string => DAY_MONTH.format(new Date(`${date}T12:00:00`))

// «lunes 11 de enero».
export const weekdayDayMonthText = (date: string): string =>
  WEEKDAY_DAY_MONTH.format(new Date(`${date}T12:00:00`)).replace(',', '')

export function daysLeftText(days: number): string {
  if (days === 0) return 'Hoy es el último día.'
  return days === 1 ? 'Queda 1 día.' : `Quedan ${days} días.`
}

// ——— Quitar ausencias ———

const weekdayName = (date: string): string => WEEKDAY_LABEL[isoWeekday(date)].toLowerCase()
// «lunes»…«viernes» no cambian en plural; «sábado» y «domingo», sí.
const weekdayPlural = (date: string): string => {
  const weekday = weekdayName(date)
  return weekday.endsWith('s') ? weekday : `${weekday}s`
}
const sameMonth = (from: string, to: string): boolean => from.slice(0, 7) === to.slice(0, 7)

// «el sábado 26», «del viernes 25 al domingo 27»; de un mes a otro, con el mes en los dos.
export function spanText(from: string, to: string): string {
  if (from === to) return `el ${weekdayName(from)} ${Number(from.slice(8))}`
  const day = (date: string) => (sameMonth(from, to) ? `${weekdayName(date)} ${Number(date.slice(8))}` : formatDayInline(date))
  return `del ${day(from)} al ${day(to)}`
}

// «Del vie 25 al dom 27 dic», «Sáb 9 ene».
export function shortSpanText(from: string, to: string): string {
  if (from === to) return formatDayShort(from)
  const [start, end] = [formatDayShort(from).toLowerCase(), formatDayShort(to).toLowerCase()]
  return `Del ${sameMonth(from, to) ? start.replace(/ [^ ]+$/, '') : start} al ${end}`
}

// «3 días»; con el tramo ya empezado, «quedan 2 días».
export function daysCountText(total: number, left: number): string {
  if (left === total) return total === 1 ? '1 día' : `${total} días`
  return left === 1 ? 'queda 1 día' : `quedan ${left} días`
}

// «Este día, menos la cena».
export const exceptMealsText = (meals: MealType[]): string => `Este día, menos ${joinNames(meals.map(mealWithArticle))}`

export const markedAwayText = (names: string[], from: string, to: string): string =>
  `${joinNames(names)}, fuera ${spanText(from, to)}.`

const EAT_VERB: Record<MealType, string> = {
  breakfast: 'desayuna',
  mid_morning: 'toma la media mañana',
  lunch: 'almuerza',
  snack: 'merienda',
  dinner: 'cena',
}
export const eatsHomeText = (name: string, meal: MealType, date: string): string =>
  `${name} ${EAT_VERB[meal]} en casa el ${weekdayName(date)} ${Number(date.slice(8))}.`

// «Solo esta cena» / «Solo el viernes 25. Los demás viernes sigue fuera.»
export function onlyThisMealText(meal: MealType, date: string, byRule: boolean): string {
  if (byRule) {
    return `Solo el ${weekdayName(date)} ${Number(date.slice(8))}. Los demás ${weekdayPlural(date)} sigue fuera.`
  }
  const article = mealWithArticle(meal).startsWith('la ') ? 'esta' : 'este'
  return `Solo ${article} ${MEAL_LABEL[meal].toLowerCase()}`
}

export const everyWeekdayText = (date: string): string => `cada ${weekdayName(date)}`

// Aviso tras quitar. `kept`: las comidas que siguen fuera por una regla semanal.
export function removedAwayText(name: string, dates: string[], kept: Array<{ date: string; meal: MealType }>): string {
  const single = dates.length === 1
  const span = spanText(dates[0], dates[dates.length - 1])
  if (kept.length === 0) return `${name} come en casa ${span}.`
  const distinct = new Set(kept.map((entry) => `${entry.meal}|${isoWeekday(entry.date)}`))
  const { meal, date } = kept[0]
  if (single) {
    const except = joinNames(kept.map((entry) => mealWithArticle(entry.meal)))
    return `${name} come en casa ${span}, menos ${except}: es de ${everyWeekdayText(date)}.`
  }
  const removed = `Quitados los ${dates.length} días.`
  if (distinct.size > 1) return `${removed} Lo de «Fuera cada semana» sigue.`
  const article = mealWithArticle(meal)
  const capital = article.charAt(0).toUpperCase() + article.slice(1)
  return `${removed} ${capital} del ${weekdayName(date)} sigue: es de ${everyWeekdayText(date)}.`
}

import { addDays, formatDayToDay, isValidISODate, isoWeekday } from '@/lib/dates'
import { mealWithArticle, WEEKDAY_LABEL, type MealType, type RotationWeek } from '@/lib/dietLabels'

// Textos de la tarjeta «Vigencia» de la revisión de una importación (mejora 63).

export const DIET_NAME_MAX = 80

type NameSource = { fileTitle?: string; startsOn: string; rotationWeeks: RotationWeek }

// Nombre propuesto: el rango de un ciclo completo, detrás del título del fichero si lo trae. null sin fecha válida.
export function proposedDietName({ fileTitle = '', startsOn, rotationWeeks }: NameSource): string | null {
  if (!isValidISODate(startsOn)) return null
  const range = formatDayToDay(startsOn, addDays(startsOn, rotationWeeks * 7 - 1))
  if (!fileTitle) return `Dieta ${range}`
  const suffix = ` · ${range}`
  return `${fileTitle.slice(0, DIET_NAME_MAX - suffix.length).trimEnd()}${suffix}`
}

// Al cambiar fecha o semanas el nombre se rehace solo mientras siga siendo el propuesto: lo escrito a mano manda.
// Un borrador anterior a esto no guarda el título del fichero y su nombre no se toca.
export function withProposedName<T extends NameSource & { name: string }>(previous: T, next: T): T {
  if (previous.fileTitle === undefined || previous.name !== proposedDietName(previous)) return next
  return { ...next, name: proposedDietName(next) ?? next.name }
}

// «Empieza el lunes 15 en la cena; el resto del lunes sigue con la dieta anterior.»
export function validityLine(startsOn: string, firstMeal: MealType, hasPreviousDiet: boolean): string | null {
  if (!isValidISODate(startsOn)) return null
  const weekday = WEEKDAY_LABEL[isoWeekday(startsOn)].toLowerCase()
  const start = `Empieza el ${weekday} ${Number(startsOn.slice(8))} en ${mealWithArticle(firstMeal)}`
  if (firstMeal === 'breakfast' || !hasPreviousDiet) return `${start}.`
  // Empezando en la cena, lo demás del día es anterior; antes de ella, «el resto» también incluiría comidas nuevas.
  const rest = firstMeal === 'dinner' ? `el resto del ${weekday}` : `lo anterior del ${weekday}`
  return `${start}; ${rest} sigue con la dieta anterior.`
}

// Aviso de lo elegido en «Plan» que dejará de verse al pasar a la dieta nueva. No bloquea.
export function hiddenChoicesWarning(count: number): string | null {
  if (count < 1) return null
  return count === 1
    ? 'Hay 1 comida ya elegida en Plan que pasará a esta dieta: esa elección dejará de verse.'
    : `Hay ${count} comidas ya elegidas en Plan que pasarán a esta dieta: esas elecciones dejarán de verse.`
}

const listText = (items: number[]): string =>
  items.length === 1 ? `${items[0]}` : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`

// Aviso al bajar las semanas por debajo de las que trae la dieta. No bloquea: recortar a propósito vale.
export function droppedWeeksWarning(fileWeeks: RotationWeek | undefined, rotationWeeks: RotationWeek): string | null {
  if (fileWeeks === undefined || rotationWeeks >= fileWeeks) return null
  const dropped = Array.from({ length: fileWeeks - rotationWeeks }, (_, index) => rotationWeeks + index + 1)
  const lost = dropped.length === 1 ? `la semana ${dropped[0]} no se usará` : `las semanas ${listText(dropped)} no se usarán`
  return `La dieta trae ${fileWeeks} semanas; con ${rotationWeeks}, ${lost}.`
}

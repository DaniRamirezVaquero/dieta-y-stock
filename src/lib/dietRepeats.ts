// Días que repiten otros: se copian al importar («repite» en el JSON), en la revisión y en la ficha de la dieta.
import type { ImportDraft, NewDish, NewFood, SlotDraft } from '@/lib/dietImport'
import {
  MAX_ROTATION_WEEKS,
  MEAL_LABEL,
  MEAL_ORDER,
  ROTATION_WEEKS,
  WEEKDAY_LABEL,
  type MealType,
  type RotationWeek,
  type Weekday,
} from '@/lib/dietLabels'
import type { DietFile } from '@/lib/dietSchema'

type JsonSlot = DietFile['comidas'][number]

const slotKey = (meal: string, week: number | string | null, day: number | string | null) => `${meal}|${week}|${day}`

// El bloque original de la cadena (A repite B que repite C), o null si lleva a ninguna parte o se muerde la cola.
function originalOf(slot: JsonSlot, bySlot: Map<string, JsonSlot>): JsonSlot | null {
  const seen = new Set<JsonSlot>()
  let current: JsonSlot = slot
  while (current.repite) {
    seen.add(current)
    const next = bySlot.get(slotKey(current.comida, current.repite.semana, current.repite.dia))
    if (!next || seen.has(next)) return null
    current = next
  }
  return current
}

// Cambia cada bloque con `repite` por una copia propia del original; los que no resuelven se descartan (`dropped`).
export function expandRepeats(slots: JsonSlot[]): { slots: JsonSlot[]; dropped: number } {
  const bySlot = new Map(slots.map((slot) => [slotKey(slot.comida, slot.semana, slot.dia), slot]))
  const expanded = slots.flatMap((slot): JsonSlot[] => {
    if (!slot.repite) return [slot]
    const original = originalOf(slot, bySlot)
    if (!original) return []
    return [{ ...slot, libre: original.libre, opciones: structuredClone(original.opciones), repite: null }]
  })
  return { slots: expanded, dropped: slots.length - expanded.length }
}

export type DaySlot = { meal: MealType; week: RotationWeek | null; weekday: Weekday | null }
export type MissingDay = { week: RotationWeek; weekday: Weekday; meals: MealType[] }

const WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7]

// Comidas «por días» de la dieta: sin bloque de «todos los días» y con alguno de un día concreto.
export function dailyMeals(slots: DaySlot[]): MealType[] {
  return MEAL_ORDER.filter((meal) => {
    const own = slots.filter((slot) => slot.meal === meal)
    return own.length > 0 && own.every((slot) => slot.week !== null)
  })
}

const hasSlot = (slots: DaySlot[], meal: MealType, week: number, weekday: Weekday) =>
  slots.some((slot) => slot.meal === meal && slot.week === week && slot.weekday === weekday)

// Los días sin alguna comida por días. 'any': cualquiera (ficha y Plan). 'otherWeek' (revisión): solo si otra semana
// sí tiene esa comida ese día.
export function missingDays(slots: DaySlot[], rotationWeeks: number, mode: 'any' | 'otherWeek'): MissingDay[] {
  const meals = dailyMeals(slots)
  const weeks = ROTATION_WEEKS.slice(0, rotationWeeks)
  const wanted = (meal: MealType, weekday: Weekday) =>
    mode === 'any' || weeks.some((week) => hasSlot(slots, meal, week, weekday))
  return weeks.flatMap((week) =>
    WEEKDAYS.flatMap((weekday) => {
      const missing = meals.filter((meal) => !hasSlot(slots, meal, week, weekday) && wanted(meal, weekday))
      return missing.length > 0 ? [{ week, weekday, meals: missing }] : []
    }),
  )
}

// Las otras semanas por cercanía: las anteriores (la más próxima primero) y luego las siguientes.
const otherWeeks = (week: RotationWeek, rotationWeeks: number): RotationWeek[] => {
  const weeks = ROTATION_WEEKS.slice(0, rotationWeeks)
  return [...weeks.filter((other) => other < week).reverse(), ...weeks.filter((other) => other > week)]
}

export type GapDay = { weekday: Weekday; meals: MealType[]; fromWeek: RotationWeek }
export type WeekGap = { week: RotationWeek; days: GapDay[] }

// De qué semana copiar un día: la que lo tenga todo; si ninguna, cada comida de la más cercana que la traiga.
function gapDays(slots: DaySlot[], day: MissingDay, rotationWeeks: number): GapDay[] {
  const weeks = otherWeeks(day.week, rotationWeeks)
  const complete = weeks.find((week) => day.meals.every((meal) => hasSlot(slots, meal, week, day.weekday)))
  if (complete) return [{ weekday: day.weekday, meals: day.meals, fromWeek: complete }]
  const byWeek = new Map<RotationWeek, MealType[]>()
  for (const meal of day.meals) {
    const week = weeks.find((candidate) => hasSlot(slots, meal, candidate, day.weekday))
    if (week) byWeek.set(week, [...(byWeek.get(week) ?? []), meal])
  }
  return [...byWeek].map(([fromWeek, meals]) => ({ weekday: day.weekday, meals, fromWeek }))
}

// Aviso de la revisión: por semana, los días que faltan respecto a otra y de cuál copiarlos.
export function weekGaps(slots: DaySlot[], rotationWeeks: number): WeekGap[] {
  const missing = missingDays(slots, rotationWeeks, 'otherWeek')
  return ROTATION_WEEKS.flatMap((week) => {
    const days = missing.filter((day) => day.week === week).flatMap((day) => gapDays(slots, day, rotationWeeks))
    return days.length > 0 ? [{ week, days }] : []
  })
}

export type CopySource = { week: RotationWeek; weekday: Weekday; meals: MealType[] }

// De dónde se puede copiar un día: primero el mismo día de otras semanas y luego los demás días, por orden.
export function copySources(slots: DaySlot[], target: MissingDay): CopySource[] {
  const sameDay = otherWeeks(target.week, MAX_ROTATION_WEEKS).map((week) => ({ week, weekday: target.weekday }))
  const rest = ROTATION_WEEKS.flatMap((week) =>
    WEEKDAYS.filter((weekday) => weekday !== target.weekday).map((weekday) => ({ week, weekday })),
  )
  return [...sameDay, ...rest].flatMap(({ week, weekday }) => {
    const meals = target.meals.filter((meal) => hasSlot(slots, meal, week, weekday))
    return meals.length > 0 ? [{ week, weekday, meals }] : []
  })
}

// «sábado de la semana 2», o solo «sábado» si la dieta tiene una semana.
export const dayPhrase = (week: RotationWeek, weekday: Weekday, showWeek: boolean) =>
  `${WEEKDAY_LABEL[weekday].toLowerCase()}${showWeek ? ` de la semana ${week}` : ''}`

// «a», «a y b», «a, b y c» (o con «ni»).
export const listed = (words: string[], last: 'y' | 'ni') =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} ${last} ${words[words.length - 1]}`

// Las comidas en minúscula y en el orden del día: «almuerzo ni cena».
export const mealList = (meals: MealType[], last: 'y' | 'ni') =>
  listed(
    MEAL_ORDER.filter((meal) => meals.includes(meal)).map((meal) => MEAL_LABEL[meal].toLowerCase()),
    last,
  )

export type DraftCopy = { meal: MealType; fromWeek: RotationWeek; toWeek: RotationWeek; weekday: Weekday }

// Copia de un bloque con claves nuevas; `copied` apunta cada elemento original a sus copias.
function copySlot(source: SlotDraft, week: RotationWeek, newId: () => string, copied: Map<string, string[]>): SlotDraft {
  return {
    ...source,
    key: newId(),
    week,
    options: source.options.map((option) => ({
      ...option,
      key: newId(),
      items: option.items.map((item) => {
        const key = newId()
        copied.set(item.key, [...(copied.get(item.key) ?? []), key])
        return { ...item, key }
      }),
    })),
  }
}

const copiesOf = (keys: string[], copied: Map<string, string[]>) => keys.flatMap((key) => copied.get(key) ?? [])

// Las copias de un elemento movido con «Usar otro» se deshacen con él.
function followFood(food: NewFood, copied: Map<string, string[]>): NewFood {
  if (!food.replacement) return food
  const { itemKeys, units } = food.replacement
  const copiedUnits = Object.entries(units).flatMap(([key, unit]) =>
    (copied.get(key) ?? []).map((copy) => [copy, unit] as const),
  )
  return {
    ...food,
    replacement: {
      ...food.replacement,
      itemKeys: [...itemKeys, ...copiesOf(itemKeys, copied)],
      units: { ...units, ...Object.fromEntries(copiedUnits) },
    },
  }
}

function followDish(dish: NewDish, copied: Map<string, string[]>): NewDish {
  if (!dish.replacement) return dish
  const { itemKeys } = dish.replacement
  return { ...dish, replacement: { ...dish.replacement, itemKeys: [...itemKeys, ...copiesOf(itemKeys, copied)] } }
}

// Copia bloques de un día en el borrador de la importación; nunca pisa uno que ya exista.
export function copyDraftDays(
  draft: ImportDraft,
  copies: DraftCopy[],
  newId: () => string = () => crypto.randomUUID(),
): ImportDraft {
  const slots = [...draft.slots]
  const copied = new Map<string, string[]>()
  const find = (meal: MealType, week: RotationWeek, weekday: Weekday) =>
    slots.find((slot) => slot.meal === meal && slot.week === week && slot.weekday === weekday)
  for (const copy of copies) {
    const source = find(copy.meal, copy.fromWeek, copy.weekday)
    if (!source || find(copy.meal, copy.toWeek, copy.weekday)) continue
    slots.push(copySlot(source, copy.toWeek, newId, copied))
  }
  return {
    ...draft,
    slots,
    newFoods: draft.newFoods.map((food) => followFood(food, copied)),
    newDishes: draft.newDishes.map((dish) => followDish(dish, copied)),
  }
}

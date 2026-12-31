import { addDays, formatDayShort, isoWeekday, mondayOf } from '@/lib/dates'
import type { DayView } from '@/lib/dayView'
import { MEAL_LABEL, MEAL_ORDER, WEEKDAY_LABEL, type MealType } from '@/lib/dietLabels'
import type { Food } from '@/lib/foods'
import { countingPack } from '@/lib/foodPack'
import { NEEDS_HORIZON_DAYS } from '@/lib/mealNeeds'
import { formatDecimal } from '@/lib/decimal'
import { pluralizeUnit } from '@/lib/text'
import type { NeedLine } from '@/lib/shoppingNeeds'
import type { StockItem } from '@/lib/stock'
import { usableStock } from '@/lib/stockView'

// En qué comidas se gasta un alimento (issue 359), a partir de lo que pide el mismo motor de la compra
// (`computeNeeds`). Todo puro.

export type UsePerson = { userId: string; name: string; person: 1 | 2; grams: number | null }
export type FoodUseRow = {
  key: string
  // El día en que se gasta: el de la comida o, con tanda, el de cocinar.
  date: string
  // null = comida puntual.
  meal: MealType | null
  dish: string
  people: UsePerson[]
  // null = «a gusto».
  total: number | null
  notes: string[]
}
export type FoodUses = {
  // Lo que cuenta: de hoy al domingo de esta semana, como la lista de la compra.
  rows: FoodUseRow[]
  // De la compra del lunes a hoy + 7: aparte, no entra en ninguna cifra.
  after: FoodUseRow[]
  // El lunes de la próxima compra.
  nextMonday: string
  spent: number
  // Stock que cuenta (sin lo abierto pasado de fecha) y lo que se deja fuera por eso.
  stock: number
  expired: number
}

type ViewDay = { date: string; view: DayView }

export type FoodUsesInput = {
  foodId: string
  lines: readonly NeedLine[]
  days: readonly ViewDay[]
  stock: StockItem[]
  foods: ReadonlyMap<string, Food>
  today: string
}

const DAYS_PER_WEEK = 7
const round = (value: number) => Math.round(value * 100) / 100
const effectiveDate = (line: NeedLine) => line.batch?.cookOn ?? line.date
const mealRank = (meal: MealType | null) => (meal === null ? MEAL_ORDER.length : MEAL_ORDER.indexOf(meal))

// «Sáb 2», sin el mes.
export const dayLabel = (date: string): string => formatDayShort(date).split(' ').slice(0, 2).join(' ')

export function whenLabel(row: Pick<FoodUseRow, 'date' | 'meal'>, today: string): string {
  return `${row.date === today ? 'Hoy' : dayLabel(row.date)} · ${row.meal === null ? 'Puntual' : MEAL_LABEL[row.meal]}`
}

function joinNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

// «Tanda: también para mañana».
function batchNote(days: string[], cookOn: string, today: string): string {
  const others = days.filter((date) => date !== cookOn).sort()
  if (others.length === 0) return 'Tanda'
  const names = others.map((date) => (date === addDays(today, 1) ? 'mañana' : `el ${WEEKDAY_LABEL[isoWeekday(date)].toLowerCase()}`))
  return `Tanda: también para ${joinNames(names)}`
}

const OUT_VERB: Partial<Record<MealType, [string, string]>> = { lunch: ['come', 'comen'], dinner: ['cena', 'cenan'] }

export function buildRows(lines: NeedLine[], days: readonly ViewDay[], foods: ReadonlyMap<string, Food>, today: string): FoodUseRow[] {
  const views = new Map(days.map(({ date, view }) => [date, view]))
  const members = new Map(
    days.flatMap(({ view }) => view.people.map((person) => [person.member.userId, { name: person.member.displayName, person: person.person }] as const)),
  )
  const groups = new Map<string, NeedLine[]>()
  for (const line of lines) {
    const key = line.batch ? `${line.batch.id}|${line.dishName}` : `${line.date}|${line.meal}|${line.dishName}`
    groups.set(key, [...(groups.get(key) ?? []), line])
  }
  return [...groups]
    .map(([key, group]): FoodUseRow => {
      const { batch } = group[0]
      const date = effectiveDate(group[0])
      const meals = batch ? batch.meals : []
      const cooked = meals.find((item) => item.date === date) ?? meals[0]
      const meal = batch ? (cooked?.meal ?? group[0].meal) : group[0].meal
      const people = new Map<string, number | null>()
      for (const { userId, grams } of group) {
        if (userId === null) continue
        const before = people.get(userId) ?? null
        people.set(userId, grams === null ? before : round((before ?? 0) + grams))
      }
      const measured = group.flatMap((line) => (line.grams === null ? [] : [line.grams]))
      const notes: string[] = []
      if (batch) notes.push(batchNote(batch.meals.map((item) => item.date), batch.cookOn, today))
      if (group.every((line) => line.userId === null)) notes.push('Para la olla, sin repartir')
      for (const line of group) {
        if (!line.replaces || line.userId === null) continue
        const name = members.get(line.userId)?.name
        const note = `${name}, en vez de ${(foods.get(line.replaces)?.name ?? line.replaces).toLowerCase()}`
        if (name && !notes.includes(note)) notes.push(note)
      }
      if (!batch && meal !== null) {
        const out = (views.get(date)?.people ?? []).filter((person) => person.awayMeals.includes(meal)).map((person) => person.member.displayName)
        const [one, many] = OUT_VERB[meal] ?? ['está', 'están']
        if (out.length > 0) notes.push(`${joinNames(out)} ${out.length > 1 ? many : one} fuera`)
      }
      return {
        key,
        date,
        meal,
        dish: group[0].dishName ?? 'Batido',
        people: [...people]
          .map(([userId, grams]) => ({ userId, grams, name: members.get(userId)?.name ?? '', person: members.get(userId)?.person ?? 1 }))
          .sort((a, b) => a.person - b.person),
        total: measured.length === 0 ? null : round(measured.reduce((sum, grams) => sum + grams, 0)),
        notes,
      }
    })
    .filter((row) => row.total === null || row.total > 0)
    .sort((a, b) => a.date.localeCompare(b.date) || mealRank(a.meal) - mealRank(b.meal))
}

export const effectiveLineDate = effectiveDate
export function foodUses({ foodId, lines, days, stock, foods, today }: FoodUsesInput): FoodUses {
  const nextMonday = addDays(mondayOf(today), DAYS_PER_WEEK)
  const limit = addDays(today, NEEDS_HORIZON_DAYS)
  const rows = buildRows(
    lines.filter((line) => line.foodId === foodId && effectiveDate(line) <= limit),
    days,
    foods,
    today,
  )
  const counted = rows.filter((row) => row.date < nextMonday)
  const items = stock.filter((item) => item.foodId === foodId && item.quantity > 0)
  const total = (list: StockItem[]) => round(list.reduce((sum, item) => sum + item.quantity, 0))
  const usable = total(usableStock(items, foods, today))
  return {
    rows: counted,
    after: rows.filter((row) => row.date >= nextMonday),
    nextMonday,
    spent: round(counted.reduce((sum, row) => sum + (row.total ?? 0), 0)),
    stock: usable,
    expired: round(total(items) - usable),
  }
}

export type UsesSummary = {
  title: string
  detail: string
  // Solo lo que se pesa: el stock «a ojo» y «hay / no hay» no dan para una resta exacta.
  balance: { text: string; short: boolean; spentPct: number } | null
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
const gramsText = (grams: number) => `${formatDecimal(Math.round(grams), 0)} g`

// La fila plegable de la ficha. null = ninguna comida lo lleva esta semana.
export function usesSummary(uses: FoodUses, food: Food): UsesSummary | null {
  const { rows, spent, stock, expired } = uses
  if (rows.length === 0) return null
  const until = `hasta la compra del lunes ${Number(uses.nextMonday.slice(8))}`
  const measured = rows.filter((row) => row.total !== null).length
  const toTaste = rows.length - measured
  const extras = [expired > 0 ? `Sin contar ${gramsText(expired)} pasados de fecha` : null]
  const line = (first: string) => [first, ...extras.filter((text) => text !== null)].join('. ')
  if (food.stockMode !== 'weighed' || measured === 0) {
    const pack = food.stockMode === 'by_pack' ? countingPack(food) : null
    const packs = pack && spent > 0 ? Math.max(1, Math.round(spent / pack.grams)) : 0
    return {
      title: `Sale en ${plural(rows.length, 'comida', 'comidas')}${pack && packs > 0 ? `, unos ${pluralizeUnit(packs, pack.name)}` : ''}`,
      detail: line(until.charAt(0).toUpperCase() + until.slice(1)),
      balance: null,
    }
  }
  const difference = stock - spent
  const just = Math.abs(difference) < 0.5
  const short = !just && difference < 0
  return {
    title: `Se gastan ${gramsText(spent)}`,
    detail: line(`En ${plural(measured, 'comida', 'comidas')}${toTaste > 0 ? ` y ${toTaste} a gusto` : ''}, ${until}`),
    balance: {
      text: just ? 'Justo' : short ? `Faltan ${gramsText(-difference)}` : `Sobran ${gramsText(difference)}`,
      short,
      spentPct: stock > 0 ? Math.min(100, (spent / stock) * 100) : 100,
    },
  }
}

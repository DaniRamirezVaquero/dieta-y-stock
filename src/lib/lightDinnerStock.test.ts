import { describe, expect, it, vi } from 'vitest'
import { proposeCompensation } from '@/lib/compensation'
import { addDays, mondayOf } from '@/lib/dates'
import { buildDayView, type DayView } from '@/lib/dayView'
import { freeGrams, reservedStock, type Reserved } from '@/lib/lightDinnerStock'
import type { ShoppingStatic } from '@/lib/shoppingWeek'
import type { StockItem } from '@/lib/stock'
import type { DayData } from '@/lib/today'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, makeFood } from '@/test/dayFixtures'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const YOGUR = makeFood('f-yp', 'Yogur proteico natural', 60, 10, 4, 0, { category: 'other' })

const stockOf = (foodId: string, quantity: number, extra: Partial<StockItem> = {}): StockItem => ({
  id: `s-${foodId}`,
  foodId,
  dishId: null,
  location: 'fridge',
  openedOn: null,
  listWeek: null,
  createdAt: `${DAY}T00:00:00Z`,
  quantity,
  ...extra,
})

// La semana desde `date` hasta el domingo, con la misma dieta cada día.
function statics(data: DayData, date: string): ShoppingStatic {
  const dates: string[] = []
  for (let day = date; day <= addDays(mondayOf(date), 6); day = addDays(day, 1)) dates.push(day)
  const views = dates.map((day) => ({ date: day, view: buildDayView(data, day) }))
  return { monday: mondayOf(date), scope: 'week', range: { mondays: [mondayOf(date)], dates, end: dates.at(-1)!, canSpan: false }, data, views }
}

const reserve = (data: DayData, date: string): { view: DayView; reserved: Reserved } => {
  const view = buildDayView(data, date)
  const reserved = reservedStock(statics(data, date), view, 'u1', date)
  return { view: { ...view, reserved }, reserved }
}

const SALMON = FOODS.salmon
const data = dayData({ foods: [...Object.values(FOODS), YOGUR] })

// Gramos de salmón que pide un día entero a las dos personas, comida a comida.
const salmonOn = (date: string, userId?: string) =>
  buildDayView(data, date).people.reduce(
    (sum, person) =>
      userId && person.member.userId !== userId
        ? sum
        : sum + Object.values(person.portions?.meals ?? {}).flatMap((meal) => meal.mains).filter((main) => main.foodId === SALMON.id).reduce((total, main) => total + main.grams, 0),
    0,
  )

const monday = mondayOf(DAY)
const tuesday = addDays(monday, 1)
const sunday = addDays(monday, 6)

describe('stock libre de la cena ligera', () => {
  it('reserva lo de la otra persona esta noche y no la cena que se sustituye', () => {
    const { reserved } = reserve(data, sunday)
    expect(salmonOn(sunday, 'u2')).toBeGreaterThan(0)
    expect(reserved.grams.get(SALMON.id)).toBe(salmonOn(sunday, 'u2'))
  })

  it('entre semana reserva hasta el domingo; el domingo no reserva nada del lunes', () => {
    const week = [1, 2, 3, 4, 5, 6].reduce((sum, offset) => sum + salmonOn(addDays(monday, offset)), 0)
    const { reserved } = reserve(data, tuesday)
    expect(reserved.grams.get(SALMON.id)).toBe(week - salmonOn(tuesday, 'u1'))
    expect(reserve(data, sunday).reserved.grams.get(SALMON.id)).toBe(salmonOn(sunday, 'u2'))
  })

  it('lo libre es lo que sobra de lo reservado, sin lo caducado ni lo congelado', () => {
    const yogur = { ...YOGUR, openDays: 3 }
    const base = buildDayView(dayData({ foods: [...Object.values(FOODS), yogur] }), DAY)
    const reserved: Reserved = { date: DAY, grams: new Map([[yogur.id, 100]]), blocked: new Set() }
    const free = (stock: StockItem[]) => freeGrams({ ...base, stock, reserved }, yogur)
    expect(free([stockOf(yogur.id, 250)])).toBe(150)
    expect(free([stockOf(yogur.id, 80)])).toBe(0)
    expect(free([stockOf(yogur.id, 250, { openedOn: addDays(DAY, -10) })])).toBe(0)
    expect(free([stockOf(yogur.id, 250, { location: 'freezer' })])).toBe(0)
  })

  it('sin gramos conocidos solo vale si nada lo pide antes de la compra', () => {
    const food = { ...YOGUR, stockMode: 'presence' as const }
    const base = { ...buildDayView(data, DAY), presence: new Map([[food.id, { foodId: food.id, inStock: true }]]) } as unknown as DayView
    const at = (grams: [string, number][], blocked: string[] = []) =>
      freeGrams({ ...base, reserved: { date: DAY, grams: new Map(grams), blocked: new Set(blocked) } }, food)
    expect(at([])).toBe(Number.POSITIVE_INFINITY)
    expect(at([[food.id, 50]])).toBe(0)
    expect(at([], [food.id])).toBe(0)
  })

  it('no gasta la parte de la otra persona: el día entero solo ofrece lo que queda libre', () => {
    const logged: DayData['confirmations'] = [
      { date: sunday, meal: 'breakfast', missing: [], logs: [{ userId: 'u1', status: 'free', awaySize: null, macros: { kcal: 1800, protein: 40, carbs: 0, fat: 0 } }] },
    ]
    const offer = (quantity: number) => {
      const home = dayData({ foods: [...Object.values(FOODS), YOGUR], stock: [stockOf(YOGUR.id, quantity)], confirmations: logged })
      const { view } = reserve(home, sunday)
      const reserved = { ...view.reserved!, grams: new Map([...view.reserved!.grams, [YOGUR.id, 200]]) }
      return proposeCompensation({ ...view, reserved }, 'u1', sunday, new Date(`${sunday}T08:00:00`))!.meals.find((meal) => meal.light)?.light
    }
    expect(offer(200)).toBeUndefined()
    expect(offer(300)!.items).toEqual([{ foodId: YOGUR.id, grams: 100, units: null }])
  })

  it('sin las reservas cargadas no ofrece cena ligera', () => {
    expect(freeGrams({ ...buildDayView(data, DAY), stock: [stockOf(YOGUR.id, 500)] }, YOGUR)).toBe(0)
  })
})

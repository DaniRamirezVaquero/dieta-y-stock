import { describe, expect, it } from 'vitest'
import { DISHES, FOOD_MAP, FOODS, LENTEJAS_CON_POLLO, SALMON_CON_PATATA } from '@/test/dayFixtures'
import type { MealNeed } from '@/lib/mealNeeds'
import type { MealType } from '@/lib/dietLabels'
import type { StockItem } from '@/lib/stock'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import { thawHeadline, thawReminders, thawWindowDates, upcomingNeeds, type ThawReminder } from './thawReminders'

const TODAY = '2026-11-03'
const TOMORROW = '2026-11-04'
const CATALOG = { foods: FOOD_MAP, dishes: DISHES }
const BOTH = [TODAY, TOMORROW]
const at = (hours: number, minutes = 0) => new Date(2026, 10, 3, hours, minutes)

let counter = 0
function item(extra: Partial<StockItem>): StockItem {
  counter += 1
  return {
    id: `s${counter}`,
    foodId: null,
    dishId: null,
    location: 'freezer',
    openedOn: null,
    listWeek: null,
    createdAt: '2026-11-01T10:00:00Z',
    quantity: 400,
    ...extra,
  }
}
const need = (extra: Partial<MealNeed>): MealNeed => ({
  date: TOMORROW,
  meal: 'dinner',
  foodIds: [],
  dishIds: [],
  dinerIds: ['u1', 'u2'],
  foodGrams: {},
  ...extra,
})

describe('thawWindowDates', () => {
  it('antes de la hora del aviso solo cuenta hoy', () => {
    expect(thawWindowDates(TODAY, at(20, 59), '21:00')).toEqual([TODAY])
  })

  it('desde la hora del aviso cuenta también mañana', () => {
    expect(thawWindowDates(TODAY, at(21, 0), '21:00')).toEqual([TODAY, TOMORROW])
    expect(thawWindowDates(TODAY, at(23, 30), '21:00')).toEqual([TODAY, TOMORROW])
  })

  it('respeta una hora de aviso distinta', () => {
    expect(thawWindowDates(TODAY, at(18, 0), '18:00')).toEqual([TODAY, TOMORROW])
    expect(thawWindowDates(TODAY, at(17, 59), '18:00')).toEqual([TODAY])
  })

  it('cruza el fin de mes', () => {
    expect(thawWindowDates('2026-11-30', new Date(2026, 10, 30, 22, 0), '21:00')).toEqual(['2026-11-30', '2026-12-01'])
  })
})

describe('thawReminders', () => {
  it('un resto en el congelador (menos del 10 % de lo que pide) no avisa; desde el 10 %, sí (#314)', () => {
    const id = FOODS.salmon.id
    const needs = [need({ foodIds: [id], foodGrams: { [id]: 200 } })]
    expect(thawReminders(needs, [item({ foodId: id, quantity: 2 })], CATALOG, BOTH)).toEqual([])
    expect(thawReminders(needs, [item({ foodId: id, quantity: 20 })], CATALOG, BOTH)).toHaveLength(1)
  })

  it('al cambiar la cena, el almuerzo que usa lo mismo sigue avisando con sus gramos (#314)', () => {
    const id = FOODS.salmon.id
    const stock = [item({ foodId: id })]
    const lunch = need({ meal: 'lunch', foodIds: [id], foodGrams: { [id]: 150 } })
    const dinner = need({ foodIds: [id], foodGrams: { [id]: 200 } })
    const before = thawReminders([lunch, dinner], stock, CATALOG, BOTH)
    expect(before).toMatchObject([{ meal: 'lunch', missingGrams: 350 }])
    const after = thawReminders([lunch, need({ foodIds: ['otro'] })], stock, CATALOG, BOTH)
    expect(after).toMatchObject([{ meal: 'lunch', missingGrams: 150 }])
  })

  it('un alimento solo en el congelador se recuerda con sus envases', () => {
    const stock = [item({ foodId: FOODS.salmon.id }), item({ foodId: FOODS.salmon.id })]
    const result = thawReminders([need({ foodIds: [FOODS.salmon.id] })], stock, CATALOG, BOTH)
    expect(result).toEqual([
      {
        kind: 'food',
        id: FOODS.salmon.id,
        name: 'Salmón',
        date: TOMORROW,
        meal: 'dinner',
        freezerItems: [stock[0], stock[1]],
        missingGrams: null,
        pack: null,
        food: FOODS.salmon,
        thawYield: null,
        cuts: [],
        packs: [],
      },
    ])
  })

  it('un alimento que se usa sin descongelar no se recuerda (regresión: el pan avisaba)', () => {
    const pan = { ...FOODS.pan, thawNeeded: false }
    const catalog = { foods: new Map([[pan.id, pan]]), dishes: DISHES }
    const stock = [item({ foodId: pan.id })]
    expect(thawReminders([need({ foodIds: [pan.id] })], stock, catalog, BOTH)).toEqual([])
  })

  it('lo de «hay / no hay» no se recuerda aunque el ticket le haya dejado envases', () => {
    const gambas = { ...FOODS.gambas, stockMode: 'presence' as const }
    const catalog = { foods: new Map([[gambas.id, gambas]]), dishes: DISHES }
    const stock = [item({ foodId: gambas.id })]
    expect(thawReminders([need({ foodIds: [gambas.id] })], stock, catalog, BOTH)).toEqual([])
  })

  it('suma los gramos del alimento de las comidas de ese día y lleva el paquete', () => {
    const gambas = { ...FOODS.gambas, units: [{ id: 'u-paq', name: 'Paquete', grams: 360 }], purchaseUnitId: 'u-paq' }
    const catalog = { foods: new Map([[gambas.id, gambas]]), dishes: DISHES }
    const stock = [item({ foodId: gambas.id, quantity: 1080 })]
    const needs = [
      need({ meal: 'lunch', foodIds: [gambas.id], foodGrams: { [gambas.id]: 200 } }),
      need({ meal: 'dinner', foodIds: [gambas.id], foodGrams: { [gambas.id]: 100 } }),
      need({ date: '2026-11-05', meal: 'lunch', foodIds: [gambas.id], foodGrams: { [gambas.id]: 999 } }),
    ]
    const [reminder] = thawReminders(needs, stock, catalog, [TOMORROW, '2026-11-05'])
    expect(reminder.missingGrams).toBe(300)
    expect(reminder.pack).toEqual({ grams: 360, name: 'Paquete' })
    expect(reminder.freezerItems).toEqual(stock)
  })

  it('lleva el rendimiento al descongelar del alimento (fase 54)', () => {
    const gambas = { ...FOODS.gambas, thawYield: 0.72 }
    const catalog = { foods: new Map([[gambas.id, gambas]]), dishes: DISHES }
    const stock = [item({ foodId: gambas.id, quantity: 1080 })]
    const [reminder] = thawReminders([need({ foodIds: [gambas.id], foodGrams: { [gambas.id]: 360 } })], stock, catalog, BOTH)
    expect(reminder.thawYield).toBe(0.72)
  })

  it('lleva el corte del alimento en cada plato de ese día, con los gramos de cada comida', () => {
    const pollo = FOODS.pollo
    const withPrep = (dish: typeof LENTEJAS_CON_POLLO, prep: string) => ({
      ...dish,
      ingredients: dish.ingredients.map((item) => (item.foodId === pollo.id ? { ...item, prep } : item)),
    })
    const filetes = { ...withPrep(LENTEJAS_CON_POLLO, 'en filetes'), id: 'd-filetes', name: 'Pechuga a la plancha' }
    const tiras = { ...withPrep(LENTEJAS_CON_POLLO, 'en tiras'), id: 'd-tiras', name: 'Wok de pollo' }
    const catalog = { foods: new Map([[pollo.id, pollo]]), dishes: new Map([[filetes.id, filetes], [tiras.id, tiras]]) }
    const stock = [item({ foodId: pollo.id, quantity: 1000 })]
    const needs = [
      need({ meal: 'lunch', foodIds: [pollo.id], dishIds: [filetes.id], foodGrams: { [pollo.id]: 350 } }),
      need({ meal: 'dinner', foodIds: [pollo.id], dishIds: [tiras.id], foodGrams: { [pollo.id]: 250 } }),
    ]
    const [reminder] = thawReminders(needs, stock, catalog, [TOMORROW])
    expect(reminder.cuts).toEqual([
      { prep: 'en filetes', meal: 'lunch', grams: 350 },
      { prep: 'en tiras', meal: 'dinner', grams: 250 },
    ])
  })

  it('expone los paquetes numerados del congelador de esa comida, por número', () => {
    const label = (no: number, mealDate: string, meal: MealType, cut: string | null) => ({ no, mealDate, meal, cut })
    const stock = [
      item({ id: 'p7', foodId: FOODS.salmon.id, quantity: 350, pack: label(7, TOMORROW, 'dinner', 'en lomos') }),
      item({ id: 'p3', foodId: FOODS.salmon.id, quantity: 300, pack: label(3, TOMORROW, 'dinner', null) }),
      item({ foodId: FOODS.salmon.id, quantity: 280, pack: label(5, TOMORROW, 'lunch', null) }),
      item({ foodId: FOODS.salmon.id, quantity: 400 }),
    ]
    const [reminder] = thawReminders([need({ foodIds: [FOODS.salmon.id] })], stock, CATALOG, BOTH)
    expect(reminder.packs).toEqual([
      { itemId: 'p3', no: 3, grams: 300, cut: null },
      { itemId: 'p7', no: 7, grams: 350, cut: 'en lomos' },
    ])
  })

  it('sin paquetes etiquetados para esa comida, la lista va vacía', () => {
    const other = item({ foodId: FOODS.salmon.id, pack: { no: 1, mealDate: TODAY, meal: 'dinner', cut: null } })
    expect(thawReminders([need({ foodIds: [FOODS.salmon.id] })], [other], CATALOG, BOTH)[0].packs).toEqual([])
  })

  it('sin corte guardado no hay cortes', () => {
    const stock = [item({ foodId: FOODS.salmon.id })]
    expect(thawReminders([need({ foodIds: [FOODS.salmon.id] })], stock, CATALOG, BOTH)[0].cuts).toEqual([])
  })

  it('sin foodGrams, missingGrams es null; un plato siempre null', () => {
    const stock = [item({ foodId: FOODS.salmon.id }), item({ dishId: LENTEJAS_CON_POLLO.id })]
    const needs = [need({ foodIds: [FOODS.salmon.id], dishIds: [LENTEJAS_CON_POLLO.id] })]
    const result = thawReminders(needs, stock, CATALOG, BOTH)
    expect(result.map((reminder) => [reminder.kind, reminder.missingGrams, reminder.pack])).toEqual([
      ['dish', null, null],
      ['food', null, null],
    ])
  })

  it('si hay algo fuera del congelador, ya no hace falta', () => {
    const stock = [item({ foodId: FOODS.salmon.id }), item({ foodId: FOODS.salmon.id, location: 'fridge' })]
    expect(thawReminders([need({ foodIds: [FOODS.salmon.id] })], stock, CATALOG, BOTH)).toEqual([])
  })

  it('si lo de fuera no cubre la comida, avisa y pide solo lo que falta (regresión)', () => {
    const id = FOODS.salmon.id
    const stock = [item({ foodId: id, location: 'fridge', quantity: 50 }), item({ foodId: id, quantity: 500 })]
    const [reminder] = thawReminders([need({ foodIds: [id], foodGrams: { [id]: 300 } })], stock, CATALOG, BOTH)
    expect(reminder.missingGrams).toBe(250)
    expect(reminder.freezerItems).toEqual([stock[1]])
  })

  it('si la nevera ya cubre la comida, no avisa del resto congelado', () => {
    const id = FOODS.salmon.id
    const stock = [item({ foodId: id, location: 'fridge', quantity: 300 }), item({ foodId: id, quantity: 500 })]
    expect(thawReminders([need({ foodIds: [id], foodGrams: { [id]: 300 } })], stock, CATALOG, BOTH)).toEqual([])
  })

  it('lo de hoy gasta de la nevera antes que lo de mañana', () => {
    const id = FOODS.salmon.id
    const stock = [item({ foodId: id, location: 'fridge', quantity: 150 }), item({ foodId: id, quantity: 500 })]
    const needs = [TODAY, TOMORROW].map((date) => need({ date, foodIds: [id], foodGrams: { [id]: 100 } }))
    const result = thawReminders(needs, stock, CATALOG, BOTH)
    expect(result.map((reminder) => [reminder.date, reminder.missingGrams])).toEqual([[TOMORROW, 50]])
  })

  it('un plato con menos raciones fuera que comensales se avisa', () => {
    const stock = [
      item({ dishId: LENTEJAS_CON_POLLO.id, quantity: 4 }),
      item({ dishId: LENTEJAS_CON_POLLO.id, location: 'fridge', quantity: 1 }),
    ]
    expect(thawReminders([need({ dishIds: [LENTEJAS_CON_POLLO.id] })], stock, CATALOG, BOTH)).toHaveLength(1)
  })

  it('sin stock no hay nada que descongelar', () => {
    expect(thawReminders([need({ foodIds: [FOODS.salmon.id] })], [], CATALOG, BOTH)).toEqual([])
  })

  it('un envase vacío no cuenta', () => {
    const stock = [item({ foodId: FOODS.salmon.id, quantity: 0 })]
    expect(thawReminders([need({ foodIds: [FOODS.salmon.id] })], stock, CATALOG, BOTH)).toEqual([])
  })

  it('un plato preparado solo en el congelador también se recuerda', () => {
    const stock = [item({ dishId: LENTEJAS_CON_POLLO.id, quantity: 2 })]
    const result = thawReminders([need({ dishIds: [LENTEJAS_CON_POLLO.id] })], stock, CATALOG, BOTH)
    expect(result).toMatchObject([{ kind: 'dish', id: LENTEJAS_CON_POLLO.id, name: LENTEJAS_CON_POLLO.name }])
  })

  it('un plato con raciones para todos en la nevera no se recuerda', () => {
    const stock = [
      item({ dishId: LENTEJAS_CON_POLLO.id }),
      item({ dishId: LENTEJAS_CON_POLLO.id, location: 'fridge', quantity: 2 }),
    ]
    expect(thawReminders([need({ dishIds: [LENTEJAS_CON_POLLO.id] })], stock, CATALOG, BOTH)).toEqual([])
  })

  it('solo cuentan las fechas de la ventana', () => {
    const stock = [item({ foodId: FOODS.salmon.id })]
    const needs = [need({ foodIds: [FOODS.salmon.id] })]
    expect(thawReminders(needs, stock, CATALOG, [TODAY])).toEqual([])
  })

  it('no repite un alimento entre comidas: se queda con la primera', () => {
    const stock = [item({ foodId: FOODS.salmon.id })]
    const needs = [
      need({ meal: 'dinner', foodIds: [FOODS.salmon.id] }),
      need({ meal: 'lunch', foodIds: [FOODS.salmon.id] }),
      need({ date: TODAY, meal: 'dinner', foodIds: [FOODS.salmon.id] }),
    ]
    const result = thawReminders(needs, stock, CATALOG, BOTH)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ date: TODAY, meal: 'dinner' })
  })

  it('ordena por fecha, comida y nombre', () => {
    const stock = [
      item({ foodId: FOODS.salmon.id }),
      item({ foodId: FOODS.gambas.id }),
      item({ foodId: FOODS.pollo.id }),
      item({ dishId: SALMON_CON_PATATA.id }),
    ]
    const needs = [
      need({ meal: 'dinner', foodIds: [FOODS.salmon.id, FOODS.gambas.id] }),
      need({ date: TODAY, meal: 'dinner', foodIds: [FOODS.pollo.id] }),
      need({ meal: 'lunch', dishIds: [SALMON_CON_PATATA.id] }),
    ]
    const result = thawReminders(needs, stock, CATALOG, BOTH)
    expect(result.map((reminder) => reminder.name)).toEqual([
      'Pechuga de pollo',
      SALMON_CON_PATATA.name,
      'Gambas',
      'Salmón',
    ])
  })

  it('ignora un id que no está en el catálogo', () => {
    const stock = [item({ foodId: 'otra-casa' })]
    expect(thawReminders([need({ foodIds: ['otra-casa'] })], stock, CATALOG, BOTH)).toEqual([])
  })
})

describe('upcomingNeeds', () => {
  const times = DEFAULT_MEAL_TIMES
  const lunchToday = need({ date: TODAY, meal: 'lunch' })
  const dinnerToday = need({ date: TODAY, meal: 'dinner' })
  const lunchTomorrow = need({ date: TOMORROW, meal: 'lunch' })
  const run = (now: Date, confirmed: MealNeed['meal'][] = []) =>
    upcomingNeeds([lunchToday, dinnerToday, lunchTomorrow], { today: TODAY, now, times, confirmed })

  it('a las 17:58 el almuerzo de hoy (14:30) ya no cuenta', () => {
    expect(run(at(17, 58))).toEqual([dinnerToday, lunchTomorrow])
  })

  it('antes de la hora de la comida sigue contando', () => {
    expect(run(at(14, 29))).toEqual([lunchToday, dinnerToday, lunchTomorrow])
  })

  it('a la hora exacta de la comida ya no cuenta', () => {
    expect(run(at(14, 30))).toEqual([dinnerToday, lunchTomorrow])
  })

  it('una comida de hoy ya confirmada no cuenta aunque no haya llegado su hora', () => {
    expect(run(at(9), ['dinner'])).toEqual([lunchToday, lunchTomorrow])
  })

  it('mañana no se filtra ni por hora ni por confirmadas', () => {
    expect(run(at(23, 59), ['lunch'])).toEqual([lunchTomorrow])
  })

  it('usa el horario de la persona', () => {
    const late = { workday: { ...times.workday, lunch: '19:00' }, weekend: times.weekend }
    const result = upcomingNeeds([lunchToday], { today: TODAY, now: at(17, 58), times: late, confirmed: [] })
    expect(result).toEqual([lunchToday])
  })
})

describe('thawHeadline', () => {
  const reminder = (name: string): ThawReminder => ({
    kind: 'dish',
    id: name,
    name,
    date: TODAY,
    meal: 'lunch',
    freezerItems: [],
    missingGrams: null,
    pack: null,
    cuts: [],
    packs: [],
  })

  it('con una cosa, su nombre en minúscula inicial', () => {
    expect(thawHeadline([reminder('Lentejas con verduras y pollo')])).toBe('Descongela lentejas con verduras y pollo')
  })

  it('con dos, las nombra', () => {
    expect(thawHeadline([reminder('Salmón'), reminder('Gambas')])).toBe('Descongela salmón y gambas')
  })

  it('con más, nombra la primera y cuenta el resto', () => {
    expect(thawHeadline([reminder('Salmón'), reminder('Gambas'), reminder('Pollo')])).toBe('Descongela salmón y 2 más')
  })
})

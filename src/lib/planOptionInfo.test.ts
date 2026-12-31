import { describe, expect, it } from 'vitest'
import { DAY, dayData } from '@/test/dayData'
import { dishItem, FOODS, foodItem, LENTEJAS_CON_POLLO, makeDiet, option, SALMON_CON_PATATA, slot } from '@/test/dayFixtures'
import type { StockItem } from '@/lib/stock'
import { buildDayView } from '@/lib/dayView'
import { computeNeeds } from '@/lib/shoppingNeeds'
import { lowText, macrosText, optionInfo, stockText } from './planOptionInfo'

const stockOf = (foodId: string, quantity: number): StockItem => ({
  id: `s-${foodId}`,
  foodId,
  dishId: null,
  location: 'fridge',
  openedOn: null,
  listWeek: null,
  createdAt: '2026-11-01',
  quantity,
})

function twoLunches() {
  const lentejas = option('Lentejas', [dishItem(LENTEJAS_CON_POLLO)])
  const salmon = option('Salmón', [dishItem(SALMON_CON_PATATA)])
  const diet = makeDiet('d1', '2026-10-26', [
    slot('breakfast', [option('Tostadas', [foodItem(FOODS.pan, 2, { name: 'tostada', grams: 30 }), foodItem(FOODS.pavo, 40)])]),
    slot('lunch', [lentejas, salmon]),
    slot('snack', [option('Yogur', [foodItem(FOODS.yogur, 125)]), option('Zanahoria', [foodItem(FOODS.zanahoria, 20)])]),
    slot('dinner', [option('Salmón con patata', [dishItem(SALMON_CON_PATATA)])]),
  ])
  return { lentejas, salmon, diet, snackOptions: diet.slots.find((item) => item.meal === 'snack')!.options }
}

describe('optionInfo', () => {
  it('da la proteína y kcal de la ración de cada persona', () => {
    const { diet, lentejas } = twoLunches()
    const data = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) })
    const info = optionInfo(data, DAY, 'lunch', lentejas, DAY)
    const dani = info.macros.get('u1')
    const laura = info.macros.get('u2')
    expect(dani?.protein).toBeGreaterThan(10)
    expect(dani?.kcal).toBeGreaterThan(200)
    expect(dani?.lowProtein).toBe(false)
    expect(laura?.kcal).not.toBe(dani?.kcal)
    expect(macrosText(dani!)).toMatch(/^\d+ g proteína · \d+ kcal$/)
  })

  it('dice qué falta si no hay stock y «hay en casa» si lo hay', () => {
    const { diet, lentejas } = twoLunches()
    const data = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) })
    const missing = optionInfo(data, DAY, 'lunch', lentejas, DAY).stock
    expect(missing).toMatchObject({ state: 'missing', main: true })
    expect(stockText(missing!)).toMatch(/^falta /)

    const stocked = dayData({
      diets: [diet],
      dietsById: new Map([[diet.id, diet]]),
      stock: [FOODS.pollo, FOODS.lentejas, FOODS.zanahoria].map((food) => stockOf(food.id, 5000)),
    })
    const ok = optionInfo(stocked, DAY, 'lunch', lentejas, DAY).stock
    expect(ok).toEqual({ state: 'ok' })
    expect(stockText(ok!)).toBe('hay en casa')
  })

  it('no cuenta lo abierto y caducado ni lo que gastan las comidas de antes', () => {
    const { diet, lentejas, salmon } = twoLunches()
    const base = { diets: [diet], dietsById: new Map([[diet.id, diet]]) }
    const stock = [FOODS.pollo, FOODS.lentejas, FOODS.zanahoria].map((food) => stockOf(food.id, 5000))
    const expired = dayData({
      ...base,
      foods: Object.values(FOODS).map((food) => ({ ...food, openDays: 2 })),
      stock: stock.map((item) => ({ ...item, openedOn: '2026-10-20' })),
    })
    expect(optionInfo(expired, DAY, 'lunch', lentejas, DAY).stock).toMatchObject({ state: 'missing' })

    // Lo justo para una cena de salmón: la del día anterior se lo come.
    const needed = (name: typeof FOODS.salmon) => stockOf(name.id, 0)
    const one = computeNeeds({ days: [{ date: DAY, view: buildDayView(dayData(base), DAY) }], batches: [], prepared: new Map(), today: DAY })
    const justOne = dayData({ ...base, stock: [{ ...needed(FOODS.salmon), quantity: one.needs.get(FOODS.salmon.id)!.grams }] })
    const earlier = [{ date: DAY, view: buildDayView(justOne, DAY) }]
    const next = optionInfo(justOne, '2026-11-04', 'lunch', salmon, DAY, earlier).stock
    expect(next).toMatchObject({ state: 'missing' })
    expect(next && next.state === 'missing' && next.names).toContain(FOODS.salmon.name)
  })

  it('lo ya apuntado de una comida anterior de hoy no se vuelve a restar', () => {
    const { diet, salmon } = twoLunches()
    const base = { diets: [diet], dietsById: new Map([[diet.id, diet]]) }
    const needs = computeNeeds({ days: [{ date: DAY, view: buildDayView(dayData(base), DAY) }], batches: [], prepared: new Map(), today: DAY })
    // Queda salmón solo para la cena: el almuerzo, también de salmón, ya está apuntado y gastó el suyo.
    const data = dayData({
      ...base,
      plan: { ...dayData(base).plan, choices: [{ date: DAY, meal: 'lunch', optionId: salmon.id }] },
      stock: [stockOf(FOODS.salmon.id, needs.needs.get(FOODS.salmon.id)!.grams * 1.3), stockOf(FOODS.patata.id, 5000)],
    })
    const eaten = {
      ...data,
      confirmations: [
        { date: DAY, meal: 'lunch' as const, missing: [], logs: data.members.map((member) => ({ userId: member.userId, status: 'eaten' as const, awaySize: null, macros: null })) },
      ],
    }
    expect(optionInfo(data, DAY, 'dinner', salmon, DAY).stock).toMatchObject({ state: 'missing' })
expect(optionInfo(eaten, DAY, 'dinner', salmon, DAY).stock).toEqual({ state: 'ok' })
  })

  it('un periférico que falta no cuenta como falta de lo principal', () => {
    const { diet, lentejas } = twoLunches()
    const data = dayData({
      diets: [diet],
      dietsById: new Map([[diet.id, diet]]),
      stock: [FOODS.pollo, FOODS.lentejas].map((food) => stockOf(food.id, 5000)),
    })
    const stock = optionInfo(data, DAY, 'lunch', lentejas, DAY).stock
    expect(stock).toEqual({ state: 'missing', names: ['Zanahoria'], main: false })
  })

  it('si hay algo pero no llega, dice cuántos gramos faltan', () => {
    expect(stockText({ state: 'missing', names: ['Salmón'], main: true, shortG: 30 })).toBe('falta Salmón (30 g)')
    expect(stockText({ state: 'missing', names: ['Salmón', 'Arroz'], main: true, shortG: 30 })).toBe('falta Salmón (30 g) y 1 más')
    expect(stockText({ state: 'near', names: ['Salmón'], shortG: 30 })).toBe('casi: faltan 30 g de salmón')
    expect(stockText({ state: 'near', names: ['Salmón'], shortG: 1 })).toBe('casi: falta 1 g de salmón')
    expect(stockText({ state: 'near', names: ['Salmón', 'Arroz'], shortG: 30 })).toBe('casi: faltan 30 g de salmón y 1 más')
    const { diet, lentejas } = twoLunches()
    const data = dayData({
      diets: [diet],
      dietsById: new Map([[diet.id, diet]]),
      stock: [stockOf(FOODS.pollo.id, 5000), stockOf(FOODS.lentejas.id, 5000), stockOf(FOODS.zanahoria.id, 1)],
    })
    const stock = optionInfo(data, DAY, 'lunch', lentejas, DAY).stock
    expect(stock).toMatchObject({ state: 'missing', names: ['Zanahoria'], shortG: expect.any(Number) })
  })

  it('con el 90 % o más en casa dice «casi», como el aviso de «Falta comprar», que calla', () => {
    const { diet, lentejas } = twoLunches()
    const base = { diets: [diet], dietsById: new Map([[diet.id, diet]]) }
    const needs = computeNeeds({ days: [{ date: DAY, view: buildDayView(dayData(base), DAY) }], batches: [], prepared: new Map(), today: DAY })
    const carrot = needs.needs.get(FOODS.zanahoria.id)!.grams
    const withCarrot = (grams: number) =>
      optionInfo(
        dayData({ ...base, stock: [stockOf(FOODS.pollo.id, 5000), stockOf(FOODS.lentejas.id, 5000), stockOf(FOODS.zanahoria.id, grams)] }),
        DAY,
        'lunch',
        lentejas,
        DAY,
      ).stock
    expect(withCarrot(carrot * 0.92)).toMatchObject({ state: 'near', names: ['Zanahoria'], shortG: expect.any(Number) })
    expect(withCarrot(carrot * 0.85)).toMatchObject({ state: 'missing' })
  })

  it('marca una opción con muy poca proteína y kcal, y no la bloquea', () => {
    const { diet, snackOptions } = twoLunches()
    const data = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) })
    const low = optionInfo(data, DAY, 'snack', snackOptions[1], DAY).macros.get('u1')
    expect(low?.lowProtein).toBe(true)
    expect(lowText(low!)).toContain('muy baja en proteína')
    const normal = optionInfo(data, DAY, 'snack', snackOptions[0], DAY).macros.get('u1')
    expect(normal?.lowProtein).toBe(false)
  })

  it('con alguien fuera esa comida, su ración sale como si comiera en casa', () => {
    const { diet, lentejas } = twoLunches()
    const away = { date: DAY, meal: 'lunch' as const, userId: 'u1' }
    const data = dayData({
      diets: [diet],
      dietsById: new Map([[diet.id, diet]]),
      plan: { choices: [], personChoices: [], away: [away], batches: [] },
    })
    expect(optionInfo(data, DAY, 'lunch', lentejas, DAY).macros.get('u1')?.protein).toBeGreaterThan(0)
  })
})

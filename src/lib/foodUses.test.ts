import { describe, expect, it } from 'vitest'
import { dayData, DAY } from '@/test/dayData'
import { FOODS, LENTEJAS_CON_POLLO } from '@/test/dayFixtures'
import { addDays } from './dates'
import { buildDayView } from './dayView'
import { foodUses, usesSummary, whenLabel } from './foodUses'
import { computeNeeds } from './shoppingNeeds'
import type { StockItem } from './stock'
import type { DayData } from './today'

// DAY es martes 3: la semana acaba el domingo 8 y la compra es el lunes 9.
const dates = Array.from({ length: 13 }, (_, index) => addDays(DAY, index))
const foods = new Map(Object.values(FOODS).map((food) => [food.id, food]))

const item = (extra: Partial<StockItem> = {}): StockItem => ({
  id: 's', foodId: FOODS.zanahoria.id, dishId: null, location: 'fridge', openedOn: null, listWeek: null,
  createdAt: '2026-11-01T10:00:00Z', quantity: 1000, ...extra,
})

function run(foodId: string, data: DayData = dayData(), stock: StockItem[] = [item()], today = DAY, prepared = new Map<string, number>()) {
  const days = dates.map((_, index) => addDays(today, index)).map((date) => ({ date, view: buildDayView(data, date) }))
  const { lines } = computeNeeds({ days, batches: data.plan.batches, prepared, today })
  return foodUses({ foodId, lines, days, stock, foods, today })
}

describe('foodUses', () => {
  it('una fila por comida hasta el domingo, con lo de cada persona, y lo de después aparte', () => {
    const uses = run(FOODS.zanahoria.id)
    expect(uses.nextMonday).toBe('2026-11-09')
    expect(uses.rows.length).toBeGreaterThan(0)
    expect(uses.rows.every((row) => row.date <= '2026-11-08')).toBe(true)
    expect(uses.after.every((row) => row.date >= '2026-11-09' && row.date <= addDays(DAY, 7))).toBe(true)
    expect(uses.rows[0].people.map((person) => [person.name, person.grams])).toEqual([['Daniel', 80], ['Laura', 80]])
    expect(uses.rows[0].total).toBe(160)
    expect(uses.spent).toBe(uses.rows.reduce((sum, row) => sum + (row.total ?? 0), 0))
  })

  it('cuadra con la compra: mismas cifras que computeNeeds hasta el domingo', () => {
    const data = dayData()
    const days = dates.map((date) => ({ date, view: buildDayView(data, date) }))
    const needs = computeNeeds({ days, batches: [], prepared: new Map(), today: DAY, until: '2026-11-08' }).needs
    for (const food of [FOODS.pollo, FOODS.zanahoria, FOODS.yogur]) {
      expect(run(food.id).spent).toBeCloseTo(needs.get(food.id)?.grams ?? 0, 1)
    }
  })

  it('quien come fuera no suma y la fila lo dice', () => {
    const data = dayData({ plan: { choices: [], personChoices: [], away: [{ date: DAY, meal: 'lunch', userId: 'u2' }], batches: [] } })
    const row = run(FOODS.zanahoria.id, data).rows[0]
    expect(row.total).toBe(80)
    expect(row.notes).toContain('Laura come fuera')
  })

  it('lo de hoy ya confirmado no cuenta', () => {
    const data = dayData({
      confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: ['u1', 'u2'].map((userId) => ({ userId, status: 'eaten' as const, awaySize: null, macros: null })) }],
    })
    expect(run(FOODS.zanahoria.id, data).rows.some((row) => row.date === DAY && row.meal === 'lunch')).toBe(false)
  })

  it('el domingo solo cuenta el día y el lunes la semana entera', () => {
    const sunday = run(FOODS.yogur.id, dayData(), [], '2026-11-08')
    expect(sunday.rows.every((row) => row.date === '2026-11-08')).toBe(true)
    expect(sunday.after.length).toBeGreaterThan(0)
  })

  it('resume lo que sobra, lo que falta y lo justo', () => {
    const spent = run(FOODS.zanahoria.id).spent
    const summary = (quantity: number) => usesSummary(run(FOODS.zanahoria.id, dayData(), [item({ quantity })]), FOODS.zanahoria)
    expect(summary(spent + 90)?.balance).toMatchObject({ text: 'Sobran 90 g', short: false })
    expect(summary(spent - 40)?.balance).toMatchObject({ text: 'Faltan 40 g', short: true })
    expect(summary(spent)?.balance?.text).toBe('Justo')
    expect(summary(spent)?.title).toContain('Se gastan')
    expect(summary(spent)?.detail).toContain('hasta la compra del lunes 9')
  })

  it('lo abierto pasado de fecha no cuenta y se dice', () => {
    const expired = item({ id: 'old', foodId: FOODS.pollo.id, openedOn: '2020-01-01', quantity: 60 })
    const perishable = new Map(foods).set(FOODS.pollo.id, { ...FOODS.pollo, openDays: 3 })
    const data = dayData()
    const days = dates.map((date) => ({ date, view: buildDayView(data, date) }))
    const { lines } = computeNeeds({ days, batches: [], prepared: new Map(), today: DAY })
    const uses = foodUses({ foodId: FOODS.pollo.id, lines, days, stock: [expired], foods: perishable, today: DAY })
    expect(uses.stock).toBe(0)
    expect(uses.expired).toBe(60)
    expect(usesSummary(uses, FOODS.pollo)?.detail).toContain('Sin contar 60 g pasados de fecha')
  })

  it('«hay / no hay» y por envases no dan sobra ni falta', () => {
    const uses = run(FOODS.zanahoria.id)
    expect(usesSummary(uses, { ...FOODS.zanahoria, stockMode: 'presence' })).toMatchObject({ balance: null, title: `Sale en ${uses.rows.length} comidas` })
    expect(usesSummary(uses, { ...FOODS.zanahoria, stockMode: 'by_pack' })?.balance).toBeNull()
  })

  it('un básico va «a gusto», sin cifra', () => {
    const uses = run(FOODS.aove.id)
    expect(uses.rows.every((row) => row.total === null)).toBe(true)
    expect(usesSummary(uses, FOODS.aove)?.balance ?? null).toBeNull()
  })

  it('sin comidas no hay resumen', () => {
    expect(usesSummary(run('no-existe'), FOODS.pollo)).toBeNull()
  })

  it('una tanda es una sola fila el día de cocinar, y lo de la olla va sin repartir', () => {
    const meals = [{ date: DAY, meal: 'lunch' as const }, { date: addDays(DAY, 1), meal: 'lunch' as const }]
    const batches = [{ id: 'b1', dishId: LENTEJAS_CON_POLLO.id, cookOn: DAY, meals }]
    const uses = run(FOODS.pollo.id, dayData({ plan: { choices: [], personChoices: [], away: [], batches } }))
    const batched = uses.rows.filter((row) => row.dish === LENTEJAS_CON_POLLO.name && row.date <= addDays(DAY, 1))
    expect(batched).toHaveLength(1)
    expect(batched[0].date).toBe(DAY)
    expect(batched[0].notes).toContain('Tanda: también para mañana')
  })

  it('un plato ya preparado que cubre la comida no sale', () => {
    const uses = run(FOODS.zanahoria.id, dayData(), [], DAY, new Map([[LENTEJAS_CON_POLLO.id, 2]]))
    expect(uses.rows.some((row) => row.date === DAY && row.meal === 'lunch')).toBe(false)
  })

  it('«Hoy» en las filas de hoy', () => {
    expect(whenLabel({ date: DAY, meal: 'dinner' }, DAY)).toBe('Hoy · Cena')
    expect(whenLabel({ date: '2026-11-07', meal: null }, DAY)).toBe('Sáb 7 · Puntual')
  })
})

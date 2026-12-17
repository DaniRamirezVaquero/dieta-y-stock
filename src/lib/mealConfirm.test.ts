import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, LENTEJAS_CON_POLLO } from '@/test/dayFixtures'
import { confirmationConsumption } from './mealConfirm'
import { consumptionProposal } from './mealConsumption'

const view = buildDayView(dayData(), DAY)
const batch = {
  id: 'b1',
  dishId: LENTEJAS_CON_POLLO.id,
  cookOn: DAY,
  meals: [
    { date: DAY, meal: 'lunch' as const },
    { date: '2026-11-04', meal: 'lunch' as const },
  ],
  away: [],
}

function consume({ eaters = ['u1'], cooking = true, started = false, zero = false } = {}) {
  const proposal = consumptionProposal({
    meal: 'lunch',
    view,
    eaters,
    stock: [],
    batch: cooking ? batch : null,
    date: DAY,
    started,
  })
  const plan = proposal.lines.map((line) => ({ line, value: zero ? 0 : line.quantity }))
  return confirmationConsumption({ proposal, plan, others: [], catalog: view.catalog, place: 'fridge', started })
}

describe('confirmationConsumption', () => {
  it('con tanda manda la olla sin dueño, la tanda entera y la ración de quien come', () => {
    const { lines, cooked, fromPot } = consume()
    expect(cooked).toEqual({ dishId: batch.dishId, servings: 4, location: 'fridge' })
    expect(lines.filter((line) => 'dishId' in line)).toEqual([{ dishId: batch.dishId, quantity: 1, userId: 'u1' }])
    expect(lines.filter((line) => 'foodId' in line).every((line) => !line.userId)).toBe(true)
    expect([...fromPot]).toEqual(['u1'])
  })

  it('con la olla a 0 no se cocina, no se gasta ración y nadie queda como que comió de ella', () => {
    const { lines, cooked, fromPot } = consume({ zero: true })
    expect(cooked).toBeNull()
    expect(lines).toEqual([])
    expect(fromPot.size).toBe(0)
  })

  it('sin olla cada salida lleva su dueño', () => {
    const { lines, fromPot } = consume({ eaters: ['u1', 'u2'], cooking: false })
    expect(lines.filter((line) => 'foodId' in line && line.foodId === FOODS.zanahoria.id).map((line) => line.userId)).toEqual([
      'u1',
      'u2',
    ])
    expect(fromPot.size).toBe(0)
  })

  it('una tanda con todo «a ojo» se guarda aunque no haya ninguna línea', () => {
    const ids = new Set(LENTEJAS_CON_POLLO.ingredients.map((item) => item.foodId))
    const foods = new Map(
      [...view.catalog.foods].map(([id, food]) => [id, ids.has(id) ? { ...food, stockMode: 'by_pack' as const } : food] as const),
    )
    const eye = { ...view, catalog: { ...view.catalog, foods } }
    const proposal = consumptionProposal({ meal: 'lunch', view: eye, eaters: ['u1'], stock: [], batch, date: DAY, started: false })
    expect(proposal.lines).toEqual([])
    const { cooked, lines, fromPot } = confirmationConsumption({
      proposal,
      plan: [],
      others: [],
      catalog: eye.catalog,
      place: 'fridge',
      started: false,
    })
    expect(cooked).toMatchObject({ servings: 4 })
    expect(lines).toEqual([{ dishId: batch.dishId, quantity: 1, userId: 'u1' }])
    expect([...fromPot]).toEqual(['u1'])
  })

  it('con la olla empezada quien come de ella queda apuntado aunque no mande nada de la comida', () => {
    const { cooked, fromPot } = consume({ eaters: ['u2'], started: true })
    expect(cooked).toBeNull()
    expect([...fromPot]).toEqual(['u2'])
  })
})

import { describe, expect, it, vi } from 'vitest'
import { diet, option, slot, weekDiet } from '@/lib/planTestKit'
import { resolveWeek, type PlanRecords } from '@/lib/planResolve'
import { buildFridgeSheet, FREE_MEAL_TEXT, fridgeSheetRange, fridgeWeekTitle } from './fridgeSheet'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const MONDAY = '2026-11-02'
const EMPTY: PlanRecords = { choices: [], personChoices: [], away: [], batches: [] }

const sheet = (diets = [weekDiet()], records = EMPTY) =>
  buildFridgeSheet({ days: resolveWeek(MONDAY, diets, records), diets })

describe('buildFridgeSheet', () => {
  it('da el almuerzo y la cena de cada día, sin desayuno', () => {
    const result = sheet()
    expect(result.days).toHaveLength(7)
    expect(result.days[0]).toEqual({
      date: MONDAY,
      lunch: { text: 'Curry', free: false },
      dinner: { text: 'Curry', free: false },
    })
  })

  it('enseña la opción de la dieta aunque haya otra elegida, una opción por persona o alguien fuera', () => {
    const result = sheet([weekDiet()], {
      ...EMPTY,
      choices: [{ date: MONDAY, meal: 'lunch', optionId: 'o-ensalada' }],
      personChoices: [{ date: MONDAY, meal: 'dinner', userId: 'u1', optionId: 'o-ens-d' }],
      away: [
        { date: MONDAY, meal: 'lunch', userId: 'u1' },
        { date: MONDAY, meal: 'lunch', userId: 'u2' },
      ],
    })
    expect(result.days[0].lunch?.text).toBe('Curry')
    expect(result.days[0].dinner?.text).toBe('Curry')
  })

  it('marca la comida libre', () => {
    // El sábado de la dieta de prueba la cena es libre.
    expect(sheet().days[5].dinner).toEqual({ text: FREE_MEAL_TEXT, free: true })
  })

  it('trata como libre un bloque sin ninguna opción', () => {
    const empty = diet('dA', MONDAY, [slot('s-lunch', 'lunch', null, null, [])])
    expect(sheet([empty]).days[0].lunch).toEqual({ text: FREE_MEAL_TEXT, free: true })
  })

  it('deja sin fila los días sin dieta', () => {
    const result = sheet([weekDiet('2026-11-05')])
    expect(result.days.map((day) => day.date)).toEqual(['2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'])
  })

  it('deja vacía la comida que la dieta no tiene ese día', () => {
    const lunchOnly = diet('dA', MONDAY, [slot('s-lunch', 'lunch', null, null, [option('o', 'Lentejas')])])
    expect(sheet([lunchOnly]).days[0].dinner).toBeNull()
  })

  it('una semana sin dieta no tiene filas ni nombre', () => {
    expect(sheet([])).toEqual({ days: [], dietNames: '' })
  })

  it('un día solo con desayuno no da fila', () => {
    const breakfastOnly = diet('dA', MONDAY, [slot('s-bk', 'breakfast', null, null, [option('o', 'Tostada')])])
    expect(sheet([breakfastOnly])).toEqual({ days: [], dietNames: '' })
  })

  it('nombra las dos dietas si la semana mezcla dos, en orden', () => {
    const old = diet('dA', '2026-10-01', [slot('s-a', 'lunch', null, null, [option('oa', 'Lentejas')])], { name: 'Octubre' })
    const next = diet('dB', '2026-11-05', [slot('s-b', 'lunch', null, null, [option('ob', 'Arroz')])], { name: 'Noviembre' })
    const result = sheet([next, old])
    expect(result.dietNames).toBe('Octubre y Noviembre')
    expect(result.days[0].lunch?.text).toBe('Lentejas')
    expect(result.days[6].lunch?.text).toBe('Arroz')
  })

  it('no nombra una dieta relevante que no sirve ningún almuerzo ni cena de la semana', () => {
    const old = diet('dA', '2026-10-01', [slot('s-a', 'lunch', null, null, [option('oa', 'Lentejas')])], { name: 'Vieja' })
    const next = diet('dB', MONDAY, [slot('s-b', 'lunch', null, null, [option('ob', 'Arroz')])], { name: 'Nueva' })
    expect(sheet([old, next]).dietNames).toBe('Nueva')
  })
})

describe('fechas de la hoja', () => {
  it('dice el mes una vez si la semana no cambia de mes', () => {
    expect(fridgeWeekTitle('2026-12-14')).toBe('Semana del 14 al 20 de diciembre')
    expect(fridgeSheetRange('2026-12-14')).toBe('Del lunes 14 al domingo 20 de diciembre')
  })

  it('dice los dos meses si la semana cruza de mes o de año', () => {
    expect(fridgeWeekTitle('2026-12-28')).toBe('Semana del 28 de diciembre al 3 de enero')
    expect(fridgeSheetRange('2026-11-30')).toBe('Del lunes 30 de noviembre al domingo 6 de diciembre')
  })
})

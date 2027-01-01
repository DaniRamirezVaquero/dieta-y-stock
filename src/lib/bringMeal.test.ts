import { describe, expect, it } from 'vitest'
import { bringDays, bringNotes, bringScope, broughtNotice, defaultBringDay, targetText } from '@/lib/bringMeal'
import { buildDayMenu, personMenu, plannedOption } from '@/lib/dayMenu'
import type { MealConfirmation } from '@/lib/mealLogs'
import { diet, option, slot } from '@/lib/planTestKit'
import { batchOptOuts, resolveWeek, type PlanRecords } from '@/lib/planResolve'
import type { Weekday } from '@/lib/dietLabels'

const MONDAY = '2026-11-02'
const TUESDAY = '2026-11-03'
const THURSDAY = '2026-11-05'
const NAMES = ['Salmón', 'Pollo', 'Lentejas', 'Merluza', 'Arroz', 'Merluza', 'Libre']
// Un almuerzo distinto cada día; el domingo es libre.
const week = diet(
  'dA',
  MONDAY,
  NAMES.map((name, index) =>
    slot(`s-${index + 1}`, 'lunch', 1, (index + 1) as Weekday, index === 6 ? [] : [option(`o-${index + 1}`, name, [`d-${name}`])], index === 6),
  ),
)
const EMPTY: PlanRecords = { choices: [], personChoices: [], away: [], batches: [] }
const lunchOf = (records: PlanRecords, date: string) => resolveWeek(MONDAY, [week], records).find((day) => day.date === date)!.meals[0]
const log = (userId: string, status: 'eaten' | 'other') => ({ userId, status, awaySize: null, macros: null })
const confirmed = (date: string, status: 'eaten' | 'other'): MealConfirmation => ({ date, meal: 'lunch', missing: [], logs: [log('u1', status)] })

describe('lo traído de otro día en el motor', () => {
  const choice = { date: THURSDAY, meal: 'lunch' as const, optionId: 'o-1' }

  it('una elección vieja de otro bloque sin fromDate se sigue descartando', () => {
    const meal = lunchOf({ ...EMPTY, choices: [choice] }, THURSDAY)
    expect(meal.option?.name).toBe('Merluza')
    expect(meal.isDefault).toBe(true)
  })

  it('con fromDate se come, marcada, sin cambiar lo que tocaba', () => {
    const meal = lunchOf({ ...EMPTY, choices: [{ ...choice, fromDate: MONDAY }] }, THURSDAY)
    expect(meal.option).toMatchObject({ name: 'Salmón', broughtFrom: MONDAY, outOfSlot: true })
    expect(meal.defaultOption?.name).toBe('Merluza')
    expect(meal.slot.options.map((item) => item.name)).toEqual(['Merluza', 'Salmón'])
  })

  it('lo mismo en el día de «Hoy» y para una persona', () => {
    const dietsById = new Map([[week.id, week]])
    const house = buildDayMenu(dietsById, [week], THURSDAY, plannedOption([{ ...choice, fromDate: MONDAY }], THURSDAY))
    expect(house[0].option?.name).toBe('Salmón')
    const plain = buildDayMenu(dietsById, [week], THURSDAY, plannedOption([], THURSDAY))
    const mine = personMenu(plain, [{ ...choice, userId: 'u1', fromDate: TUESDAY, optionId: 'o-2' }], THURSDAY, 'u1', dietsById)
    expect(mine[0].option).toMatchObject({ name: 'Pollo', broughtFrom: TUESDAY })
    expect(mine[0].slot.options.map((item) => item.id)).toContain('o-2')
  })

  it('quien se trae otra cosa sale de la tanda', () => {
    const meal = lunchOf({ ...EMPTY, personChoices: [{ ...choice, userId: 'u2', fromDate: MONDAY }] }, THURSDAY)
    expect(batchOptOuts(meal, 'd-Merluza')).toEqual(['u2'])
  })
})

describe('dónde se ofrece', () => {
  const meal = lunchOf(EMPTY, THURSDAY)
  const users = ['u1', 'u2']

  it('de hoy al domingo de la semana en curso', () => {
    expect(bringScope(meal, MONDAY, users, [], 'u1')).toBe('all')
    expect(bringScope(meal, '2026-11-06', users, [], 'u1')).toBeNull()
    expect(bringScope(meal, '2026-10-30', users, [], 'u1')).toBeNull()
  })

  it('a medias solo para quien mira si le falta', () => {
    expect(bringScope(meal, MONDAY, users, ['u2'], 'u1')).toBe('mine')
    expect(bringScope(meal, MONDAY, users, ['u1'], 'u1')).toBeNull()
  })

  it('no en comidas libres ni con todos fuera', () => {
    expect(bringScope(lunchOf(EMPTY, '2026-11-08'), MONDAY, users, [], 'u1')).toBeNull()
    expect(bringScope({ ...meal, awayUserIds: users }, MONDAY, users, [], 'u1')).toBeNull()
  })
})

describe('los días de la hoja', () => {
  const days = resolveWeek(MONDAY, [week], EMPTY)
  const target = lunchOf(EMPTY, THURSDAY)
  const list = bringDays(days, target, THURSDAY, [confirmed(MONDAY, 'eaten'), confirmed(TUESDAY, 'other')])

  it('los otros seis, con lo comido y los que no se pueden elegir', () => {
    expect(list.map((day) => [day.date.slice(8), day.past, day.disabled])).toEqual([
      ['02', 'eaten', null],
      ['03', 'skipped', null],
      ['04', null, null],
      ['06', null, null],
      ['07', null, 'same'],
      ['08', null, 'free'],
    ])
  })

  it('viene marcado el último que no se comió', () => {
    expect(defaultBringDay(list)).toBe(TUESDAY)
    expect(defaultBringDay(bringDays(days, target, THURSDAY, []))).toBeNull()
  })

  it('avisa solo de lo que aplica', () => {
    const people = [
      { userId: 'u1', name: 'Dani' },
      { userId: 'u2', name: 'Ana' },
    ]
    const withAna = lunchOf({ ...EMPTY, personChoices: [{ date: THURSDAY, meal: 'lunch', userId: 'u2', optionId: 'o-2', fromDate: TUESDAY }] }, THURSDAY)
    const input = { target: withAna, source: list[0], today: THURSDAY, people, batchDishId: 'd-Merluza', dishes: new Map([['d-Merluza', { name: 'Merluza' }]]) }
    expect(bringNotes({ ...input, userId: null }).map((note) => note.text)).toEqual([
      'Ana había elegido «Pollo» para hoy: también pasa a «Salmón».',
      'El almuerzo de hoy sale de la tanda de «Merluza».',
      'El lunes se queda como está.',
    ])
    expect(bringNotes({ ...input, userId: 'u1' }).map((note) => note.text)).toEqual([
      'Ana sigue con «Pollo».',
      'Dani sale de la tanda de «Merluza».',
      'El lunes se queda como está.',
    ])
  })

  it('dice el destino y lo hecho', () => {
    expect(targetText('lunch', THURSDAY, THURSDAY)).toBe('Al almuerzo de hoy, jueves 5')
    expect(targetText('dinner', '2026-11-07', THURSDAY)).toBe('A la cena del sábado 7')
    expect(broughtNotice(THURSDAY, THURSDAY, MONDAY, null)).toBe('Hoy se come lo del lunes.')
    expect(broughtNotice('2026-11-07', THURSDAY, MONDAY, 'Dani')).toBe('Dani come el sábado lo del lunes.')
  })
})

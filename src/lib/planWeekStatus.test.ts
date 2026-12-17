import { describe, expect, it } from 'vitest'
import { diet, option, slot, weekDiet } from '@/lib/planTestKit'
import { resolveWeek, type PlanRecords } from '@/lib/planResolve'
import { dayLabel, dayMarks, marksText } from './planWeekStatus'

const MONDAY = '2026-11-02'
const EMPTY: PlanRecords = { choices: [], personChoices: [], away: [], batches: [] }
const PEOPLE = [
  { userId: 'u1', name: 'Dani' },
  { userId: 'u2', name: 'Ana' },
]
const week = (records: PlanRecords = EMPTY, diets = [weekDiet()]) => resolveWeek(MONDAY, diets, records)

describe('dayMarks', () => {
  it('un día normal no marca nada', () => {
    expect(marksText(dayMarks(week()[0], PEOPLE))).toEqual([])
  })

  it('marca la ausencia con el nombre, la comida libre y el día sin dieta', () => {
    const days = week({ ...EMPTY, away: [{ date: '2026-11-06', meal: 'lunch', userId: 'u2' }] })
    expect(marksText(dayMarks(days[4], PEOPLE))).toEqual(['Ana fuera'])
    expect(dayLabel(days[4], PEOPLE)).toBe('Viernes 6 nov, Ana fuera')
    expect(marksText(dayMarks(days[5], PEOPLE))).toEqual(['comida libre'])
    const before = resolveWeek('2026-10-26', [weekDiet()], EMPTY)
    expect(marksText(dayMarks(before[0], PEOPLE))).toEqual(['sin dieta'])
  })

  it('marca el cambio respecto al turno solo en comidas por turno', () => {
    const rotating = diet('r', '2026-11-02', [slot('s-sn', 'snack', null, null, [option('o-a', 'A'), option('o-b', 'B')])])
    const records: PlanRecords = { ...EMPTY, choices: [{ date: '2026-11-02', meal: 'snack', optionId: 'o-b' }] }
    const days = resolveWeek(MONDAY, [rotating], records)
    expect(dayMarks(days[0], PEOPLE).changed).toBe(true)
    expect(dayMarks(days[1], PEOPLE).changed).toBe(false)
    // Un almuerzo con dos opciones no rota: elegir la segunda no es un cambio de turno.
    const lunch = resolveWeek(MONDAY, [weekDiet()], { ...EMPTY, choices: [{ date: MONDAY, meal: 'lunch', optionId: 'o-ensalada' }] })
    expect(dayMarks(lunch[0], PEOPLE).changed).toBe(false)
  })

  it('junta varias personas fuera', () => {
    const days = week({
      ...EMPTY,
      away: [
        { date: MONDAY, meal: 'lunch', userId: 'u1' },
        { date: MONDAY, meal: 'dinner', userId: 'u2' },
      ],
    })
    expect(marksText(dayMarks(days[0], PEOPLE))).toEqual(['Dani y Ana fuera'])
  })
})

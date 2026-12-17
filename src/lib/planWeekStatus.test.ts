import { describe, expect, it } from 'vitest'
import { diet, option, slot, weekDiet } from '@/lib/planTestKit'
import { resolveWeek, type PlanRecords } from '@/lib/planResolve'
import { dayLabel, dayMarks, dietEndsOn, dietVigencia, marksText, weekChecks } from './planWeekStatus'

const MONDAY = '2026-11-02'
const EMPTY: PlanRecords = { choices: [], personChoices: [], away: [], batches: [] }
const PEOPLE = [
  { userId: 'u1', name: 'Dani' },
  { userId: 'u2', name: 'Ana' },
]
const week = (records: PlanRecords = EMPTY, diets = [weekDiet()]) => resolveWeek(MONDAY, diets, records)
const shortDay = (iso: string) => iso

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

describe('vigencia de la dieta', () => {
  const two = { ...weekDiet(), rotationWeeks: 2 as const, startsOn: '2026-10-26' }

  it('dice semana de rotación y desde cuándo', () => {
    expect(dietVigencia(weekDiet(), MONDAY, undefined, shortDay)).toBe('Dieta dA · semana 1 de 1 · desde el 2026-11-02')
    expect(dietVigencia(two, MONDAY, undefined, shortDay)).toBe('Dieta dA · semana 2 de 2 · desde el 2026-10-26')
  })

  it('dice cuándo acaba solo en la última semana de su rotación y sin dieta detrás', () => {
    expect(dietEndsOn(two, MONDAY, null)).toBe('2026-11-08')
    expect(dietEndsOn(two, MONDAY, '2026-11-09')).toBeNull()
    expect(dietEndsOn(two, MONDAY, undefined)).toBeNull()
    expect(dietEndsOn(weekDiet(), MONDAY, null)).toBeNull()
    expect(dietEndsOn(two, '2026-10-26', null)).toBeNull()
    expect(dietVigencia(two, MONDAY, null, shortDay)).toContain('acaba el domingo 8 nov')
  })
})

describe('weekChecks', () => {
  const base = { days: week(), diets: [weekDiet()], monday: MONDAY, nextDietStart: undefined, today: MONDAY, anomalies: [] }

  it('sin nada pendiente no devuelve nada («Semana lista»)', () => {
    expect(weekChecks(base)).toEqual([])
  })

  it('lista las comidas muy bajas, los días sin dieta y la dieta que acaba, cada una con su destino', () => {
    const two = { ...weekDiet(), rotationWeeks: 2 as const, startsOn: '2026-10-26' }
    const items = weekChecks({
      ...base,
      days: resolveWeek('2026-10-26', [{ ...weekDiet('2026-10-28') }], EMPTY),
      diets: [two],
      monday: MONDAY,
      nextDietStart: null,
      today: '2026-10-26',
      anomalies: [{ date: '2026-11-03', meal: 'snack', text: 'muy baja en proteína' }],
    })
    expect(items.map((item) => item.text)).toEqual([
      'merienda del martes 3 nov muy baja en proteína',
      '2 días sin dieta',
      'la dieta acaba el domingo 8 nov y no hay otra después',
    ])
    expect(items[0].to).toEqual({ kind: 'meal', date: '2026-11-03', meal: 'snack' })
    expect(items[1].to).toEqual({ kind: 'import' })
  })

  it('no cuenta los días pasados sin dieta', () => {
    const days = resolveWeek('2026-10-26', [weekDiet('2026-10-28')], EMPTY)
    expect(weekChecks({ ...base, days, monday: '2026-10-26', today: '2026-10-28' })).toEqual([])
  })
})

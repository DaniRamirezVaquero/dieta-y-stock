import { describe, expect, it } from 'vitest'
import { COPY_WEEKS_BACK, copySourceWeeks, copyWeekChoices } from './planCopy'
import { resolveWeek, type PlanRecords } from './planResolve'
import { diet, option, slot, weekDiet } from './planTestKit'

const EMPTY: PlanRecords = { personChoices: [], choices: [], away: [], batches: [] }

describe('copySourceWeeks', () => {
  it('ofrece las cuatro semanas anteriores, de más reciente a más antigua', () => {
    const weeks = copySourceWeeks('2026-11-09')
    expect(weeks).toHaveLength(COPY_WEEKS_BACK)
    expect(weeks).toEqual(['2026-11-02', '2026-10-26', '2026-10-19', '2026-10-12'])
  })
})

describe('copyWeekChoices', () => {
  const dA = weekDiet()
  const target = resolveWeek('2026-11-09', [dA], EMPTY)
  const sourceRecords: PlanRecords = {
    personChoices: [], choices: [
      { date: '2026-11-02', meal: 'breakfast', optionId: 'o-yogur' },
      { date: '2026-11-03', meal: 'lunch', optionId: 'o-ensalada' },
    ],
    away: [{ date: '2026-11-02', meal: 'breakfast', userId: 'u1' }],
    batches: [],
  }

  it('copia la opción de los bloques que coinciden, día a día, sin copiar «fuera»', () => {
    const source = resolveWeek('2026-11-02', [dA], sourceRecords)
    // El yogur del lunes ya es lo que le toca al lunes siguiente por turno: no hace falta copiarlo.
    expect(copyWeekChoices(source, target, '2026-01-01')).toEqual([{ date: '2026-11-10', meal: 'lunch', optionId: 'o-ensalada' }])
  })
  it('si el destino tenía otra elegida a mano y el origen elegía lo que toca, vuelve al turno', () => {
    const source = resolveWeek('2026-11-02', [dA], sourceRecords)
    const changed = resolveWeek('2026-11-09', [dA], {
      ...EMPTY,
      choices: [{ date: '2026-11-09', meal: 'breakfast', optionId: 'o-tostada' }],
    })
    expect(copyWeekChoices(source, changed, '2026-01-01')).toEqual([
      { date: '2026-11-09', meal: 'breakfast', optionId: null },
      { date: '2026-11-10', meal: 'lunch', optionId: 'o-ensalada' },
    ])
  })
  it('si el origen iba por turno y el destino también, no copia nada aunque el turno cambie de día', () => {
    const source = resolveWeek('2026-11-02', [dA], EMPTY)
    expect(copyWeekChoices(source, resolveWeek('2026-11-09', [dA], EMPTY), '2026-01-01')).toEqual([])
  })
  it('si el origen usaba la opción por defecto, el destino vuelve a ella', () => {
    const source = resolveWeek('2026-11-02', [dA], EMPTY)
    const changed = resolveWeek('2026-11-09', [dA], {
      ...EMPTY,
      personChoices: [], choices: [{ date: '2026-11-09', meal: 'breakfast', optionId: 'o-yogur' }],
    })
    expect(copyWeekChoices(source, changed, '2026-01-01')).toEqual([{ date: '2026-11-09', meal: 'breakfast', optionId: null }])
  })
  it('no copia si no cambia nada', () => {
    const source = resolveWeek('2026-11-02', [dA], EMPTY)
    expect(copyWeekChoices(source, target, '2026-01-01')).toEqual([])
  })
  it('no copia entre bloques distintos', () => {
    const other = diet('dB', '2026-10-26', [slot('otro', 'breakfast', null, null, [option('a', 'A'), option('b', 'B')])])
    const source = resolveWeek('2026-11-02', [other], {
      ...EMPTY,
      personChoices: [], choices: [{ date: '2026-11-02', meal: 'breakfast', optionId: 'b' }],
    })
    expect(copyWeekChoices(source, target, '2026-01-01')).toEqual([])
  })
  it('ignora comidas sin origen, libres o de una sola opción', () => {
    const sparse = diet('dC', '2026-11-02', [
      slot('single', 'breakfast', null, null, [option('x', 'X')]),
      slot('free', 'dinner', null, null, [], true),
      slot('lunch', 'lunch', 1, 1, [option('a', 'A'), option('b', 'B')]),
    ])
    const source = resolveWeek('2026-11-02', [sparse], EMPTY).slice(0, 1)
    const destination = resolveWeek('2026-11-09', [sparse], EMPTY)
    expect(copyWeekChoices(source, destination, '2026-01-01')).toEqual([])
  })
  it('sin día de origen no copia nada', () => {
    expect(copyWeekChoices([], target, '2026-01-01')).toEqual([])
  })
})

describe('copiar a mitad de semana', () => {
  it('no reescribe los días que ya pasaron', () => {
    const source = resolveWeek('2026-11-02', [weekDiet()], EMPTY)

    expect(copyWeekChoices(source, resolveWeek('2026-11-09', [weekDiet()], EMPTY), '2026-11-16')).toEqual([])
  })
})

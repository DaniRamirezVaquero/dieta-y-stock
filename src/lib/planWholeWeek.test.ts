import { describe, expect, it } from 'vitest'
import { diet, option, slot, weekDiet } from '@/lib/planTestKit'
import { resolveWeek, type PlanChoice } from './planResolve'
import { wholeWeekChanges, wholeWeekMissing, wholeWeekOpenDays, wholeWeekReach } from './planWholeWeek'
import type { Weekday } from './dietLabels'
import type { Diet } from './diets'

const MONDAY = '2026-11-02'

const days = (diets: Diet[], choices: PlanChoice[] = []) =>
  resolveWeek(MONDAY, diets, { choices, personChoices: [], away: [], batches: [] })

const YOGUR = option('o-yogur', 'Yogur')
const TOSTADA = option('o-tostada', 'Tostada')

describe('wholeWeekChanges con un desayuno de todos los días', () => {
  it('cambia los 7 días a la opción elegida', () => {
    const changes = wholeWeekChanges(days([weekDiet()]), 'breakfast', YOGUR, MONDAY)
    // Tostada y yogur se turnan: los días que ya toca yogur no cambian.
    expect(changes).toHaveLength(4)
    expect(changes[0]).toEqual({ date: MONDAY, meal: 'breakfast', optionId: 'o-yogur' })
  })

  it('salta los días que ya la tienen', () => {
    const chosen: PlanChoice[] = [{ date: MONDAY, meal: 'breakfast', optionId: 'o-yogur' }]
    const week = days([weekDiet()], chosen)
    expect(wholeWeekChanges(week, 'breakfast', YOGUR, MONDAY)).toHaveLength(3)
    expect(wholeWeekReach(week, 'breakfast', YOGUR, MONDAY)).toBe(7)
  })

  it('la del turno de ese día se guarda como null', () => {
    const chosen: PlanChoice[] = [{ date: MONDAY, meal: 'breakfast', optionId: 'o-yogur' }]
    expect(wholeWeekChanges(days([weekDiet()], chosen), 'breakfast', TOSTADA, MONDAY)).toEqual([
      { date: MONDAY, meal: 'breakfast', optionId: null },
      { date: '2026-11-03', meal: 'breakfast', optionId: 'o-tostada' },
      { date: '2026-11-05', meal: 'breakfast', optionId: 'o-tostada' },
      { date: '2026-11-07', meal: 'breakfast', optionId: 'o-tostada' },
    ])
  })
})

describe('«Para toda la semana» con la semana empezada', () => {
  const THURSDAY = '2026-11-05'

  it('solo cambia de hoy en adelante: los días pasados no se tocan', () => {
    const changes = wholeWeekChanges(days([weekDiet()]), 'breakfast', YOGUR, THURSDAY)

    expect(changes.map((change) => change.date)).toEqual(['2026-11-06', '2026-11-08'])
    expect(wholeWeekReach(days([weekDiet()]), 'breakfast', YOGUR, THURSDAY)).toBe(4)
  })

  it('en una semana ya pasada no queda nada que cambiar', () => {
    expect(wholeWeekChanges(days([weekDiet()]), 'breakfast', YOGUR, '2026-11-09')).toEqual([])
    expect(wholeWeekReach(days([weekDiet()]), 'breakfast', YOGUR, '2026-11-09')).toBe(0)
  })
})

describe('«Para toda la semana» con la comida de hoy ya hecha', () => {
  const done = (planned: { date: string }) => planned.date === MONDAY

  it('la deja fuera si le cambiaría la opción', () => {
    const open = wholeWeekOpenDays(days([weekDiet()]), 'breakfast', YOGUR, MONDAY, done)

    expect(open.kept).toBe(true)
    expect(wholeWeekChanges(open.days, 'breakfast', YOGUR, MONDAY).map((change) => change.date)).not.toContain(MONDAY)
    expect(wholeWeekReach(open.days, 'breakfast', YOGUR, MONDAY)).toBe(6)
    expect(wholeWeekMissing(open.days, 'breakfast', YOGUR, MONDAY)).toEqual([])
  })

  it('si ya tenía esa opción sigue contando', () => {
    const open = wholeWeekOpenDays(days([weekDiet()]), 'breakfast', TOSTADA, MONDAY, done)

    expect(open.kept).toBe(false)
    expect(wholeWeekReach(open.days, 'breakfast', TOSTADA, MONDAY)).toBe(7)
  })
})

describe('wholeWeekChanges con almuerzos distintos cada día', () => {
  // Lunes a miércoles ofrecen «Lentejas» (con otro id y mayúsculas distintas); el jueves, no.
  const slots = [1, 2, 3, 4].map((weekday) =>
    slot(`s-${weekday}`, 'lunch', 1, weekday as Weekday, [
      option(`o-arroz-${weekday}`, 'Arroz'),
      option(`o-otra-${weekday}`, weekday === 4 ? 'Pasta' : weekday === 1 ? 'Lentejas' : ' lentejas'),
    ]),
  )
  const week = days([diet('d', MONDAY, slots)])
  const chosen = slots[0].options[1]

  it('usa el id de cada día por nombre y salta los que no la ofrecen', () => {
    expect(wholeWeekChanges(week, 'lunch', chosen, MONDAY)).toEqual([
      { date: '2026-11-02', meal: 'lunch', optionId: 'o-otra-1' },
      { date: '2026-11-03', meal: 'lunch', optionId: 'o-otra-2' },
      { date: '2026-11-04', meal: 'lunch', optionId: 'o-otra-3' },
    ])
    expect(wholeWeekReach(week, 'lunch', chosen, MONDAY)).toBe(3)
  })

  it('dice qué días no la tienen, solo de hoy en adelante', () => {
    expect(wholeWeekMissing(week, 'lunch', chosen, MONDAY)).toEqual(['2026-11-05'])
    expect(wholeWeekMissing(week, 'lunch', chosen, '2026-11-06')).toEqual([])
    // La cena libre del sábado no cuenta como día que falta.
    expect(wholeWeekMissing(days([weekDiet()]), 'dinner', option('o-ens-d', 'Ensalada'), MONDAY)).toEqual([])
  })

  it('no toca las comidas libres ni otras comidas', () => {
    const free = days([weekDiet()])
    const ensalada = option('o-ens-d', 'Ensalada')
    // El sábado la cena es libre.
    expect(wholeWeekReach(free, 'dinner', ensalada, MONDAY)).toBe(6)
    expect(wholeWeekChanges(free, 'snack', ensalada, MONDAY)).toEqual([])
  })
})

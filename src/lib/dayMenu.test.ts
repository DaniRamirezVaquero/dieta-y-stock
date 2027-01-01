import { describe, expect, it } from 'vitest'
import { FOODS, foodItem, makeDiet, option, slot, standardDiet, summary } from '@/test/dayFixtures'
import { buildDayMenu, dietForMeal, dietIdsForDay, firstOption, plannedOption, slotFor } from './dayMenu'
import { diet as planDiet, option as planOption, slot as planSlot } from './planTestKit'

const MONDAY = '2026-11-02'
const SUMMARY = summary('d', '2026-10-26')

const menuOf = (...diets: ReturnType<typeof makeDiet>[]) =>
  buildDayMenu(new Map(diets.map((diet) => [diet.id, diet])), diets, MONDAY)

describe('dietForMeal', () => {
  it('sin dietas vigentes no hay ninguna', () => {
    expect(dietForMeal([], MONDAY, 'lunch')).toBeNull()
    expect(dietForMeal([summary('futura', '2026-11-09')], MONDAY, 'lunch')).toBeNull()
  })

  it('vale la última dieta que ha empezado', () => {
    const diets = [summary('a', '2026-10-05'), summary('b', '2026-10-26')]
    expect(dietForMeal(diets, MONDAY, 'lunch')?.id).toBe('b')
  })

  it('la dieta que empieza ese día en la cena no cubre el desayuno ni el almuerzo', () => {
    const diets = [summary('a', '2026-10-26'), summary('b', MONDAY, { firstMeal: 'dinner' })]
    expect(dietForMeal(diets, MONDAY, 'breakfast')?.id).toBe('a')
    expect(dietForMeal(diets, MONDAY, 'lunch')?.id).toBe('a')
    expect(dietForMeal(diets, MONDAY, 'dinner')?.id).toBe('b')
  })
})

describe('slotFor', () => {
  it('el bloque del día gana a «todos los días»', () => {
    const everyDay = slot('lunch', [option('Cada día', [])])
    const monday = slot('lunch', [option('Lunes', [])], { week: 1, weekday: 1 })
    const diet = makeDiet('d', '2026-10-26', [everyDay, monday])
    expect(slotFor(diet, MONDAY, 'lunch')?.options[0].name).toBe('Lunes')
    expect(slotFor(diet, '2026-11-03', 'lunch')?.options[0].name).toBe('Cada día')
  })

  it('con rotación de 2 semanas elige el bloque de la semana que toca', () => {
    const week1 = slot('lunch', [option('Semana 1', [])], { week: 1, weekday: 1 })
    const week2 = slot('lunch', [option('Semana 2', [])], { week: 2, weekday: 1 })
    const diet = makeDiet('d', '2026-10-26', [week1, week2], { rotationWeeks: 2 })
    expect(slotFor(diet, '2026-10-26', 'lunch')?.options[0].name).toBe('Semana 1')
    expect(slotFor(diet, MONDAY, 'lunch')?.options[0].name).toBe('Semana 2')
  })

  it('sin bloque para esa comida devuelve null', () => {
    expect(slotFor(standardDiet(), MONDAY, 'mid_morning')).toBeNull()
  })
})

describe('buildDayMenu', () => {
  it('sin dietas el menú está vacío', () => {
    expect(buildDayMenu(new Map(), [], MONDAY)).toEqual([])
  })

  it('devuelve las comidas con bloque en orden y con la primera opción', () => {
    const menu = menuOf(standardDiet())
    expect(menu.map((entry) => entry.meal)).toEqual(['breakfast', 'lunch', 'snack', 'dinner'])
    expect(menu[1].option?.name).toBe('Lentejas con pollo')
    expect(menu[1].isFree).toBe(false)
  })

  it('el lunes de cambio de dieta, el almuerzo sale de la anterior y la cena de la nueva', () => {
    const next = makeDiet(
      'd2',
      MONDAY,
      [
        slot('lunch', [option('Nuevo almuerzo', [foodItem(FOODS.huevo, 2)])]),
        slot('dinner', [option('Nueva cena', [foodItem(FOODS.huevo, 2)])]),
      ],
      { firstMeal: 'dinner' },
    )
    const menu = menuOf(standardDiet(), next)
    expect(menu.find((entry) => entry.meal === 'lunch')?.option?.name).toBe('Lentejas con pollo')
    expect(menu.find((entry) => entry.meal === 'dinner')?.option?.name).toBe('Nueva cena')
  })

  it('una comida libre no tiene opción', () => {
    const diet = makeDiet('d', '2026-10-26', [slot('dinner', [option('Cena', [])], { isFree: true })])
    expect(menuOf(diet)).toMatchObject([{ meal: 'dinner', option: null, isFree: true }])
  })

  it('respeta el gancho pickOption', () => {
    const diet = makeDiet('d', '2026-10-26', [slot('lunch', [option('Primera', []), option('Segunda', [])])])
    const menu = buildDayMenu(new Map([[diet.id, diet]]), [diet], MONDAY, (s) => s.options[1])
    expect(menu[0].option?.name).toBe('Segunda')
  })

  it('plannedOption usa la opción elegida ese día y esa comida', () => {
    const lunch = slot('lunch', [option('Primera', []), option('Segunda', [])])
    const choices = [
      { date: MONDAY, meal: 'lunch' as const, optionId: 'o-Segunda' },
      { date: '2026-11-03', meal: 'lunch' as const, optionId: 'o-Primera' },
    ]
    expect(plannedOption(choices, MONDAY)(lunch, SUMMARY)?.name).toBe('Segunda')
  })

  it('plannedOption vuelve a la primera sin elección o si la elegida no es de este bloque', () => {
    const lunch = slot('lunch', [option('Primera', []), option('Segunda', [])])
    expect(plannedOption([], MONDAY)(lunch, SUMMARY)?.name).toBe('Primera')
    expect(plannedOption([{ date: MONDAY, meal: 'lunch', optionId: 'otra' }], MONDAY)(lunch, SUMMARY)?.name).toBe('Primera')
    expect(plannedOption([{ date: MONDAY, meal: 'dinner', optionId: 'o-Segunda' }], MONDAY)(lunch, SUMMARY)?.name).toBe('Primera')
  })

  it('plannedOption: en las comidas ligeras sin elección toca el turno por días desde el inicio de la dieta', () => {
    const breakfast = slot('breakfast', [option('Avena', []), option('Tostadas', [])])
    const names = ['2026-10-26', '2026-10-27', '2026-10-28'].map((date) => plannedOption([], date)(breakfast, SUMMARY)?.name)
    expect(names).toEqual(['Avena', 'Tostadas', 'Avena'])
    const choices = [{ date: '2026-10-27', meal: 'breakfast' as const, optionId: 'o-Avena' }]
    expect(plannedOption(choices, '2026-10-27')(breakfast, SUMMARY)?.name).toBe('Avena')
  })

  it('plannedOption: en un almuerzo con varias marcadas sigue cayendo en la primera', () => {
    const lunch = slot('lunch', [option('Primera', []), option('Segunda', [])])
    expect(plannedOption([], '2026-10-27')(lunch, SUMMARY)?.name).toBe('Primera')
  })

  it('con 14 días y dos desayunos marcados salen 7 de cada uno', () => {
    const breakfast = slot('breakfast', [option('Avena', []), option('Tostadas', [])])
    const dates = Array.from({ length: 14 }, (_, index) => `2026-10-${String(26 + index).padStart(2, '0')}`).map((date) =>
      date > '2026-10-31' ? `2026-11-${String(Number(date.slice(-2)) - 31).padStart(2, '0')}` : date,
    )
    const names = dates.map((date) => plannedOption([], date)(breakfast, SUMMARY)?.name)
    expect(names.filter((name) => name === 'Avena')).toHaveLength(7)
    expect(names.filter((name) => name === 'Tostadas')).toHaveLength(7)
  })

  it('un bloque sin opciones deja la opción en null', () => {
    expect(firstOption(slot('lunch', []), SUMMARY)).toBeNull()
  })

  it('omite la comida si falta el detalle de la dieta', () => {
    expect(buildDayMenu(new Map(), [summary('d1', '2026-10-26')], MONDAY)).toEqual([])
  })
})

describe('dietIdsForDay', () => {
  it('devuelve 2 ids el día de solape y 1 el resto', () => {
    const diets = [summary('a', '2026-10-26'), summary('b', MONDAY, { firstMeal: 'dinner' })]
    expect(dietIdsForDay(diets, MONDAY).sort()).toEqual(['a', 'b'])
    expect(dietIdsForDay(diets, '2026-11-03').sort()).toEqual(['a', 'b']) // la semana de ese día (#453)
    expect(dietIdsForDay(diets, '2026-11-10')).toEqual(['b'])
    expect(dietIdsForDay([], MONDAY)).toEqual([])
  })
})

describe('dietForMeal con dietas del plan', () => {
  const a = planDiet('a', '2026-10-26', [])
  const b = planDiet('b', '2026-11-02', [], { firstMeal: 'dinner' })

  it('el lunes de cambio manda la anterior hasta la primera comida de la nueva', () => {
    expect(dietForMeal([a, b], '2026-11-02', 'lunch')?.id).toBe('a')
    expect(dietForMeal([a, b], '2026-11-02', 'dinner')?.id).toBe('b')
    expect(dietForMeal([a, b], '2026-11-03', 'breakfast')?.id).toBe('b')
  })
  it('no depende del orden de entrada', () => {
    expect(dietForMeal([b, a], '2026-11-03', 'lunch')?.id).toBe('b')
  })
  it('devuelve null antes de que empiece la primera', () => {
    expect(dietForMeal([a, b], '2026-10-25', 'lunch')).toBeNull()
    expect(dietForMeal([], '2026-10-25', 'lunch')).toBeNull()
  })
})

describe('slotFor con rotación', () => {
  const daily = planSlot('daily', 'lunch', null, null, [planOption('o1', 'Diario')])
  const monday = planSlot('monday', 'lunch', 1, 1, [planOption('o2', 'Lunes')])
  const week2 = planSlot('week2', 'lunch', 2, 1, [planOption('o3', 'Semana 2')])
  const two = planDiet('d', '2026-11-02', [daily, monday, week2], { rotationWeeks: 2 })

  it('el bloque del día gana al de todos los días', () => {
    expect(slotFor(two, '2026-11-02', 'lunch')?.id).toBe('monday')
    expect(slotFor(two, '2026-11-03', 'lunch')?.id).toBe('daily')
  })
  it('sigue la rotación', () => {
    expect(slotFor(two, '2026-11-09', 'lunch')?.id).toBe('week2')
  })
  it('sin bloque devuelve null', () => {
    expect(slotFor(two, '2026-11-02', 'dinner')).toBeNull()
  })
})

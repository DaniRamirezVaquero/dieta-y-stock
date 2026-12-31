import { describe, expect, it } from 'vitest'
import { choiceIdFor, relevantDietIds, resolveWeek, weekDates, type PlanRecords } from './planResolve'
import { diet, option, slot, weekDiet } from './planTestKit'

const EMPTY: PlanRecords = { personChoices: [], choices: [], away: [], batches: [] }
const MONDAY = '2026-11-02'

describe('weekDates', () => {
  it('devuelve los siete días desde el lunes', () => {
    const dates = weekDates(MONDAY)
    expect(dates).toHaveLength(7)
    expect(dates[0]).toBe('2026-11-02')
    expect(dates[6]).toBe('2026-11-08')
  })
})

describe('relevantDietIds', () => {
  const diets = [
    diet('old', '2026-09-01', []),
    diet('cur', '2026-10-26', []),
    diet('next', '2026-11-04', []),
    diet('far', '2026-12-01', []),
  ]

  it('toma la última que ya empezó y las que empiezan durante la semana', () => {
    expect(relevantDietIds(diets, MONDAY)).toEqual(['cur', 'next'])
  })
  it('una dieta que empieza el lunes entra junto a la anterior, que aún sirve las primeras comidas', () => {
    expect(relevantDietIds([...diets, diet('mon', MONDAY, [])], MONDAY)).toEqual(['cur', 'mon', 'next'])
  })
  it('sin dietas empezadas solo salen las de la semana', () => {
    expect(relevantDietIds([diet('later', '2026-11-05', [])], MONDAY)).toEqual(['later'])
    expect(relevantDietIds([], MONDAY)).toEqual([])
  })
})

describe('resolveWeek con cambio de dieta el lunes', () => {
  it('el desayuno del lunes lo sirve la dieta anterior si la nueva empieza en el almuerzo', () => {
    const old = diet('old', '2026-10-26', [slot('s-old-bk', 'breakfast', null, null, [option('o-old', 'Antiguo')])])
    const next = diet('new', MONDAY, [slot('s-new-bk', 'breakfast', null, null, [option('o-new', 'Nuevo')])], {
      firstMeal: 'lunch',
    })
    const summaries = [old, next]
    const relevant = relevantDietIds(summaries, MONDAY)
    const loaded = summaries.filter((candidate) => relevant.includes(candidate.id))
    const days = resolveWeek(MONDAY, loaded, EMPTY)
    expect(days[0].meals.map((meal) => meal.option?.name)).toEqual(['Antiguo'])
    expect(days[1].meals.map((meal) => meal.option?.name)).toEqual(['Nuevo'])
  })
})

describe('resolveWeek', () => {
  const weekly = weekDiet()

  it('sin elecciones usa la primera opción', () => {
    const days = resolveWeek(MONDAY, [weekly], EMPTY)
    const breakfast = days[0].meals[0]
    expect(days).toHaveLength(7)
    expect(days[0].weekday).toBe(1)
    expect(breakfast.option?.id).toBe('o-tostada')
    expect(breakfast.isDefault).toBe(true)
    expect(days[0].meals.map((meal) => meal.meal)).toEqual(['breakfast', 'lunch', 'dinner'])
  })
  it('respeta una elección guardada válida', () => {
    const records = { ...EMPTY, personChoices: [], choices: [{ date: MONDAY, meal: 'breakfast' as const, optionId: 'o-yogur' }] }
    const meal = resolveWeek(MONDAY, [weekly], records)[0].meals[0]
    expect(meal.option?.id).toBe('o-yogur')
    expect(meal.isDefault).toBe(false)
  })
  it('ignora una elección de otro bloque', () => {
    const records = { ...EMPTY, personChoices: [], choices: [{ date: MONDAY, meal: 'breakfast' as const, optionId: 'o-curry' }] }
    const meal = resolveWeek(MONDAY, [weekly], records)[0].meals[0]
    expect(meal.option?.id).toBe('o-tostada')
    expect(meal.isDefault).toBe(true)
  })
  it('una elección personal de otro bloque se ignora y una del mismo se ve', () => {
    const meal = (optionId: string) =>
      resolveWeek(MONDAY, [weekly], { ...EMPTY, personChoices: [{ date: MONDAY, meal: 'breakfast', userId: 'ana', optionId }] })[0].meals[0]
    expect(meal('o-curry').personOptions).toEqual({})
    expect(meal('o-yogur').personOptions).toMatchObject({ ana: { id: 'o-yogur' } })
  })
  it('una comida libre no tiene opción', () => {
    const saturday = resolveWeek(MONDAY, [weekly], EMPTY)[5]
    const dinner = saturday.meals.find((meal) => meal.meal === 'dinner')
    expect(dinner?.option).toBeNull()
    expect(dinner?.slot.isFree).toBe(true)
  })
  it('un bloque sin opciones que no es libre tampoco la tiene', () => {
    const odd = diet('odd', MONDAY, [slot('s', 'lunch', null, null, [])])
    expect(resolveWeek(MONDAY, [odd], EMPTY)[0].meals[0].option).toBeNull()
  })
  it('incluye ausencias y tandas', () => {
    const records: PlanRecords = {
      personChoices: [], choices: [],
      away: [
        { date: MONDAY, meal: 'lunch', userId: 'u1' },
        { date: MONDAY, meal: 'lunch', userId: 'u2' },
      ],
      batches: [{ id: 'b1', dishId: 'd-curry', cookOn: MONDAY, meals: [{ date: MONDAY, meal: 'lunch' }] }],
    }
    const lunch = resolveWeek(MONDAY, [weekly], records)[0].meals[1]
    expect(lunch.awayUserIds).toEqual(['u1', 'u2'])
    expect(lunch.batchId).toBe('b1')
  })
  it('marca la comida servida por la dieta anterior el día en que empieza otra', () => {
    const old = diet('old', '2026-10-26', [slot('s-old', 'lunch', null, null, [option('o-old', 'Antiguo')])])
    const next = diet('new', MONDAY, [slot('s-new', 'lunch', null, null, [option('o-new', 'Nuevo')])], {
      firstMeal: 'dinner',
    })
    const days = resolveWeek(MONDAY, [old, next], EMPTY)
    expect(days[0].meals[0].diet.id).toBe('old')
    expect(days[0].meals[0].fromPreviousDiet).toBe(true)
    expect(days[1].meals[0].diet.id).toBe('new')
    expect(days[1].meals[0].fromPreviousDiet).toBe(false)
  })
  it('sin dieta vigente los días quedan vacíos', () => {
    const days = resolveWeek('2026-10-19', [weekly], EMPTY)
    expect(days.every((day) => day.meals.length === 0)).toBe(true)
  })
})

describe('resolveWeek: turno de las comidas ligeras (fase 33)', () => {
  const breakfast = [option('o-a', 'Avena'), option('o-b', 'Tostadas')]
  const rota = diet('r', MONDAY, [slot('s-bk', 'breakfast', null, null, breakfast), slot('s-l', 'lunch', null, null, breakfast.map((o) => ({ ...o, id: `${o.id}-l` })))])
  const names = (days: ReturnType<typeof resolveWeek>) => days.map((day) => day.meals[0].option?.name)

  it('sin elecciones alterna día a día y la del turno es defaultOption', () => {
    const days = resolveWeek(MONDAY, [rota], EMPTY)
    expect(names(days)).toEqual(['Avena', 'Tostadas', 'Avena', 'Tostadas', 'Avena', 'Tostadas', 'Avena'])
    expect(days[1].meals[0]).toMatchObject({ isDefault: true, defaultOption: { id: 'o-b' } })
  })
  it('lo elegido a mano gana y deja el resto igual', () => {
    const records = { ...EMPTY, choices: [{ date: '2026-11-03', meal: 'breakfast' as const, optionId: 'o-a' }] }
    const days = resolveWeek(MONDAY, [rota], records)
    expect(names(days)).toEqual(['Avena', 'Avena', 'Avena', 'Tostadas', 'Avena', 'Tostadas', 'Avena'])
    expect(days[1].meals[0]).toMatchObject({ isDefault: false, defaultOption: { id: 'o-b' }, option: { id: 'o-a' } })
  })
  it('el almuerzo con varias marcadas sigue en la primera', () => {
    const lunches = resolveWeek(MONDAY, [rota], EMPTY).map((day) => day.meals[1].option?.id)
    expect(new Set(lunches)).toEqual(new Set(['o-a-l']))
  })
  it('la opción personal solo cuenta si difiere de la de la casa ese día', () => {
    const tuesday = (userId: string, optionId: string): PlanRecords => ({
      ...EMPTY,
      personChoices: [{ date: '2026-11-03', meal: 'breakfast', userId, optionId }],
    })
    expect(resolveWeek(MONDAY, [rota], tuesday('ana', 'o-a'))[1].meals[0].personOptions).toMatchObject({ ana: { id: 'o-a' } })
    expect(resolveWeek(MONDAY, [rota], tuesday('ana', 'o-b'))[1].meals[0].personOptions).toEqual({})
  })
})

describe('choiceIdFor', () => {
  it('la del turno se guarda como ausencia de elección', () => {
    const meal = { defaultOption: option('o-b', 'B') }
    expect(choiceIdFor(meal, 'o-b')).toBeNull()
    expect(choiceIdFor(meal, 'o-a')).toBe('o-a')
    expect(choiceIdFor({ defaultOption: null }, 'o-a')).toBe('o-a')
  })
})

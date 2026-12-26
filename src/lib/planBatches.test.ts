import { describe, expect, it } from 'vitest'
import {
  batchMealsBrokenBy,
  batchSummary,
  cookDayOptions,
  cookDaysFor,
  mealServings,
  proposeBatches,
  splitServings,
  storageForServing,
} from './planBatches'
import { optionHasDish, resolveWeek, type CookingBatch, type PlanRecords } from './planResolve'
import { CURRY, DISHES, diet, ENSALADA, option, slot, weekDiet } from './planTestKit'

const MONDAY = '2026-11-02'
const EMPTY: PlanRecords = { personChoices: [], choices: [], away: [], batches: [] }
const week = (records: PlanRecords = EMPTY) => resolveWeek(MONDAY, [weekDiet()], records)

describe('optionHasDish / mealServings', () => {
  it('reconoce el plato en la opción', () => {
    expect(optionHasDish(option('o', 'x', [CURRY.id]), CURRY.id)).toBe(true)
    expect(optionHasDish(option('o', 'x'), CURRY.id)).toBe(false)
    expect(optionHasDish(null, CURRY.id)).toBe(false)
  })
  it('descuenta a los que están fuera sin bajar de cero', () => {
    const meal = week({ ...EMPTY, away: [{ date: MONDAY, meal: 'lunch', userId: 'u1' }] })[0].meals[1]
    expect(mealServings(meal, 2)).toBe(1)
    expect(mealServings(meal, 0)).toBe(0)
  })
})

describe('proposeBatches', () => {
  it('propone el plato apto repetido, cocinando el día de la primera comida', () => {
    const proposals = proposeBatches(week(), DISHES, 2, '2026-01-01')
    expect(proposals).toHaveLength(1)
    expect(proposals[0].dish.id).toBe(CURRY.id)
    expect(proposals[0].meals).toHaveLength(13)
    expect(proposals[0].cookOn).toBe(MONDAY)
  })
  it('excluye comidas ya en tanda o sin raciones', () => {
    const records: PlanRecords = {
      personChoices: [], choices: [],
      away: [
        { date: '2026-11-03', meal: 'lunch', userId: 'u1' },
        { date: '2026-11-03', meal: 'lunch', userId: 'u2' },
      ],
      batches: [{ id: 'b', dishId: CURRY.id, cookOn: MONDAY, meals: [{ date: MONDAY, meal: 'lunch' }] }],
    }
    const meals = proposeBatches(week(records), DISHES, 2, '2026-01-01')[0].meals
    expect(meals).toHaveLength(11)
    expect(meals.some((meal) => meal.date === MONDAY && meal.meal === 'lunch')).toBe(false)
    expect(meals.some((meal) => meal.date === '2026-11-03' && meal.meal === 'lunch')).toBe(false)
  })
  it('no propone un plato que no es apto ni uno con menos de dos comidas', () => {
    const everythingSalad: PlanRecords = {
      personChoices: [], choices: [
        ...['02', '03', '04', '05', '06', '07', '08'].map((day) => ({
          date: `2026-11-${day}`,
          meal: 'lunch' as const,
          optionId: 'o-ensalada',
        })),
        ...['03', '04', '05', '06', '07'].map((day) => ({
          date: `2026-11-${day}`,
          meal: 'dinner' as const,
          optionId: 'o-ens-d',
        })),
      ],
      away: [],
      batches: [],
    }
    // Queda el curry solo en la cena del lunes y la del domingo: 2 comidas → propuesta; con una más fuera, ninguna.
    expect(proposeBatches(week(everythingSalad), DISHES, 2, '2026-01-01')[0].meals).toHaveLength(2)
    const oneLess = {
      ...everythingSalad,
      personChoices: [], choices: [...everythingSalad.choices, { date: '2026-11-08', meal: 'dinner' as const, optionId: 'o-ens-d' }],
    }
    expect(proposeBatches(week(oneLess), DISHES, 2, '2026-01-01')).toEqual([])
    expect(proposeBatches(week(), new Map([[ENSALADA.id, ENSALADA]]), 2, '2026-01-01')).toEqual([])
  })
  it('cuenta una vez un plato repetido dentro de la misma opción', () => {
    const doubled = weekDiet()
    doubled.slots[1].options[0] = option('o-curry', 'Doble curry', [CURRY.id, CURRY.id])
    const days = resolveWeek(MONDAY, [doubled], EMPTY)
    expect(proposeBatches(days, DISHES, 2, '2026-01-01')[0].meals).toHaveLength(13)
  })
  it('ignora los elementos que no son platos', () => {
    const diet = weekDiet()
    diet.slots[1].options[0] = {
      ...option('o-curry', 'Curry', [CURRY.id]),
      items: [
        { id: 'f', dishId: null, foodId: 'food', name: 'Arroz', amount: 1, unitName: null, unitGrams: null },
        ...option('o-curry', 'Curry', [CURRY.id]).items,
      ],
    }
    expect(proposeBatches(resolveWeek(MONDAY, [diet], EMPTY), DISHES, 2, '2026-01-01')[0].meals).toHaveLength(13)
  })
  it('ordena varias propuestas por el día de la primera comida', () => {
    const sopa = { id: 'd-sopa', name: 'Sopa', batchFriendly: true, fridgeDays: 3 }
    const diet = weekDiet()
    diet.slots[0] = slot('s-bk-tue', 'breakfast', 1, 2, [option('o-sopa-1', 'Sopa', [sopa.id])])
    diet.slots.push(slot('s-bk-wed', 'breakfast', 1, 3, [option('o-sopa-2', 'Sopa', [sopa.id])]))
    const days = resolveWeek(MONDAY, [diet], EMPTY)
    const proposals = proposeBatches(days, new Map([...DISHES, [sopa.id, sopa]]), 2, '2026-01-01')
    expect(proposals.map((proposal) => proposal.dish.id)).toEqual([CURRY.id, sopa.id])
    expect(proposals[1].cookOn).toBe('2026-11-03')
  })
  it('con el mismo día de comienzo ordena por nombre', () => {
    const sopa = { id: 'd-sopa', name: 'Sopa', batchFriendly: true, fridgeDays: 3 }
    const diet = weekDiet()
    diet.slots[1].options[0] = option('o-curry', 'Mixta', [CURRY.id, sopa.id])
    const days = resolveWeek(MONDAY, [diet], EMPTY)
    const proposals = proposeBatches(days, new Map([...DISHES, [sopa.id, sopa]]), 2, '2026-01-01')
    expect(proposals.map((proposal) => proposal.dish.id)).toEqual([CURRY.id, sopa.id])
  })
})

describe('storageForServing', () => {
  it('con 3 días de nevera, cocinar el lunes para el jueves ya es congelador', () => {
    expect(storageForServing(MONDAY, MONDAY, 3)).toBe('fresh')
    expect(storageForServing(MONDAY, '2026-11-04', 3)).toBe('fridge')
    expect(storageForServing(MONDAY, '2026-11-05', 3)).toBe('freezer')
  })
})

describe('batchSummary', () => {
  const batch: CookingBatch = {
    id: 'b1',
    dishId: CURRY.id,
    cookOn: '2026-11-03',
    meals: [
      { date: '2026-11-03', meal: 'lunch' },
      { date: '2026-11-04', meal: 'dinner' },
      { date: '2026-11-07', meal: 'lunch' },
      { date: '2026-11-08', meal: 'dinner' },
    ],
  }
  const records: PlanRecords = { personChoices: [], choices: [], away: [], batches: [batch] }

  it('reparte las raciones entre recién hechas, nevera y congelador', () => {
    const summary = batchSummary(batch, week(records), CURRY, 2)
    expect(summary.fresh).toBe(2)
    expect(summary.fridge).toBe(2)
    expect(summary.freezer).toBe(4)
    expect(summary.servings).toBe(8)
    expect(summary.isStale).toBe(false)
  })
  it('un fuera baja las raciones', () => {
    const withAway = { ...records, away: [{ date: '2026-11-04', meal: 'dinner' as const, userId: 'u1' }] }
    expect(batchSummary(batch, week(withAway), CURRY, 2).servings).toBe(7)
  })
  it('queda obsoleta si las comidas ya no llevan el plato', () => {
    const changed = {
      ...records,
      personChoices: [], choices: batch.meals.map((meal) => ({ ...meal, optionId: meal.meal === 'lunch' ? 'o-ensalada' : 'o-ens-d' })),
    }
    const summary = batchSummary(batch, week(changed), CURRY, 2)
    expect(summary.validMeals).toHaveLength(0)
    expect(summary.isStale).toBe(true)
  })
  it('una tanda con una sola comida en esta semana (el resto cae en otra) no está obsoleta', () => {
    const crossing: CookingBatch = { ...batch, meals: [batch.meals[0]] }
    const changed = {
      personChoices: [], choices: [{ date: '2026-11-03', meal: 'lunch' as const, optionId: 'o-ensalada' }],
      away: [],
      batches: [crossing],
    }
    expect(batchSummary(crossing, week(changed), CURRY, 2).isStale).toBe(false)
  })
})

describe('cookDayOptions', () => {
  it('ofrece desde dos días antes hasta el mismo día', () => {
    expect(cookDayOptions('2026-11-04', '2026-01-01')).toEqual(['2026-11-02', '2026-11-03', '2026-11-04'])
  })
})

describe('cookDaysFor', () => {
  const meal = (date: string) => ({ date, meal: 'lunch' as const })

  it('parte de la primera comida marcada, no de la primera de la propuesta', () => {
    const chosen = [meal('2026-11-05'), meal('2026-11-06')]
    expect(cookDaysFor(chosen, '2026-11-05', '2026-01-01')).toEqual({
      options: ['2026-11-03', '2026-11-04', '2026-11-05'],
      cookOn: '2026-11-05',
    })
  })
  it('conserva el día elegido si sigue siendo válido', () => {
    expect(cookDaysFor([meal('2026-11-05'), meal('2026-11-06')], '2026-11-04', '2026-01-01').cookOn).toBe('2026-11-04')
  })
  it('si el día elegido queda fuera, pasa al primer día válido', () => {
    const result = cookDaysFor([meal('2026-11-05'), meal('2026-11-06')], '2026-11-02', '2026-01-01')
    expect(result.options).not.toContain('2026-11-02')
    expect(result.cookOn).toBe('2026-11-03')
  })
  it('no depende del orden de las comidas', () => {
    expect(cookDaysFor([meal('2026-11-06'), meal('2026-11-05')], '2026-11-05', '2026-01-01').options[2]).toBe('2026-11-05')
  })
  it('sin comidas marcadas no hay días', () => {
    expect(cookDaysFor([], '2026-11-02', '2026-01-01')).toEqual({ options: [], cookOn: '2026-11-02' })
  })
})

describe('batchMealsBrokenBy con turno (fase 33)', () => {
  it('volver al turno usa la opción que toca ese día, no la primera', () => {
    const rota = diet('r', MONDAY, [
      slot('s-bk', 'breakfast', null, null, [option('o-a', 'A', [CURRY.id]), option('o-b', 'B')]),
    ])
    const batch: CookingBatch = { id: 'b9', dishId: CURRY.id, cookOn: MONDAY, meals: [{ date: '2026-11-03', meal: 'breakfast' }] }
    const days = resolveWeek(MONDAY, [rota], { ...EMPTY, choices: [{ date: '2026-11-03', meal: 'breakfast', optionId: 'o-a' }], batches: [batch] })
    // El martes toca B (sin el plato): volver al turno saca la comida de la tanda.
    expect(batchMealsBrokenBy(days, [batch], [{ date: '2026-11-03', meal: 'breakfast', optionId: null }])).toEqual([
      { date: '2026-11-03', meal: 'breakfast' },
    ])
  })
})

describe('batchMealsBrokenBy', () => {
  const batch: CookingBatch = {
    id: 'b1',
    dishId: CURRY.id,
    cookOn: MONDAY,
    meals: [
      { date: MONDAY, meal: 'lunch' },
      { date: '2026-11-03', meal: 'lunch' },
    ],
  }
  const days = week({ ...EMPTY, batches: [batch] })

  it('devuelve la comida que deja de llevar el plato', () => {
    expect(batchMealsBrokenBy(days, [batch], [{ date: MONDAY, meal: 'lunch', optionId: 'o-ensalada' }])).toEqual([
      { date: MONDAY, meal: 'lunch' },
    ])
  })
  it('volver a la primera opción no rompe si esa lleva el plato', () => {
    expect(batchMealsBrokenBy(days, [batch], [{ date: MONDAY, meal: 'lunch', optionId: null }])).toEqual([])
  })
  it('elegir otra opción con el plato no rompe nada', () => {
    expect(batchMealsBrokenBy(days, [batch], [{ date: MONDAY, meal: 'lunch', optionId: 'o-curry' }])).toEqual([])
  })
  it('ignora comidas sin tanda o inexistentes', () => {
    const changes = [
      { date: MONDAY, meal: 'dinner' as const, optionId: 'o-ens-d' },
      { date: '2030-01-01', meal: 'lunch' as const, optionId: 'x' },
    ]
    expect(batchMealsBrokenBy(days, [batch], changes)).toEqual([])
  })
  it('una opción desconocida cuenta como que ya no lleva el plato', () => {
    expect(batchMealsBrokenBy(days, [batch], [{ date: MONDAY, meal: 'lunch', optionId: 'nope' }])).toHaveLength(1)
  })
  it('volver a la primera opción sin el plato de la tanda la rompe', () => {
    const saladBatch: CookingBatch = { ...batch, dishId: ENSALADA.id }
    const saladDays = week({ ...EMPTY, batches: [saladBatch] })
    expect(batchMealsBrokenBy(saladDays, [saladBatch], [{ date: MONDAY, meal: 'lunch', optionId: null }])).toHaveLength(1)
  })
})

describe('splitServings', () => {
  it('reparte las raciones de unas comidas sueltas', () => {
    const meals = week().flatMap((day) => day.meals).filter((meal) => meal.meal === 'lunch')
    const split = splitServings(meals, '2026-11-02', 3, 2)
    expect(split).toEqual({ servings: 14, fresh: 2, fridge: 4, freezer: 8 })
  })
})

describe('lo que ya pasó', () => {
  it('no se propone ni se cocina', () => {
    const all = proposeBatches(week(), DISHES, 2, '2026-01-01')[0].meals
    const last = all[all.length - 1].date

    expect(proposeBatches(week(), DISHES, 2, last).flatMap((item) => item.meals).every((meal) => meal.date >= last)).toBe(true)
    expect(cookDayOptions('2026-11-04', '2026-11-03')).toEqual(['2026-11-03', '2026-11-04'])
  })
})

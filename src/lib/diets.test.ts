import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc, markPlanChanged } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), markPlanChanged: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))
vi.mock('@/lib/scheduleSignal', () => ({ markPlanChanged }))

import {
  copyDietDays,
  deleteDiet,
  dietTimeline,
  fetchDiet,
  fetchDiets,
  fetchLatestDrink,
  setDietChoices,
  formatItem,
  importDiet,
  rotationWeekOn,
  setDietWeek,
  weekShiftAt,
  type DietItem,
  type DietSummary,
} from './diets'

function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'not', 'order', 'limit', 'delete', 'maybeSingle']) chain[method] = vi.fn(() => chain)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}

const summary = (id: string, startsOn: string, rotationWeeks: 1 | 2 | 3 | 4 = 2): DietSummary => ({
  id,
  name: `Dieta ${id}`,
  startsOn,
  firstMeal: 'breakfast',
  rotationWeeks,
  weekShifts: [],
})

const option = (id: string, position: number, items: unknown[]) => ({
  id,
  position,
  name: `Opción ${id}`,
  description: null,
  selected: true,
  is_own: false,
  diet_option_items: items,
})
const itemRow = (id: string, position: number, over: Record<string, unknown> = {}) => ({
  id,
  position,
  amount: null,
  dish_id: null,
  food_id: 'f1',
  dishes: null,
  foods: { name: 'Tomate' },
  food_units: null,
  alt_group: null,
  selected: true,
  ...over,
})
const slotRow = (id: string, meal: string, week: number | null, weekday: number | null, options: unknown[] = []) => ({
  id,
  meal,
  week,
  weekday,
  is_free: options.length === 0,
  diet_options: options,
})
const dietRow = {
  id: 'd1',
  name: 'Mi dieta',
  starts_on: '2026-11-02',
  first_meal: 'dinner',
  rotation_weeks: 2,
  diet_week_shifts: [],
  breakfast_coffee_food_id: null,
  breakfast_milk_food_id: null,
  breakfast_milk_g: 150,
  breakfast_drink_chosen: false,
  coffee: null,
  milk: null,
  diet_slots: [
    slotRow('s-dinner', 'dinner', 1, 6),
    slotRow('s-lunch-2', 'lunch', 2, 1, [option('o', 0, [])]),
    slotRow('s-lunch-1b', 'lunch', 1, 2, [option('o', 0, [])]),
    slotRow('s-lunch-1a', 'lunch', 1, 1, [
      option('o2', 1, [itemRow('i2', 1), itemRow('i1', 0, { dish_id: 'p1', food_id: null, dishes: { name: 'Lentejas' }, foods: null })]),
      option('o1', 0, [itemRow('i3', 0, { amount: 2, food_units: { name: 'tostada', grams: 30 } })]),
    ]),
    slotRow('s-breakfast', 'breakfast', null, null, [option('o', 0, [])]),
  ],
}

beforeEach(() => {
  from.mockReset()
  rpc.mockReset()
  markPlanChanged.mockReset()
})

describe('capa de datos', () => {
  it('fetchDiets mapea las filas y devuelve el error', async () => {
    from.mockReturnValue(queryChain({ data: [{ id: 'd1', name: 'A', starts_on: '2026-11-02', first_meal: 'breakfast', rotation_weeks: 1, diet_week_shifts: [] }], error: null }))
    expect((await fetchDiets('h1')).data).toEqual([{ id: 'd1', name: 'A', startsOn: '2026-11-02', firstMeal: 'breakfast', rotationWeeks: 1, weekShifts: [] }])
    from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
    expect((await fetchDiets('h1')).error?.message).toBe('boom')
  })

  it('fetchDiet ordena bloques, opciones y elementos sin tocar la fila', async () => {
    const copy = structuredClone(dietRow)
    from.mockReturnValue(queryChain({ data: dietRow, error: null }))
    const diet = (await fetchDiet('d1')).data
    expect(diet?.slots.map((slot) => slot.id)).toEqual(['s-breakfast', 's-lunch-1a', 's-lunch-1b', 's-lunch-2', 's-dinner'])
    const lunch = diet?.slots[1]
    expect(lunch?.options.map((item) => item.id)).toEqual(['o1', 'o2'])
    expect(lunch?.options[1].items.map((item) => item.id)).toEqual(['i1', 'i2'])
    expect(lunch?.options[1].items[0]).toMatchObject({ dishId: 'p1', name: 'Lentejas' })
    expect(lunch?.options[0].items[0]).toMatchObject({ unitName: 'tostada', unitGrams: 30, amount: 2 })
    expect(diet?.slots[4].isFree).toBe(true)
    expect(dietRow).toEqual(copy)
  })

  it('fetchDiet distingue la propia de la casa de la archivada y no marca las importadas', async () => {
    const row = {
      ...dietRow,
      diet_slots: [
        {
          id: 's1',
          meal: 'breakfast',
          week: null,
          weekday: null,
          is_free: false,
          diet_options: [
            { ...option('nutri', 0, []), is_own: false, own_option_id: null },
            { ...option('casa', 1, []), is_own: true, own_option_id: 'own-1' },
            { ...option('archivada', 2, []), is_own: true, own_option_id: null, selected: false },
          ],
        },
      ],
    }
    from.mockReturnValue(queryChain({ data: row, error: null }))

    const slot = (await fetchDiet('d1')).data?.slots[0]

    expect(slot?.allOptions.find((o) => o.id === 'nutri')).not.toHaveProperty('ownOptionId')
    expect(slot?.allOptions.find((o) => o.id === 'nutri')).not.toHaveProperty('archived')
    expect(slot?.allOptions.find((o) => o.id === 'casa')).toMatchObject({ own: true, ownOptionId: 'own-1' })
    expect(slot?.allOptions.find((o) => o.id === 'casa')).not.toHaveProperty('archived')
    expect(slot?.allOptions.find((o) => o.id === 'archivada')).toMatchObject({ own: true, archived: true })
    expect(slot?.options.map((o) => o.id)).toEqual(['nutri', 'casa'])
  })

  it('fetchDiet devuelve null o el error', async () => {
    from.mockReturnValue(queryChain({ data: null, error: null }))
    expect((await fetchDiet('x')).data).toBeNull()
    from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
    expect((await fetchDiet('x')).error?.message).toBe('boom')
  })

  it('deleteDiet comprueba que existía y traduce errores', async () => {
    from.mockReturnValue(queryChain({ data: [{ id: 'd1' }], error: null }))
    expect((await deleteDiet('d1')).error).toBeNull()
    from.mockReturnValue(queryChain({ data: [], error: null }))
    expect((await deleteDiet('d1')).error?.message).toContain('Ya no existe')
    from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
    expect((await deleteDiet('d1')).error?.message).toContain('No se ha podido borrar')
  })

  it('fetchDiets ordena los cambios de semana, tolera null y descarta semanas fuera de rango', async () => {
    const row = { id: 'd1', name: 'A', starts_on: '2026-11-02', first_meal: 'breakfast', rotation_weeks: 2 }
    from.mockReturnValue(
      queryChain({
        data: [
          { ...row, diet_week_shifts: [{ from_monday: '2026-11-23', week: 2 }, { from_monday: '2026-11-16', week: 7 }, { from_monday: '2026-11-09', week: 1 }] },
          { ...row, id: 'd2', diet_week_shifts: null },
        ],
        error: null,
      }),
    )
    const diets = (await fetchDiets('h1')).data
    expect(diets?.[0].weekShifts).toEqual([
      { fromMonday: '2026-11-09', week: 1 },
      { fromMonday: '2026-11-23', week: 2 },
    ])
    expect(diets?.[1].weekShifts).toEqual([])
  })

  it('setDietWeek llama a la RPC, avisa al plan y traduce errores', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    expect(await setDietWeek('h1', 'd1', '2026-11-09', 1)).toEqual({ data: null, error: null })
    expect(rpc).toHaveBeenCalledWith('set_diet_week', { hid: 'h1', diet: 'd1', from_monday: '2026-11-09', week: 1 })
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
    await setDietWeek('h1', 'd1', '2026-11-09', null)
    expect(rpc).toHaveBeenLastCalledWith('set_diet_week', { hid: 'h1', diet: 'd1', from_monday: '2026-11-09', week: null })

    markPlanChanged.mockReset()
    rpc.mockResolvedValue({ data: null, error: { message: 'invalid_week' } })
    expect((await setDietWeek('h1', 'd1', '2026-11-09', 2)).error?.message).toContain('Esa semana no vale')
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    expect((await setDietWeek('h1', 'd1', '2026-11-09', 2)).error?.message).toBe('No se ha podido guardar. Inténtalo de nuevo.')
    expect(markPlanChanged).not.toHaveBeenCalled()
  })

  it('importDiet llama a la RPC y traduce errores', async () => {
    rpc.mockResolvedValue({ data: 'new-id', error: null })
    expect(await importDiet('h1', { a: 1 })).toEqual({ data: 'new-id', error: null })
    expect(rpc).toHaveBeenCalledWith('import_diet', { hid: 'h1', payload: { a: 1 } })
    rpc.mockResolvedValue({ data: null, error: { message: 'duplicate "diets_household_start_key"' } })
    expect((await importDiet('h1', {})).error?.message).toContain('empieza ese día')
    rpc.mockResolvedValue({ data: null, error: { code: '23503', message: 'constraint "diet_option_items_dish_fkey"' } })
    const stale = (await importDiet('h1', {})).error?.message
    expect(stale).toContain('ya no existe en tu catálogo')
    expect(stale).not.toContain('Borra')
  })
})

describe('dietTimeline', () => {
  it('sin dietas no hay línea de tiempo', () => {
    expect(dietTimeline([], '2026-11-10')).toEqual([])
  })

  it('una sola dieta es la vigente si ya empezó, o próxima si no', () => {
    expect(dietTimeline([summary('a', '2026-11-02')], '2026-11-10')).toMatchObject([{ status: 'current', endsOn: null }])
    expect(dietTimeline([summary('a', '2026-11-16')], '2026-11-10')).toMatchObject([{ status: 'upcoming' }])
  })

  it('ordena próximas, vigente y anteriores, con el fin de cada una', () => {
    const diets = [summary('old', '2026-10-05'), summary('cur', '2026-10-19'), summary('next', '2026-11-16')]
    const copy = structuredClone(diets)
    const timeline = dietTimeline(diets, '2026-11-02')
    expect(timeline.map((entry) => [entry.diet.id, entry.status, entry.endsOn])).toEqual([
      ['next', 'upcoming', null],
      ['cur', 'current', '2026-11-15'],
      ['old', 'past', '2026-10-18'],
    ])
    expect(diets).toEqual(copy)
  })
})

describe('rotationWeekOn', () => {
  const diet = summary('a', '2026-11-04', 2)
  it('cuenta semanas desde el lunes de la semana de inicio', () => {
    expect(rotationWeekOn(diet, '2026-11-08')).toBe(1)
    expect(rotationWeekOn(diet, '2026-11-09')).toBe(2)
    expect(rotationWeekOn(diet, '2026-11-16')).toBe(1)
  })
  it('con 3 semanas alterna 1, 2, 3 y vuelve a 1', () => {
    const three = summary('c', '2026-11-04', 3)
    expect(['2026-11-08', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30'].map((day) => rotationWeekOn(three, day))).toEqual([
      1, 2, 3, 1, 2,
    ])
  })
  it('con 4 semanas da la cuarta antes de volver a empezar', () => {
    const four = summary('d', '2026-11-04', 4)
    expect(['2026-11-16', '2026-11-23', '2026-11-30'].map((day) => rotationWeekOn(four, day))).toEqual([3, 4, 1])
  })
  it('antes del inicio y con una semana, siempre 1', () => {
    expect(rotationWeekOn(diet, '2026-10-01')).toBe(1)
    expect(rotationWeekOn(summary('b', '2026-11-04', 1), '2026-11-30')).toBe(1)
  })
})

describe('rotationWeekOn con cambios de semana', () => {
  const withShifts = (startsOn: string, weeks: 1 | 2 | 3 | 4, weekShifts: DietSummary['weekShifts']): DietSummary => ({
    ...summary('s', startsOn, weeks),
    weekShifts,
  })
  const weeksOn = (diet: DietSummary, days: string[]) => days.map((day) => rotationWeekOn(diet, day))

  it('caso de noviembre: empieza el 2, vuelve el 9 por la semana 1', () => {
    const diet = withShifts('2026-11-02', 2, [{ fromMonday: '2026-11-09', week: 1 }])
    expect(weeksOn(diet, ['2026-11-08', '2026-11-09', '2026-11-15', '2026-11-16', '2026-11-23'])).toEqual([1, 1, 1, 2, 1])
  })
  it('manda el último cambio que ya ha empezado; antes del primero, starts_on', () => {
    const diet = withShifts('2026-11-02', 2, [
      { fromMonday: '2026-11-09', week: 1 },
      { fromMonday: '2026-11-23', week: 2 },
    ])
    expect(weeksOn(diet, ['2026-11-04', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30'])).toEqual([1, 1, 2, 2, 1])
  })
  it('un cambio futuro no afecta', () => {
    const diet = withShifts('2026-11-02', 2, [{ fromMonday: '2026-11-30', week: 1 }])
    expect(weeksOn(diet, ['2026-11-09', '2026-11-16', '2026-11-29'])).toEqual([2, 1, 2])
  })
  it('el domingo usa el lunes de su semana', () => {
    const diet = withShifts('2026-11-02', 2, [{ fromMonday: '2026-11-09', week: 2 }])
    expect(rotationWeekOn(diet, '2026-11-15')).toBe(2)
    expect(rotationWeekOn(diet, '2026-11-08')).toBe(1)
  })
  it('con 4 semanas sigue el orden desde el cambio: 3, 4, 1', () => {
    const diet = withShifts('2026-11-02', 4, [{ fromMonday: '2026-11-09', week: 3 }])
    expect(weeksOn(diet, ['2026-11-09', '2026-11-16', '2026-11-23'])).toEqual([3, 4, 1])
  })
  it('con una semana, siempre 1', () => {
    expect(rotationWeekOn(withShifts('2026-11-02', 1, [{ fromMonday: '2026-11-09', week: 1 }]), '2026-11-30')).toBe(1)
  })
})

describe('weekShiftAt', () => {
  const diet = { weekShifts: [{ fromMonday: '2026-11-09', week: 1 as const }] }
  it('solo encuentra el cambio del lunes exacto', () => {
    expect(weekShiftAt(diet, '2026-11-09')).toEqual({ fromMonday: '2026-11-09', week: 1 })
    expect(weekShiftAt(diet, '2026-11-16')).toBeNull()
  })
})

describe('formatItem', () => {
  const base: DietItem = { id: 'i', dishId: null, foodId: 'f', name: 'Pan integral', amount: null, unitName: null, unitGrams: null }
  it('formatea platos, a gusto, unidades y gramos', () => {
    expect(formatItem({ ...base, dishId: 'p', foodId: null, name: 'Lentejas' })).toBe('Lentejas')
    expect(formatItem({ ...base, name: 'Tomate' })).toBe('Tomate · a gusto')
    expect(formatItem({ ...base, amount: 1, unitName: 'tostada' })).toBe('Pan integral · 1 tostada')
    expect(formatItem({ ...base, name: 'Pavo', amount: 40 })).toBe('Pavo · 40 g')
    expect(formatItem({ ...base, amount: 1.5, unitName: 'ud' })).toBe('Pan integral · 1,5 ud')
  })
})

describe('opciones marcadas y café con leche', () => {
  const row = {
    ...dietRow,
    breakfast_coffee_food_id: 'f-cafe',
    breakfast_milk_food_id: 'f-leche',
    breakfast_milk_g: 200,
    coffee: { name: 'Café' },
    milk: { name: 'Leche Omega 3' },
    diet_slots: [
      slotRow('s-breakfast', 'breakfast', null, null, [
        option('o1', 0, [
          itemRow('integral', 0, { alt_group: 1, selected: false }),
          itemRow('centeno', 1, { alt_group: 1 }),
        ]),
        { ...option('o2', 1, []), selected: false },
      ]),
    ],
  }

  it('fetchDiet entrega lo que se come: las marcadas, el elegido de cada «o» y la bebida', async () => {
    from.mockReturnValue(queryChain({ data: row, error: null }))
    const diet = (await fetchDiet('d1')).data
    const [breakfast] = diet?.slots ?? []
    expect(breakfast.options.map((item) => item.id)).toEqual(['o1'])
    expect(breakfast.allOptions.map((item) => item.id)).toEqual(['o1', 'o2'])
    expect(breakfast.options[0].items.map((item) => item.id)).toEqual(['centeno', 'drink-coffee:o1', 'drink-milk:o1'])
    expect(breakfast.options[0].items[2]).toMatchObject({ name: 'Leche Omega 3', amount: 200 })
    expect(breakfast.options[0].itemGroups[0].selectedId).toBe('centeno')
    expect(diet?.breakfastDrink).toEqual({
      coffeeFoodId: 'f-cafe',
      coffeeName: 'Café',
      milkFoodId: 'f-leche',
      milkName: 'Leche Omega 3',
      milkGrams: 200,
      chosen: false,
    })
  })

  it('setDietChoices llama a la RPC con la bebida en snake_case y avisa al plan', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    const options = [{ id: 'o1', selected: true }]
    const input = { options, items: [], drink: { coffeeFoodId: null, milkFoodId: 'f1', milkGrams: 150 } }
    expect(await setDietChoices('h1', 'd1', input)).toEqual({ data: null, error: null })
    expect(rpc).toHaveBeenCalledWith('set_diet_choices', {
      hid: 'h1',
      diet: 'd1',
      options,
      items: [],
      drink: { coffee_food_id: null, milk_food_id: 'f1', milk_g: 150 },
    })
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
    await setDietChoices('h1', 'd1', { options, items: [], drink: null })
    expect(rpc).toHaveBeenLastCalledWith('set_diet_choices', expect.objectContaining({ drink: null }))
  })

  it('setDietChoices traduce el rechazo y no avisa al plan', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'invalid_selection' } })
    const result = await setDietChoices('h1', 'd1', { options: [], items: [], drink: null })
    expect(result.error?.message).toContain('al menos una opción')
    expect(markPlanChanged).not.toHaveBeenCalled()
  })

  it('fetchLatestDrink pide la última dieta con la bebida elegida, aunque sea sin café ni leche', async () => {
    const row = { breakfast_coffee_food_id: null, breakfast_milk_food_id: null, breakfast_milk_g: 150 }
    const chain = queryChain({ data: row, error: null })
    from.mockReturnValue(chain)

    expect((await fetchLatestDrink('h1')).data).toEqual({ coffeeFoodId: null, milkFoodId: null, milkGrams: 150 })
    expect(chain.eq).toHaveBeenCalledWith('breakfast_drink_chosen', true)
    expect(chain.not).not.toHaveBeenCalled()
  })

  it('fetchLatestDrink devuelve la última leche, null si no hay y el error', async () => {
    const drinkRow = { breakfast_coffee_food_id: null, breakfast_milk_food_id: 'f1', breakfast_milk_g: 120 }
    from.mockReturnValue(queryChain({ data: drinkRow, error: null }))
    expect((await fetchLatestDrink('h1')).data).toEqual({ coffeeFoodId: null, milkFoodId: 'f1', milkGrams: 120 })
    from.mockReturnValue(queryChain({ data: null, error: null }))
    expect(await fetchLatestDrink('h1')).toEqual({ data: null, error: null })
    from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
    expect((await fetchLatestDrink('h1')).error?.message).toBe('boom')
  })
})

describe('copyDietDays', () => {
  const copy = { meal: 'lunch', fromWeek: 1, fromWeekday: 6, toWeek: 2, toWeekday: 7 } as const

  beforeEach(() => {
    rpc.mockReset()
    markPlanChanged.mockReset()
  })

  it('manda las copias en snake_case y avisa de que el plan cambió', async () => {
    rpc.mockResolvedValue({ data: 1, error: null })
    expect(await copyDietDays('h1', 'd1', [copy])).toEqual({ data: 1, error: null })
    expect(rpc).toHaveBeenCalledWith('copy_diet_days', {
      hid: 'h1',
      diet: 'd1',
      copies: [{ meal: 'lunch', from_week: 1, from_weekday: 6, to_week: 2, to_weekday: 7 }],
    })
    expect(markPlanChanged).toHaveBeenCalled()
  })

  it('traduce el fallo y no avisa', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'invalid_copy' } })
    const result = await copyDietDays('h1', 'd1', [copy])
    expect(result.error?.message).toBe('No se ha podido copiar. Revisa el día e inténtalo de nuevo.')
    expect(markPlanChanged).not.toHaveBeenCalled()
  })
})

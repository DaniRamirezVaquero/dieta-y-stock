import { describe, expect, it } from 'vitest'
import {
  EXTRA_ERROR,
  draftFromExtra,
  emptyPersonDraft,
  extraDateKind,
  extraDateNotice,
  extraDayMacros,
  extraIntakeOn,
  extraMealIntake,
  extraMealStatus,
  extraTag,
  extraTitle,
  itemsMacros,
  placeExtraMeals,
  sizeMacros,
  slotPosition,
  sortExtraMeals,
  toExtraMeal,
  validateExtraDraft,
  type ExtraDraftContext,
  type ExtraMeal,
  type ExtraMealDraft,
  type ExtraMealPerson,
  type ExtraMealRow,
} from './extraMeals'
import { EMPTY_DRAFT } from './mealEstimateDraft'
import type { MealTimes } from './mealSchedule'
import { DEFAULT_MEAL_TIMES } from './mealSchedule'
import type { Macros } from './nutrition'

const TODAY = '2026-11-03'
const MEALS = ['breakfast', 'mid_morning', 'lunch', 'snack', 'dinner'] as const
const MACROS: Macros = { kcal: 400, protein: 30, carbs: 40, fat: 10 }

const person = (extra: Partial<ExtraMealPerson> = {}): ExtraMealPerson => ({
  userId: 'u1',
  source: 'estimate',
  items: [],
  macros: MACROS,
  estimate: { text: 'Bocadillo', source: 'manual' },
  missing: [],
  confirmedAt: null,
  ...extra,
})
const extraMeal = (extra: Partial<ExtraMeal> = {}): ExtraMeal => ({
  id: 'e1',
  date: TODAY,
  time: '17:00',
  name: null,
  away: false,
  createdBy: 'u1',
  people: [person()],
  ...extra,
})

describe('toExtraMeal', () => {
  it('mapea la fila con el embed: hora sin segundos, números, personas e ítems ordenados', () => {
    const row: ExtraMealRow = {
      id: 'e1',
      plan_date: TODAY,
      meal_time: '17:05:00',
      name: 'Merienda',
      away: false,
      created_by: 'u1',
      extra_meal_people: [
        {
          user_id: 'u2',
          source: 'estimate',
          kcal: '420.0',
          protein_g: '20.5',
          carbs_g: '50',
          fat_g: '12',
          estimate_text: 'Tostada',
          estimate_source: 'google',
          missing: [],
          confirmed_at: null,
          extra_meal_items: [],
        },
        {
          user_id: 'u1',
          source: 'foods',
          kcal: null,
          protein_g: null,
          carbs_g: null,
          fat_g: null,
          estimate_text: null,
          estimate_source: null,
          missing: [{ food_id: 'f2', quantity: '30' }, { quantity: 4 }, 'x', { food_id: 'f3', quantity: 0 }],
          confirmed_at: '2026-11-03T17:10:00Z',
          extra_meal_items: [
            { food_id: 'f2', grams: '120.50' },
            { food_id: 'f1', grams: 80 },
          ],
        },
      ],
    }
    const result = toExtraMeal(row)
    expect(result.time).toBe('17:05')
    expect(result.people.map((item) => item.userId)).toEqual(['u1', 'u2'])
    expect(result.people[0]).toMatchObject({
      source: 'foods',
      macros: null,
      estimate: null,
      confirmedAt: '2026-11-03T17:10:00Z',
      items: [
        { foodId: 'f1', grams: 80 },
        { foodId: 'f2', grams: 120.5 },
      ],
      missing: [{ foodId: 'f2', quantity: 30 }],
    })
    expect(result.people[1]).toMatchObject({
      source: 'estimate',
      macros: { kcal: 420, protein: 20.5, carbs: 50, fat: 12 },
      estimate: { text: 'Tostada', source: 'google' },
    })
  })

  it('una fuente de estimación desconocida cae a «manual»', () => {
    const row = {
      id: 'e1', plan_date: TODAY, meal_time: '10:00:00', name: null, away: true, created_by: null,
      extra_meal_people: [{ user_id: 'u1', source: 'estimate', kcal: 1, protein_g: 1, carbs_g: 1, fat_g: 1, estimate_text: null, estimate_source: 'otra', missing: null, confirmed_at: null, extra_meal_items: [] }],
    } satisfies ExtraMealRow
    expect(toExtraMeal(row).people[0].estimate).toEqual({ text: null, source: 'manual' })
  })
})

describe('colocación por hora', () => {
  it('slotPosition: delante de la primera comida con hora posterior; a la misma hora, detrás de la fija', () => {
    expect(slotPosition('07:00', MEALS, TODAY)).toBe(0)
    expect(slotPosition('08:00', MEALS, TODAY)).toBe(1)
    expect(slotPosition('12:00', MEALS, TODAY)).toBe(2)
    expect(slotPosition('17:00', MEALS, TODAY)).toBe(3)
    expect(slotPosition('23:30', MEALS, TODAY)).toBe(5)
  })

  it('usa el horario del perfil si se lo dan', () => {
    const times: MealTimes = {
      workday: { ...DEFAULT_MEAL_TIMES.workday, snack: '16:00' },
      weekend: DEFAULT_MEAL_TIMES.weekend,
    }
    // 2026-11-03 es martes (laborable).
    expect(slotPosition('17:00', MEALS, TODAY, times)).toBe(4)
    expect(slotPosition('17:00', MEALS, TODAY)).toBe(3)
  })

  it('placeExtraMeals intercala las puntuales de la fecha y descarta las de otros días', () => {
    const rows = placeExtraMeals(
      MEALS,
      [
        extraMeal({ id: 'late', time: '23:00' }),
        extraMeal({ id: 'mid', time: '17:00' }),
        extraMeal({ id: 'early', time: '06:00' }),
        extraMeal({ id: 'twin', time: '17:00' }),
        extraMeal({ id: 'other-day', date: '2026-11-04', time: '12:00' }),
      ],
      TODAY,
    )
    const label = (row: (typeof rows)[number]) => (row.kind === 'meal' ? row.meal : row.extra.id)
    expect(rows.map(label)).toEqual([
      'early', 'breakfast', 'mid_morning', 'lunch', 'mid', 'twin', 'snack', 'dinner', 'late',
    ])
  })

  it('sin comidas fijas, las puntuales van en su orden', () => {
    const rows = placeExtraMeals([], [extraMeal({ id: 'b', time: '12:00' }), extraMeal({ id: 'a', time: '09:00' })], TODAY)
    expect(rows.map((row) => (row.kind === 'extra' ? row.extra.id : ''))).toEqual(['a', 'b'])
  })

  it('sortExtraMeals ordena por fecha, hora e id sin tocar el original', () => {
    const list = [extraMeal({ id: 'b', time: '10:00' }), extraMeal({ id: 'a', time: '10:00' }), extraMeal({ id: 'c', date: '2026-11-02', time: '23:00' })]
    expect(sortExtraMeals(list).map((item) => item.id)).toEqual(['c', 'a', 'b'])
    expect(list[0].id).toBe('b')
  })
})

describe('estado y lo comido', () => {
  it('pendiente, parcial y confirmada', () => {
    const done = person({ userId: 'u1', confirmedAt: '2026-11-03T10:00:00Z' })
    const todo = person({ userId: 'u2' })
    expect(extraMealStatus({ people: [todo] })).toBe('pending')
    expect(extraMealStatus({ people: [done, todo] })).toBe('partial')
    expect(extraMealStatus({ people: [done] })).toBe('confirmed')
    expect(extraMealStatus({ people: [] })).toBe('pending')
  })

  it('extraMealIntake solo cuenta a quien ya confirmó', () => {
    expect(extraMealIntake(person())).toBeNull()
    expect(extraMealIntake(person({ confirmedAt: 'x' }))).toEqual(MACROS)
    expect(extraMealIntake(person({ confirmedAt: 'x', macros: null }))).toBeNull()
  })

  it('extraIntakeOn suma lo confirmado de esa persona y esa fecha', () => {
    const extras = [
      extraMeal({ id: 'a', people: [person({ confirmedAt: 'x' }), person({ userId: 'u2', confirmedAt: 'x' })] }),
      extraMeal({ id: 'b', people: [person({ confirmedAt: 'x' })] }),
      extraMeal({ id: 'c', people: [person()] }),
      extraMeal({ id: 'd', date: '2026-11-02', people: [person({ confirmedAt: 'x' })] }),
    ]
    expect(extraIntakeOn(extras, TODAY, 'u1')).toEqual({ kcal: 800, protein: 60, carbs: 80, fat: 20 })
    expect(extraIntakeOn(extras, TODAY, 'u3')).toBeNull()
    expect(extraIntakeOn(undefined, TODAY, 'u1')).toBeNull()
  })

  it('extraDayMacros suma confirmadas y pendientes con macros', () => {
    const extras = [
      extraMeal({ id: 'a', people: [person({ confirmedAt: 'x' })] }),
      extraMeal({ id: 'b', people: [person()] }),
      extraMeal({ id: 'c', people: [person({ macros: null })] }),
    ]
    expect(extraDayMacros(extras, TODAY, 'u1')).toEqual({ kcal: 800, protein: 60, carbs: 80, fat: 20 })
    expect(extraDayMacros([extraMeal({ people: [person({ macros: null })] })], TODAY, 'u1')).toBeNull()
  })

  it('etiquetas', () => {
    expect(extraTag({ away: false })).toBe('Puntual')
    expect(extraTag({ away: true })).toBe('Fuera')
    expect(extraTitle({ name: null })).toBe('Comida puntual')
    expect(extraTitle({ name: 'Cumple' })).toBe('Cumple')
  })
})

describe('sizeMacros', () => {
  const target: Macros = { kcal: 2000, protein: 150, carbs: 200, fat: 60 }

  it('8, 15 y 30 % de las kcal con el reparto del objetivo', () => {
    expect(sizeMacros(target, 'light')).toEqual({ kcal: 160, protein: 12, carbs: 16, fat: 4.8 })
    expect(sizeMacros(target, 'normal')).toEqual({ kcal: 300, protein: 22.5, carbs: 30, fat: 9 })
    expect(sizeMacros(target, 'large')).toEqual({ kcal: 600, protein: 45, carbs: 60, fat: 18 })
  })

  it('sin objetivo no hay tamaños', () => {
    expect(sizeMacros(null, 'normal')).toBeNull()
    expect(sizeMacros({ ...target, kcal: 0 }, 'normal')).toBeNull()
  })
})

describe('itemsMacros', () => {
  const foods = new Map<string, Macros>([
    ['f1', { kcal: 100, protein: 10, carbs: 5, fat: 2 }],
    ['f2', { kcal: 50, protein: 1, carbs: 10, fat: 0.5 }],
  ])

  it('suma los macros por 100 g', () => {
    expect(itemsMacros([{ foodId: 'f1', grams: 150 }, { foodId: 'f2', grams: 200 }], foods)).toEqual({
      kcal: 250, protein: 17, carbs: 27.5, fat: 4,
    })
  })

  it('null sin líneas o con un alimento que no está', () => {
    expect(itemsMacros([], foods)).toBeNull()
    expect(itemsMacros([{ foodId: 'nope', grams: 10 }], foods)).toBeNull()
  })
})

describe('validateExtraDraft', () => {
  const foods = new Map<string, Macros>([['f1', { kcal: 100, protein: 10, carbs: 5, fat: 2 }]])
  const context: ExtraDraftContext = {
    today: TODAY,
    foods,
    targets: new Map<string, Macros | null>([['u1', { kcal: 2000, protein: 150, carbs: 200, fat: 60 }], ['u2', null]]),
  }
  const withFoods = (extra: Partial<ReturnType<typeof emptyPersonDraft>> = {}) => ({
    ...emptyPersonDraft('u1', 'foods'),
    items: [{ foodId: 'f1', grams: '150' }],
    ...extra,
  })
  const draft = (extra: Partial<ExtraMealDraft> = {}): ExtraMealDraft => ({
    id: null, name: '  ', date: TODAY, time: '17:30', away: false, people: [withFoods()], ...extra,
  })
  const fields = (result: ReturnType<typeof validateExtraDraft>) =>
    result.ok ? [] : result.errors.map((error) => `${error.field}:${error.message}`)

  it('valida alimentos de casa y calcula sus macros', () => {
    const result = validateExtraDraft(draft({ name: ' Cumple ' }), context)
    expect(result).toEqual({
      ok: true,
      input: {
        id: null, date: TODAY, time: '17:30', name: 'Cumple', away: false,
        people: [{ userId: 'u1', source: 'foods', items: [{ foodId: 'f1', grams: 150 }], macros: { kcal: 150, protein: 15, carbs: 7.5, fat: 3 } }],
      },
    })
  })

  it('el nombre vacío es null y se acepta coma decimal en los gramos', () => {
    const result = validateExtraDraft(draft({ people: [withFoods({ items: [{ foodId: 'f1', grams: '12,5' }] })] }), context)
    expect(result.ok && result.input.name).toBeNull()
    expect(result.ok && result.input.people[0]).toMatchObject({ items: [{ foodId: 'f1', grams: 12.5 }] })
  })

  it('fecha, hora y nombre', () => {
    expect(fields(validateExtraDraft(draft({ date: '2026-02-30' }), context))).toContain(`date:${EXTRA_ERROR.date}`)
    expect(fields(validateExtraDraft(draft({ date: '2028-01-01' }), context))).toContain(`date:${EXTRA_ERROR.date}`)
    expect(fields(validateExtraDraft(draft({ date: '2010-01-01' }), context))).toContain(`date:${EXTRA_ERROR.date}`)
    expect(fields(validateExtraDraft(draft({ time: '25:00' }), context))).toContain(`time:${EXTRA_ERROR.time}`)
    expect(fields(validateExtraDraft(draft({ time: '7:00' }), context))).toContain(`time:${EXTRA_ERROR.time}`)
    expect(fields(validateExtraDraft(draft({ name: 'x'.repeat(81) }), context))).toContain(`name:${EXTRA_ERROR.name}`)
    expect(validateExtraDraft(draft({ name: 'x'.repeat(80) }), context).ok).toBe(true)
  })

  it('pasada y futura dentro del límite valen', () => {
    expect(validateExtraDraft(draft({ date: '2026-10-01' }), context).ok).toBe(true)
    expect(validateExtraDraft(draft({ date: '2027-11-03' }), context).ok).toBe(true)
  })

  it('exige al menos una persona y sin repetir', () => {
    expect(fields(validateExtraDraft(draft({ people: [] }), context))).toContain(`people:${EXTRA_ERROR.noPeople}`)
    expect(fields(validateExtraDraft(draft({ people: [withFoods(), withFoods()] }), context))).toContain(`people:${EXTRA_ERROR.noPeople}`)
  })

  it('alimentos: sin líneas, repetidos, desconocidos y gramos fuera de rango', () => {
    expect(fields(validateExtraDraft(draft({ people: [withFoods({ items: [] })] }), context))).toContain(`items:${EXTRA_ERROR.noItems}`)
    const repeated = withFoods({ items: [{ foodId: 'f1', grams: '10' }, { foodId: 'f1', grams: '10' }] })
    expect(fields(validateExtraDraft(draft({ people: [repeated] }), context))).toContain(`items:${EXTRA_ERROR.repeated}`)
    const unknown = withFoods({ items: [{ foodId: 'zz', grams: '10' }] })
    expect(fields(validateExtraDraft(draft({ people: [unknown] }), context))).toContain(`items:${EXTRA_ERROR.unknownFood}`)
    for (const grams of ['', '0', '-5', 'abc', '20001']) {
      const bad = withFoods({ items: [{ foodId: 'f1', grams }] })
      expect(fields(validateExtraDraft(draft({ people: [bad] }), context))).toContain(`grams:${EXTRA_ERROR.grams}`)
    }
    const max = withFoods({ items: [{ foodId: 'f1', grams: '20000' }] })
    expect(validateExtraDraft(draft({ people: [max] }), context).ok).toBe(true)
  })

  it('no mezcla alimentos y texto en una persona', () => {
    const foodsAndText = withFoods({ estimate: { ...EMPTY_DRAFT, text: 'una caña' } })
    expect(fields(validateExtraDraft(draft({ people: [foodsAndText] }), context))).toContain(`estimate:${EXTRA_ERROR.mixed}`)
    const foodsAndSize = withFoods({ size: 'light' })
    expect(fields(validateExtraDraft(draft({ people: [foodsAndSize] }), context))).toContain(`estimate:${EXTRA_ERROR.mixed}`)
    const textAndFoods = { ...emptyPersonDraft('u1', 'estimate'), items: [{ foodId: 'f1', grams: '10' }], size: 'normal' as const }
    expect(fields(validateExtraDraft(draft({ people: [textAndFoods] }), context))).toContain(`items:${EXTRA_ERROR.mixed}`)
  })

  it('fuera de casa solo admite estimación', () => {
    expect(fields(validateExtraDraft(draft({ away: true }), context))).toContain(`items:${EXTRA_ERROR.awayFoods}`)
    const estimate = { ...emptyPersonDraft('u1', 'estimate'), size: 'normal' as const }
    expect(validateExtraDraft(draft({ away: true, people: [estimate] }), context).ok).toBe(true)
  })

  it('estimación escrita: kcal y macros en rango, y el origen manda', () => {
    const typed = (extra: Partial<typeof EMPTY_DRAFT>) => ({
      ...emptyPersonDraft('u1', 'estimate'),
      estimate: { ...EMPTY_DRAFT, text: ' menú del día ', kcal: '650', protein: '30', carbs: '', fat: '25,5', source: 'google' as const, ...extra },
    })
    const ok = validateExtraDraft(draft({ people: [typed({})] }), context)
    expect(ok.ok && ok.input.people[0]).toEqual({
      userId: 'u1',
      source: 'estimate',
      estimate: { text: 'menú del día', source: 'google' },
      macros: { kcal: 650, protein: 30, carbs: 0, fat: 25.5 },
    })
    for (const kcal of ['0', '5001', 'abc']) {
      expect(fields(validateExtraDraft(draft({ people: [typed({ kcal })] }), context))).toContain(`kcal:${EXTRA_ERROR.kcal}`)
    }
    expect(fields(validateExtraDraft(draft({ people: [typed({ protein: '401' })] }), context))).toContain(`macros:${EXTRA_ERROR.macro}`)
    expect(fields(validateExtraDraft(draft({ people: [typed({ kcal: '', source: 'manual' })] }), context))).toContain(`kcal:${EXTRA_ERROR.kcalMissing}`)
    expect(fields(validateExtraDraft(draft({ people: [typed({ text: 'x'.repeat(501) })] }), context))).toContain(`estimate:${EXTRA_ERROR.textLong}`)
  })

  it('estimación sin origen explícito es manual', () => {
    const manual = { ...emptyPersonDraft('u1', 'estimate'), estimate: { ...EMPTY_DRAFT, kcal: '300' } }
    const result = validateExtraDraft(draft({ people: [manual] }), context)
    expect(result.ok && result.input.people[0]).toMatchObject({ estimate: { text: null, source: 'manual' }, macros: { kcal: 300 } })
  })

  it('«a ojo»: usa el objetivo de la persona y sin objetivo da error', () => {
    const size = (userId: string) => ({ ...emptyPersonDraft(userId, 'estimate'), estimate: { ...EMPTY_DRAFT, text: 'pizza' }, size: 'large' as const })
    const ok = validateExtraDraft(draft({ people: [size('u1')] }), context)
    expect(ok.ok && ok.input.people[0]).toEqual({
      userId: 'u1', source: 'estimate', estimate: { text: 'pizza', source: 'sizes' }, macros: { kcal: 600, protein: 45, carbs: 60, fat: 18 },
    })
    expect(fields(validateExtraDraft(draft({ people: [size('u2')] }), context))).toContain(`size:${EXTRA_ERROR.noSizeTarget}`)
    expect(fields(validateExtraDraft(draft({ people: [size('u3')] }), context))).toContain(`size:${EXTRA_ERROR.noSizeTarget}`)
  })

  it('una estimación sin cifras ni tamaño no vale', () => {
    const empty = emptyPersonDraft('u1', 'estimate')
    expect(fields(validateExtraDraft(draft({ people: [empty] }), context))).toContain(`estimate:${EXTRA_ERROR.nothing}`)
  })

  it('para los dos: ordena por persona y mezcla fuentes entre personas', () => {
    const second = { ...emptyPersonDraft('u0', 'estimate'), size: 'light' as const }
    const result = validateExtraDraft(draft({ people: [withFoods(), second] }), { ...context, targets: new Map([['u0', context.targets.get('u1') ?? null]]) })
    expect(result.ok && result.input.people.map((item) => `${item.userId}:${item.source}`)).toEqual(['u0:estimate', 'u1:foods'])
  })

  it('draftFromExtra devuelve un borrador que vuelve a validar', () => {
    const extra = extraMeal({
      name: 'Cumple',
      people: [
        person({ userId: 'u1', source: 'foods', items: [{ foodId: 'f1', grams: 150 }], macros: null, estimate: null }),
        person({ userId: 'u2', estimate: { text: 'Tarta', source: 'google' } }),
      ],
    })
    const back = draftFromExtra(extra)
    expect(back).toMatchObject({ id: 'e1', name: 'Cumple', time: '17:00' })
    expect(back.people[0].items).toEqual([{ foodId: 'f1', grams: '150' }])
    expect(back.people[1].estimate).toMatchObject({ text: 'Tarta', kcal: '400', source: 'google' })
    expect(validateExtraDraft(back, { ...context, targets: new Map() }).ok).toBe(true)
  })

  it('draftFromExtra de una estimación por tamaños recupera solo el texto', () => {
    const extra = extraMeal({ people: [person({ estimate: { text: 'Pizza', source: 'sizes' } })] })
    expect(draftFromExtra(extra).people[0]).toMatchObject({ mode: 'estimate', estimate: { ...EMPTY_DRAFT, text: 'Pizza' } })
  })
})

describe('avisos por fecha', () => {
  it('extraDateKind', () => {
    expect(extraDateKind('2026-11-02', TODAY)).toBe('past')
    expect(extraDateKind(TODAY, TODAY)).toBe('today')
    expect(extraDateKind('2026-11-04', TODAY)).toBe('future')
  })

  it('pasada: alimentos «sale del stock ahora», estimación «no sale nada del stock»', () => {
    expect(extraDateNotice('2026-11-02', TODAY, ['foods'])).toContain('sale del stock ahora')
    expect(extraDateNotice('2026-11-02', TODAY, ['estimate'])).toContain('no sale nada del stock')
    const mixed = extraDateNotice('2026-11-02', TODAY, ['foods', 'estimate'])
    expect(mixed).toContain('sale del stock ahora')
    expect(mixed).toContain('lo estimado no')
  })

  it('futura: «se apunta ese día», y con alimentos entra en la compra', () => {
    expect(extraDateNotice('2026-11-04', TODAY, ['estimate'])).toBe('Se apunta ese día.')
    expect(extraDateNotice('2026-11-04', TODAY, ['foods'])).toContain('Se apunta ese día')
    expect(extraDateNotice('2026-11-04', TODAY, ['foods'])).toContain('compra')
  })

  it('hoy y sin personas no hay aviso', () => {
    expect(extraDateNotice(TODAY, TODAY, ['foods'])).toBeNull()
    expect(extraDateNotice('2026-11-02', TODAY, [])).toBeNull()
  })
})

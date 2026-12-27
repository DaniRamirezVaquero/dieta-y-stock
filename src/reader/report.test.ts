import { describe, expect, it, vi } from 'vitest'
import { addDays } from '@/lib/dates'
import { buildDayView } from '@/lib/dayView'
import type { ExtraMeal } from '@/lib/extraMeals'
import { plannedMealMacros } from '@/lib/mealIntake'
import type { MealConfirmation, MealLog } from '@/lib/mealLogs'
import type { Measurement } from '@/lib/profiles'
import { DANIEL_PROFILE, DAY, dayData, measurement } from '@/test/dayData'
import { standardDiet } from '@/test/dayFixtures'
import { buildReport, periodDates, readerPeriod, recentDiets, type ReportInput } from './report'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const TODAY = addDays(DAY, 1)
const NOW = new Date(`${TODAY}T10:00:00`)
const diet = { ...standardDiet(), startsOn: addDays(DAY, -4) }

const taken = (measuredOn: string, extra: Partial<Measurement> = {}): Measurement => ({ ...measurement('u1', 83, 22), id: measuredOn, measuredOn, ...extra })
const eaten = (extra: Partial<MealLog> = {}): MealLog => ({
  userId: 'u1',
  status: 'eaten',
  awaySize: null,
  macros: { kcal: 600, protein: 40, carbs: 60, fat: 20 },
  ...extra,
})
// Cifras y textos de la otra persona o del stock que no pueden salir de otro sitio: si aparecen, es una fuga.
const LEAK = /Laura|u2|h1|777\d|Pizza ajena|autoConfirmed|missing/
const theirs: MealLog = {
  userId: 'u2',
  status: 'away',
  awaySize: 'normal',
  macros: { kcal: 7771, protein: 7772, carbs: 7773, fat: 7774 },
  estimate: { text: 'Pizza ajena', source: 'google' },
}
const meal = (name: MealConfirmation['meal'], ...logs: MealLog[]): MealConfirmation => ({
  date: DAY,
  meal: name,
  missing: [{ foodId: 'f-pollo', dishId: null, quantity: 7775 }],
  logs: [...logs, theirs],
})
const extra: ExtraMeal = {
  id: 'e1',
  date: DAY,
  time: '18:30',
  name: null,
  away: true,
  createdBy: 'u2',
  people: [
    { userId: 'u1', source: 'estimate', items: [], macros: { kcal: 420, protein: 8, carbs: 50, fat: 15 }, estimate: { text: 'Turrón y café', source: 'gemini_app' }, missing: [], confirmedAt: NOW.toISOString() },
    { userId: 'u2', source: 'estimate', items: [], macros: theirs.macros, estimate: { text: 'Pizza ajena', source: 'google' }, missing: [{ foodId: 'f-pollo', quantity: 7776 }], confirmedAt: NOW.toISOString() },
  ],
}

function report(confirmations: MealConfirmation[], extraInput: Partial<ReportInput> = {}, data = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) })) {
  return buildReport({
    userId: 'u1',
    name: 'Daniel',
    now: NOW,
    profile: DANIEL_PROFILE,
    measurements: [taken('2026-10-24')],
    activity: [],
    periods: [],
    diets: [diet],
    chosen: null,
    shownDiet: diet,
    views: [{ date: DAY, view: { ...buildDayView(data, DAY), extraMeals: [extra] } }],
    confirmations,
    history: confirmations,
    photoCount: 0,
    reviews: [],
    exclusions: [],
    foods: data.foods,
    dishes: data.dishes,
    ...extraInput,
  })
}
const stateOf = (result: ReturnType<typeof report>, name: string) => result.days[0].meals.find((item) => item.meal === name)

describe('readerPeriod', () => {
  it('cuenta desde la última visita marcada hace 3 días o más, no desde la de hoy', () => {
    const list = [taken('2026-10-10', { visit: true }), taken('2026-10-24', { visit: true }), taken('2026-10-30'), taken(TODAY, { visit: true })]
    expect(readerPeriod(list, [diet], TODAY)).toMatchObject({ from: '2026-10-24', to: DAY, since: 'visit', detailFrom: '2026-10-24' })
  })
  it('una visita de hace justo 3 días ya vale; de hace 2, no', () => {
    expect(readerPeriod([taken(addDays(TODAY, -3), { visit: true })], [diet], TODAY)?.since).toBe('visit')
    expect(readerPeriod([taken(addDays(TODAY, -2), { visit: true })], [diet], TODAY)?.since).toBe('diet')
  })
  it('sin visitas, desde el inicio de la dieta; sin dieta, no hay periodo', () => {
    expect(readerPeriod([taken('2026-10-24')], [diet], TODAY)).toMatchObject({ from: diet.startsOn, since: 'diet' })
    expect(readerPeriod([], [], TODAY)).toBeNull()
  })
  it('acota el detalle a 28 días, sin hoy', () => {
    const dates = periodDates(readerPeriod([taken('2026-07-01', { visit: true })], [diet], TODAY))
    expect(dates).toHaveLength(28)
    expect(dates.at(-1)).toBe(DAY)
  })

  const old = { ...diet, id: 'd-old', name: 'Anterior', startsOn: addDays(diet.startsOn, -40) }
  const [past, current] = recentDiets([diet, old], TODAY)
  const visit = [taken(addDays(TODAY, -3), { visit: true })]
  it('con una dieta anterior elegida, esa dieta entera aunque haya visita, con sus 28 últimos días', () => {
    const period = readerPeriod(visit, [diet, old], TODAY, past)
    const endsOn = addDays(diet.startsOn, -1)
    expect(period).toEqual({ from: old.startsOn, to: endsOn, since: 'diet', ended: true, detailFrom: addDays(endsOn, -27) })
    expect(periodDates(period)).toHaveLength(28)
  })
  it('con la vigente elegida, desde que empezó hasta ayer', () => {
    expect(readerPeriod(visit, [diet, old], TODAY, current)).toMatchObject({ from: diet.startsOn, to: DAY, since: 'diet', ended: false })
  })
})

describe('buildReport', () => {
  it('manda la última revisión contestada y la anterior, sin las que se cerraron sin contestar', () => {
    const answers = { hunger: null, energy: null, digestion: null, note: null }
    const reviews = [
      { ...answers, reviewedOn: '2026-10-28' },
      { ...answers, reviewedOn: '2026-10-14', hunger: 2 as const },
      { ...answers, reviewedOn: '2026-09-30', note: 'Con sueño' },
      { ...answers, reviewedOn: '2026-09-16', energy: 3 as const },
    ]
    expect(report([], { reviews }).feedback).toEqual([
      { day: '2026-10-14', hunger: 2, energy: null, digestion: null, note: null },
      { day: '2026-09-30', hunger: null, energy: null, digestion: null, note: 'Con sueño' },
    ])
  })

  it('no enseña nada de la otra persona ni del stock, ni quién confirmó la comida', () => {
    const result = report([meal('breakfast', eaten({ autoConfirmed: true })), meal('lunch', eaten()), meal('dinner')])
    expect(JSON.stringify(result)).not.toMatch(LEAK)
  })

  it('lleva lo que la persona no come, nunca lo de la otra', () => {
    const exclusions = [
      { userId: 'u1', foodId: 'f-salmon', substituteFoodId: 'f-pavo' },
      { userId: 'u1', foodId: 'f-yogur', substituteFoodId: null },
      { userId: 'u2', foodId: 'f-pollo', substituteFoodId: null },
    ]
    expect(report([], { exclusions }).exclusions).toEqual([
      { food: 'Salmón', substitute: 'Pavo', dishCount: 1, main: 'protein' },
      { food: 'Yogur natural', substitute: null, dishCount: 1, main: null },
    ])
  })

  it('una comida apuntada sola es igual que una confirmada a mano', () => {
    expect(report([meal('lunch', eaten({ autoConfirmed: true }))])).toEqual(report([meal('lunch', eaten())]))
  })

  it('dice qué pasó con cada comida', () => {
    const result = report([
      meal('breakfast', eaten({ status: 'other', detail: { v: 1, mains: {}, lines: {}, other: [{ key: 'a', kind: 'food', foodId: 'f-pollo', grams: 100 }], added: [], finished: [], byEye: [] } })),
      meal('lunch', eaten({ status: 'away', awaySize: 'heavy' })),
      meal('snack', eaten({ status: 'skipped', macros: { kcal: 0, protein: 0, carbs: 0, fat: 0 } })),
    ])
    expect(stateOf(result, 'breakfast')).toMatchObject({ state: 'changed', approx: false })
    expect(stateOf(result, 'breakfast')?.eaten).toMatch(/pollo/i)
    expect(stateOf(result, 'lunch')).toMatchObject({ state: 'out', eaten: 'Fuera de casa, ración copiosa', approx: true })
    expect(stateOf(result, 'snack')?.state).toBe('skipped')
    expect(stateOf(result, 'dinner')).toMatchObject({ state: 'unrecorded', macros: null })
    expect(result.days[0]).toMatchObject({ complete: false, dietId: diet.id })
    expect(result.days[0].extras).toEqual([{ name: 'Turrón y café', time: '18:30', macros: { kcal: 420, protein: 8, carbs: 50, fat: 15 }, approx: true }])
  })

  it('retocar el plato es según el plan salvo que las kcal se alejen más de 150', () => {
    const detail = { v: 1 as const, mains: { x: 50 }, lines: {}, other: [], added: [], finished: [], byEye: [] }
    const added = { ...detail, added: [{ key: 'k', userId: 'u1', foodId: 'f-pollo', grams: 50 }] }
    const planned = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) })
    const view = buildDayView(planned, DAY)
    const kcal = plannedMealMacros(view.people[0], 'lunch', view.people[0].menu)!.kcal
    const lunch = (delta: number, detailOf: typeof added) =>
      stateOf(report([meal('lunch', eaten({ status: 'adjusted', detail: detailOf, macros: { kcal: kcal + delta, protein: 40, carbs: 60, fat: 20 } }))]), 'lunch')
    expect(lunch(150, added)).toMatchObject({ state: 'plan' })
    expect(lunch(200, added)).toMatchObject({ state: 'changed', eaten: expect.stringMatching(/, con .*pollo/i) })
    expect(lunch(-200, detail)).toMatchObject({ state: 'changed', eaten: expect.stringMatching(/, con otras cantidades/) })
  })

  it('un día sin plan y sin registros no cuenta como comidas sin registrar', () => {
    const away = (['breakfast', 'mid_morning', 'lunch', 'snack', 'dinner'] as const).map((name) => ({ date: DAY, meal: name, userId: 'u1' }))
    const data = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), plan: { choices: [], personChoices: [], away, batches: [] } })
    const result = report([], {}, data)
    expect(new Set(result.days[0].meals.map((item) => item.state))).toEqual(new Set(['none']))
  })

  it('resume cada dieta con lo apuntado según el plan, sin las libres', () => {
    const old = { ...diet, id: 'd-old', name: 'Anterior', startsOn: '2026-10-01' }
    const log = (date: string, name: MealConfirmation['meal'], status: MealLog['status']): MealConfirmation => ({ date, meal: name, missing: [], logs: [eaten({ status })] })
    const result = report([], {
      diets: [diet, old],
      history: [log('2026-10-05', 'lunch', 'eaten'), log('2026-10-05', 'dinner', 'away'), log('2026-10-06', 'dinner', 'free'), log('2026-10-06', 'lunch', 'unrecorded')],
    })
    expect(result.diets.map(({ name, meals, onPlan, to }) => ({ name, meals, onPlan, to }))).toEqual([
      { name: 'Anterior', meals: 2, onPlan: 1, to: addDays(diet.startsOn, -1) },
      { name: diet.name, meals: 0, onPlan: 0, to: null },
    ])
  })

  it('con una dieta anterior elegida enseña sus días y su menú, y la vigente sigue contada por sus registros', () => {
    const newer = { ...diet, id: 'd-new', name: 'Nueva', startsOn: TODAY }
    const now = new Date(`${addDays(TODAY, 2)}T10:00:00`)
    const diets = [newer, diet]
    const [chosen] = recentDiets(diets, addDays(TODAY, 2))
    const log: MealConfirmation = { date: TODAY, meal: 'lunch', missing: [], logs: [eaten()] }
    const lunch = meal('lunch', eaten())
    const result = report([lunch], { now, diets, chosen, shownDiet: diet, history: [lunch, log] })
    expect(result).toMatchObject({ dietId: diet.id, period: { to: DAY, ended: true }, menu: { dietId: diet.id, currentWeek: null } })
    expect(result.days.map((item) => item.dietId)).toEqual([diet.id])
    expect(result.diets.find((item) => item.id === 'd-new')).toMatchObject({ meals: 1, onPlan: 1, to: null })
  })

  it('sin perfil, medidas ni dieta da un informe vacío, no un error', () => {
    const result = report([], { profile: null, measurements: [], diets: [], shownDiet: null, views: [] })
    expect(result).toMatchObject({ target: null, period: null, days: [], measurements: [], pace: null, diets: [], menu: null, person: { age: null, goal: null } })
  })
})

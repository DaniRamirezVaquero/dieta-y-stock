import { addDays, isoWeekday } from '@/lib/dates'
import type { ReaderDay, ReaderMeal, ReaderMealState, ReaderMeasurement, ReaderReport } from '@/lib/readerReport'
import type { MealType } from '@/lib/dietLabels'

// Un informe demo con dos semanas de detalle (10–23 dic) y seis dietas, con las cifras del boceto aprobado.
export const READER_TODAY = '2026-12-24'
const FROM = '2026-12-10'
const TARGET = { kcal: 2340, protein: 165, carbs: 271, fat: 66, proteinMin: 132 }
const LUNCH = ['Pavo a la plancha con arroz', 'Alubias con verduras', 'Lomo de cerdo con boniato', 'Lentejas con verduras y pollo', 'Pasta integral con atún', 'Arroz con pavo y verduras', 'Pollo asado con patatas']
const DINNER = ['Lenguado con judías verdes', 'Revuelto de gambas y espárragos', 'Ensalada de atún y huevo', 'Salmón a la plancha con patatas cocidas', 'Dorada al horno con ensalada', null, 'Revuelto de champiñones']

const meal = (name: MealType, state: ReaderMealState, planned: string | null, kcal: number | null, eaten: string | null = null): ReaderMeal => ({
  meal: name,
  state,
  planned,
  eaten,
  macros: kcal === null ? null : { kcal, protein: Math.round(kcal * 0.07), carbs: Math.round(kcal * 0.11), fat: Math.round(kcal * 0.03) },
  approx: state === 'out' || state === 'free',
})

type Change = Partial<Record<MealType, [ReaderMealState, number | null, string | null]>>
const CHANGES: Record<string, Change> = {
  '2026-12-10': { snack: ['changed', 260, 'Café con leche y galletas'] },
  '2026-12-11': { dinner: ['out', 980, 'Hamburguesa con patatas'] },
  '2026-12-12': { mid_morning: ['changed', 190, 'Barrita de cereales'] },
  '2026-12-13': { lunch: ['out', 850, 'Cocido completo'], dinner: ['changed', 780, 'Pizza margarita'] },
  '2026-12-15': { dinner: ['unrecorded', null, null] },
  '2026-12-17': { mid_morning: ['skipped', 0, null] },
  '2026-12-18': { snack: ['changed', 280, 'Tostada con aguacate'] },
  '2026-12-19': { lunch: ['out', 840, 'Ensaladilla y carne en salsa'] },
  '2026-12-20': { lunch: ['out', 830, 'Paella, ensalada y pan'], snack: ['skipped', 0, null] },
  '2026-12-21': { dinner: ['unrecorded', null, null] },
  '2026-12-22': { snack: ['changed', 310, 'Yogur griego con plátano'] },
}
const KCAL = [2310, 2480, 2690, 2460, 2290, 1640, 2420, 2280, 2330, 2760, 2440, 1820, 2190, 2222]
const PROTEIN = [174, 166, 128, 150, 171, 96, 152, 170, 166, 124, 149, 110, 172, 174]

function day(index: number): ReaderDay {
  const date = addDays(FROM, index)
  const weekday = isoWeekday(date)
  const change = CHANGES[date] ?? {}
  const planned: Record<MealType, string | null> = {
    breakfast: index % 2 === 0 ? 'Avena con plátano' : 'Tostadas con huevo',
    mid_morning: 'Manzana y nueces',
    lunch: LUNCH[weekday - 1],
    snack: 'Yogur con fruta',
    dinner: DINNER[weekday - 1],
  }
  const base: Record<MealType, number> = { breakfast: 480, mid_morning: 180, lunch: 770, snack: 210, dinner: 640 }
  const meals = (Object.keys(planned) as MealType[]).map((name) => {
    const [state, kcal, eaten] = change[name] ?? (planned[name] === null ? (['free', 1000, null] as const) : (['plan', base[name], null] as const))
    return meal(name, state, planned[name], kcal, eaten)
  })
  const extras = date === '2026-12-12' ? [{ name: 'Cerveza y patatas fritas', time: '13:30', macros: { kcal: 330, protein: 4, carbs: 40, fat: 15 }, approx: true }] : []
  return {
    date,
    dietId: 'd6',
    week: date < '2026-12-14' ? 1 : date < '2026-12-21' ? 2 : 1,
    meals,
    extras,
    eaten: { kcal: KCAL[index], protein: PROTEIN[index], carbs: Math.round(KCAL[index] * 0.11), fat: Math.round(KCAL[index] * 0.032) },
    target: TARGET,
    complete: !meals.some((item) => item.state === 'unrecorded'),
  }
}

const VISITS: Array<[string, number, number, number, number, number]> = [
  ['2026-10-01', 86.4, 24.1, 62.2, 92, 100.5],
  ['2026-10-15', 85.7, 23.6, 62.1, 91, 99.9],
  ['2026-10-29', 84.9, 23, 62, 89.9, 99.2],
  ['2026-11-12', 84.3, 22.6, 62, 88.8, 98.8],
  ['2026-11-26', 83.6, 22, 61.9, 88.1, 98.1],
  ['2026-12-10', 83.1, 21.6, 61.8, 87.4, 97.6],
  ['2026-12-24', 82.3, 20.9, 61.7, 86.5, 97.2],
]
const visits = VISITS.map(([dayOf, weightKg, bodyFatPct, muscleMassKg, waistCm, hipCm]): ReaderMeasurement => ({ day: dayOf, source: 'tanita', visit: true, weightKg, bodyFatPct, muscleMassKg, waistCm, hipCm }))
// Un pesaje en casa cada dos días, entre visitas.
const weighIns = Array.from({ length: 42 }, (_, index): ReaderMeasurement => ({
  day: addDays('2026-10-02', index * 2),
  source: 'health_connect',
  visit: false,
  weightKg: Math.round((86.3 - index * 0.09 + (index % 3) * 0.2) * 10) / 10,
  bodyFatPct: null,
  muscleMassKg: null,
  waistCm: null,
  hipCm: null,
})).filter((item) => !visits.some((visit) => visit.day === item.day) && item.day < READER_TODAY)

export const readerReport = (extra: Partial<ReaderReport> = {}): ReaderReport => ({
  v: 1,
  today: READER_TODAY,
  person: { name: 'Usuario 1', age: 38, heightCm: 178, goal: 'lose_fat', goalAdjustmentPct: -15 },
  target: TARGET,
  period: { from: FROM, to: '2026-12-23', since: 'visit', ended: false, detailFrom: FROM },
  dietId: null,
  visitFrom: FROM,
  days: Array.from({ length: 14 }, (_, index) => day(index)),
  measurements: [...visits, ...weighIns].sort((a, b) => a.day.localeCompare(b.day)),
  pace: { kgPerWeek: -0.4, expectedKgPerWeek: -0.38, verdict: 'onTrack' },
  diets: ['2026-10-01', '2026-10-15', '2026-10-29', '2026-11-12', '2026-11-26', FROM].map((from, index, all) => ({
    id: `d${index + 1}`,
    name: index === 5 ? 'Dieta segunda quincena de diciembre' : `Dieta ${index + 1}`,
    from,
    to: all[index + 1] ? addDays(all[index + 1], -1) : null,
    meals: 68,
    onPlan: [57, 60, 54, 57, 49, 55][index],
  })),
  menu: {
    dietId: 'd6',
    weeks: 2,
    currentWeek: 1,
    meals: ([1, 2] as const).flatMap((week) =>
      ([1, 2, 3, 4, 5, 6, 7] as const).flatMap((weekday) => [
        { week, weekday, meal: 'lunch' as const, free: false, options: [LUNCH[weekday - 1]] },
        { week, weekday, meal: 'dinner' as const, free: weekday === 6, options: DINNER[weekday - 1] ? [DINNER[weekday - 1] as string] : [] },
      ]),
    ),
  },
  photoCount: 6,
  feedback: [],
  ...extra,
})

// Lo que ve el lector si quien invita acaba de empezar: sin medidas, dieta ni objetivo.
export const emptyReaderReport = (): ReaderReport =>
  readerReport({ target: null, period: null, visitFrom: null, days: [], measurements: [], pace: null, diets: [], menu: null, photoCount: 0, feedback: [], person: { name: 'Usuario 1', age: null, heightCm: null, goal: null, goalAdjustmentPct: null } })

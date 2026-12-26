import type { DailyActivity } from '@/lib/activity'
import { addDays, todayISO } from '@/lib/dates'
import { dietForMeal } from '@/lib/dayMenu'
import type { DayView } from '@/lib/dayView'
import type { FoodExclusion } from '@/lib/foodExclusions'
import { dietTimeline, rotationWeekOn, type Diet, type DietSummary } from '@/lib/diets'
import type { MealConfirmation } from '@/lib/mealLogs'
import type { Measurement, Profile } from '@/lib/profiles'
import { buildProgressView } from '@/lib/progressView'
import { completeDaysOf } from '@/lib/proteinWeekData'
import { dayOut, stateOf, targetOut } from '@/lib/readerDays'
import { isAnswered, type ProgressReview } from '@/lib/progressFeelings'
import {
  READER_MAX_DAYS,
  READER_MAX_DIETS,
  VISIT_MIN_AGE_DAYS,
  type ReaderDay,
  type ReaderDiet,
  type ReaderExclusion,
  type ReaderMealState,
  type ReaderMenu,
  type ReaderPeriod,
  type ReaderReport,
} from '@/lib/readerReport'
import { activePeriodOn, type TargetPeriod } from '@/lib/targetPeriods'
import { ageOn, targetFor } from '@/lib/targets'

// El informe del nutricionista. Los cálculos necesitan a toda la casa (las raciones de una olla), así que entran datos de
// la otra persona; aquí se elige, campo a campo, lo que sale. Nada de `missing`, del stock ni de la otra persona.
// `report.test.ts` lo comprueba con cifras centinela.

// Una dieta de las que se enseñan, con su último día.
export type ShownDiet = { diet: DietSummary; endsOn: string | null; current: boolean }

// Desde cuándo cuenta el resumen: la última visita marcada hace 3 días o más y, sin ninguna, el inicio de la dieta.
// Con una dieta elegida, esa dieta entera.
export function readerPeriod(measurements: Measurement[], diets: DietSummary[], today: string, chosen: ShownDiet | null = null): ReaderPeriod | null {
  const yesterday = addDays(today, -1)
  if (chosen) {
    const to = chosen.current || chosen.endsOn === null ? yesterday : chosen.endsOn
    return periodOf(chosen.diet.startsOn, to, 'diet', !chosen.current)
  }
  const visit = lastVisit(measurements, today)
  const diet = dietTimeline(diets, today).find((entry) => entry.status === 'current')?.diet.startsOn ?? null
  const from = visit ?? diet
  return from === null ? null : periodOf(from, yesterday, visit ? 'visit' : 'diet', false)
}

function periodOf(from: string, to: string, since: ReaderPeriod['since'], ended: boolean): ReaderPeriod {
  const earliest = addDays(to, 1 - READER_MAX_DAYS)
  return { from, to, since, ended, detailFrom: from < earliest ? earliest : from }
}

function lastVisit(measurements: Measurement[], today: string): string | null {
  const limit = addDays(today, -VISIT_MIN_AGE_DAYS)
  return measurements
    .filter((item) => item.visit && item.measuredOn <= limit)
    .reduce<string | null>((max, item) => (max === null || item.measuredOn > max ? item.measuredOn : max), null)
}

export const periodDates = (period: ReaderPeriod | null): string[] => {
  const dates: string[] = []
  if (period) for (let day = period.detailFrom; day <= period.to; day = addDays(day, 1)) dates.push(day)
  return dates
}

const COUNTED: ReadonlySet<ReaderMealState> = new Set(['plan', 'changed', 'out', 'skipped'])

// Cada dieta con sus comidas apuntadas. Lo que estaba previsto comer fuera y no se apuntó solo se conoce en los días con
// detalle; por eso la dieta que cabe entera en ellos se cuenta desde ahí y así cuadra con «Días».
export function dietsOut(
  timeline: ShownDiet[],
  logs: MealConfirmation[],
  days: ReaderDay[],
  userId: string,
): ReaderDiet[] {
  const diets = timeline.map((entry) => entry.diet)
  return timeline.map(({ diet, endsOn, current }) => {
    const last = days.at(-1)
    const covered = last !== undefined && days[0].date <= diet.startsOn && (current ? last.dietId === diet.id : endsOn !== null && last.date >= endsOn)
    const states = covered
      ? days.filter((day) => day.dietId === diet.id).flatMap((day) => day.meals.map((meal) => meal.state))
      : logs.flatMap((item): ReaderMealState[] => {
          const log = item.logs.find((candidate) => candidate.userId === userId)
          if (!log || dietForMeal(diets, item.date, item.meal)?.id !== diet.id) return []
          return [stateOf(log, false)]
        })
    const counted = states.filter((state) => COUNTED.has(state))
    return {
      id: diet.id,
      name: diet.name,
      from: diet.startsOn,
      to: current ? null : endsOn,
      meals: counted.length,
      onPlan: counted.filter((state) => state === 'plan').length,
    }
  })
}

export function menuOut(diet: Diet, today: string, ended = false): ReaderMenu {
  return {
    dietId: diet.id,
    weeks: diet.rotationWeeks,
    currentWeek: ended ? null : rotationWeekOn(diet, today),
    // Las comidas iguales todos los días (sin semana ni día) se cuentan desde los propios días.
    meals: diet.slots.flatMap((slot) =>
      slot.week === null || slot.weekday === null
        ? []
        : [{ week: slot.week, weekday: slot.weekday, meal: slot.meal, free: slot.isFree, options: slot.isFree ? [] : slot.options.map((option) => option.name) }],
    ),
  }
}

export type ReportInput = {
  userId: string
  name: string
  now: Date
  profile: Profile | null
  // Solo de la persona, en cualquier orden.
  measurements: Measurement[]
  activity: DailyActivity[] | null
  periods: TargetPeriod[]
  diets: DietSummary[]
  // La dieta elegida para el detalle; null = el periodo por defecto.
  chosen: ShownDiet | null
  // La elegida o la vigente, con su menú.
  shownDiet: Diet | null
  // Con sus comidas puntuales dentro de cada vista.
  views: Array<{ date: string; view: DayView }>
  confirmations: MealConfirmation[]
  // Los registros de todas las dietas de «Evolución».
  history: MealConfirmation[]
  photoCount: number
  // Las revisiones «Cómo ha ido» de la persona, de la más reciente a la más antigua.
  reviews: ProgressReview[]
  // Lo que no come cada persona de la casa y el catálogo para nombrarlo: solo sale lo de `userId`.
  exclusions: FoodExclusion[]
  foods: ReadonlyArray<{ id: string; name: string }>
}

function exclusionsOut({ exclusions, foods, userId }: ReportInput): ReaderExclusion[] {
  const names = new Map(foods.map((food) => [food.id, food.name]))
  return exclusions
    .filter((item) => item.userId === userId)
    .flatMap((item) => {
      const food = names.get(item.foodId)
      return food ? [{ food, substitute: item.substituteFoodId === null ? null : (names.get(item.substituteFoodId) ?? null) }] : []
    })
    .sort((a, b) => a.food.localeCompare(b.food, 'es'))
}

// La última contestada y la anterior, campo a campo.
const feedbackOut = (reviews: readonly ProgressReview[]) =>
  reviews
    .filter(isAnswered)
    .slice(0, 2)
    .map((item) => ({ day: item.reviewedOn, hunger: item.hunger, energy: item.energy, digestion: item.digestion, note: item.note }))

// Las dietas que ya han empezado, de la más antigua a la vigente.
export function recentDiets(diets: DietSummary[], today: string): ShownDiet[] {
  return dietTimeline(diets, today)
    .filter((entry) => entry.status !== 'upcoming')
    .slice(0, READER_MAX_DIETS)
    .reverse()
    .map((entry) => ({ diet: entry.diet, endsOn: entry.endsOn, current: entry.status === 'current' }))
}

export function buildReport(input: ReportInput): ReaderReport {
  const { userId, profile, now } = input
  const today = todayISO(now)
  const period = readerPeriod(input.measurements, input.diets, today, input.chosen)
  const complete = new Set(completeDaysOf(input.views, input.confirmations, userId))
  const days = input.views.flatMap(({ date, view }) => dayOut(date, view, input.confirmations, userId, now, complete.has(date)) ?? [])
  const timeline = recentDiets(input.diets, today)
  const status = targetFor(profile, input.measurements, now, input.activity, input.periods)
  const { rate, verdict, expectedKgPerWeek } = buildProgressView(profile, input.measurements, input.activity, input.periods, today, now)
  const stage = activePeriodOn(input.periods, userId, today)
  return {
    v: 1,
    today,
    person: {
      name: input.name,
      age: profile ? ageOn(profile.birthDate, now) : null,
      heightCm: profile?.heightCm ?? null,
      goal: profile?.goal ?? null,
      goalAdjustmentPct: status.status === 'ready' ? status.adjustmentPct : (stage?.goalAdjustmentPct ?? profile?.goalAdjustmentPct ?? null),
    },
    target: status.status === 'ready' ? targetOut(status.target) : null,
    period,
    dietId: input.chosen?.diet.id ?? null,
    visitFrom: lastVisit(input.measurements, today),
    days,
    measurements: input.measurements
      .filter((item) => item.measuredOn <= today)
      .sort((a, b) => a.measuredOn.localeCompare(b.measuredOn))
      .map((item) => ({
        day: item.measuredOn,
        source: item.source,
        visit: item.visit ?? false,
        weightKg: item.weightKg,
        bodyFatPct: item.bodyFatPct,
        muscleMassKg: item.muscleMassKg,
        waistCm: item.waistCm,
        hipCm: item.hipCm,
      })),
    pace: rate.status === 'ok' ? { kgPerWeek: rate.kgPerWeek, expectedKgPerWeek, verdict: verdict.kind } : null,
    diets: dietsOut(timeline, input.history, days, userId),
    menu: input.shownDiet ? menuOut(input.shownDiet, today, period?.ended) : null,
    photoCount: input.photoCount,
    feedback: feedbackOut(input.reviews),
    exclusions: exclusionsOut(input),
  }
}

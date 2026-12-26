import { daysBetween, formatDayRecent, isoWeekday } from '@/lib/dates'
import { SHORTFALL_SHOW_G } from '@/lib/dayPortions'
import { projectedDay } from '@/lib/dayProjection'
import { isNoPlanDay, type DayPerson, type DayView } from '@/lib/dayView'
import { MEAL_ORDER, mealWithArticle, WEEKDAY_LABEL, type MealType } from '@/lib/dietLabels'
import type { Food } from '@/lib/foods'
import type { MealConfirmation } from '@/lib/mealLogs'
import { formatNumber, macrosOfGrams } from '@/lib/nutrition'
import { hasLog } from '@/lib/pendingMeals'
import type { FoodSurplus } from '@/lib/surplus'
import { isProteinSource } from '@/lib/proteinSource'
import { belowProteinTarget, targetFit, TARGET_TOLERANCE_PCT } from '@/lib/targetTolerance'
import { pluralizeUnit } from '@/lib/text'

// «Qué encaja ahora» (issue 117): a quién le falta y qué de lo que sobra lo arregla. Todo puro.

export const FIT_MAX = 3
export const FIT_UNITS_MAX = 2
export const FIT_GRAMS = { min: 20, max: 250, step: 10 } as const
const PLAIN_PORTION_G = 100
const SOON_DAYS = 7

export type Shortfall = {
  // Lo que falta hasta el objetivo (≥ 0).
  proteinG: number
  kcal: number
  // Las que de verdad piden ayuda (por debajo de su margen).
  proteinLow: boolean
  kcalLow: boolean
  // Cuánto caben aún sin pasar el objetivo + margen.
  kcalRoom: number
  // Las comidas del plan que ya cuenta la previsión.
  pending: MealType[]
}

// null = no le falta nada (o se pasa en kcal, o no hay objetivo ni plan).
export function shortfallOf(view: DayView, person: DayPerson, confirmations: MealConfirmation[], date: string): Shortfall | null {
  if (person.status.status !== 'ready' || isNoPlanDay(person, view.menu)) return null
  const { kcal, proteinG } = person.status.target
  const projected = projectedDay(view, person, confirmations, date)
  if (targetFit(projected.kcal, kcal) === 'above') return null
  const proteinLow = belowProteinTarget(projected.protein, proteinG)
  const kcalLow = targetFit(projected.kcal, kcal) === 'below'
  if (!proteinLow && !kcalLow) return null
  const pending = MEAL_ORDER.filter((meal) => {
    const entry = person.menu.find((item) => item.meal === meal)
    return Boolean(entry?.option && !entry.isFree && !person.awayMeals.includes(meal) && !hasLog(confirmations, date, meal, person.member.userId))
  })
  return {
    proteinG: Math.max(0, proteinG - projected.protein),
    kcal: Math.max(0, kcal - projected.kcal),
    proteinLow,
    kcalLow,
    kcalRoom: kcal * (1 + TARGET_TOLERANCE_PCT / 100) - projected.kcal,
    pending,
  }
}

// «Contando ya con la merienda y la cena del plan.»
export function pendingText(pending: MealType[]): string {
  if (pending.length === 0) return 'Contando con lo que ya está apuntado.'
  const names = pending.map(mealWithArticle)
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
  return `Contando ya con ${list} del plan.`
}

export type Proposal = {
  foodId: string
  foodName: string
  grams: number
  // «2» y «latas», o «250» y «g».
  amount: string
  unit: string
  proteinG: number
  kcal: number
  reason: string
}

export type NotReady = { foodId: string; foodName: string; kind: 'frozen' | 'expired'; reason: string }

const unitOf = (food: Food) => food.units.find((unit) => unit.id === food.portionUnitId) ?? null

// Cuántos gramos (y en qué medida se dicen) proponer; null si no cabe ni la menor cantidad.
function doseFor(food: Food, usableG: number, shortfall: Shortfall): Pick<Proposal, 'grams' | 'amount' | 'unit'> | null {
  const perGramProtein = food.protein / 100
  const perGramKcal = food.kcal / 100
  const maxServing = food.maxServingG ?? Number.POSITIVE_INFINITY
  const kcalGrams = perGramKcal > 0 ? shortfall.kcalRoom / perGramKcal : Number.POSITIVE_INFINITY
  // Gramos que taparían lo que falta.
  const wanted =
    shortfall.proteinLow
      ? shortfall.proteinG / perGramProtein
      : shortfall.kcalLow && perGramKcal > 0
        ? shortfall.kcal / perGramKcal
        : null

  const unit = unitOf(food)
  if (unit) {
    // Con la unidad mayor que el tope se sirve una entera.
    const most = Math.min(
      FIT_UNITS_MAX,
      Math.floor(usableG / unit.grams + 1e-9),
      Math.floor(kcalGrams / unit.grams + 1e-9),
      Math.max(1, Math.floor(maxServing / unit.grams + 1e-9)),
    )
    if (most < 1) return null
    const units = wanted === null ? 1 : Math.min(most, Math.max(1, Math.ceil(wanted / unit.grams)))
    const [amount, ...name] = pluralizeUnit(units, unit.name).split(' ')
    return { grams: units * unit.grams, amount, unit: name.join(' ') }
  }

  const { min, max, step } = FIT_GRAMS
  const most = Math.floor(Math.min(max, maxServing, usableG, kcalGrams) / step) * step
  if (most < min) return null
  const rounded = Math.ceil((wanted ?? PLAIN_PORTION_G) / step) * step
  const grams = Math.min(most, Math.max(min, rounded))
  return { grams, amount: formatNumber(grams), unit: 'g' }
}

// «hoy», «mañana», «el sábado»; null si queda una semana o más.
function soonText(deadline: string, today: string): string | null {
  const days = daysBetween(today, deadline)
  if (days < 0 || days >= SOON_DAYS) return null
  if (days === 0) return 'hoy'
  if (days === 1) return 'mañana'
  return `el ${WEEKDAY_LABEL[isoWeekday(deadline)].toLowerCase()}`
}

// «Sobran 3 latas», «Sobran 3 plátanos», «Sobran 340 g».
function leftoverText(food: Food, usableG: number): string {
  const unit = unitOf(food)
  if (!unit) return `Sobran ${formatNumber(Math.floor(usableG))} g`
  const count = Math.floor(usableG / unit.grams + 1e-9)
  const name = unit.name === 'ud' && !food.name.includes(' ') ? food.name : unit.name
  return `${count === 1 ? 'Sobra' : 'Sobran'} ${pluralizeUnit(count, name)}`
}

function reasonFor(food: Food, surplus: FoodSurplus, today: string): string {
  const soon = surplus.deadline === null ? null : soonText(surplus.deadline, today)
  if (soon === null) return leftoverText(food, surplus.usableG)
  return unitOf(food) ? `${leftoverText(food, surplus.usableG)} · caduca ${soon}` : `Caduca ${soon}`
}

// El género de un alimento no se guarda: la primera palabra en «a» o «as» se toma como femenina.
function frozenText(name: string): string {
  const first = name.split(' ')[0].toLowerCase()
  const plural = first.endsWith('s')
  const ending = /as?$/.test(first) ? 'a' : 'o'
  return `${plural ? 'siguen' : 'sigue'} congelad${ending}${plural ? 's' : ''}`
}

function expiredText(expiredOn: string, today: string): string {
  const days = daysBetween(expiredOn, today)
  if (days === 1) return 'caducó ayer'
  if (days < SOON_DAYS) return `caducó el ${WEEKDAY_LABEL[isoWeekday(expiredOn)].toLowerCase()}`
  return `caducó el ${formatDayRecent(expiredOn, today)}`
}

const COLLATOR = new Intl.Collator('es')

export type FitInput = {
  shortfall: Shortfall
  surplus: ReadonlyMap<string, FoodSurplus>
  candidates: ReadonlySet<string>
  foods: ReadonlyMap<string, Food>
  // El alimento del batido de esa persona: no se propone.
  shakeFoodId: string | null
  // Lo que esa persona no come (issue 244): no se propone.
  excluded?: { has: (foodId: string) => boolean }
  today: string
}

// Hasta 3 alternativas (cada una cabe por sí sola), la de más proteína primero, y lo que sobra pero aún no se puede.
export function fitNow({ shortfall, surplus, candidates, foods, shakeFoodId, excluded, today }: FitInput): { proposals: Proposal[]; notReady: NotReady[] } {
  const proposals: Array<Proposal & { deadline: string }> = []
  const notReady: NotReady[] = []
  for (const foodId of candidates) {
    const food = foods.get(foodId)
    const left = surplus.get(foodId)
    if (!food || !left || foodId === shakeFoodId || excluded?.has(foodId)) continue
    // Si falta proteína, solo lo que es fuente de ella: cubrirla con grasa o hidratos va contra el objetivo.
    if (shortfall.proteinLow && !isProteinSource(food)) continue
    if (left.usableG <= 0) {
      if (left.surplusG > 0 && left.frozenG > 0) notReady.push({ foodId, foodName: food.name, kind: 'frozen', reason: frozenText(food.name) })
      else if (left.expiredOn !== null) notReady.push({ foodId, foodName: food.name, kind: 'expired', reason: expiredText(left.expiredOn, today) })
      continue
    }
    const dose = doseFor(food, left.usableG, shortfall)
    if (!dose) continue
    const macros = macrosOfGrams(food, dose.grams)
    if (shortfall.proteinLow && macros.protein < SHORTFALL_SHOW_G) continue
    proposals.push({
      foodId,
      foodName: food.name,
      ...dose,
      proteinG: macros.protein,
      kcal: macros.kcal,
      reason: reasonFor(food, left, today),
      deadline: left.deadline ?? '9999-12-31',
    })
  }
  proposals.sort((a, b) => b.proteinG - a.proteinG || a.deadline.localeCompare(b.deadline) || COLLATOR.compare(a.foodName, b.foodName))
  return {
    proposals: proposals.slice(0, FIT_MAX).map((item): Proposal => ({ foodId: item.foodId, foodName: item.foodName, grams: item.grams, amount: item.amount, unit: item.unit, proteinG: item.proteinG, kcal: item.kcal, reason: item.reason })),
    notReady: notReady.sort((a, b) => (a.kind === b.kind ? COLLATOR.compare(a.foodName, b.foodName) : a.kind === 'frozen' ? -1 : 1)),
  }
}

// «2 latas», «250 g»: para el nombre de la comida puntual y el aviso.
export const amountText = ({ amount, unit }: Pick<Proposal, 'amount' | 'unit'>): string => `${amount} ${unit}`

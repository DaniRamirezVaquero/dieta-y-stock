import { cutGrams, stepUp, type CutLine } from '@/lib/compensationLines'
import { SHORTFALL_SHOW_G } from '@/lib/dayPortions'
import type { MealType } from '@/lib/dietLabels'
import { addMacros, macrosOfGrams, ZERO_MACROS, type Macros } from '@/lib/nutrition'
import { targetFit } from '@/lib/targetTolerance'

// Reparto del recorte entre las comidas pendientes (issue 108). Puro: recibe lo recortable y devuelve los gramos.

export type CutMeal = {
  meal: MealType
  lines: CutLine[]
  // Lo que se quita si la comida desaparece entera: lo de la opción, sin el batido ni lo añadido a mano.
  removable: Macros
}

export type MealCut = {
  meal: MealType
  dropped: boolean
  // Gramos resultantes, en el orden de `lines`.
  grams: number[]
  // Macros que se quitan.
  cut: Macros
}

export type CutRequest = {
  meals: CutMeal[]
  // Previsión neta del día y objetivo vigente.
  forecast: Macros
  target: { kcal: number; protein: number }
}

// La única comida que puede desaparecer.
const DROPPABLE: MealType = 'snack'

type Picked = { meal: number; line: number }

const lineCut = (line: CutLine, grams: number): Macros => macrosOfGrams(line.food, line.grams - grams)

function totalCut(meals: CutMeal[], grams: number[][]): Macros {
  return meals.reduce(
    (sum, meal, m) => meal.lines.reduce((acc, line, l) => addMacros(acc, lineCut(line, grams[m][l])), sum),
    ZERO_MACROS,
  )
}

const pick = (meals: CutMeal[], proteinSource: boolean): Picked[] =>
  meals.flatMap((meal, m) => meal.lines.flatMap((line, l) => (line.proteinSource === proteinSource ? [{ meal: m, line: l }] : [])))

const room = (meals: CutMeal[], picked: Picked[]): Macros =>
  picked.reduce((sum, { meal, line }) => {
    const item = meals[meal].lines[line]
    return addMacros(sum, lineCut(item, item.floor))
  }, ZERO_MACROS)

// La misma fracción de su margen para todas las líneas de un grupo: un poco de cada comida.
function apply(meals: CutMeal[], grams: number[][], picked: Picked[], fraction: number): void {
  for (const { meal, line } of picked) grams[meal][line] = cutGrams(meals[meal].lines[line], fraction)
}

// Primero grasa e hidratos; las fuentes de proteína, solo con lo que sobre del objetivo de proteína.
function spreadCut(meals: CutMeal[], excessKcal: number, proteinSpare: number): number[][] {
  const grams = meals.map((meal) => meal.lines.map((line) => line.grams))
  if (excessKcal <= 0) return grams
  const carbs = pick(meals, false)
  const carbRoom = room(meals, carbs)
  apply(meals, grams, carbs, carbRoom.kcal > 0 ? excessKcal / carbRoom.kcal : 0)
  if (excessKcal <= carbRoom.kcal) return grams

  const done = totalCut(meals, grams)
  const budget = proteinSpare - done.protein
  const proteins = pick(meals, true)
  const proteinRoom = room(meals, proteins)
  if (budget <= 0 || proteinRoom.kcal <= 0 || proteinRoom.protein <= 0) return grams
  apply(meals, grams, proteins, Math.min((excessKcal - done.kcal) / proteinRoom.kcal, budget / proteinRoom.protein))
  keepProtein(meals, grams, proteins, proteinSpare)
  return grams
}

// El redondeo puede quitar más proteína de la que sobra: se devuelve escalón a escalón.
function keepProtein(meals: CutMeal[], grams: number[][], proteins: Picked[], proteinSpare: number): void {
  const loss = ({ meal, line }: Picked) => lineCut(meals[meal].lines[line], grams[meal][line]).protein
  while (totalCut(meals, grams).protein > proteinSpare) {
    const cut = proteins.filter((item) => loss(item) > 0)
    if (cut.length === 0) return
    const worst = cut.reduce((a, b) => (loss(b) > loss(a) ? b : a))
    grams[worst.meal][worst.line] = stepUp(meals[worst.meal].lines[worst.line], grams[worst.meal][worst.line])
  }
}

const toCuts = (meals: CutMeal[], grams: number[][]): MealCut[] =>
  meals.map((meal, m) => ({ meal: meal.meal, dropped: false, grams: grams[m], cut: totalCut([meal], [grams[m]]) }))

export function cutDay({ meals, forecast, target }: CutRequest): MealCut[] {
  const excess = forecast.kcal - target.kcal
  const spare = Math.max(0, forecast.protein - target.protein)
  const lightened = spreadCut(meals, excess, spare)
  const cuts = toCuts(meals, lightened)
  const left = forecast.kcal - totalCut(meals, lightened).kcal

  // La merienda desaparece solo si con todo a mínimos el día sigue sin cuadrar y su proteína no hace falta.
  const snack = meals.find((meal) => meal.meal === DROPPABLE)
  if (!snack || snack.removable.kcal <= 0 || targetFit(left, target.kcal) !== 'above') return cuts
  if (snack.removable.protein > spare + SHORTFALL_SHOW_G) return cuts

  const others = meals.filter((meal) => meal !== snack)
  const rest = spreadCut(others, excess - snack.removable.kcal, Math.max(0, spare - snack.removable.protein))
  const dropped: MealCut = { meal: snack.meal, dropped: true, grams: snack.lines.map(() => 0), cut: snack.removable }
  const byMeal = new Map([...toCuts(others, rest), dropped].map((cut) => [cut.meal, cut]))
  return meals.map((meal) => byMeal.get(meal.meal) as MealCut)
}

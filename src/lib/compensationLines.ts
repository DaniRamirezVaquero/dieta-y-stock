import type { MenuEntry } from '@/lib/dayMenu'
import type { Catalog, MainPortion, MealPortion } from '@/lib/dayPortions'
import { isMainRole, type Dish, type DishIngredient } from '@/lib/dishes'
import { proportionPlan, type ProportionPlan } from '@/lib/dishProportion'
import { dishOf } from '@/lib/foodExclusions'
import { portionRange } from '@/lib/dishSolver'
import { asInDish } from '@/lib/nutrition'
import type { Food } from '@/lib/foods'
import { DEFAULT_STEP_G, FINE_STEP_G, roundPortion } from '@/lib/portionRounding'

// Las líneas de una comida que la compensación puede recortar (issue 108): las principales de sus platos, con su mínimo
// del motor. Las líneas fijas no están: no se escalan.

export type CutLine = {
  ingredientId: string
  foodId: string
  // Macros por 100 g de la línea; en un plato de proporción fija, los de la ración entera por 100 g del líder.
  food: Food
  grams: number
  // Gramos mínimos a los que puede bajar (= `grams` si ya está en su mínimo).
  floor: number
  stepG: number
  unitGrams: number | null
  // El mismo papel con el que el motor la calcula: principal de proteína (se protege) o de hidrato (se recorta).
  proteinSource: boolean
  // Periféricos que se escalan con esta principal (platos de proporción fija).
  followers: { ingredientId: string; foodId: string; grams: number; referenceG: number }[]
  referenceG: number
}

type Found = { ingredient: DishIngredient; proportion: ProportionPlan | null }

function dishesOf(entry: MenuEntry, catalog: Catalog): Dish[] {
  return (entry.option?.items ?? []).flatMap((item) => (item.dishId === null ? [] : (dishOf(entry, catalog, item.dishId) ?? [])))
}

function findMain(dishes: Dish[], main: MainPortion, catalog: Catalog): Found | null {
  for (const dish of dishes) {
    const ingredient = dish.ingredients.find((item) => item.id === main.ingredientId && item.foodId === main.foodId)
    if (!ingredient || !isMainRole(ingredient.role)) continue
    const plan = proportionPlan(dish, catalog.foods)
    return { ingredient, proportion: plan?.leader.id === ingredient.id ? plan : null }
  }
  return null
}

// Con unidades (huevo, lata…) el suelo son unidades enteras, al menos una.
const floorOf = (grams: number, min: number, unitGrams: number | null): number =>
  Math.min(grams, unitGrams === null ? min : Math.max(1, Math.ceil(min / unitGrams)) * unitGrams)

export function cutLines(entry: MenuEntry, portion: MealPortion, catalog: Catalog): CutLine[] {
  const dishes = dishesOf(entry, catalog)
  return portion.mains.flatMap((main): CutLine[] => {
    // Un alimento suelto con papel no está en ningún plato: su mínimo es el de su tipo.
    const found: Found | null = main.loose
      ? { ingredient: { role: main.role, minAmount: null, maxAmount: null } as DishIngredient, proportion: null }
      : findMain(dishes, main, catalog)
    const own = catalog.foods.get(main.foodId)
    if (!found || !own) return []
    const { ingredient, proportion } = found
    const food = proportion?.food ?? (main.loose ? own : asInDish(own))
    const min = proportion ? proportion.min : portionRange(ingredient, food).min
    const unitGrams = food.units.find((unit) => unit.id === food.portionUnitId)?.grams ?? null
    const followers = (proportion?.followers ?? []).flatMap((follower) => {
      const current = portion.mains.find((item) => item.ingredientId === follower.ingredient.id)
      return current
        ? [{ ingredientId: current.ingredientId, foodId: current.foodId, grams: current.grams, referenceG: follower.referenceG }]
        : []
    })
    return [
      {
        ingredientId: main.ingredientId,
        foodId: main.foodId,
        food,
        grams: main.grams,
        floor: floorOf(main.grams, min, unitGrams),
        stepG: food.portionStepG ?? DEFAULT_STEP_G[food.category],
        unitGrams,
        proteinSource: main.role === 'main_protein' && food.protein > 0,
        followers,
        referenceG: proportion?.referenceG ?? 1,
      },
    ]
  })
}

// Los gramos tras quitar `fraction` (0–1) del margen de la línea, redondeados a una ración práctica.
export function cutGrams(line: CutLine, fraction: number): number {
  if (fraction <= 0 || line.floor >= line.grams) return line.grams
  const raw = line.grams - Math.min(1, fraction) * (line.grams - line.floor)
  const { grams } = roundPortion(raw, { stepG: line.stepG, unitGrams: line.unitGrams, min: line.floor, max: line.grams })
  return Math.min(line.grams, grams)
}

// El siguiente escalón hacia arriba, sin pasar de lo que había.
export const stepUp = (line: CutLine, grams: number): number => Math.min(line.grams, grams + (line.unitGrams ?? FINE_STEP_G))

export const followerGrams = (line: CutLine, follower: CutLine['followers'][number], grams: number): number =>
  Math.round((follower.referenceG * grams) / line.referenceG)

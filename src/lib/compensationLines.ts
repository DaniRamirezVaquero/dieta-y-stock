import type { MenuEntry } from '@/lib/dayMenu'
import type { Catalog, MainPortion, MealPortion } from '@/lib/dayPortions'
import { isMainRole, type Dish, type DishIngredient } from '@/lib/dishes'
import { proportionPlan, type ProportionPlan } from '@/lib/dishProportion'
import { portionRange } from '@/lib/dishSolver'
import type { Food } from '@/lib/foods'
import { DEFAULT_STEP_G, FINE_STEP_G, roundPortion } from '@/lib/portionRounding'

// Las líneas de una comida que la compensación puede recortar (issue 108): las principales de sus platos, con su mínimo
// del motor. Las líneas fijas no están: no se escalan.

// Un alimento con esta parte de sus kcal en proteína (lentejas, carnes, pescados…) es fuente de proteína aunque haga de
// hidrato: solo se recorta con la proteína que sobre del objetivo.
export const PROTEIN_SOURCE_KCAL_SHARE = 0.25
const KCAL_PER_G_PROTEIN = 4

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
  proteinSource: boolean
  // Periféricos que se escalan con esta principal (platos de proporción fija).
  followers: { ingredientId: string; foodId: string; grams: number; referenceG: number }[]
  referenceG: number
}

type Found = { ingredient: DishIngredient; proportion: ProportionPlan | null }

function dishesOf(entry: MenuEntry, catalog: Catalog): Dish[] {
  return (entry.option?.items ?? []).flatMap((item) => (item.dishId === null ? [] : (catalog.dishes.get(item.dishId) ?? [])))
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

const isProteinSource = (role: MainPortion['role'], food: Food): boolean =>
  food.protein > 0 && (role === 'main_protein' || food.protein * KCAL_PER_G_PROTEIN >= food.kcal * PROTEIN_SOURCE_KCAL_SHARE)

// Con unidades (huevo, lata…) el suelo son unidades enteras, al menos una.
const floorOf = (grams: number, min: number, unitGrams: number | null): number =>
  Math.min(grams, unitGrams === null ? min : Math.max(1, Math.ceil(min / unitGrams)) * unitGrams)

export function cutLines(entry: MenuEntry, portion: MealPortion, catalog: Catalog): CutLine[] {
  const dishes = dishesOf(entry, catalog)
  return portion.mains.flatMap((main): CutLine[] => {
    const found = findMain(dishes, main, catalog)
    if (!found) return []
    const { ingredient, proportion } = found
    const food = proportion?.food ?? (catalog.foods.get(main.foodId) as Food)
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
        proteinSource: isProteinSource(main.role, food),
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

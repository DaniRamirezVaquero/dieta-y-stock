import type { Dish, DishIngredient } from '@/lib/dishes'
import { isMainRole } from '@/lib/dishes'
import { portionRange } from '@/lib/dishSolver'
import type { Food } from '@/lib/foods'
import { asInDish, gramsOf } from '@/lib/nutrition'

// Platos de proporción fija (fase 53 C): purés, bizcochos, tortillas, salsas. El motor escala el plato entero como
// una unidad a partir de su única principal (el «líder»): los periféricos con cantidad por ración (los «seguidores»)
// se comen en la misma proporción que en la receta, y la ración total tiene su propio mínimo y máximo.

// Un periférico que sigue al líder: `referenceG` son sus gramos en la receta (para los gramos de referencia del líder).
export type Follower = { ingredient: DishIngredient; food: Food; referenceG: number }

export type ProportionPlan = {
  leader: DishIngredient
  followers: Follower[]
  // El líder con los macros de la ración entera (él + sus seguidores que cuentan) por 100 g del líder.
  food: Food
  min: number
  max: number
  // Gramos del líder en la receta.
  referenceG: number
}

// ¿Escala con el líder? Solo los periféricos por ración con cantidad: lo de la tanda y los básicos siguen siendo fijos.
export const followsLeader = (ingredient: DishIngredient, food: Pick<Food, 'isStaple'>): boolean =>
  ingredient.role === 'peripheral' && ingredient.basis === 'serving' && ingredient.amount !== null && !food.isStaple

export function proportionPlan(dish: Dish, foods: ReadonlyMap<string, Food>): ProportionPlan | null {
  const proportion = dish.proportion
  if (!proportion) return null
  const mains = dish.ingredients.filter((ingredient) => isMainRole(ingredient.role))
  if (mains.length !== 1) return null
  const leader = mains[0]
  const leaderFood = foods.get(leader.foodId)
  if (!leaderFood) return null

  const followers = dish.ingredients.flatMap((ingredient): Follower[] => {
    const food = foods.get(ingredient.foodId)
    if (!food || !followsLeader(ingredient, food)) return []
    return [{ ingredient, food, referenceG: gramsOf(ingredient.amount as number, ingredient.unitGrams) }]
  })

  // Macros por gramo del líder, sumando los seguidores que cuentan en los macros (counts_kcal) a su proporción.
  const perLeaderGram = (macro: 'kcal' | 'protein' | 'carbs' | 'fat') =>
    asInDish(leaderFood)[macro] +
    followers
      .filter((follower) => follower.ingredient.countsKcal)
      .reduce((sum, follower) => sum + (asInDish(follower.food)[macro] * follower.referenceG) / proportion.referenceG, 0)
  const food: Food = {
    ...leaderFood,
    kcal: perLeaderGram('kcal'),
    protein: perLeaderGram('protein'),
    carbs: perLeaderGram('carbs'),
    fat: perLeaderGram('fat'),
    // Las kcal ya vienen sin el alcohol (#473).
    hasAlcohol: false,
  }

  // La ración total (líder + seguidores) pasa a gramos del líder según la receta.
  const recipeTotal = proportion.referenceG + followers.reduce((sum, follower) => sum + follower.referenceG, 0)
  const leaderShare = proportion.referenceG / recipeTotal
  const own = portionRange(leader, leaderFood)
  const min = proportion.minTotalG === null ? own.min : proportion.minTotalG * leaderShare
  const max = proportion.maxTotalG === null ? own.max : proportion.maxTotalG * leaderShare
  return { leader, followers, food, min: Math.min(min, max), max, referenceG: proportion.referenceG }
}

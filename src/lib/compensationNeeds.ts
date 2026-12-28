import type { Lightening } from '@/lib/compensationApply'
import { MEAL_ORDER } from '@/lib/dietLabels'
import type { MealNeed } from '@/lib/mealNeeds'
import type { PlanRecords } from '@/lib/planResolve'

// Lo que una cena ligera cambia en lo que se pide (issue 169): la cena del plan no se pide para quien la sustituye (ni
// descongelar ni cocinar) y la compra no pide nada de más.

const substitutions = (lightenings: Lightening[]) =>
  lightenings.flatMap(({ userId, date, meals }) =>
    meals.flatMap((meal) => (meal.light ? [{ userId, date, meal: meal.meal, light: meal.light }] : [])),
  )

// Para la lista de la compra: la comida sustituida cuenta como quitada. Lo que se cena sale de lo que ya hay.
export const asDropped = (lightenings: Lightening[]): Lightening[] =>
  lightenings.map((item) => ({
    ...item,
    meals: item.meals.map((meal) => (meal.light ? { ...meal, light: null, dropped: true, lines: [] } : meal)),
  }))

// El plan con quienes sustituyen una comida como si no la comieran.
export function withoutReplaced(plan: PlanRecords, lightenings: Lightening[]): PlanRecords {
  const away = substitutions(lightenings).map(({ userId, date, meal }) => ({ userId, date, meal }))
  return away.length === 0 ? plan : { ...plan, away: [...plan.away, ...away] }
}

// Y lo que sí cenan, con ellos como comensales. La cena ligera también nombra su comida (issue 286): sus alimentos
// van sueltos, sin plato, y el nombre es el de la opción ligera, junto al de quien coma la del plan si lo hay.
export function withLightDinners(needs: MealNeed[], lightenings: Lightening[]): MealNeed[] {
  const merged = substitutions(lightenings).reduce((current, { userId, date, meal, light }) => {
    const found = current.find((need) => need.date === date && need.meal === meal)
    const base: MealNeed = found ?? { date, meal, foodIds: [], dishIds: [], dinerIds: [], foodGrams: {} }
    const optionNames = [...new Set([base.optionName, light.name].flatMap((name) => (name?.trim() ? [name] : [])))]
    const need: MealNeed = {
      ...base,
      foodIds: [...new Set([...base.foodIds, ...light.items.map((item) => item.foodId)])].sort(),
      dinerIds: [...new Set([...base.dinerIds, userId])].sort(),
      optionName: optionNames.length > 0 ? optionNames.join(' + ') : null,
    }
    return found ? current.map((item) => (item === found ? need : item)) : [...current, need]
  }, needs)
  return [...merged].sort((a, b) => a.date.localeCompare(b.date) || MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal))
}

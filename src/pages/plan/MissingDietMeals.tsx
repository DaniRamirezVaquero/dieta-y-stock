import { Link } from 'react-router'
import { Card, CardDescription } from '@/components/ui/card'
import { isoWeekday } from '@/lib/dates'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import { dailyMeals, mealList } from '@/lib/dietRepeats'
import { rotationWeekOn, type Diet } from '@/lib/diets'
import { dietForMeal, slotFor } from '@/lib/dayMenu'
import { dietPath } from '@/routes/paths'

// Las comidas por días que la dieta de ese momento no trae en esa fecha, agrupadas por dieta.
function missingOn(date: string, diets: Diet[]): Array<{ diet: Diet; meals: MealType[] }> {
  const byDiet = new Map<Diet, MealType[]>()
  for (const meal of MEAL_ORDER) {
    const diet = dietForMeal(diets, date, meal)
    if (!diet || slotFor(diet, date, meal) || !dailyMeals(diet.slots).includes(meal)) continue
    byDiet.set(diet, [...(byDiet.get(diet) ?? []), meal])
  }
  return [...byDiet].map(([diet, meals]) => ({ diet, meals }))
}

type MissingDietMealsProps = {
  date: string
  diets: Diet[]
  // El día no tiene ninguna comida: si no hay nada más concreto que decir, se dice eso.
  emptyDay?: boolean
}

// «Plan»: explica por qué falta una comida y lleva a rellenar el día en la ficha de la dieta.
export function MissingDietMeals({ date, diets, emptyDay = false }: MissingDietMealsProps) {
  const missing = missingOn(date, diets)
  if (emptyDay && missing.length === 0) {
    return (
      <Card>
        <CardDescription>Sin dieta este día.</CardDescription>
      </Card>
    )
  }
  return (
    <>
      {missing.map(({ diet, meals }) => (
        <Card key={diet.id} className="gap-1">
          <CardDescription>La dieta no trae {mealList(meals, 'ni')} este día.</CardDescription>
          <Link
            to={`${dietPath(diet.id)}?copiar=${rotationWeekOn(diet, date)}-${isoWeekday(date)}`}
            className="inline-flex min-h-11 items-center self-start text-body underline underline-offset-2"
          >
            Copiar de otro día
          </Link>
        </Card>
      ))}
    </>
  )
}
